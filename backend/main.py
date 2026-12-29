from __future__ import annotations

from email.utils import parseaddr
import os
import re
from typing import Literal

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

import db
import gemma_client
from gemma_client import analyze_image, analyze_text, answer_followup, generate_community_kit
from integrations.gmail_oauth import load_credentials
from ml.predictor import score_binary_spam, score_email_3class
from models import LinkItem, NormalizedInput, Report, RuleResult
from report_builder import build_report
from routers.gmail import router as gmail_router
from rule_engine import run_rules
from sandbox_inspector import build_unreachable_result, inspect_url
from validator import validate

app = FastAPI(title="PhishAnatomy Backend")
app.include_router(gmail_router)


@app.on_event("startup")
def on_startup() -> None:
    db.init_db()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_origin_regex=r"chrome-extension://.*",
    allow_methods=["*"],
    allow_headers=["*"],
)

ANCHOR_RE = re.compile(r'<a\s+[^>]*href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>', re.IGNORECASE | re.DOTALL)
URL_RE = re.compile(r'https?://[^\s<>"\'\)\]]+', re.IGNORECASE)


class TextAnalyzeRequest(BaseModel):
    subject: str | None = None
    sender_display: str | None = None
    sender_address: str | None = None
    reply_to: str | None = None
    body: str


class CommunityKitRequest(BaseModel):
    report: dict
    language: Literal["en", "hi", "gu"] = "en"


class FollowupRequest(BaseModel):
    report: dict
    question: str
    language: Literal["en", "hi", "gu"] = "en"
    image_base64: str | None = None


class SandboxInspectRequest(BaseModel):
    url: str


class ReportMailRequest(BaseModel):
    report: dict
    subject: str = ""
    sender: str = ""
    body: str = ""


class PasteAnalyzeRequest(BaseModel):
    text: str
    subject: str | None = None
    sender: str | None = None


def _extract_links(body: str) -> list[LinkItem]:
    links: list[LinkItem] = []
    seen_hrefs: set[str] = set()

    for href, display in ANCHOR_RE.findall(body):
        clean_display = re.sub(r"<[^>]+>", "", display).strip() or href
        links.append(LinkItem(display_text=clean_display, href=href.strip()))
        seen_hrefs.add(href.strip())

    for url in URL_RE.findall(body):
        cleaned = url.rstrip(".,;:!?")
        if cleaned not in seen_hrefs:
            links.append(LinkItem(display_text=cleaned, href=cleaned))
            seen_hrefs.add(cleaned)

    return links


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "gemma_ready": bool(os.getenv("GOOGLE_API_KEY")),
        "oauth_ready": load_credentials() is not None,
    }


@app.get("/debug_gemma")
def debug_gemma() -> dict:
    api_key = os.getenv("GOOGLE_API_KEY") or ""
    body = "Dear customer, your account suspended within 24 hours. Enter your password now to verify your account."
    normalized = NormalizedInput(
        source="email",
        subject="Account suspended",
        sender_display="PayPal Support",
        sender_address="support@paypa1-secure.com",
        text_body=body,
        visible_text=body,
        links=[],
    )
    result = analyze_text(normalized)
    try:
        ml_3 = score_email_3class(normalized.visible_text)
    except Exception:
        ml_3 = None
    try:
        binary_spam = score_binary_spam(normalized.visible_text)
    except Exception:
        binary_spam = None
    return {
        "api_key_present": bool(api_key),
        "api_key_prefix": api_key[:6] if api_key else "",
        "models_tried": list(gemma_client.MODELS_TO_TRY),
        "gemma_result": result.model_dump(),
        "ml_3class": ml_3,
        "binary_spam_score": binary_spam,
        "raw_error": gemma_client.LAST_ERROR,
        "model_errors": dict(gemma_client.LAST_ERRORS),
        "cache_exists": gemma_client.CACHE_PATH.exists(),
    }


@app.post("/analyze/image", response_model=Report)
async def analyze_image_endpoint(file: UploadFile = File(...)) -> Report:
    try:
        image_bytes = await file.read()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read uploaded file: {exc}") from exc

    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")

    normalized = NormalizedInput(
        source="image",
        image_bytes=image_bytes,
        visible_text="",
    )
    gemma_result = analyze_image(image_bytes)
    rule_result = RuleResult(rule_score=0.0, flags=[])
    validated_result, contradiction = validate(gemma_result, normalized)
    return build_report(
        normalized,
        validated_result,
        rule_result,
        contradiction,
        ml_3class=None,
        binary_spam_score=None,
    )


def _run_text_pipeline(
    subject: str | None,
    sender_display: str | None,
    sender_address: str | None,
    reply_to: str | None,
    body: str,
) -> Report:
    sender_for_hash = sender_address or sender_display or ""
    content_hash = db.compute_content_hash(subject, sender_for_hash, body)
    reported_hit = db.lookup_reported_mail(content_hash)
    if reported_hit is not None:
        stored = dict(reported_hit["report"])
        stored["cached"] = True
        stored["from_reported_db"] = True
        return Report.model_validate(stored)

    links = _extract_links(body)
    normalized = NormalizedInput(
        source="email",
        text_body=body,
        subject=subject,
        sender_display=sender_display,
        sender_address=sender_address,
        reply_to=reply_to,
        links=links,
        visible_text=body,
    )
    try:
        ml_3 = score_email_3class(normalized.visible_text)
    except Exception:
        ml_3 = None
    try:
        binary_spam = score_binary_spam(normalized.visible_text)
    except Exception:
        binary_spam = None
    rule_result = run_rules(normalized)
    gemma_result = analyze_text(normalized)
    validated_result, contradiction = validate(gemma_result, normalized)
    return build_report(
        normalized,
        validated_result,
        rule_result,
        contradiction,
        ml_3class=ml_3,
        binary_spam_score=binary_spam,
    )


def _parse_pasted_email(
    raw_text: str,
    opt_subject: str | None,
    opt_sender: str | None,
) -> tuple[str, str | None, str | None, str]:
    lines = raw_text.splitlines()
    header_limit = min(3, len(lines))
    parsed_subject: str | None = None
    parsed_sender: str | None = None
    last_header_idx = -1

    for idx in range(header_limit):
        line = lines[idx]
        if re.match(r"^subject\s*:", line, flags=re.IGNORECASE):
            parsed_subject = line.split(":", 1)[1].strip()
            last_header_idx = idx
        elif re.match(r"^from\s*:", line, flags=re.IGNORECASE):
            parsed_sender = line.split(":", 1)[1].strip()
            last_header_idx = idx

    if last_header_idx >= 0:
        body = "\n".join(lines[last_header_idx + 1 :]).lstrip()
        subject = parsed_subject or opt_subject or "(pasted email)"
        sender_raw = parsed_sender or opt_sender or "unknown"
    else:
        body = raw_text
        subject = opt_subject or "(pasted email)"
        sender_raw = opt_sender or "unknown"

    disp, addr = parseaddr(sender_raw)
    if addr:
        sender_display = disp or None
        sender_address = addr
    else:
        sender_display = sender_raw
        sender_address = sender_raw if "@" in sender_raw else None

    return subject, sender_display, sender_address, body


@app.post("/analyze/text", response_model=Report)
def analyze_text_endpoint(payload: TextAnalyzeRequest) -> Report:
    return _run_text_pipeline(
        subject=payload.subject,
        sender_display=payload.sender_display,
        sender_address=payload.sender_address,
        reply_to=payload.reply_to,
        body=payload.body,
    )


@app.post("/analyze/paste", response_model=Report)
def analyze_paste_endpoint(payload: PasteAnalyzeRequest) -> Report:
    subject, sender_display, sender_address, body = _parse_pasted_email(
        payload.text, payload.subject, payload.sender
    )
    return _run_text_pipeline(
        subject=subject,
        sender_display=sender_display,
        sender_address=sender_address,
        reply_to=None,
        body=body,
    )


@app.post("/report")
def report_mail_endpoint(payload: ReportMailRequest) -> dict:
    content_hash = db.compute_content_hash(payload.subject, payload.sender, payload.body)
    db.save_reported_mail(
        content_hash=content_hash,
        subject=payload.subject,
        sender=payload.sender,
        body=payload.body,
        report_json=payload.report,
    )
    return {"status": "reported", "content_hash": content_hash}


@app.get("/lookup")
def lookup_reported_endpoint(hash: str = Query(..., alias="hash")) -> dict:
    hit = db.lookup_reported_mail(hash)
    if hit is None:
        return {"found": False}
    return {
        "found": True,
        "report": hit["report"],
        "reported_at": hit["reported_at"],
    }


@app.get("/reported")
def list_reported_endpoint(limit: int = 50) -> list[dict]:
    return db.list_reported(limit=limit)


@app.post("/analyze/community_kit")
def analyze_community_kit_endpoint(payload: CommunityKitRequest) -> dict:
    try:
        return generate_community_kit(payload.report, payload.language)
    except Exception:
        return gemma_client._fallback_community_kit(payload.report)


@app.post("/analyze/followup")
def analyze_followup_endpoint(payload: FollowupRequest) -> dict:
    try:
        return answer_followup(
            report=payload.report,
            question=payload.question,
            language=payload.language,
            image_base64=payload.image_base64,
        )
    except Exception:
        return gemma_client._fallback_followup()


@app.post("/sandbox/inspect")
def sandbox_inspect_endpoint(payload: SandboxInspectRequest) -> dict:
    try:
        return inspect_url(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to inspect URL: {exc}") from exc


@app.get("/demo/redirect")
def demo_redirect() -> RedirectResponse:
    return RedirectResponse("http://localhost:8000/demo/mock-phish-page", status_code=302)


@app.get("/demo/mock-phish-unreachable")
def demo_mock_phish_unreachable() -> dict:
    return build_unreachable_result("http://paypa1-secure.xyz/login", "paypa1-secure.xyz")


@app.get("/demo/mock-phish-page", response_class=HTMLResponse)
def demo_mock_phish_page() -> HTMLResponse:
    html_content = (
        "<!DOCTYPE html><html><head><title>PayPal Sign In</title></head><body>"
        "<script>alert('fake tracker')</script>"
        '<img src="http://example.com/tracker.png">'
        '<form action="http://paypa1-secure.com/steal">'
        '<input name="email">'
        '<input type="password" name="password">'
        "<button>Log In</button>"
        "</form>"
        "<p>Your account suspended within 24 hours. Enter your password to verify.</p>"
        "</body></html>"
    )
    return HTMLResponse(content=html_content)
