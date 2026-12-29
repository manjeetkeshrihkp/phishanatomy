from __future__ import annotations

import base64
from email.utils import parseaddr, parsedate_to_datetime
import html
import re

from googleapiclient.discovery import build

from models import LinkItem

ANCHOR_RE = re.compile(
    r'<a\s+[^>]*href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>',
    re.IGNORECASE | re.DOTALL,
)
URL_RE = re.compile(r'https?://[^\s<>"]+', re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_STYLE_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)


def _header_value(headers: list[dict], name: str) -> str:
    target = name.lower()
    for h in headers:
        if (h.get("name") or "").lower() == target:
            return str(h.get("value") or "")
    return ""


def _decode_b64url(data: str | None) -> str:
    if not data:
        return ""
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8", errors="replace")


def _extract_bodies(payload: dict) -> tuple[str, str]:
    plain_parts: list[str] = []
    html_parts: list[str] = []

    def walk(part: dict) -> None:
        mime = (part.get("mimeType") or "").lower()
        body_data = (part.get("body") or {}).get("data")
        if mime == "text/plain" and body_data:
            plain_parts.append(_decode_b64url(body_data))
        elif mime == "text/html" and body_data:
            html_parts.append(_decode_b64url(body_data))
        for sub in part.get("parts") or []:
            walk(sub)

    walk(payload)
    return "\n".join(plain_parts).strip(), "\n".join(html_parts).strip()


def _strip_html(raw_html: str) -> str:
    cleaned = SCRIPT_STYLE_RE.sub(" ", raw_html)
    cleaned = TAG_RE.sub(" ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"[ \t\r\f\v]+", " ", cleaned).strip()


def _extract_links(plain_body: str, html_body: str) -> list[LinkItem]:
    links: list[LinkItem] = []
    seen: set[str] = set()

    for href, display in ANCHOR_RE.findall(html_body):
        href_clean = href.strip()
        disp_clean = html.unescape(TAG_RE.sub("", display)).strip() or href_clean
        links.append(LinkItem(display_text=disp_clean, href=href_clean))
        seen.add(href_clean)

    for url in URL_RE.findall(plain_body):
        cleaned = url.rstrip(".,;:!?")
        if cleaned not in seen:
            links.append(LinkItem(display_text=cleaned, href=cleaned))
            seen.add(cleaned)

    return links


def list_recent_messages(
    creds,
    max_results: int = 25,
    days: int | None = None,
) -> list[dict]:
    service = build("gmail", "v1", credentials=creds)
    list_kwargs: dict = {"userId": "me", "maxResults": max_results}
    if days is not None:
        list_kwargs["q"] = f"newer_than:{int(days)}d"
    resp = service.users().messages().list(**list_kwargs).execute()
    refs = resp.get("messages") or []

    results: list[dict] = []
    for ref in refs:
        msg = (
            service.users()
            .messages()
            .get(
                userId="me",
                id=ref["id"],
                format="metadata",
                metadataHeaders=["Subject", "From", "Date", "To"],
            )
            .execute()
        )
        headers = (msg.get("payload") or {}).get("headers") or []
        date_header = _header_value(headers, "Date")
        date_iso: str | None = None
        date_epoch: int | None = None
        if date_header:
            try:
                dt = parsedate_to_datetime(date_header)
                if dt is not None:
                    date_iso = dt.isoformat()
                    date_epoch = int(dt.timestamp())
            except Exception:
                date_iso = None
                date_epoch = None

        results.append({
            "id": msg["id"],
            "subject": _header_value(headers, "Subject") or "(No subject)",
            "sender": _header_value(headers, "From"),
            "snippet": msg.get("snippet") or "",
            "date": date_iso,
            "date_epoch": date_epoch,
        })
    return results


def get_message_full(creds, msg_id: str) -> dict:
    service = build("gmail", "v1", credentials=creds)
    msg = service.users().messages().get(userId="me", id=msg_id, format="full").execute()
    payload = msg.get("payload") or {}
    headers = payload.get("headers") or []

    subject = _header_value(headers, "Subject")
    from_raw = _header_value(headers, "From")
    reply_to_raw = _header_value(headers, "Reply-To")

    sender_display, sender_address = parseaddr(from_raw)
    _, reply_to_addr = parseaddr(reply_to_raw)

    plain_body, html_body = _extract_bodies(payload)
    body = plain_body if plain_body else _strip_html(html_body)
    links = _extract_links(body, html_body)

    return {
        "subject": subject or None,
        "sender_display": sender_display or None,
        "sender_address": sender_address or None,
        "reply_to": reply_to_addr or None,
        "body": body,
        "links": links,
    }
