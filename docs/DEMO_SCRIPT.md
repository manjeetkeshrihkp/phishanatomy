# PhishAnatomy — 2-Minute Demo Script & Judge Q&A

## 2-Minute Pitch

### 0:00 – 0:25 | The Problem
> "Most phishing detectors give users a black-box 'spam' label or ask them to click suspicious links to verify. Non-technical users—and even security teams—need **evidence**: *why* is this email dangerous, *which exact phrase* is lying, and *what* does the link actually do without risking their browser?"

### 0:25 – 0:55 | What PhishAnatomy Does
> "PhishAnatomy is an evidence-grounded phishing dissection platform powered exclusively by **Gemma 4** (`gemma-4-26b-a4b-it`, fallback `gemma-4-31b-it`) via the Google Gemini API, paired with a deterministic Python rule engine and local ML classifiers."
> "It works across **three surfaces**: screenshot upload for mobile/forwarded scams, read-only **Connect Gmail** OAuth for live inbox triage, and a **Chrome Manifest V3 extension** right inside Gmail."

### 0:55 – 1:35 | Live Demo Flow
1. **Analyze a phishing email (or screenshot):** Show the `HIGH` risk badge, `Powered by Gemma 4 · gemma-4-26b-a4b-it` badge, and the **Score Breakdown** (`model_score`, `rule_score`, `final_score`, plus 3-class ML probabilities).
2. **Evidence & Quote Validation:** Point out the Red Flags list where each flag shows its source (`model`, `rule`, or `both`) and `validated: true`—proving Gemma 4's quoted text actually exists verbatim in the email.
3. **Zero-Touch Safe Link Sandbox:** Click inspect on a suspicious link (or `/demo/redirect`). Show the redirect chain, password-form detection, Gemma 4 impersonation summary, and the inert `<iframe sandbox="">` preview with scripts/trackers stripped.
4. **Community Kit & Report DB:** Generate a multilingual (`en`/`hi`/`gu`) awareness kit + 2-question quiz, and show `Report` saving the `content_hash` to SQLite so repeat sightings return instantly.

### 1:35 – 2:00 | Wrap-Up
> "Every flag cites its source, every link is disarmed before rendering, and every AI call runs strictly on Gemma 4. Thank you!"

---

## Judge Q&A

**Q1: Are all AI calls really using Gemma 4?**  
Yes. `backend/gemma_client.py` configures `MODELS_TO_TRY = ["gemma-4-26b-a4b-it", "gemma-4-31b-it"]` and `IMAGE_MODELS_TO_TRY = ["gemma-4-26b-a4b-it"]` using `google-genai`. No Gemini Flash, Pro, or third-party LLMs are used anywhere.

**Q2: How do you prevent LLM hallucinations in red flags?**  
`backend/validator.py` normalizes whitespace and verifies whether every `flag.quote` returned by Gemma 4 is an exact substring of `normalized.visible_text`, setting `validated = True` or `False`, and flags contradictions between `overall_verdict` and `red_flags`.

**Q3: Why combine Gemma 4 with deterministic rules and ML?**  
Rules catch exact technical indicators (Levenshtein typosquatting, suspicious TLDs, URL shorteners, IPv4 links) with zero latency; local ML provides statistical calibration across 82k+ emails; Gemma 4 provides contextual reasoning, screenshot vision, and multilingual education.

**Q4: How is the Safe Link Sandbox actually safe?**  
`backend/sandbox_inspector.py` blocks private/loopback IPs (SSRF protection), strips `<script>`, `<iframe>`, `<img>`, `on*` handlers, disables form inputs, neutralizes `<form action>` and `href`, and the frontend renders the result inside `<iframe sandbox="">`.

**Q5: What happens if `GOOGLE_API_KEY` is missing or rate-limited during judging?**  
`gemma_client.py` falls back gracefully to deterministic rules + local ML (and hash-keyed caches if populated) without crashing, and `/analyze/community_kit` and `/sandbox/inspect` also have deterministic fallbacks.
