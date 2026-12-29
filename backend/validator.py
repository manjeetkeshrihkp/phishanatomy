from __future__ import annotations

from models import GemmaResult, NormalizedInput


def _normalize_ws(text: str) -> str:
    return " ".join(text.split()).lower()


def validate(gemma_result: GemmaResult, normalized: NormalizedInput) -> tuple[GemmaResult, bool]:
    """Validate Gemma quotes against visible text, clamp score, and detect verdict contradictions."""
    result = gemma_result.model_copy(deep=True)
    visible_norm = _normalize_ws(normalized.visible_text or "")

    for flag in result.red_flags:
        if normalized.source in ("email", "sms", "url"):
            quote_norm = _normalize_ws(flag.quote or "")
            flag.validated = bool(quote_norm) and (quote_norm in visible_norm)
        else:
            flag.validated = None

    result.threat_score = max(0.0, min(1.0, float(result.threat_score)))

    verdict = (result.overall_verdict or "").strip().lower()
    flag_count = len(result.red_flags)
    contradiction = (
        (verdict == "legitimate" and flag_count > 0)
        or (verdict == "phishing" and flag_count == 0)
    )

    return result, contradiction
