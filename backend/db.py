from __future__ import annotations

from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
import uuid

DB_PATH = Path(__file__).resolve().parent / "phishanatomy.db"


def _normalize_part(value: str | None) -> str:
    return " ".join((value or "").split()).lower()


def compute_content_hash(subject: str | None, sender: str | None, body: str | None) -> str:
    """Compute SHA-256 over whitespace-normalized, lowercased subject|sender|body."""
    combined = f"{_normalize_part(subject)}|{_normalize_part(sender)}|{_normalize_part(body)}"
    return hashlib.sha256(combined.encode("utf-8")).hexdigest()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with closing(_connect()) as conn:
        with conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS reported_mails (
                    id TEXT PRIMARY KEY,
                    content_hash TEXT UNIQUE,
                    subject TEXT,
                    sender TEXT,
                    body_preview TEXT,
                    report_json TEXT,
                    reported_at TEXT
                )
                """
            )


def save_reported_mail(
    content_hash: str,
    subject: str,
    sender: str,
    body: str,
    report_json: dict | str,
) -> None:
    reported_at = datetime.now(timezone.utc).isoformat()
    body_preview = (body or "")[:300]
    serialized = report_json if isinstance(report_json, str) else json.dumps(report_json)

    with closing(_connect()) as conn:
        with conn:
            existing = conn.execute(
                "SELECT id FROM reported_mails WHERE content_hash = ?",
                (content_hash,),
            ).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE reported_mails
                    SET subject = ?, sender = ?, body_preview = ?, report_json = ?, reported_at = ?
                    WHERE content_hash = ?
                    """,
                    (subject, sender, body_preview, serialized, reported_at, content_hash),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO reported_mails
                        (id, content_hash, subject, sender, body_preview, report_json, reported_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (str(uuid.uuid4()), content_hash, subject, sender, body_preview, serialized, reported_at),
                )


def lookup_reported_mail(content_hash: str) -> dict | None:
    with closing(_connect()) as conn:
        row = conn.execute(
            """
            SELECT content_hash, subject, sender, body_preview, report_json, reported_at
            FROM reported_mails
            WHERE content_hash = ?
            """,
            (content_hash,),
        ).fetchone()
    if row is None:
        return None
    return {
        "content_hash": row["content_hash"],
        "subject": row["subject"],
        "sender": row["sender"],
        "body_preview": row["body_preview"],
        "report": json.loads(row["report_json"]),
        "reported_at": row["reported_at"],
    }


def list_reported(limit: int = 50) -> list[dict]:
    with closing(_connect()) as conn:
        rows = conn.execute(
            """
            SELECT content_hash, subject, sender, body_preview, reported_at
            FROM reported_mails
            ORDER BY reported_at DESC
            LIMIT ?
            """,
            (int(limit),),
        ).fetchall()
    return [
        {
            "content_hash": row["content_hash"],
            "subject": row["subject"],
            "sender": row["sender"],
            "body_preview": row["body_preview"],
            "reported_at": row["reported_at"],
        }
        for row in rows
    ]
