from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class CaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class Case(BaseModel):
    case_id: str
    owner_id: str
    name: str
    description: str | None = None
    created_at: datetime
    updated_at: datetime
    evidence_count: int = 0
    event_count: int = 0


class UploadResult(BaseModel):
    case_id: str
    accepted_files: int
    rejected_files: list[dict[str, str]] = []
    created_events: int
    warnings: list[str] = []


class Event(BaseModel):
    event_id: str
    case_id: str
    evidence_id: str
    source_filename: str
    record_number: int
    original_record: dict[str, Any]
    original_timestamp: Any = None
    timestamp_field: str | None = None
    timestamp_status: Literal["normalized", "missing_timezone", "ambiguous_timezone", "ambiguous", "invalid", "unsupported"]
    normalized_timestamp_utc: datetime | None = None
    timezone: str | None = None
    detected_format: str | None = None
    timestamp_confidence: str = "none"
    timestamp_uncertainty: str | None = None
    parse_warning: str | None = None


class TimelineResponse(BaseModel):
    case_id: str
    events: list[Event]
    unresolved_events: int


class IntegrityResponse(BaseModel):
    case_id: str
    verified: bool
    evidence: list[dict[str, Any]]
    audit_history: list[dict[str, Any]] = []


class DemoLoadRequest(BaseModel):
    dataset: Literal["checkpoint4", "baseline"] = "checkpoint4"


class NoteCreate(BaseModel):
    event_id: str | None = None
    note_type: Literal["note", "bookmark", "branch", "observation"] = "note"
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=4000)
    metadata: dict[str, Any] = {}


class Note(BaseModel):
    note_id: str
    case_id: str
    event_id: str | None = None
    note_type: Literal["note", "bookmark", "branch", "observation"] = "note"
    title: str
    content: str
    metadata: dict[str, Any] = {}
    created_at: str


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    remember: bool = True


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=1, max_length=200)
    remember: bool = False


class AuthUser(BaseModel):
    user_id: str
    name: str
    email: str
    created_at: str


class AuthResponse(BaseModel):
    token: str
    user: AuthUser

