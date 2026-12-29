# PhishAnatomy Architecture

PhishAnatomy combines **Gemma 4** contextual reasoning, **deterministic Python rules**, **local scikit-learn ML classifiers**, and a **Zero-Touch Safe Link Sandbox** into an auditable phishing report.

## High-Level Pipeline

```text
Input Surfaces:
  [Screenshot Upload] ──► POST /analyze/image ──────────────────────────────────┐
  [Paste / Text]      ──► POST /analyze/paste or /analyze/text ──┐              │
  [Gmail OAuth]       ──► GET  /emails/{id}/analyze ─────────────┼─► _run_text_pipeline()
  [Chrome Extension]  ──► POST /analyze/text ────────────────────┘              │
                                                                                ▼
Pipeline Stages:
  1. Reported DB Lookup (backend/db.py)
     └─ SHA-256 content_hash(subject|sender|body) -> instant cached hit if previously reported
  2. Link Extraction & Normalization (backend/main.py -> NormalizedInput)
  3. Local ML Signals (backend/ml/predictor.py)
     ├─ score_email_3class() -> ml_phishing_prob, ml_spam_prob, ml_legitimate_prob, ml_top_class
     └─ score_binary_spam()  -> binary_spam_score (auxiliary)
  4. Deterministic Rules (backend/rule_engine.py -> run_rules)
     └─ Typosquatting, shorteners, suspicious TLDs, IPv4 URLs, freemail impersonation,
        urgency, generic greetings, credential requests, threat phrases
  5. Gemma 4 Analysis (backend/gemma_client.py)
     ├─ Text: analyze_text()  -> gemma-4-26b-a4b-it (fallback: gemma-4-31b-it)
     └─ Image: analyze_image() -> gemma-4-26b-a4b-it
  6. Grounding Validator (backend/validator.py -> validate)
     ├─ Checks each Gemma red_flag.quote against normalized.visible_text (sets validated=True/False)
     └─ Clamps threat_score to [0, 1] and flags overall_verdict vs red_flags contradictions
  7. Report Builder & Score Fusion (backend/report_builder.py -> build_report)
     └─ Merges model + rule flags (source: "model" | "rule" | "both"), computes final_score & risk_badge
```

## Score Fusion & Risk Thresholds

Implemented in `backend/report_builder.py` (`build_report`):

- **When `ml_phishing_prob` is available (text/email inputs with `.joblib` present):**
  - If `model_score > 0`: `final_score = 0.45 * model_score + 0.30 * rule_score + 0.25 * ml_phishing_prob`
  - If `model_score == 0`: `final_score = 0.55 * rule_score + 0.45 * ml_phishing_prob`
  - Floor overrides: `>= 0.75` when `ml_phishing_prob >= 0.80` and `rule_score >= 0.30`; `>= 0.60` when `ml_phishing_prob >= 0.90` and `rule_score >= 0.15`.
- **When `ml_phishing_prob` is `None` (image uploads or missing `.joblib`):**
  - If `model_score == 0` and `rule_score > 0`: `final_score = rule_score`
  - Otherwise: `final_score = 0.60 * model_score + 0.40 * rule_score`
- **Risk Badges:**
  - `HIGH`: `final_score >= 0.75`
  - `MEDIUM`: `0.40 <= final_score < 0.75`
  - `LOW`: `final_score < 0.40`
- **Disagreement flag:** `abs(model_score - rule_score) > 0.4` (when `model_score > 0`).

## Backend Endpoints (`backend/main.py` & `backend/routers/gmail.py`)

| Endpoint | Purpose |
|---|---|
| `GET /health` | Returns backend, `GOOGLE_API_KEY`, and Gmail OAuth readiness |
| `GET /debug_gemma` | Runs a diagnostic sample through Gemma 4 and local ML models |
| `POST /analyze/image` | Analyzes an uploaded email screenshot via Gemma 4 Vision |
| `POST /analyze/text` | Runs full text pipeline (used by Chrome extension & structured clients) |
| `POST /analyze/paste` | Parses raw pasted headers/body and runs full text pipeline |
| `POST /analyze/community_kit` | Generates multilingual (`en`/`hi`/`gu`) ELI5 summary, alert, and 2-question quiz |
| `POST /analyze/followup` | Grounded follow-up Q&A on an existing report (and optional image) |
| `POST /sandbox/inspect` | Zero-Touch Safe Link Sandbox inspection |
| `POST /report`, `GET /lookup`, `GET /reported` | SQLite-backed community reported-mail store keyed by `content_hash` |
| `GET /auth/google/*`, `GET /emails*` | Read-only Gmail OAuth (`gmail.readonly`) and inbox analysis |
| `GET /demo/*` | Local mock phishing page, redirect, and unreachable-DNS demo endpoints |

## Zero-Touch Safe Link Sandbox (`backend/sandbox_inspector.py` + `frontend/components/AnalysisReport.tsx`)

1. **SSRF Protection (`validate_url_ssrf`):** Only `http`/`https` allowed; resolves DNS and blocks private, loopback, link-local, reserved, multicast, and unspecified IPs (except explicit `/demo/` localhost routes).
2. **Redirect & Content Inspection (`inspect_url`):** Follows up to 5 redirects (re-validating each hop), reads up to 100 KB HTML, detects `<input type="password">`, counts `<img>` trackers, and runs URL rules + 3-class ML.
3. **HTML Sanitization (`_sanitize_html`):** Strips `<script>`, `<noscript>`, `<iframe>`, `<object>`, `<embed>`, `<link>`, `<style>` with `url()`, `<img>` tags, and `on*` event handlers; rewrites `<form action>` to `"#"` and disables form controls; strips `src=` and neutralizes non-demo `href=`.
4. **Inert Rendering:** Frontend renders `sanitized_html` inside `<iframe sandbox="" srcDoc={result.sanitized_html}>`.
5. **Gemma 4 Summary (`_gemma_sandbox_verdict`):** Summarizes claimed brand impersonation and risk, with deterministic fallback if Gemma 4 is unavailable.

## Security & CORS

- `backend/main.py` restricts CORS to `http://localhost:3000` and regex `chrome-extension://.*` (no wildcard `*`).
- All secrets (`GOOGLE_API_KEY`, `credentials.json`, `token.json`) are loaded from environment variables or gitignored files.
