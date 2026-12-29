# Cloudflare Deployment Guide

This guide covers deploying **PhishAnatomy** with **Cloudflare Pages** (frontend) and **Cloudflare Tunnel** (exposing the local FastAPI backend over HTTPS).

## Recommended Architecture

- **Backend:** Local FastAPI on port `8000` exposed over HTTPS via **Cloudflare Tunnel** (`cloudflared`)
- **Frontend:** Deployed to **Cloudflare Pages** (or kept local on `http://localhost:3000` for live demos)
- **Chrome Extension:** Loaded unpacked in Chrome (`extension/`)

> **Why the backend is not deployed directly to Cloudflare Workers:**  
> The FastAPI backend relies on local SQLite (`backend/phishanatomy.db`), long-running Gemma 4 API requests (up to 25s timeout per model), local `scikit-learn` `.joblib` inference, and Google OAuth callbacks (`http://localhost:8000/auth/google/callback`). Keeping it on FastAPI behind Cloudflare Tunnel preserves full compatibility without rewriting the backend.

---

## Step-by-Step Deployment

### 1. Install `cloudflared` (Windows)
```powershell
winget install --id Cloudflare.cloudflared
```

### 2. Start the Local Backend & Expose via Cloudflare Tunnel
In terminal 1, start FastAPI on port `8000`:
```powershell
cd backend
$env:GOOGLE_API_KEY="your-google-gemini-api-key"
python -m uvicorn main:app --port 8000
```

In terminal 2, open a quick tunnel to port `8000`:
```powershell
cloudflared tunnel --url http://localhost:8000
```

### 3. Copy the HTTPS Tunnel URL
Copy the generated `https://*.trycloudflare.com` URL printed by `cloudflared` (for example, `https://example-name.trycloudflare.com`).

### 4. Configure `NEXT_PUBLIC_API_BASE_URL`
Update `frontend/.env.production` (or set `NEXT_PUBLIC_API_BASE_URL` in your Cloudflare Pages project environment variables) to your tunnel URL:
```env
NEXT_PUBLIC_API_BASE_URL=https://your-tunnel-name.trycloudflare.com
```

### 5. Deploy Frontend to Cloudflare Pages
From `frontend/`:
```powershell
cd frontend
npm run build
npx wrangler pages deploy .next --project-name=phishanatomy
```

> **Note:** If deploying to a non-localhost Pages domain, ensure `backend/main.py` CORS `allow_origins` includes your `*.pages.dev` origin when needed, or keep the frontend local at `http://localhost:3000` during demos.

### 6. Chrome Extension
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `extension/`.

---

## Production Hardening Suggestions
- **Database:** Migrate SQLite (`backend/db.py`) to a managed **PostgreSQL** instance for concurrent writes and persistence across hosts.
- **Secrets Management:** Store `GOOGLE_API_KEY` and OAuth client secrets in environment variables / secret managers rather than local files.
- **Rate Limiting & Named Tunnels:** Use a named Cloudflare Tunnel with Cloudflare Access/WAF rate limiting in front of `/analyze/*` and `/sandbox/inspect`.
