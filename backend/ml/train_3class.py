"""
Train a 3-class phishing classifier:
  0 = legitimate
  1 = spam
  2 = phishing

Uses Kaggle Phishing Email Dataset individual source CSVs from data/ folder.
Auto-detects column names — no manual config needed.
"""

import glob
import os
import sys
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
MODEL_OUT = os.path.join(os.path.dirname(__file__), "spam_classifier_3class.joblib")

TEXT_CANDIDATES = ["body", "text_combined", "text", "message", "Body", "body_text", "content"]
LABEL_CANDIDATES = ["label", "Label", "is_phishing", "class", "target"]


def find_col(df, candidates):
    for c in candidates:
        if c in df.columns:
            return c
    return None


def load_csv(filename_patterns, force_class=None):
    """Load all CSVs matching any pattern in data/."""
    frames = []
    for pat in filename_patterns:
        for path in glob.glob(os.path.join(DATA_DIR, pat)):
            try:
                df = pd.read_csv(path, low_memory=False)
            except Exception as e:
                print(f"[skip] {path}: {e}")
                continue

            text_col = find_col(df, TEXT_CANDIDATES)
            if text_col is None:
                print(f"[skip] {os.path.basename(path)}: no text column found in {df.columns.tolist()}")
                continue

            if force_class is not None:
                labels = pd.Series([force_class] * len(df))
            else:
                label_col = find_col(df, LABEL_CANDIDATES)
                if label_col is None:
                    print(f"[skip] {os.path.basename(path)}: no label column found in {df.columns.tolist()}")
                    continue
                labels = df[label_col]

            # prepend subject if it exists
            if "subject" in df.columns:
                texts = df["subject"].fillna("").astype(str) + " " + df[text_col].fillna("").astype(str)
            else:
                texts = df[text_col].fillna("").astype(str)

            sub = pd.DataFrame({"text": texts, "label": labels.values})
            sub = sub.dropna(subset=["text"])
            sub = sub[sub["text"].str.strip().str.len() > 10]
            frames.append(sub)
            print(f"[ok] {os.path.basename(path)}: {len(sub)} rows, text col='{text_col}'")

    if not frames:
        return pd.DataFrame(columns=["text", "label"])
    return pd.concat(frames, ignore_index=True)


def main():
    print("=" * 60)
    print("Loading 3-class dataset...")
    print("=" * 60)

    # Spam / legit sources — use their label column (0=legit, 1=spam)
    mixed = load_csv(
        ["SpamAssasin.csv", "SpamAssassin.csv", "Enron.csv", "CEAS_08.csv", "Ling.csv"],
        force_class=None,
    )

    # Pure phishing sources — all rows are phishing
    phishing = load_csv(
        ["Nazario.csv", "Nigerian_Fraud.csv"],
        force_class=2,
    )

    if mixed.empty and phishing.empty:
        print("ERROR: No data loaded. Verify files are in phishanatomy-backend/data/")
        sys.exit(1)

    # Normalize mixed labels to 0/1 (some datasets use 0/1 as strings or booleans)
    if not mixed.empty:
        mixed["label"] = pd.to_numeric(mixed["label"], errors="coerce").fillna(0).astype(int)
        mixed["label"] = mixed["label"].clip(0, 1)

    df = pd.concat([mixed, phishing], ignore_index=True)
    df = df.dropna(subset=["text", "label"])
    df = df[df["text"].str.strip().str.len() > 10]
    df["label"] = df["label"].astype(int)

    print("\nClass distribution:")
    print(df["label"].value_counts().sort_index().rename({0: "0-legitimate", 1: "1-spam", 2: "2-phishing"}))

    if df["label"].nunique() < 3:
        print(f"\nWARNING: only {df['label'].nunique()} classes found. Missing class — model may be binary.")

    X = df["text"].values
    y = df["label"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    print("\nTraining pipeline...")
    model = make_pipeline(
        TfidfVectorizer(max_features=8000, ngram_range=(1, 2), stop_words="english", min_df=3),
        LogisticRegression(max_iter=1000, n_jobs=-1, class_weight="balanced"),
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    print(f"\nTest accuracy: {accuracy_score(y_test, y_pred):.4f}")
    print("\nClassification report:")
    print(classification_report(y_test, y_pred, target_names=["legit", "spam", "phishing"], zero_division=0))

    print("\nRefitting on full dataset...")
    model.fit(X, y)

    joblib.dump(model, MODEL_OUT)
    print(f"\nModel saved to: {MODEL_OUT}")

    # Sanity checks
    print("\n--- Sanity checks ---")
    samples = {
        "paypal_phishing": "Dear customer, your account suspended within 24 hours. Enter your password now to verify your account. From PayPal Support support@paypa1-secure.com",
        "spam_promo": "50% OFF SALE! Limited time offer. Click now to claim your discount. Unsubscribe to stop receiving these emails.",
        "vercel_legit": "We received a request from India to confirm the following action on your Vercel account: authorize app. Use this code: 120772. This code expires in 5 minutes. If you did not request it, you can safely ignore this email.",
    }
    labels_map = {0: "legitimate", 1: "spam", 2: "phishing"}
    for name, text in samples.items():
        probs = model.predict_proba([text])[0]
        top = int(probs.argmax())
        print(f"{name:18s} -> {labels_map[top]:11s} | " + " ".join(f"{labels_map[i]}={probs[i]:.3f}" for i in range(len(probs))))


if __name__ == "__main__":
    main()
