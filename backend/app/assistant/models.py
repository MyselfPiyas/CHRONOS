from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AIStatusResponse(BaseModel):
    enabled: bool
    provider: str = "gemini"
    available: bool
    model: str | None = None


class AssistantQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    event_ids: list[str] = Field(default_factory=list, max_length=100)
    source_filenames: list[str] = Field(default_factory=list, max_length=50)
    date_from: datetime | None = None
    date_to: datetime | None = None
    ip_address: str | None = Field(default=None, max_length=100)
    username: str | None = Field(default=None, max_length=200)
    account_id: str | None = Field(default=None, max_length=200)
    device_id: str | None = Field(default=None, max_length=200)
    session_id: str | None = Field(default=None, max_length=200)
    event_type: str | None = Field(default=None, max_length=200)
    max_results: int = Field(default=12, ge=1, le=25)


class EvidenceReference(BaseModel):
    event_id: str
    source_filename: str
    record_number: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=1000)


class AssistantLLMOutput(BaseModel):
    answer: str = Field(min_length=1, max_length=8000)
    evidence_references: list[EvidenceReference] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    confidence: Literal["low", "medium", "high"] = "low"
    ai_generated: bool = True


class AssistantQueryResponse(BaseModel):
    case_id: str
    question: str
    answer: str
    evidence_references: list[EvidenceReference] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    confidence: Literal["low", "medium", "high"] = "low"
    ai_generated: bool = False
    provider: str = "fallback"
