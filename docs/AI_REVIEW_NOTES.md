# AI Review Notes — PhishAnatomy

Quick-reference guide for judges, automated reviewers, and contributors auditing **PhishAnatomy**.

## 1. Exact Gemma 4 Model IDs
- Primary text & vision model: `gemma-4-26b-a4b-it`
- Fallback text model: `gemma-4-31b-it`
- Configured in `backend/gemma_client.py` (`MODELS_TO_TRY`, `IMAGE_MODELS_TO_TRY`).
- No non-Gemma models (`gemini-flash`, `gemini-pro`, `gemini-live`, `gpt-*`, `claude-*`, `llama-*`, `mistral-*`) exist in the repository.

## 2. Where Gemma 4 Is Called (`file` + `function`)
All Gemma 4 calls go through `google.genai.Client(api_key=os.getenv("GOOGLE_API_KEY"))`:
- `backend/gemma_client.py`:
  - `_generate_with_timeout()` / `_call_model()` — core `client.models.generate_content_stream(...)` wrapper
  - `analyze_text(normalized)` — text email/URL/paste phishing dissection & quote extraction (`MODELS_TO_TRY`)
  - `analyze_image(image_bytes)` — screenshot phishing vision analysis (`IMAGE_MODELS_TO_TRY[0]`)
  - `generate_community_kit(report, language)` — multilingual (`en`/`hi`/`gu`) ELI5 summary, community alert, and 2-question quiz (`MODELS_TO_TRY`)
  - `answer_followup(report, question, language, image_base64)` — grounded follow-up Q&A (`MODELS_TO_TRY`)
- `backend/sandbox_inspector.py`:
  - `_gemma_sandbox_verdict(...)` — summarizes claimed brand impersonation and risk for inspected URLs (`gemma_client.MODELS_TO_TRY`)

## 3. ML Signals & Why Binary/Image ML Is Not in the Fusion Formula
- **3-class ML (`ml_phishing_prob`, `ml_spam_prob`, `ml_legitimate_prob`, `ml_top_class`)**:
  - In `backend/report_builder.py` (`build_report`), `ml_phishing_prob` **is** included in text/email score fusion when available (`0.45 * model_score + 0.30 * rule_score + 0.25 * ml_phishing_prob`, plus floor overrides at `>= 0.80` / `>= 0.90` with rule confirmation).
  - For **screenshot uploads** (`POST /analyze/image`), `ml_3class` is `None` because the TF-IDF/sklearn text classifier does not run on raw pixels; fusion uses `0.60 * model_score + 0.40 * rule_score`.
- **Binary spam ML (`binary_spam_score`, LinearSVC)**:
  - Intentionally **excluded** from `final_score` fusion so that spam-like marketing emails do not inflate phishing risk; it is surfaced separately on `Report` for auditability.

## 4. Verify Compliance in 3 Commands (PowerShell)
1. **Check all `.py` files for model strings & hardcoded API keys:**
   ```powershell
   Get-ChildItem -Filter *.py -Recurse | Select-String -Pattern "gemma-|gemini-|gpt-|claude-|llama-|mistral-|GOOGLE_API_KEY|AIza"
   ```
2. **Check frontend & docs for forbidden model names and Gemma 4 badge:**
   ```powershell
   Get-ChildItem -Recurse -File -Exclude node_modules,.next,__pycache__,.git,*.png,*.jpg,*.svg,*.joblib,*.csv,*.db,package-lock.json,pnpm-lock.yaml | Select-String -Pattern "gemma-|gemini-|gpt-|claude-|llama-|mistral-|Powered by Gemma"
   ```
3. **Verify CORS & Safe Link Sandbox:**
   ```powershell
   Select-String -Path "backend\main.py","frontend\components\AnalysisReport.tsx" -Pattern "allow_origin|sandbox="
   ```

## 5. Known Limitations & Demo-Safe Fallbacks
- **Missing local `.joblib` files in fresh clones:** `*.joblib` files are gitignored. If `backend/ml/*.joblib` are absent, `backend/ml/predictor.py` returns `None` and `report_builder.py` automatically falls back to `0.60 * model_score + 0.40 * rule_score`.
- **Missing `GOOGLE_API_KEY` or API timeout (25s):** `gemma_client.py` returns deterministic fallback structures for `analyze_text`/`analyze_image`, `_fallback_community_kit`, `_fallback_followup`, and `_fallback_sandbox_verdict` so the UI remains functional.
- **Unreachable phishing domains:** `sandbox_inspector.py` catches `DNSResolutionError` and returns `build_unreachable_result(...)` (HTTP 200) with URL rule flags instead of failing.
- **Missing `backend/credentials.json`:** Gmail OAuth is optional; `/health` reports `oauth_ready: false` while screenshot, paste, Chrome extension, and sandbox features work without it.
- **Compliance script note:** `scripts/verify_compliance.py` is not currently present in the repository; use the 3 PowerShell commands above to verify compliance.
