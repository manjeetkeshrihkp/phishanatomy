from __future__ import annotations

from pydantic import BaseModel, Field


class LinkItem(BaseModel):
    display_text: str
    href: str


class NormalizedInput(BaseModel):
    source: str
    image_bytes: bytes | None = None
    text_body: str | None = None
    subject: str | None = None
    sender_display: str | None = None
    sender_address: str | None = None
    reply_to: str | None = None
    links: list[LinkItem] = Field(default_factory=list)
    visible_text: str = ""


class RuleFlag(BaseModel):
    rule: str
    severity: str
    evidence: str
    weight: float


class RuleResult(BaseModel):
    rule_score: float
    flags: list[RuleFlag] = Field(default_factory=list)


class ModelFlag(BaseModel):
    type: str
    quote: str
    confidence: float
    source: str = "model"
    validated: bool | None = None


class LogoResult(BaseModel):
    detected: bool
    brand: str | None = None
    tampered: bool = False
    reason: str | None = None


class GemmaResult(BaseModel):
    red_flags: list[ModelFlag] = Field(default_factory=list)
    logo_manipulation: LogoResult | None = None
    anatomy: dict = Field(default_factory=dict)
    threat_score: float = 0.0
    safety_steps: list[str] = Field(default_factory=list)
    overall_verdict: str = "suspicious"
    cached: bool = False


class Report(BaseModel):
    id: str
    input_type: str
    risk_badge: str
    final_score: float
    model_score: float
    rule_score: float
    disagreement: bool
    contradiction: bool
    anatomy: dict
    red_flags: list[ModelFlag]
    safety_steps: list[str]
    disclaimer: str
    markdown: str
    input_preview: str
    cached: bool = False
    ml_phishing_prob: float | None = None
    ml_spam_prob: float | None = None
    ml_legitimate_prob: float | None = None
    ml_top_class: str | None = None
    binary_spam_score: float | None = None
    links: list | None = None
    from_reported_db: bool = False
