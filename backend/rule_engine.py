from __future__ import annotations

import re
from urllib.parse import urlparse

from models import LinkItem, NormalizedInput, RuleFlag, RuleResult

BRAND_DOMAINS: dict[str, set[str]] = {
    "paypal": {"paypal.com"},
    "microsoft": {"microsoft.com", "live.com", "outlook.com", "office.com", "microsoftonline.com"},
    "google": {"google.com", "gmail.com"},
    "amazon": {"amazon.com", "amazon.in", "amazon.co.uk"},
    "apple": {"apple.com", "icloud.com"},
    "sbi": {"sbi.co.in", "onlinesbi.sbi", "onlinesbi.com"},
    "hdfc": {"hdfcbank.com", "hdfc.com"},
    "icici": {"icicibank.com", "icici.com"},
}

BRANDS = list(BRAND_DOMAINS.keys())
SHORTENERS = {"bit.ly", "t.co", "tinyurl.com", "rb.gy", "is.gd", "goo.gl"}
SUSPICIOUS_TLDS = {".zip", ".top", ".xyz", ".click", ".tk", ".ml"}
FREEMAIL_DOMAINS = {"gmail.com", "yahoo.com", "outlook.com"}

COMPANY_KEYWORDS = {
    "bank", "support", "security", "service", "services", "team", "official",
    "helpdesk", "admin", "billing", "verify", "verification", "department",
    "customer care", "account", "alert", "notice", "inc", "corp", "ltd", "llc",
}

URGENCY_PHRASES = [
    "urgent",
    "immediately",
    "within 24 hours",
    "act now",
    "account suspended",
    "expire",
]
GENERIC_GREETINGS = [
    "Dear customer",
    "Dear user",
    "Dear account holder",
]
CREDENTIAL_REQUESTS = [
    "enter your password",
    "confirm your PIN",
    "update your KYC",
    "verify your password",
]
THREAT_PHRASES = [
    "account will be closed",
    "permanent suspension",
    "legal action",
]

IPV4_RE = re.compile(r"^(?:\d{1,3}\.){3}\d{1,3}$")
URL_RE = re.compile(r'https?://[^\s<>"]+', re.IGNORECASE)


def levenshtein(a: str, b: str) -> int:
    """Compute Levenshtein edit distance between two strings."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)

    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(
                prev[j] + 1,      # deletion
                curr[j - 1] + 1,  # insertion
                prev[j - 1] + cost,  # substitution
            ))
        prev = curr
    return prev[-1]


def _severity(weight: float) -> str:
    if weight >= 0.25:
        return "high"
    if weight >= 0.15:
        return "medium"
    return "low"


def _extract_email_domain(address: str | None) -> str:
    if not address or "@" not in address:
        return ""
    addr = address.strip().strip("<>").lower()
    return addr.rsplit("@", 1)[-1].strip()


def _domain_matches_brand(host: str, brand: str) -> bool:
    host = host.lower().strip(".")
    allowed = BRAND_DOMAINS.get(brand, set())
    return any(host == d or host.endswith("." + d) for d in allowed)


def _find_exact_substring(text: str, phrase: str) -> str | None:
    match = re.search(re.escape(phrase), text, flags=re.IGNORECASE)
    return match.group(0) if match else None


def _evidence_for_url(href: str, visible_text: str) -> str:
    if href in visible_text:
        return href
    return href


def run_rules(normalized: NormalizedInput) -> RuleResult:
    flags: list[RuleFlag] = []
    visible_text = normalized.visible_text or ""

    links = list(normalized.links or [])
    if not links and visible_text:
        seen_urls: set[str] = set()
        for url in URL_RE.findall(visible_text):
            cleaned = url.rstrip(".,;:!?")
            if cleaned not in seen_urls:
                links.append(LinkItem(display_text=cleaned, href=cleaned))
                seen_urls.add(cleaned)

    # 1. URL rules
    for link in links:
        href = link.href.strip()
        if not href:
            continue
        parsed = urlparse(href if "://" in href else f"http://{href}")
        raw_parsed = urlparse(href)
        host = (parsed.hostname or "").lower()
        evidence = _evidence_for_url(href, visible_text)

        if raw_parsed.scheme.lower() == "http":
            flags.append(RuleFlag(
                rule="no_https",
                severity=_severity(0.05),
                evidence=evidence,
                weight=0.05,
            ))

        if host:
            if IPV4_RE.match(host):
                flags.append(RuleFlag(
                    rule="ip_host",
                    severity=_severity(0.20),
                    evidence=evidence,
                    weight=0.20,
                ))

            if host in SHORTENERS:
                flags.append(RuleFlag(
                    rule="shortener",
                    severity=_severity(0.15),
                    evidence=evidence,
                    weight=0.15,
                ))

            if host.startswith("xn--") or any(lbl.startswith("xn--") for lbl in host.split(".")):
                flags.append(RuleFlag(
                    rule="punycode",
                    severity=_severity(0.25),
                    evidence=evidence,
                    weight=0.25,
                ))

            if any(host.endswith(tld) for tld in SUSPICIOUS_TLDS):
                flags.append(RuleFlag(
                    rule="suspicious_tld",
                    severity=_severity(0.10),
                    evidence=evidence,
                    weight=0.10,
                ))

            # typosquat_brand: compare first label (and its leading hyphen token) against known brands
            first_label = host.split(".")[0]
            first_token = first_label.split("-")[0]
            candidates = []
            if len(first_label) >= 3:
                candidates.append(first_label)
            if len(first_token) >= 3 and first_token not in candidates:
                candidates.append(first_token)

            typosquat_hit = False
            for cand in candidates:
                for brand in BRANDS:
                    dist = levenshtein(cand, brand)
                    if 1 <= dist <= 2:
                        flags.append(RuleFlag(
                            rule="typosquat_brand",
                            severity=_severity(0.25),
                            evidence=evidence,
                            weight=0.25,
                        ))
                        typosquat_hit = True
                        break
                if typosquat_hit:
                    break

            # text_href_mismatch
            disp_lower = (link.display_text or "").lower()
            for brand in BRANDS:
                if brand in disp_lower and not _domain_matches_brand(host, brand):
                    flags.append(RuleFlag(
                        rule="text_href_mismatch",
                        severity=_severity(0.20),
                        evidence=evidence,
                        weight=0.20,
                    ))
                    break

    # 2. Sender rules
    sender_domain = _extract_email_domain(normalized.sender_address)
    reply_to_domain = _extract_email_domain(normalized.reply_to)
    sender_display = (normalized.sender_display or "").strip()
    sender_display_lower = sender_display.lower()

    if sender_display and sender_domain:
        for brand in BRANDS:
            if brand in sender_display_lower and not _domain_matches_brand(sender_domain, brand):
                flags.append(RuleFlag(
                    rule="display_brand_domain_mismatch",
                    severity=_severity(0.30),
                    evidence=f"{sender_display} <{normalized.sender_address}>",
                    weight=0.30,
                ))
                break

    if sender_domain and reply_to_domain and reply_to_domain != sender_domain:
        flags.append(RuleFlag(
            rule="reply_to_mismatch",
            severity=_severity(0.15),
            evidence=f"reply-to:{normalized.reply_to} vs from:{normalized.sender_address}",
            weight=0.15,
        ))

    if sender_domain in FREEMAIL_DOMAINS and sender_display:
        claims_company = (
            any(brand in sender_display_lower for brand in BRANDS)
            or any(kw in sender_display_lower for kw in COMPANY_KEYWORDS)
        )
        if claims_company:
            flags.append(RuleFlag(
                rule="freemail_impersonation",
                severity=_severity(0.20),
                evidence=f"{sender_display} <{normalized.sender_address}>",
                weight=0.20,
            ))

    # 3. Text rules (on visible_text)
    if visible_text:
        urgency_hits = 0
        for phrase in URGENCY_PHRASES:
            if urgency_hits >= 3:
                break
            found = _find_exact_substring(visible_text, phrase)
            if found:
                flags.append(RuleFlag(
                    rule="urgency_phrase",
                    severity=_severity(0.10),
                    evidence=found,
                    weight=0.10,
                ))
                urgency_hits += 1

        for phrase in GENERIC_GREETINGS:
            found = _find_exact_substring(visible_text, phrase)
            if found:
                flags.append(RuleFlag(
                    rule="generic_greeting",
                    severity=_severity(0.05),
                    evidence=found,
                    weight=0.05,
                ))
                break

        for phrase in CREDENTIAL_REQUESTS:
            found = _find_exact_substring(visible_text, phrase)
            if found:
                flags.append(RuleFlag(
                    rule="credential_request",
                    severity=_severity(0.20),
                    evidence=found,
                    weight=0.20,
                ))
                break

        for phrase in THREAT_PHRASES:
            found = _find_exact_substring(visible_text, phrase)
            if found:
                flags.append(RuleFlag(
                    rule="threat_language",
                    severity=_severity(0.10),
                    evidence=found,
                    weight=0.10,
                ))
                break

    total_score = min(1.0, sum(f.weight for f in flags))
    return RuleResult(rule_score=round(total_score, 4), flags=flags)
