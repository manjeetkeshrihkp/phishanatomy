from __future__ import annotations

import uuid

from models import GemmaResult, ModelFlag, NormalizedInput, Report, RuleResult

DISCLAIMER = (
    "This is a demonstration tool for phishing education. "
    "It does not replace enterprise email security and is not a legal, financial, or security guarantee."
)


def _longest_common_substring_len(a: str, b: str) -> int:
    if not a or not b:
        return 0
    m, n = len(a), len(b)
    prev = [0] * (n + 1)
    best = 0
    for i in range(1, m + 1):
        curr = [0] * (n + 1)
        ca = a[i - 1]
        for j in range(1, n + 1):
            if ca == b[j - 1]:
                curr[j] = prev[j - 1] + 1
                if curr[j] > best:
                    best = curr[j]
        prev = curr
    return best


def _quotes_overlap(q1: str, q2: str) -> bool:
    if not q1 or not q2:
        return False
    a = q1.lower()
    b = q2.lower()
    if a in b or b in a:
        return True
    return _longest_common_substring_len(a, b) >= 10


def _merge_flags(model_flags: list[ModelFlag], rule_result: RuleResult) -> list[ModelFlag]:
    original_model_flags: list[ModelFlag] = [f.model_copy() for f in model_flags]
    extra_rule_flags: list[ModelFlag] = []

    for rf in rule_result.flags:
        rule_as_model = ModelFlag(
            type=rf.rule,
            quote=rf.evidence,
            confidence=rf.weight,
            source="rule",
            validated=True,
        )
        matched = False
        for mf in original_model_flags:
            if _quotes_overlap(mf.quote, rule_as_model.quote):
                mf.source = "both"
                matched = True
        if not matched:
            extra_rule_flags.append(rule_as_model)

    return original_model_flags + extra_rule_flags


def _build_markdown(
    badge: str,
    final_score: float,
    model_score: float,
    rule_score: float,
    disagreement: bool,
    contradiction: bool,
    anatomy: dict,
    red_flags: list[ModelFlag],
    safety_steps: list[str],
) -> str:
    lines: list[str] = []

    lines.append("## Risk Badge")
    lines.append(f"**{badge}** (Final Score: {final_score:.2f})")
    lines.append("")

    lines.append("## Score Fusion")
    lines.append(f"- **Final Score:** {final_score:.2f}")
    lines.append(f"- **Model Score:** {model_score:.2f}")
    lines.append(f"- **Rule Score:** {rule_score:.2f}")
    lines.append(f"- **Disagreement:** {'Yes' if disagreement else 'No'}")
    lines.append(f"- **Contradiction:** {'Yes' if contradiction else 'No'}")
    lines.append("")

    lines.append("## Anatomy")
    if anatomy:
        for key, val in anatomy.items():
            label = key.replace("_", " ").title()
            lines.append(f"- **{label}:** {val}")
    else:
        lines.append("- No anatomy breakdown available.")
    lines.append("")

    lines.append("## Red Flags")
    if red_flags:
        for flag in red_flags:
            lines.append(
                f"- **{flag.type}** (`{flag.source}`, confidence: {flag.confidence:.2f}, "
                f"validated: {flag.validated}): \"{flag.quote}\""
            )
    else:
        lines.append("- No red flags detected.")
    lines.append("")

    lines.append("## Safety Steps")
    if safety_steps:
        for idx, step in enumerate(safety_steps, start=1):
            lines.append(f"{idx}. {step}")
    else:
        lines.append("1. Verify the sender through an official, independent channel before clicking links or sharing information.")
    lines.append("")

    lines.append("## Disclaimer")
    lines.append(DISCLAIMER)

    return "\n".join(lines)


def build_report(
    normalized: NormalizedInput,
    gemma_result: GemmaResult,
    rule_result: RuleResult,
    contradiction: bool,
    ml_3class: dict | None = None,
    binary_spam_score: float | None = None,
) -> Report:
    model_score = float(gemma_result.threat_score)
    rule_score = float(rule_result.rule_score)
    raw_ml_phish = ml_3class.get("phishing") if ml_3class is not None else None
    ml_phishing_prob = float(raw_ml_phish) if raw_ml_phish is not None else None

    if ml_phishing_prob is not None:
        if model_score > 0:
            final_score = 0.45 * model_score + 0.30 * rule_score + 0.25 * ml_phishing_prob
        else:
            final_score = 0.55 * rule_score + 0.45 * ml_phishing_prob

        if ml_phishing_prob >= 0.80 and rule_score >= 0.30:
            final_score = max(final_score, 0.75)
        if ml_phishing_prob >= 0.90 and rule_score >= 0.15:
            final_score = max(final_score, 0.60)
    else:
        if model_score == 0 and rule_score > 0:
            final_score = rule_score
        else:
            final_score = 0.6 * model_score + 0.4 * rule_score

    final_score = round(max(0.0, min(1.0, final_score)), 4)
    disagreement = False if model_score == 0 else abs(model_score - rule_score) > 0.4

    badge = "HIGH" if final_score >= 0.75 else "MEDIUM" if final_score >= 0.40 else "LOW"

    merged_flags = _merge_flags(gemma_result.red_flags, rule_result)
    safety_steps = (
        list(gemma_result.safety_steps)
        if gemma_result.safety_steps
        else [
            "Do not click links or download attachments from this email.",
            "Verify the sender through an official channel.",
            "Report the email as phishing.",
        ]
    )

    if normalized.source == "image" and not normalized.visible_text:
        input_preview = "Image uploaded"
    else:
        text = normalized.visible_text or normalized.text_body or ""
        input_preview = text[:500] if text else "Image uploaded"

    markdown = _build_markdown(
        badge=badge,
        final_score=final_score,
        model_score=model_score,
        rule_score=rule_score,
        disagreement=disagreement,
        contradiction=contradiction,
        anatomy=gemma_result.anatomy,
        red_flags=merged_flags,
        safety_steps=safety_steps,
    )

    report = Report(
        id=str(uuid.uuid4()),
        input_type=normalized.source,
        risk_badge=badge,
        final_score=final_score,
        model_score=model_score,
        rule_score=rule_score,
        disagreement=disagreement,
        contradiction=contradiction,
        anatomy=gemma_result.anatomy,
        red_flags=merged_flags,
        safety_steps=safety_steps,
        disclaimer=DISCLAIMER,
        markdown=markdown,
        input_preview=input_preview,
        cached=gemma_result.cached,
        links=(
            [{"display_text": l.display_text, "href": l.href} for l in normalized.links]
            if normalized.source != "image"
            else None
        ),
    )
    if ml_3class is not None:
        report.ml_phishing_prob = ml_3class.get("phishing")
        report.ml_spam_prob = ml_3class.get("spam")
        report.ml_legitimate_prob = ml_3class.get("legitimate")
        report.ml_top_class = ml_3class.get("top_class")
    if binary_spam_score is not None:
        report.binary_spam_score = binary_spam_score
    return report
