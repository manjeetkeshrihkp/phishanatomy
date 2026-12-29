# PhishAnatomy

**Phishing dissection, grounded in evidence.**

Gemma 4 reads it. Deterministic rules verify it. Every flag cites its source.

> **Model Compliance:** Gemma 4 only via Google Gemini API (`gemma-4-26b-a4b-it`, fallback `gemma-4-31b-it`). No Gemini Flash, Pro, Live, or other non-Gemma models are used.

## Three input surfaces
- **Screenshot upload** (`POST /analyze/image`) → Gemma 4 vision (`gemma-4-26b-a4b-it`) + quote/verdict validation → `HIGH` / `MEDIUM` / `LOW`
- **Connect Gmail** (read-only OAuth via `GET /auth/google/url` & `GET /emails`) → analyze any inbox email
- **Chrome extension** (`extension/`) → scan the open Gmail message directly via `POST /analyze/text`

## Four independent signals
1. **Deterministic rules** (`backend/rule_engine.py`): typosquatting (`levenshtein`), URL shorteners, suspicious TLDs, IPv4 URLs, freemail brand impersonation, urgency, generic greetings, credential requests, and threat phrases
2. **Gemma 4** (`backend/gemma_client.py`): `gemma-4-26b-a4b-it` (with `gemma-4-31b-it` text fallback) for contextual anatomy, exact quote extraction, safety steps, multilingual community awareness kits, and follow-up Q&A
3. **3-class ML classifier** (`backend/ml/predictor.py`): `legitimate` / `spam` / `phishing` probabilities (`ml_phishing_prob`, `ml_spam_prob`, `ml_legitimate_prob`, `ml_top_class`) trained on 82,482 Kaggle emails
4. **Binary spam classifier** (`backend/ml/predictor.py`): LinearSVC sigmoid-normalized score (`binary_spam_score`) reported as an auxiliary signal

## Score fusion
- **Text / Email / Paste / Gmail** (when 3-class ML is available):
  - `final_score = 0.45 * model_score + 0.30 * rule_score + 0.25 * ml_phishing_prob`
  - If `model_score == 0` (e.g., Gemma unavailable): `0.55 * rule_score + 0.45 * ml_phishing_prob`
  - High-confidence floor: `>= 0.75` if `ml_phishing_prob >= 0.80` and `rule_score >= 0.30`; `>= 0.60` if `ml_phishing_prob >= 0.90` and `rule_score >= 0.15`
- **Image screenshots or when ML `.joblib` artifacts are absent**:
  - `final_score = 0.60 * model_score + 0.40 * rule_score` (or `rule_score` if `model_score == 0` and `rule_score > 0`)
- `binary_spam_score` is displayed separately and is **not** fused into `final_score`.

## Zero-Touch Safe Link Sandbox
- `POST /sandbox/inspect` (`backend/sandbox_inspector.py`) validates URLs against SSRF (blocks private/loopback/link-local IPs), traces up to 5 HTTP redirects, and detects `<input type="password">` forms.
- Strips `<script>`, `<noscript>`, `<iframe>`, `<object>`, `<embed>`, `<link>`, `<style>` with `url()`, `<img>` trackers, inline `on*` handlers, neutralizes `<form action>`, disables inputs/buttons, and neutralizes external `src`/`href` attributes.
- Renders sanitized HTML inside `<iframe sandbox="">` in the frontend (`frontend/components/AnalysisReport.tsx`).
- Unreachable DNS hosts return an HTTP 200 suspicious finding (`dns_failed: true`) without failing the UI.
- Gemma 4 summarizes claimed brand impersonation and risk.

## Project structure
- `backend/` — FastAPI + Gemma 4 + deterministic rule engine + ML predictor + SQLite `/reported` DB + Safe Link Sandbox
- `frontend/` — Next.js 16 / React 19 UI (screenshot upload, paste analyzer, Gmail inbox, report view, Safe Link Sandbox)
- `extension/` — Chrome Manifest V3 extension for scanning the open Gmail message
- `docs/` — Demo script and AI review notes

## Run locally

### 1. Backend (FastAPI on port 8000)
```bash
cd backend
pip install -r requirements.txt
export GOOGLE_API_KEY="your-google-gemini-api-key"
python -m uvicorn main:app --port 8000
```
On Windows PowerShell:
```powershell
cd backend
pip install -r requirements.txt
$env:GOOGLE_API_KEY="your-google-gemini-api-key"
python -m uvicorn main:app --port 8000
```

### 2. Frontend (Next.js on port 3000)
```bash
cd frontend
pnpm install
pnpm dev
```
Open `http://localhost:3000`.

### 3. Chrome Extension
1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open a message in Gmail and click the PhishAnatomy extension icon.

## Gmail OAuth setup (optional, read-only)
1. In Google Cloud Console, enable the **Gmail API** and create an **OAuth 2.0 Client ID** (Web application).
2. Add `http://localhost:8000/auth/google/callback` as an authorized redirect URI.
3. Request only the read-only scope `https://www.googleapis.com/auth/gmail.readonly`.
4. Download the client secret JSON and save it as `backend/credentials.json` (gitignored).
5. Start the backend and click **Connect Gmail** in the frontend; `backend/token.json` (gitignored) will be created after consent.

## Cloudflare deployment
- **Backend:** Local FastAPI (`:8000`) exposed over HTTPS via Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:8000`)
- **Frontend:** Cloudflare Pages (`npm run build` + `npx wrangler pages deploy .next --project-name=phishanatomy`) with `NEXT_PUBLIC_API_BASE_URL` set to the tunnel URL (template in `frontend/.env.production`)
- **Extension:** Load `extension/` unpacked in Chrome

See [docs/CLOUDFLARE_DEPLOYMENT.md](./docs/CLOUDFLARE_DEPLOYMENT.md) for the full guide and production hardening notes.

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — End-to-end pipeline, endpoints, and data flow
- [COMPLIANCE.md](./COMPLIANCE.md) — Gemma 4 model inventory and forbidden-model policy
- [docs/CLOUDFLARE_DEPLOYMENT.md](./docs/CLOUDFLARE_DEPLOYMENT.md) — Cloudflare Pages + Tunnel deployment guide
- [docs/DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md) — 2-minute pitch and judge Q&A
- [docs/AI_REVIEW_NOTES.md](./docs/AI_REVIEW_NOTES.md) — Quick reference for automated/human reviewers
