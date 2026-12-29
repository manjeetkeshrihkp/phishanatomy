from __future__ import annotations

import html
import ipaddress
import json
import re
import socket
from urllib.parse import urljoin, urlparse

import requests

import gemma_client
from ml.predictor import score_email_3class
from models import LinkItem, NormalizedInput
import rule_engine

SAFETY_NOTE = "Rendered in isolated inert sandbox. Scripts, forms, and external trackers stripped."
MAX_HTML_BYTES = 100 * 1024

PASSWORD_INPUT_RE = re.compile(r'<input\b[^>]*type\s*=\s*["\']?password\b', re.IGNORECASE)
TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
IMG_TAG_RE = re.compile(r"<img\b[^>]*>", re.IGNORECASE)


class DNSResolutionError(Exception):
    def __init__(self, hostname: str, detail: str = "") -> None:
        self.hostname = hostname
        super().__init__(f"Hostname could not be resolved: {hostname}" + (f" ({detail})" if detail else ""))


def _is_demo_localhost(parsed) -> bool:
    host = (parsed.hostname or "").lower()
    return host in ("localhost", "127.0.0.1", "::1") and parsed.path.startswith("/demo/")


def validate_url_ssrf(url: str) -> None:
    """Validate URL scheme and resolved IPs against SSRF targets."""
    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in ("http", "https"):
        raise ValueError(f"Unsupported URL scheme: {parsed.scheme or 'none'}. Only http and https are allowed.")
    if not parsed.hostname:
        raise ValueError("URL must include a hostname.")

    if _is_demo_localhost(parsed):
        return

    try:
        addr_info = socket.getaddrinfo(parsed.hostname, None)
    except Exception as exc:
        raise DNSResolutionError(parsed.hostname, str(exc)) from exc

    for entry in addr_info:
        ip_str = entry[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_reserved
            or ip_obj.is_multicast
            or ip_obj.is_unspecified
        ):
            raise ValueError(f"Blocked non-public IP address ({ip_str}) for host {parsed.hostname}.")


def _strip_visible_text(raw_html: str) -> str:
    cleaned = SCRIPT_STYLE_RE.sub(" ", raw_html)
    cleaned = TAG_RE.sub(" ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _sanitize_html(raw_html: str) -> str:
    sanitized = raw_html

    # Remove dangerous active/embedded blocks
    for tag in ("script", "noscript", "iframe", "object", "embed"):
        sanitized = re.sub(
            rf"<{tag}\b[^>]*>.*?</{tag}>",
            "",
            sanitized,
            flags=re.IGNORECASE | re.DOTALL,
        )
        sanitized = re.sub(rf"<{tag}\b[^>]*/>", "", sanitized, flags=re.IGNORECASE)

    # Remove <link> tags and <style> blocks containing url()
    sanitized = re.sub(r"<link\b[^>]*>", "", sanitized, flags=re.IGNORECASE)
    sanitized = re.sub(
        r"<style\b[^>]*>.*?url\s*\(.*?</style>",
        "",
        sanitized,
        flags=re.IGNORECASE | re.DOTALL,
    )

    # Replace <img> tags with inert placeholder
    sanitized = IMG_TAG_RE.sub(" [image stripped] ", sanitized)

    # Remove all inline on* event handler attributes
    sanitized = re.sub(
        r"""\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""",
        "",
        sanitized,
        flags=re.IGNORECASE,
    )

    # Neutralize form actions
    sanitized = re.sub(
        r"""(<form\b[^>]*\baction\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)""",
        r'\1"#"',
        sanitized,
        flags=re.IGNORECASE,
    )

    # Disable interactive form controls
    for ctrl in ("input", "button", "select", "textarea"):
        sanitized = re.sub(
            rf"<{ctrl}\b(?![^>]*\bdisabled\b)",
            f"<{ctrl} disabled",
            sanitized,
            flags=re.IGNORECASE,
        )

    # Strip src= and neutralize non-demo href= attributes
    sanitized = re.sub(
        r"""\s+src\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""",
        "",
        sanitized,
        flags=re.IGNORECASE,
    )
    sanitized = re.sub(
        r"""(\bhref\s*=\s*)(?:"(?!/demo/)[^"]*"|'(?!/demo/)[^']*')""",
        r'\1"#"',
        sanitized,
        flags=re.IGNORECASE,
    )

    return sanitized.strip()


def _fallback_sandbox_verdict(
    has_password_form: bool,
    rule_flags: list[dict],
    ml_top_class: str | None,
    ml_phishing_prob: float | None,
    title: str,
) -> dict:
    rule_score = sum(float(f.get("weight", 0.0)) for f in rule_flags)
    if has_password_form and (rule_score >= 0.2 or (ml_phishing_prob or 0.0) >= 0.6):
        risk = "high"
    elif has_password_form or rule_score >= 0.2 or ml_top_class == "phishing":
        risk = "medium"
    else:
        risk = "low"

    brand = "Unknown"
    for known in ("PayPal", "Microsoft", "Google", "Amazon", "Apple", "SBI", "HDFC", "ICICI"):
        if known.lower() in title.lower():
            brand = known
            break

    summary = (
        f"Page titled '{title or 'Untitled'}' "
        + ("contains a credential/password form and " if has_password_form else "")
        + f"triggered {len(rule_flags)} URL/content rule(s) (risk: {risk})."
    )
    return {"claimed_brand": brand, "risk": risk, "summary": summary}


def _gemma_sandbox_verdict(
    redirect_chain: list[dict],
    title: str,
    text_snippet: str,
    has_password_form: bool,
    fallback: dict,
) -> dict:
    client = gemma_client._get_client()
    if client is None:
        return fallback

    prompt = (
        "Given this redirect chain, page title, visible text snippet, and password-form flag, "
        "summarize in 2 short sentences what this page appears to impersonate and the primary risk. "
        'Return JSON: {"claimed_brand": "...", "risk": "high|medium|low", "summary": "..."}\n\n'
        f"Redirect chain: {json.dumps(redirect_chain)}\n"
        f"Title: {title}\n"
        f"Has password form: {has_password_form}\n"
        f"Visible text: {text_snippet[:500]}"
    )

    from google.genai import types

    for model_name in gemma_client.MODELS_TO_TRY:
        try:
            config = types.GenerateContentConfig(
                temperature=0.2,
                max_output_tokens=350,
                thinking_config=types.ThinkingConfig(
                    thinking_level=types.ThinkingLevel.MINIMAL,
                ),
            )
            raw_text = gemma_client._generate_with_timeout(client, model_name, [prompt], config)
            json_str = gemma_client.extract_first_json(raw_text)
            if not json_str:
                continue
            data = json.loads(json_str)
            if not isinstance(data, dict):
                continue
            risk = str(data.get("risk") or fallback["risk"]).strip().lower()
            if risk not in ("high", "medium", "low"):
                risk = fallback["risk"]
            return {
                "claimed_brand": str(data.get("claimed_brand") or fallback["claimed_brand"]).strip(),
                "risk": risk,
                "summary": str(data.get("summary") or fallback["summary"]).strip(),
            }
        except Exception as exc:
            print(f"[sandbox_inspector] {model_name} summary failed: {exc}")
            continue

    return fallback


def build_unreachable_result(url: str, hostname: str) -> dict:
    """Build an HTTP-200 finding dict when DNS resolution fails."""
    link = LinkItem(display_text=url, href=url)
    rule_result = rule_engine.run_rules(
        NormalizedInput(source="url", links=[link], visible_text="")
    )
    rule_flags = [f.model_dump() for f in rule_result.flags]
    total = sum(f["weight"] if isinstance(f, dict) else f.weight for f in rule_flags)
    if total >= 0.5:
        risk = "high"
    elif total >= 0.25:
        risk = "medium"
    else:
        risk = "low"

    if risk == "low" and any(
        (f["rule"] if isinstance(f, dict) else f.rule) in ("typosquat_brand", "credential_request")
        for f in rule_flags
    ):
        risk = "medium"

    return {
        "input_url": url,
        "final_url": None,
        "reachable": False,
        "dns_failed": True,
        "error": f"Hostname could not be resolved: {hostname}",
        "redirect_chain": [],
        "title": None,
        "text_snippet": None,
        "has_password_form": False,
        "external_trackers_count": 0,
        "sanitized_html": "<!DOCTYPE html><html><body><p>Host could not be resolved. Preview unavailable.</p></body></html>",
        "rule_flags": rule_flags,
        "ml_top_class": None,
        "ml_phishing_prob": None,
        "sandbox_verdict": {
            "claimed_brand": None,
            "risk": risk,
            "summary": (
                "The hostname could not be resolved in DNS. This is itself suspicious: "
                "real phishing domains often use throwaway domains that get taken down quickly. "
                "Do not visit the link."
            ),
        },
        "safety_note": "Hostname did not resolve. No network request was made. Rule-based analysis of the URL string was still performed.",
    }


def inspect_url(url: str) -> dict:
    try:
        validate_url_ssrf(url)
    except DNSResolutionError as exc:
        return build_unreachable_result(url, exc.hostname)

    session = requests.Session()
    session.max_redirects = 5
    headers = {"User-Agent": "PhishAnatomy-SafeSandbox/1.0"}

    def _check_redirect(resp: requests.Response, *args, **kwargs) -> None:
        if resp.is_redirect and "Location" in resp.headers:
            next_url = urljoin(resp.url, resp.headers["Location"])
            validate_url_ssrf(next_url)

    try:
        resp = session.get(
            url,
            headers=headers,
            timeout=4,
            allow_redirects=True,
            stream=True,
            hooks={"response": _check_redirect},
        )
    except DNSResolutionError as exc:
        return build_unreachable_result(url, exc.hostname)

    redirect_chain: list[dict] = []
    for hop in resp.history:
        loc = hop.headers.get("Location") or ""
        next_url = urljoin(hop.url, loc) if loc else ""
        redirect_chain.append({
            "status": hop.status_code,
            "from": hop.url,
            "to": next_url,
        })

    final_url = resp.url
    raw_bytes = resp.raw.read(MAX_HTML_BYTES, decode_content=True) if resp.raw else resp.content[:MAX_HTML_BYTES]
    if not raw_bytes and resp.content:
        raw_bytes = resp.content[:MAX_HTML_BYTES]
    raw_html = raw_bytes.decode(resp.encoding or "utf-8", errors="replace")

    has_password_form = bool(PASSWORD_INPUT_RE.search(raw_html))
    title_match = TITLE_RE.search(raw_html)
    title = html.unescape(re.sub(r"\s+", " ", title_match.group(1)).strip()) if title_match else ""
    text_snippet = _strip_visible_text(raw_html)[:800]
    external_trackers_count = len(IMG_TAG_RE.findall(raw_html))
    sanitized_html = _sanitize_html(raw_html)

    # Run URL rules on final_url + redirect chain URLs
    urls_to_check: list[str] = [final_url]
    for hop in redirect_chain:
        if hop.get("from") and hop["from"] not in urls_to_check:
            urls_to_check.append(hop["from"])
        if hop.get("to") and hop["to"] not in urls_to_check:
            urls_to_check.append(hop["to"])

    link_items = [LinkItem(display_text=u, href=u) for u in urls_to_check]
    rule_result = rule_engine.run_rules(
        NormalizedInput(source="url", links=link_items, visible_text=text_snippet)
    )
    rule_flags = [f.model_dump() for f in rule_result.flags]

    ml_top_class: str | None = None
    ml_phishing_prob: float | None = None
    try:
        ml_3 = score_email_3class(f"{title} {text_snippet}".strip())
        if ml_3 is not None:
            ml_top_class = ml_3.get("top_class")
            ml_phishing_prob = ml_3.get("phishing")
    except Exception:
        pass

    fallback_verdict = _fallback_sandbox_verdict(
        has_password_form=has_password_form,
        rule_flags=rule_flags,
        ml_top_class=ml_top_class,
        ml_phishing_prob=ml_phishing_prob,
        title=title,
    )
    sandbox_verdict = _gemma_sandbox_verdict(
        redirect_chain=redirect_chain,
        title=title,
        text_snippet=text_snippet,
        has_password_form=has_password_form,
        fallback=fallback_verdict,
    )

    return {
        "input_url": url,
        "final_url": final_url,
        "reachable": True,
        "dns_failed": False,
        "redirect_chain": redirect_chain,
        "title": title,
        "text_snippet": text_snippet,
        "has_password_form": has_password_form,
        "external_trackers_count": external_trackers_count,
        "sanitized_html": sanitized_html,
        "rule_flags": rule_flags,
        "ml_top_class": ml_top_class,
        "ml_phishing_prob": ml_phishing_prob,
        "sandbox_verdict": sandbox_verdict,
        "safety_note": SAFETY_NOTE,
    }
