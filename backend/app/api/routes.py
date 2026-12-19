import json
import logging
from typing import Annotated

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile, status

from app.assistant import get_ai_status, query_assistant
from app.assistant.models import (
    AIStatusResponse,
    AssistantQueryRequest,
    AssistantQueryResponse,
)
from app.auth import get_session_user, login_user, logout_session, register_user
from app.errors import CaseNotFound, StorageUnavailable
from app.models import (
    AuthResponse,
    AuthUser,
    Case,
    CaseCreate,
    DemoLoadRequest,
    Event,
    IntegrityResponse,
    LoginRequest,
    Note,
    NoteCreate,
    RegisterRequest,
    TimelineResponse,
    UploadResult,
)
from app.services import (
    create_case,
    create_note,
    get_audit_history,
    get_case,
    get_events,
    list_cases,
    list_notes,
    load_demo_case,
    process_evidence,
    reconstruct,
    save_evidence,
    timeline,
    verify_integrity,
)
from app.storage import store

router = APIRouter()
logger = logging.getLogger(__name__)


def not_found(exc: CaseNotFound) -> HTTPException:
    return HTTPException(status_code=404, detail=f"Case not found: {exc}")


@router.get("/health")
def health() -> dict[str, str | bool]:
    redis_ok = store.configured
    if redis_ok:
        try:
            store._check()
        except StorageUnavailable:
            redis_ok = False
    return {
        "status": "ok" if redis_ok else "degraded",
        "service": "chronos-api",
        "redis": redis_ok,
        "storage_mode": "upstash" if redis_ok else "memory_fallback",
    }


@router.post("/cases", response_model=Case, status_code=status.HTTP_201_CREATED)
def create_case_route(payload: CaseCreate) -> Case:
    try:
        return create_case(payload.name, payload.description)
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/cases", response_model=list[Case])
def list_cases_route() -> list[Case]:
    try:
        return list_cases()
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/cases/{case_id}", response_model=Case)
def get_case_route(case_id: str) -> Case:
    try:
        return get_case(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/upload", response_model=UploadResult)
async def upload_route(
    case_id: str,
    files: Annotated[list[UploadFile], File(...)],
    source_timezones: Annotated[str | None, Form()] = None,
) -> UploadResult:
    try:
        get_case(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc
    try:
        timezone_map = json.loads(source_timezones) if source_timezones else {}
        if not isinstance(timezone_map, dict):
            raise ValueError("source_timezones must be a JSON object mapping filename to IANA timezone")
    except (json.JSONDecodeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    from app.config import get_settings
    total = 0
    accepted = 0
    rejected: list[dict[str, str]] = []
    all_warnings: list[str] = []
    created_events = 0
    for upload in files:
        content = await upload.read()
        total += len(content)
        if total > get_settings().max_total_upload_bytes:
            rejected.append({"filename": upload.filename or "unknown", "reason": "Total upload limit exceeded"})
            break
        try:
            source_config = timezone_map.get(upload.filename or "")
            if isinstance(source_config, str):
                source_timezone, date_format = source_config, None
            elif isinstance(source_config, dict):
                source_timezone = source_config.get("timezone")
                date_format = source_config.get("date_format")
                if date_format not in {None, "DD/MM/YYYY", "MM/DD/YYYY"}:
                    raise ValueError("date_format must be DD/MM/YYYY or MM/DD/YYYY")
            else:
                source_timezone, date_format = None, None
            events, metadata = process_evidence(case_id, upload.filename or "evidence", content, source_timezone, date_format)
            save_evidence(case_id, events, metadata)
            accepted += 1
            created_events += len(events)
            all_warnings.extend(event.parse_warning for event in events if event.parse_warning)
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            rejected.append({"filename": upload.filename or "unknown", "reason": str(exc)})
        except StorageUnavailable as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    return UploadResult(case_id=case_id, accepted_files=accepted, rejected_files=rejected, created_events=created_events, warnings=all_warnings[:100])


@router.get("/cases/{case_id}/events", response_model=list[Event])
def events_route(case_id: str) -> list[Event]:
    try:
        return get_events(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/reconstruct")
def reconstruct_route(case_id: str) -> dict:
    try:
        return reconstruct(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/analysis")
def analysis_route(case_id: str) -> dict:
    from app.services import get_analysis

    try:
        return get_analysis(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/timeline", response_model=TimelineResponse)
def timeline_route(case_id: str) -> TimelineResponse:
    try:
        return TimelineResponse.model_validate(timeline(case_id))
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/verify-integrity", response_model=IntegrityResponse)
def integrity_route(case_id: str) -> IntegrityResponse:
    try:
        return IntegrityResponse.model_validate(verify_integrity(case_id))
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/audit")
def audit_route(case_id: str) -> dict:
    try:
        return {"case_id": case_id, "audit_history": get_audit_history(case_id)}
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/notes", response_model=list[Note])
def list_notes_route(case_id: str) -> list[Note]:
    try:
        return [Note.model_validate(item) for item in list_notes(case_id)]
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/notes", response_model=Note, status_code=status.HTTP_201_CREATED)
def create_note_route(case_id: str, payload: NoteCreate) -> Note:
    try:
        created = create_note(
            case_id=case_id,
            title=payload.title,
            content=payload.content,
            note_type=payload.note_type,
            event_id=payload.event_id,
            metadata=payload.metadata,
        )
        return Note.model_validate(created)
    except CaseNotFound as exc:
        raise not_found(exc) from exc
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/demo/load", status_code=status.HTTP_201_CREATED)
def demo_load_route(payload: DemoLoadRequest | None = None) -> dict:
    dataset = payload.dataset if payload else "checkpoint4"
    try:
        return load_demo_case(dataset)
    except (ValueError, StorageUnavailable) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip() or None
    return None


@router.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def auth_register_route(payload: RegisterRequest) -> AuthResponse:
    try:
        result = register_user(payload.name, payload.email, payload.password, payload.remember)
        return AuthResponse.model_validate(result)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/auth/login", response_model=AuthResponse)
def auth_login_route(payload: LoginRequest) -> AuthResponse:
    try:
        result = login_user(payload.email, payload.password, payload.remember)
        return AuthResponse.model_validate(result)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/auth/me", response_model=AuthUser)
def auth_me_route(authorization: Annotated[str | None, Header()] = None) -> AuthUser:
    token = _extract_bearer(authorization)
    user = get_session_user(token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return AuthUser.model_validate(user)


@router.post("/auth/logout")
def auth_logout_route(authorization: Annotated[str | None, Header()] = None) -> dict:
    token = _extract_bearer(authorization)
    logout_session(token)
    return {"ok": True}


@router.get("/ai/status", response_model=AIStatusResponse)
def ai_status_route() -> AIStatusResponse:
    return get_ai_status()


@router.post("/cases/{case_id}/assistant/query", response_model=AssistantQueryResponse)
def assistant_query_route(case_id: str, payload: AssistantQueryRequest) -> AssistantQueryResponse:
    try:
        return query_assistant(case_id, payload)
    except CaseNotFound as exc:
        raise not_found(exc) from exc
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

