# Gemma 4 & Security Compliance

This document records model usage and compliance constraints for **PhishAnatomy** (MLH HACKCEMBER '26 — *Best Use of Gemma 4*).

## Model Policy

**Gemma 4 only via Google Gemini API.**

### Allowed & Used Models
| Model ID | Usage | File |
|---|---|---|
| `gemma-4-26b-a4b-it` | Primary model for text analysis, image screenshot vision, community awareness kit, follow-up Q&A, and Safe Link Sandbox summary | `backend/gemma_client.py`, `backend/sandbox_inspector.py` |
| `gemma-4-31b-it` | Automatic fallback model for text-based Gemma 4 calls if `gemma-4-26b-a4b-it` fails | `backend/gemma_client.py` |

### Forbidden Models (Must Never Appear)
- `gemini-flash` (any version)
- `gemini-pro` (any version)
- `gemini-live`
- `gemini-ultra`
- `gemini-nano`
- `gpt-*` (OpenAI)
- `claude-*` (Anthropic)
- `llama-*` (Meta)
- `mistral-*` (Mistral)

### Local Non-LLM Classifiers
The following local `scikit-learn` models (`.joblib` in `backend/ml/`, gitignored) are classical statistical classifiers, not generative LLMs:
- `spam_classifier_3class.joblib` (3-class: legitimate / spam / phishing)
- `binary_spam_classifier.joblib` (LinearSVC binary spam)

## UI Attribution
- `frontend/components/AnalysisReport.tsx` displays the visible badge:
  `Powered by Gemma 4 · gemma-4-26b-a4b-it`
- `frontend/components/HomePage.tsx` displays:
  `Powered by Gemma 4 · gemma-4-26b-a4b-it`

## Security & Privacy Controls
- **No hardcoded keys:** `GOOGLE_API_KEY` is read exclusively via `os.getenv("GOOGLE_API_KEY")`.
- **Gitignored secrets & caches:** `credentials.json`, `credentials.json.json`, `token.json`, `.env`, `data/`, `*.csv`, `*.joblib`, `*.db`, `gemma_cache.json`, `gemma_image_cache.json`, `node_modules/`, `.next/`, `__pycache__/`.
- **Restricted CORS:** `http://localhost:3000` and `chrome-extension://.*` only.
- **Read-only Gmail OAuth:** Scope `https://www.googleapis.com/auth/gmail.readonly`.
- **Inert Sandbox:** `<iframe sandbox="">` with server-side HTML sanitization and SSRF IP blocking.
