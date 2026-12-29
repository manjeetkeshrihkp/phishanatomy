from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
import base64
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import time

from google import genai
from google.genai import types

from models import GemmaResult, LogoResult, ModelFlag, NormalizedInput

logger = logging.getLogger(__name__)

MODELS_TO_TRY = ["gemma-4-26b-a4b-it", "gemma-4-31b-it"]
IMAGE_MODELS_TO_TRY = ["gemma-4-26b-a4b-it"]
MODEL_NAME = MODELS_TO_TRY[0]
PER_MODEL_TIMEOUT_SECONDS = 25
IMAGE_TIMEOUT_SECONDS = 25
CACHE_PATH = Path(__file__).resolve().parent / "gemma_cache.json"
IMAGE_CACHE_PATH = Path(__file__).resolve().parent / "gemma_image_cache.json"
MAX_CACHE_ENTRIES = 50
LAST_ERROR: str | None = None
LAST_ERRORS: dict[str, str] = {}

IMAGE_PROMPT = (
    "Analyze this email screenshot for phishing. Return ONLY compact JSON:\n"
    '{"threat_score":0.0,"overall_verdict":"phishing","sender_analysis":"short","urgency_pressure":"short","credential_harvest":"short","logo_tampered":false,"logo_brand":"","logo_reason":"","safety_steps":["step1","step2","step3"],"flag_quotes":["quote1","quote2"]}\n'
    "Keep every value under 12 words."
)

FLAT_SCHEMA_TEXT = """{
  "threat_score": 0.85,
  "overall_verdict": "phishing",
  "sender_analysis": "short sentence",
  "urgency_pressure": "short sentence",
  "credential_harvest": "short sentence",
  "logo_tampered": false,
  "logo_brand": "",
  "logo_reason": "",
  "safety_steps": ["step 1", "step 2", "step 3"],
  "flag_quotes": ["exact quote from email"]
}"""


def _get_client() -> genai.Client | None:
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return None
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=25_000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def _get_image_client() -> genai.Client | None:
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return None
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=25_000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def _is_sha256_hex(key: object) -> bool:
    return (
        isinstance(key, str)
        and len(key) == 64
        and all(ch in "0123456789abcdefABCDEF" for ch in key)
    )


def _entry_score_valid(entry: dict) -> bool:
    try:
        return float(entry.get("threat_score", 0.0)) > 0.05
    except (TypeError, ValueError):
        return False


def _read_hash_cache(cache_path: Path) -> dict[str, dict]:
    if not cache_path.exists():
        return {}
    try:
        raw = json.loads(cache_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and all(
            _is_sha256_hex(k) and isinstance(v, dict) for k, v in raw.items()
        ):
            filtered = {k: v for k, v in raw.items() if _entry_score_valid(v)}
            if len(filtered) != len(raw):
                if filtered:
                    cache_path.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
                else:
                    cache_path.unlink(missing_ok=True)
            return filtered
        print(f"[gemma_client] Deleting invalid cache format: {cache_path.name}")
        cache_path.unlink(missing_ok=True)
    except Exception as exc:
        print(f"[gemma_client] Failed to read {cache_path.name}, deleting: {exc}")
        cache_path.unlink(missing_ok=True)
    return {}


def _load_hash_cache_entry(cache_path: Path, key: str) -> GemmaResult | None:
    cache = _read_hash_cache(cache_path)
    if key not in cache:
        return None
    try:
        result = GemmaResult.model_validate(cache[key])
        if result.threat_score <= 0.05:
            return None
        result.cached = True
        return result
    except Exception as exc:
        print(f"[gemma_client] Failed to validate cached entry in {cache_path.name}: {exc}")
        return None


def _save_hash_cache_entry(cache_path: Path, key: str, result: GemmaResult) -> None:
    if result.threat_score <= 0.05:
        return
    try:
        cache = _read_hash_cache(cache_path)
        if key in cache:
            del cache[key]
        cache[key] = result.model_copy(update={"cached": False}).model_dump()
        while len(cache) > MAX_CACHE_ENTRIES:
            oldest_key = next(iter(cache))
            del cache[oldest_key]
        cache_path.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    except Exception as exc:
        print(f"[gemma_client] Failed to save {cache_path.name}: {exc}")


def _fallback_result() -> GemmaResult:
    return GemmaResult(
        red_flags=[],
        logo_manipulation=LogoResult(detected=False, brand=None, tampered=False, reason=None),
        anatomy={"sender_analysis": "", "urgency_pressure": "", "credential_harvest": ""},
        threat_score=0.0,
        safety_steps=[],
        overall_verdict="suspicious",
        cached=False,
    )


def extract_first_json(text: str) -> str | None:
    """Strip markdown fences and extract JSON from first '{' to last '}'."""
    if not text:
        return None
    cleaned = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    return cleaned[start : end + 1]


def _detect_image_mime(image_bytes: bytes) -> str:
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if image_bytes.startswith(b"RIFF") and image_bytes[8:12] == b"WEBP":
        return "image/webp"
    if image_bytes.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    return "image/png"


def _parse_flat_json(raw_text: str) -> GemmaResult:
    json_str = extract_first_json(raw_text)
    if not json_str:
        raise ValueError("No JSON object found in model output.")

    data = json.loads(json_str)
    if not isinstance(data, dict):
        raise ValueError("Parsed JSON is not an object.")

    raw_quotes = data.get("flag_quotes") or []
    if isinstance(raw_quotes, str):
        raw_quotes = [raw_quotes]
    red_flags = [
        ModelFlag(type="model_flagged", quote=str(q), confidence=0.75)
        for q in raw_quotes
        if q is not None and str(q).strip()
    ]

    logo_tampered = bool(data.get("logo_tampered", False))
    logo_brand = str(data.get("logo_brand") or "").strip()
    logo_reason = str(data.get("logo_reason") or "").strip()
    logo_manipulation = LogoResult(
        detected=logo_tampered,
        brand=logo_brand or None,
        tampered=logo_tampered,
        reason=logo_reason or None,
    )

    anatomy = {
        "sender_analysis": str(data.get("sender_analysis") or ""),
        "urgency_pressure": str(data.get("urgency_pressure") or ""),
        "credential_harvest": str(data.get("credential_harvest") or ""),
    }

    raw_steps = data.get("safety_steps") or []
    if isinstance(raw_steps, str):
        raw_steps = [raw_steps]
    safety_steps = [str(s) for s in raw_steps if s is not None and str(s).strip()]

    try:
        threat_score = float(data.get("threat_score", 0.0))
    except (TypeError, ValueError):
        threat_score = 0.0
    threat_score = max(0.0, min(1.0, threat_score))

    overall_verdict = str(data.get("overall_verdict") or "suspicious").strip() or "suspicious"

    return GemmaResult(
        red_flags=red_flags,
        logo_manipulation=logo_manipulation,
        anatomy=anatomy,
        threat_score=threat_score,
        safety_steps=safety_steps,
        overall_verdict=overall_verdict,
        cached=False,
    )


def _stream_generate(
    client: genai.Client,
    model_name: str,
    contents: str | list[object],
    config: types.GenerateContentConfig,
) -> str:
    stream = client.models.generate_content_stream(
        model=model_name,
        contents=contents,
        config=config,
    )
    full_text = ""
    for chunk in stream:
        if chunk.text:
            full_text += chunk.text
    return full_text


def _generate_with_timeout(
    client: genai.Client,
    model_name: str,
    contents: str | list[object],
    config: types.GenerateContentConfig,
    timeout_seconds: int = PER_MODEL_TIMEOUT_SECONDS,
) -> str:
    executor = ThreadPoolExecutor(max_workers=1)
    future = executor.submit(
        _stream_generate,
        client,
        model_name,
        contents,
        config,
    )
    try:
        return future.result(timeout=timeout_seconds)
    except FuturesTimeoutError as exc:
        future.cancel()
        raise TimeoutError(f"Timed out after {timeout_seconds}s") from exc
    finally:
        executor.shutdown(wait=False)


def _call_model(
    client: genai.Client,
    model_name: str,
    base_prompt: str,
    image_part: types.Part | None = None,
) -> GemmaResult:
    config = types.GenerateContentConfig(
        temperature=0.1,
        max_output_tokens=2048,
        thinking_config=types.ThinkingConfig(
            thinking_level=types.ThinkingLevel.MINIMAL,
        ),
    )
    prompt = base_prompt
    print(f"[gemma_client] trying {model_name} ...")

    for attempt in range(1, 3):
        contents: list[object] = [prompt, image_part] if image_part is not None else [prompt]
        raw_text = _generate_with_timeout(client, model_name, contents, config)
        print("=== GEMMA RAW START ===")
        print(raw_text)
        print("=== GEMMA RAW END ===")
        try:
            return _parse_flat_json(raw_text)
        except (ValueError, json.JSONDecodeError) as exc:
            if attempt == 2:
                raise
            print(f"[gemma_client] {model_name} parse retry: {exc}")
            prompt = (
                f"{base_prompt}\n\n"
                f"Previous output failed with error: {exc}\n"
                "Return ONLY raw JSON matching the schema. No markdown fences, no explanation."
            )

    raise ValueError("Failed to parse Gemma output.")


def _run_with_fallback(
    client: genai.Client | None,
    base_prompt: str,
    text_hash: str,
    image_part: types.Part | None = None,
) -> GemmaResult:
    global LAST_ERROR, LAST_ERRORS
    LAST_ERROR = None
    LAST_ERRORS = {}

    if client is None:
        LAST_ERROR = "GOOGLE_API_KEY is not set"
        return _fallback_result()

    for model_name in MODELS_TO_TRY:
        try:
            result = _call_model(client, model_name, base_prompt, image_part=image_part)
            LAST_ERROR = None
            _save_hash_cache_entry(CACHE_PATH, text_hash, result)
            return result
        except Exception as err:
            err_str = f"{type(err).__name__}: {err}"
            LAST_ERRORS[model_name] = err_str
            LAST_ERROR = f"{model_name}: {err_str}"
            print(f"[gemma_client] {model_name} failed: {err}")
            continue

    print("[gemma_client] falling back to rules+ML after 25s")
    return _fallback_result()


def analyze_text(normalized: NormalizedInput) -> GemmaResult:
    text = normalized.visible_text or ""
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    cached_result = _load_hash_cache_entry(CACHE_PATH, text_hash)
    if cached_result is not None:
        print(f"[analyze_text] cache hit for {text_hash[:12]}")
        return cached_result

    client = _get_client()
    base_prompt = (
        "Analyze this email for phishing. Return ONLY raw JSON matching the schema. "
        "No markdown fences, no explanation. Every quote in flag_quotes must be an exact substring of the email body.\n\n"
        f"Schema:\n{FLAT_SCHEMA_TEXT}\n\n"
        f"Subject: {normalized.subject or ''}\n"
        f"Sender Display: {normalized.sender_display or ''}\n"
        f"Sender Address: {normalized.sender_address or ''}\n"
        f"Reply-To: {normalized.reply_to or ''}\n"
        f"Links: {[{'display_text': l.display_text, 'href': l.href} for l in normalized.links]}\n"
        f"Body:\n{normalized.visible_text}"
    )
    return _run_with_fallback(client, base_prompt, text_hash=text_hash)


def analyze_image(image_bytes: bytes) -> GemmaResult:
    global LAST_ERROR, LAST_ERRORS
    LAST_ERROR = None
    LAST_ERRORS = {}

    if not image_bytes:
        LAST_ERROR = "Empty image bytes"
        return _fallback_result()

    image_hash = hashlib.sha256(image_bytes).hexdigest()
    cached_result = _load_hash_cache_entry(IMAGE_CACHE_PATH, image_hash)
    if cached_result is not None:
        print(f"[analyze_image] cache hit for {image_hash[:12]}")
        return cached_result

    client = _get_image_client()
    if client is None:
        LAST_ERROR = "GOOGLE_API_KEY is not set"
        return _fallback_result()

    mime_type = _detect_image_mime(image_bytes)
    image_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
    config = types.GenerateContentConfig(
        temperature=0.1,
        max_output_tokens=450,
        thinking_config=types.ThinkingConfig(
            thinking_level=types.ThinkingLevel.MINIMAL,
        ),
    )

    model_name = IMAGE_MODELS_TO_TRY[0]
    start_time = time.perf_counter()
    try:
        print(f"[analyze_image] trying {model_name} ...")
        raw_text = _generate_with_timeout(
            client,
            model_name,
            [IMAGE_PROMPT, image_part],
            config,
            timeout_seconds=IMAGE_TIMEOUT_SECONDS,
        )
        elapsed = time.perf_counter() - start_time
        print(f"[analyze_image] model call took {elapsed:.2f}s")
        print("=== GEMMA RAW START ===")
        print(raw_text)
        print("=== GEMMA RAW END ===")
        result = _parse_flat_json(raw_text)
        _save_hash_cache_entry(IMAGE_CACHE_PATH, image_hash, result)
        return result
    except Exception as err:
        elapsed = time.perf_counter() - start_time
        print(f"[analyze_image] model call took {elapsed:.2f}s")
        err_str = f"{type(err).__name__}: {err}"
        LAST_ERRORS[model_name] = err_str
        LAST_ERROR = f"{model_name}: {err_str}"
        print(f"[analyze_image] {model_name} failed: {err}")
        print("[gemma_client] falling back to rules+ML after 25s")
        return _fallback_result()


_LANGUAGE_LABELS = {
    "en": "English",
    "hi": "Hindi (Devanagari)",
    "gu": "Gujarati (Gujarati script)",
}
_community_kit_cache: dict[str, dict] = {}


def _fallback_community_kit(report: dict) -> dict:
    risk_badge = str(report.get("risk_badge") or "MEDIUM")
    anatomy = report.get("anatomy") if isinstance(report.get("anatomy"), dict) else {}
    sender_note = str(anatomy.get("sender_analysis") or "").strip()
    urgency_note = str(anatomy.get("urgency_pressure") or "").strip()
    cred_note = str(anatomy.get("credential_harvest") or "").strip()

    reasons = [r for r in (sender_note, urgency_note, cred_note) if r]
    why_dangerous = (
        " ".join(reasons[:2])
        if reasons
        else f"This message was flagged as {risk_badge} risk due to suspicious sender, link, or urgency signals."
    )

    raw_steps = report.get("safety_steps")
    steps = (
        [str(s) for s in raw_steps if s]
        if isinstance(raw_steps, list) and raw_steps
        else [
            "Do not click links or download attachments from this email.",
            "Verify the sender through an official channel.",
            "Report the email as phishing.",
        ]
    )

    raw_flags = report.get("red_flags")
    top_quote = ""
    if isinstance(raw_flags, list) and raw_flags and isinstance(raw_flags[0], dict):
        top_quote = str(raw_flags[0].get("quote") or "").strip()[:80]

    clue_text = f'"{top_quote}"' if top_quote else "urgent requests for passwords or links"
    quiz = [
        {
            "question": f"Which clue in this message signals a phishing attempt?",
            "options": [
                clue_text[:45],
                "Standard monthly newsletter",
                "Verified internal memo",
            ],
            "correct_index": 0,
            "explanation": "Attackers use suspicious links, fake domains, or urgent demands to trick victims.",
        },
        {
            "question": "What is the safest action after seeing this message?",
            "options": [
                "Click the link to check",
                "Verify via official website",
                "Reply with your password",
            ],
            "correct_index": 1,
            "explanation": "Always navigate directly to the official site instead of clicking email links.",
        },
    ]

    return {
        "eli5_summary": (
            f"This message has a {risk_badge} phishing risk score. "
            "It shows patterns commonly used by scammers to trick recipients into trusting a fake sender or sharing sensitive details."
        ),
        "why_dangerous": why_dangerous,
        "translated_safety_steps": steps[:3],
        "community_alert": (
            f"Watch out for {risk_badge}-risk phishing emails asking for urgent action or passwords. "
            "Never click links in unexpected messages; always check directly on the official website or app."
        ),
        "teaching_tip": "Pause before clicking: real organizations never demand your password or PIN through an urgent link.",
        "quiz": quiz,
    }


def _normalize_quiz(raw_quiz: object, fallback_quiz: list[dict]) -> list[dict]:
    if not isinstance(raw_quiz, list):
        return fallback_quiz
    parsed: list[dict] = []
    for item in raw_quiz[:2]:
        if not isinstance(item, dict):
            continue
        question = str(item.get("question") or "").strip()
        explanation = str(item.get("explanation") or "").strip()
        raw_opts = item.get("options")
        if not isinstance(raw_opts, list):
            continue
        options = [str(o).strip() for o in raw_opts if o is not None and str(o).strip()][:3]
        if not question or len(options) < 2:
            continue
        try:
            idx = int(item.get("correct_index", 0))
        except (TypeError, ValueError):
            idx = 0
        idx = max(0, min(len(options) - 1, idx))
        parsed.append({
            "question": question,
            "options": options,
            "correct_index": idx,
            "explanation": explanation or "Verify suspicious messages through an official channel.",
        })
    return parsed if len(parsed) == 2 else fallback_quiz


def _parse_community_kit(raw_text: str, fallback: dict) -> dict:
    json_str = extract_first_json(raw_text)
    if not json_str:
        raise ValueError("No JSON object found in community kit output.")
    data = json.loads(json_str)
    if not isinstance(data, dict):
        raise ValueError("Community kit output must be a JSON object.")

    eli5 = str(data.get("eli5_summary") or "").strip()
    why = str(data.get("why_dangerous") or "").strip()
    alert = str(data.get("community_alert") or "").strip()
    tip = str(data.get("teaching_tip") or "").strip()

    raw_steps = data.get("translated_safety_steps")
    if isinstance(raw_steps, list):
        steps = [str(s).strip() for s in raw_steps if s is not None and str(s).strip()]
    else:
        steps = []

    if not (eli5 and why and alert and tip and steps):
        raise ValueError("Community kit JSON is missing required fields.")

    return {
        "eli5_summary": eli5,
        "why_dangerous": why,
        "translated_safety_steps": steps,
        "community_alert": alert,
        "teaching_tip": tip,
        "quiz": _normalize_quiz(data.get("quiz"), fallback["quiz"]),
    }


def generate_community_kit(report: dict, language: str = "en") -> dict:
    lang = (language or "en").strip().lower()
    if lang not in _LANGUAGE_LABELS:
        lang = "en"
    target_language = _LANGUAGE_LABELS[lang]

    report_id = str(report.get("id") or hashlib.sha256(json.dumps(report, sort_keys=True, default=str).encode("utf-8")).hexdigest())
    cache_key = hashlib.sha256(f"{report_id}:{lang}".encode("utf-8")).hexdigest()
    if cache_key in _community_kit_cache:
        return _community_kit_cache[cache_key]

    fallback = _fallback_community_kit(report)
    client = _get_client()
    if client is None:
        return fallback

    anatomy = report.get("anatomy") if isinstance(report.get("anatomy"), dict) else {}
    red_flags = report.get("red_flags") if isinstance(report.get("red_flags"), list) else []
    top_flags = [
        {"type": f.get("type", ""), "quote": f.get("quote", "")}
        for f in red_flags[:5]
        if isinstance(f, dict)
    ]
    safety_steps = report.get("safety_steps") if isinstance(report.get("safety_steps"), list) else []
    input_preview = str(report.get("input_preview") or "")[:500]

    base_prompt = (
        f"You are a cybersecurity educator. Turn this phishing analysis report into a clear community awareness kit.\n"
        f"ALL string values in the JSON (eli5_summary, why_dangerous, translated_safety_steps, community_alert, teaching_tip, and quiz) MUST be written in {target_language}.\n"
        "Create 2 multiple-choice quiz questions based ONLY on the validated report (e.g., fake domain, urgency trick, credential request). "
        "Keep each option under 8 words and each explanation under 20 words.\n"
        "Return ONLY raw JSON matching this exact schema (no markdown fences, no extra text):\n"
        '{\n'
        '  "eli5_summary": "2-3 simple sentences explaining what this email is trying to do, for a non-technical person",\n'
        '  "why_dangerous": "1-2 sentences on the main risk",\n'
        '  "translated_safety_steps": ["step 1 in target language", "step 2", "step 3"],\n'
        '  "community_alert": "A short WhatsApp/community warning message in target language: what to watch out for and what to do, under 60 words",\n'
        '  "teaching_tip": "One memorable rule of thumb in target language to avoid this kind of scam",\n'
        '  "quiz": [\n'
        '    {"question": "...", "options": ["A", "B", "C"], "correct_index": 0, "explanation": "..."},\n'
        '    {"question": "...", "options": ["A", "B", "C"], "correct_index": 1, "explanation": "..."}\n'
        '  ]\n'
        '}\n\n'
        f"Report data:\n"
        f"- risk_badge: {report.get('risk_badge')}\n"
        f"- final_score: {report.get('final_score')}\n"
        f"- model_score: {report.get('model_score')}\n"
        f"- rule_score: {report.get('rule_score')}\n"
        f"- anatomy.sender_analysis: {anatomy.get('sender_analysis', '')}\n"
        f"- anatomy.urgency_pressure: {anatomy.get('urgency_pressure', '')}\n"
        f"- anatomy.credential_harvest: {anatomy.get('credential_harvest', '')}\n"
        f"- top_red_flags: {json.dumps(top_flags)}\n"
        f"- safety_steps: {json.dumps(safety_steps)}\n"
        f"- input_preview: {input_preview}"
    )

    for model_name in MODELS_TO_TRY:
        prompt = base_prompt
        use_mime_type = True
        for attempt in range(1, 3):
            try:
                config_kwargs: dict = {
                    "temperature": 0.3,
                    "max_output_tokens": 800,
                    "thinking_config": types.ThinkingConfig(
                        thinking_level=types.ThinkingLevel.MINIMAL,
                    ),
                }
                if use_mime_type:
                    config_kwargs["response_mime_type"] = "application/json"
                config = types.GenerateContentConfig(**config_kwargs)

                raw_text = _generate_with_timeout(client, model_name, [prompt], config)
                kit = _parse_community_kit(raw_text, fallback)
                _community_kit_cache[cache_key] = kit
                return kit
            except (ValueError, json.JSONDecodeError) as exc:
                print(f"[community_kit] {model_name} attempt {attempt} parse failed: {exc}")
                prompt = (
                    f"{base_prompt}\n\n"
                    f"Previous output failed with error: {exc}\n"
                    "Return ONLY valid raw JSON matching the schema."
                )
            except Exception as err:
                if use_mime_type and "400" in str(err):
                    use_mime_type = False
                    continue
                print(f"[community_kit] {model_name} failed: {err}")
                break

    return fallback


def _fallback_followup() -> dict:
    return {
        "answer": "Gemma 4 is unavailable right now. Please refer to the red flags above.",
        "cited_field": None,
    }


def _decode_image_base64(image_base64: str | None) -> bytes | None:
    if not image_base64 or not isinstance(image_base64, str):
        return None
    raw = image_base64.strip()
    if not raw:
        return None
    if "," in raw and raw.lower().startswith("data:"):
        raw = raw.split(",", 1)[1]
    try:
        decoded = base64.b64decode(raw, validate=True)
        return decoded if decoded else None
    except Exception:
        return None


def answer_followup(
    report: dict,
    question: str,
    language: str = "en",
    image_base64: str | None = None,
) -> dict:
    clean_q = (question or "").strip()
    if not clean_q:
        return {
            "answer": "Not enough evidence in this email",
            "cited_field": None,
        }

    lang = (language or "en").strip().lower()
    if lang not in _LANGUAGE_LABELS:
        lang = "en"
    target_language = _LANGUAGE_LABELS[lang]

    client = _get_client()
    if client is None:
        return _fallback_followup()

    anatomy = report.get("anatomy") if isinstance(report.get("anatomy"), dict) else {}
    red_flags = report.get("red_flags") if isinstance(report.get("red_flags"), list) else []
    top_flags = [
        {"type": f.get("type", ""), "quote": f.get("quote", "")}
        for f in red_flags[:5]
        if isinstance(f, dict)
    ]
    input_preview = str(report.get("input_preview") or "")[:500]

    prompt = (
        f"You are a phishing triage assistant answering a user's follow-up question in {target_language}.\n"
        "Rely ONLY on the provided report summary and image (if attached). Do NOT invent facts.\n"
        'If the provided report/image does not contain enough information, set answer to "Not enough evidence in this email".\n'
        "Return ONLY raw JSON matching this exact schema (no markdown fences):\n"
        '{"answer": "string", "cited_field": "optional report field or red flag quote or null"}\n\n'
        f"Report Summary:\n"
        f"- risk_badge: {report.get('risk_badge')}\n"
        f"- final_score: {report.get('final_score')}\n"
        f"- anatomy: {json.dumps(anatomy)}\n"
        f"- red_flags: {json.dumps(top_flags)}\n"
        f"- input_preview: {input_preview}\n\n"
        f"User Question: {clean_q}"
    )

    image_bytes = _decode_image_base64(image_base64)
    contents: list[object] = [prompt]
    if image_bytes is not None:
        mime_type = _detect_image_mime(image_bytes)
        contents.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type))

    for model_name in MODELS_TO_TRY:
        use_mime_type = True
        for _ in range(2):
            try:
                config_kwargs: dict = {
                    "temperature": 0.2,
                    "max_output_tokens": 500,
                    "thinking_config": types.ThinkingConfig(
                        thinking_level=types.ThinkingLevel.MINIMAL,
                    ),
                }
                if use_mime_type:
                    config_kwargs["response_mime_type"] = "application/json"
                config = types.GenerateContentConfig(**config_kwargs)

                raw_text = _generate_with_timeout(client, model_name, contents, config)
                json_str = extract_first_json(raw_text)
                if not json_str:
                    raise ValueError("No JSON object found in followup output.")
                data = json.loads(json_str)
                if not isinstance(data, dict):
                    raise ValueError("Followup output must be a JSON object.")

                answer = str(data.get("answer") or "").strip()
                if not answer:
                    raise ValueError("Missing answer field.")
                cited = data.get("cited_field")
                cited_str = str(cited).strip() if cited is not None and str(cited).strip() else None
                return {
                    "answer": answer,
                    "cited_field": cited_str,
                }
            except (ValueError, json.JSONDecodeError) as exc:
                print(f"[followup] {model_name} parse failed: {exc}")
                continue
            except Exception as err:
                if use_mime_type and "400" in str(err):
                    use_mime_type = False
                    continue
                print(f"[followup] {model_name} failed: {err}")
                break

    return _fallback_followup()
