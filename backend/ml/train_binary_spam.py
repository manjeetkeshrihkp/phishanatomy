"""Train a binary spam classifier (TF-IDF + LinearSVC) on data/SpamAssasin.csv sampled to 1000 rows."""

import os
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

BASE_DIR = os.path.dirname(__file__)
DATA_PATH = os.path.join(BASE_DIR, "..", "data", "SpamAssasin.csv")
MODEL_OUT = os.path.join(BASE_DIR, "binary_spam_classifier.joblib")

TEXT_CANDIDATES = ["body", "text_combined", "text", "message", "Message"]
LABEL_CANDIDATES = ["label", "Label", "Category"]


def find_col(df: pd.DataFrame, candidates: list[str]) -> str | None:
    for col in candidates:
        if col in df.columns:
            return col
    return None


def main() -> None:
    df = pd.read_csv(DATA_PATH, low_memory=False)
    text_col = find_col(df, TEXT_CANDIDATES)
    label_col = find_col(df, LABEL_CANDIDATES)
    if text_col is None or label_col is None:
        raise ValueError(f"Could not detect text/label columns in {df.columns.tolist()}")

    if "subject" in df.columns:
        texts = df["subject"].fillna("").astype(str) + " " + df[text_col].fillna("").astype(str)
    elif "Subject" in df.columns:
        texts = df["Subject"].fillna("").astype(str) + " " + df[text_col].fillna("").astype(str)
    else:
        texts = df[text_col].fillna("").astype(str)

    labels = pd.to_numeric(df[label_col], errors="coerce")
    clean = pd.DataFrame({"text": texts, "label": labels}).dropna(subset=["text", "label"])
    clean = clean[clean["text"].str.strip().str.len() > 10].copy()
    clean["label"] = clean["label"].astype(int).clip(0, 1)

    if len(clean) > 1000:
        clean = clean.sample(n=1000, random_state=42)

    print(f"Rows used: {len(clean)}")

    X_train, X_test, y_train, y_test = train_test_split(
        clean["text"].values,
        clean["label"].values,
        test_size=0.2,
        stratify=clean["label"].values,
        random_state=42,
    )

    model = make_pipeline(
        TfidfVectorizer(stop_words="english", max_features=5000),
        LinearSVC(max_iter=1000),
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    print(f"Test accuracy: {accuracy_score(y_test, y_pred):.4f}")
    print("Classification report:")
    print(classification_report(y_test, y_pred, target_names=["ham", "spam"], zero_division=0))

    joblib.dump(model, MODEL_OUT)
    print("Saved ml/binary_spam_classifier.joblib")


if __name__ == "__main__":
    main()
