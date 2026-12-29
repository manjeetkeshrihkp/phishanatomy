from __future__ import annotations

import math
import os
import sys

import joblib

LABELS = {0: "legitimate", 1: "spam", 2: "phishing"}

_BASE_DIR = os.path.dirname(__file__)
_BINARY_MODEL_PATH = os.path.join(_BASE_DIR, "spam_classifier.joblib")
_MODEL_3CLASS_PATH = os.path.join(_BASE_DIR, "spam_classifier_3class.joblib")
_BINARY_SPAM_MODEL_PATH = os.path.join(_BASE_DIR, "binary_spam_classifier.joblib")

_model_binary = None
_model_3class = None
_binary_spam_model = None


def _get_binary_model():
    global _model_binary
    if _model_binary is not None:
        return _model_binary
    if not os.path.exists(_BINARY_MODEL_PATH):
        return None
    _model_binary = joblib.load(_BINARY_MODEL_PATH)
    return _model_binary


def _get_3class_model():
    global _model_3class
    if _model_3class is not None:
        return _model_3class
    if not os.path.exists(_MODEL_3CLASS_PATH):
        return None
    _model_3class = joblib.load(_MODEL_3CLASS_PATH)
    return _model_3class


def score_email(text: str) -> float | None:
    """Return binary phishing/spam probability [0, 1] or None if unavailable."""
    try:
        if not text or len(text.strip()) < 10:
            return None
        model = _get_binary_model()
        if model is None:
            return None
        probs = model.predict_proba([text])[0]
        return round(float(probs[-1]), 4)
    except Exception as exc:
        print(f"[ml.predictor] score_email failed: {exc}", file=sys.stderr)
        return None


def score_email_3class(text: str) -> dict | None:
    """Return 3-class probabilities {phishing, spam, legitimate, top_class} or None."""
    try:
        if not text or len(text.strip()) < 10:
            return None
        model = _get_3class_model()
        if model is None:
            return None
        probs = model.predict_proba([text])[0]
        classes = list(getattr(model, "classes_", [0, 1, 2]))
        prob_by_class = {int(cls): float(prob) for cls, prob in zip(classes, probs)}
        top_idx = int(probs.argmax())
        top_label = int(classes[top_idx])
        return {
            "phishing": round(prob_by_class.get(2, 0.0), 4),
            "spam": round(prob_by_class.get(1, 0.0), 4),
            "legitimate": round(prob_by_class.get(0, 0.0), 4),
            "top_class": LABELS[top_label],
        }
    except Exception as exc:
        print(f"[ml.predictor] score_email_3class failed: {exc}", file=sys.stderr)
        return None


def _get_binary_spam_model():
    global _binary_spam_model
    if _binary_spam_model is not None:
        return _binary_spam_model
    if not os.path.exists(_BINARY_SPAM_MODEL_PATH):
        return None
    _binary_spam_model = joblib.load(_BINARY_SPAM_MODEL_PATH)
    return _binary_spam_model


def score_binary_spam(text: str) -> float | None:
    """Return sigmoid-normalized LinearSVC binary spam score [0, 1] or None."""
    try:
        if not text or len(text.strip()) < 10:
            return None
        model = _get_binary_spam_model()
        if model is None:
            return None
        decision = model.decision_function([text])[0]
        score = 1.0 / (1.0 + math.exp(-float(decision)))
        return round(float(score), 4)
    except Exception as exc:
        print(f"[ml.predictor] score_binary_spam failed: {exc}", file=sys.stderr)
        return None
