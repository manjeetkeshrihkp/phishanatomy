from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, RedirectResponse

import db
import gemma_client
from integrations.gmail_fetch import get_message_full, list_recent_messages
from integrations.gmail_oauth import get_auth_url, handle_callback, load_credentials
from ml.predictor import score_binary_spam, score_email_3class
from models import LinkItem, NormalizedInput, Report
import report_builder
import rule_engine
import validator

router = APIRouter()


@router.get("/auth/google")
def auth_google() -> RedirectResponse:
    auth_url, _ = get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/auth/google/callback")
def auth_google_callback(code: str | None = None, state: str | None = None) -> RedirectResponse:
    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing OAuth authorization code or state.")
    try:
        handle_callback(code, state)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"OAuth callback failed: {exc}") from exc
    return RedirectResponse(url="http://localhost:3000/?gmail=connected")


@router.get("/gmail/messages")
def gmail_messages(days: int | None = None, max_results: int = 25):
    creds = load_credentials()
    if creds is None:
        return JSONResponse(status_code=401, content={"error": "not_connected"})
    try:
        return list_recent_messages(creds, max_results=max_results, days=days)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch Gmail messages: {exc}") from exc


@router.post("/gmail/analyze/{msg_id}", response_model=Report)
def gmail_analyze(msg_id: str):
    creds = load_credentials()
    if creds is None:
        return JSONResponse(status_code=401, content={"error": "not_connected"})

    try:
        msg_data = get_message_full(creds, msg_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch Gmail message: {exc}") from exc

    body = msg_data.get("body") or ""
    subject = msg_data.get("subject")
    sender_display = msg_data.get("sender_display")
    sender_address = msg_data.get("sender_address")
    sender_for_hash = sender_address or sender_display or ""

    content_hash = db.compute_content_hash(subject, sender_for_hash, body)
    reported_hit = db.lookup_reported_mail(content_hash)
    if reported_hit is not None:
        stored = dict(reported_hit["report"])
        stored["cached"] = True
        stored["from_reported_db"] = True
        return Report.model_validate(stored)

    raw_links = msg_data.get("links") or []
    links = [l if isinstance(l, LinkItem) else LinkItem(**l) for l in raw_links]
    if not links and body:
        seen_urls: set[str] = set()
        for url in re.findall(r'https?://[^\s<>"]+', body, flags=re.IGNORECASE):
            cleaned = url.rstrip(".,;:!?")
            if cleaned not in seen_urls:
                links.append(LinkItem(display_text=cleaned, href=cleaned))
                seen_urls.add(cleaned)

    normalized = NormalizedInput(
        source="email",
        text_body=body,
        subject=subject,
        sender_display=sender_display,
        sender_address=sender_address,
        reply_to=msg_data.get("reply_to"),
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
    rule_result = rule_engine.run_rules(normalized)
    gemma_result = gemma_client.analyze_text(normalized)
    validated_result, contradiction = validator.validate(gemma_result, normalized)
    return report_builder.build_report(
        normalized,
        validated_result,
        rule_result,
        contradiction,
        ml_3class=ml_3,
        binary_spam_score=binary_spam,
    )
