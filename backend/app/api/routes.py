import json
import logging
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile, status
from fastapi.responses import RedirectResponse

from app.assistant import get_ai_status, query_assistant
from app.assistant.models import (
    AIStatusResponse,
    AssistantQueryRequest,
    AssistantQueryResponse,
)
from app.auth import (
    consume_oauth_state,
    create_oauth_state,
    get_session_user,
    login_user,
    logout_session,
    oauth_upsert_user,
    register_user,
)
from app.config import get_settings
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


def require_user(authorization: str | None) -> AuthUser:
    user = get_session_user(_extract_bearer(authorization))
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required")
    return AuthUser.model_validate(user)


def require_owned_case(case_id: str, user: AuthUser) -> Case:
    try:
        case = get_case(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc
    if case.owner_id != user.user_id:
        raise HTTPException(status_code=404, detail="Case not found")
    return case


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
def create_case_route(payload: CaseCreate, authorization: Annotated[str | None, Header()] = None) -> Case:
    user = require_user(authorization)
    try:
        return create_case(payload.name, payload.description, user.user_id)
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/cases", response_model=list[Case])
def list_cases_route(authorization: Annotated[str | None, Header()] = None) -> list[Case]:
    user = require_user(authorization)
    try:
        return list_cases(user.user_id)
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/cases/{case_id}", response_model=Case)
def get_case_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> Case:
    user = require_user(authorization)
    try:
        return require_owned_case(case_id, user)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/upload", response_model=UploadResult)
async def upload_route(
    case_id: str,
    files: Annotated[list[UploadFile], File(...)],
    source_timezones: Annotated[str | None, Form()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> UploadResult:
    user = require_user(authorization)
    require_owned_case(case_id, user)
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
def events_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> list[Event]:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return get_events(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/reconstruct")
def reconstruct_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> dict:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return reconstruct(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/analysis")
def analysis_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> dict:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    from app.services import get_analysis

    try:
        return get_analysis(case_id)
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/timeline", response_model=TimelineResponse)
def timeline_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> TimelineResponse:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return TimelineResponse.model_validate(timeline(case_id))
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/verify-integrity", response_model=IntegrityResponse)
def integrity_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> IntegrityResponse:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return IntegrityResponse.model_validate(verify_integrity(case_id))
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/audit")
def audit_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> dict:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return {"case_id": case_id, "audit_history": get_audit_history(case_id)}
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.get("/cases/{case_id}/notes", response_model=list[Note])
def list_notes_route(case_id: str, authorization: Annotated[str | None, Header()] = None) -> list[Note]:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return [Note.model_validate(item) for item in list_notes(case_id)]
    except CaseNotFound as exc:
        raise not_found(exc) from exc


@router.post("/cases/{case_id}/notes", response_model=Note, status_code=status.HTTP_201_CREATED)
def create_note_route(case_id: str, payload: NoteCreate, authorization: Annotated[str | None, Header()] = None) -> Note:
    user = require_user(authorization)
    require_owned_case(case_id, user)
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
def demo_load_route(payload: DemoLoadRequest | None = None, authorization: Annotated[str | None, Header()] = None) -> dict:
    user = require_user(authorization)
    dataset = payload.dataset if payload else "checkpoint4"
    try:
        return load_demo_case(dataset, user.user_id)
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
    return require_user(authorization)


@router.post("/auth/logout")
def auth_logout_route(authorization: Annotated[str | None, Header()] = None) -> dict:
    token = _extract_bearer(authorization)
    logout_session(token)
    return {"ok": True}


def _oauth_error_redirect(message: str) -> RedirectResponse:
    base = get_settings().frontend_base_url.rstrip("/")
    return RedirectResponse(url=f"{base}/sign-in?{urlencode({'oauth_error': message})}", status_code=302)


@router.get("/auth/oauth/providers")
def oauth_providers_route() -> dict[str, bool]:
    s = get_settings()
    return {
        "google": bool(s.google_client_id and s.google_client_secret),
        "github": bool(s.github_client_id and s.github_client_secret),
    }


@router.get("/auth/oauth/{provider}/start")
def oauth_start_route(provider: str, redirect_to: Annotated[str, Query()] = "/dashboard"):
    s = get_settings()
    prov = provider.strip().lower()
    if prov == "google":
        if not (s.google_client_id and s.google_client_secret):
            raise HTTPException(
                status_code=503,
                detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
            )
        state = create_oauth_state("google", redirect_to)
        params = {
            "client_id": s.google_client_id,
            "redirect_uri": s.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "prompt": "select_account",
        }
        return RedirectResponse(
            url=f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}",
            status_code=302,
        )

    if prov == "github":
        if not (s.github_client_id and s.github_client_secret):
            raise HTTPException(
                status_code=503,
                detail="GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend/.env.",
            )
        state = create_oauth_state("github", redirect_to)
        params = {
            "client_id": s.github_client_id,
            "redirect_uri": s.github_redirect_uri,
            "scope": "read:user user:email",
            "state": state,
        }
        return RedirectResponse(
            url=f"https://github.com/login/oauth/authorize?{urlencode(params)}",
            status_code=302,
        )

    raise HTTPException(status_code=404, detail=f"Unsupported OAuth provider: {provider}")


@router.get("/auth/oauth/{provider}/callback")
def oauth_callback_route(
    provider: str,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
):
    prov = provider.strip().lower()
    if error:
        return _oauth_error_redirect(f"{prov.title()} sign-in was cancelled or denied.")
    if not code or not state:
        return _oauth_error_redirect("Missing OAuth authorization code or state.")

    redirect_to = consume_oauth_state(state, prov)
    if redirect_to is None:
        return _oauth_error_redirect("Invalid or expired OAuth state. Please try again.")

    s = get_settings()
    try:
        with httpx.Client(timeout=15.0) as client:
            if prov == "google":
                if not (s.google_client_id and s.google_client_secret):
                    return _oauth_error_redirect("Google OAuth is not configured on the server.")
                tok_res = client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "code": code,
                        "client_id": s.google_client_id,
                        "client_secret": s.google_client_secret,
                        "redirect_uri": s.google_redirect_uri,
                        "grant_type": "authorization_code",
                    },
                )
                if tok_res.status_code >= 400:
                    return _oauth_error_redirect("Failed to exchange Google authorization code.")
                access_token = tok_res.json().get("access_token")
                info_res = client.get(
                    "https://www.googleapis.com/oauth2/v3/userinfo",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if info_res.status_code >= 400:
                    return _oauth_error_redirect("Failed to retrieve Google account profile.")
                profile = info_res.json()
                email = profile.get("email") or ""
                name = profile.get("name") or email.split("@")[0]

            elif prov == "github":
                if not (s.github_client_id and s.github_client_secret):
                    return _oauth_error_redirect("GitHub OAuth is not configured on the server.")
                tok_res = client.post(
                    "https://github.com/login/oauth/access_token",
                    headers={"Accept": "application/json"},
                    data={
                        "client_id": s.github_client_id,
                        "client_secret": s.github_client_secret,
                        "code": code,
                        "redirect_uri": s.github_redirect_uri,
                    },
                )
                if tok_res.status_code >= 400:
                    return _oauth_error_redirect("Failed to exchange GitHub authorization code.")
                access_token = tok_res.json().get("access_token")
                gh_headers = {
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                }
                user_res = client.get("https://api.github.com/user", headers=gh_headers)
                if user_res.status_code >= 400:
                    return _oauth_error_redirect("Failed to retrieve GitHub account profile.")
                profile = user_res.json()
                email = profile.get("email") or ""
                name = profile.get("name") or profile.get("login") or ""
                if not email:
                    emails_res = client.get("https://api.github.com/user/emails", headers=gh_headers)
                    if emails_res.status_code == 200:
                        items = emails_res.json()
                        primary = next(
                            (item for item in items if item.get("primary") and item.get("verified")),
                            next((item for item in items if item.get("verified")), None),
                        )
                        if primary:
                            email = primary.get("email") or ""
            else:
                return _oauth_error_redirect(f"Unsupported OAuth provider: {provider}")
    except httpx.HTTPError:
        return _oauth_error_redirect(f"Unable to reach {prov.title()} OAuth service.")

    if not email:
        return _oauth_error_redirect(f"{prov.title()} did not provide a verified email address.")

    try:
        auth_result = oauth_upsert_user(prov, email, name, remember=True)
    except (ValueError, StorageUnavailable) as exc:
        return _oauth_error_redirect(str(exc))

    base = s.frontend_base_url.rstrip("/")
    qs = urlencode({"oauth_token": auth_result["token"], "redirect": redirect_to})
    return RedirectResponse(url=f"{base}/sign-in?{qs}", status_code=302)


@router.get("/ai/status", response_model=AIStatusResponse)
def ai_status_route() -> AIStatusResponse:
    return get_ai_status()


@router.post("/cases/{case_id}/assistant/query", response_model=AssistantQueryResponse)
def assistant_query_route(case_id: str, payload: AssistantQueryRequest, authorization: Annotated[str | None, Header()] = None) -> AssistantQueryResponse:
    user = require_user(authorization)
    require_owned_case(case_id, user)
    try:
        return query_assistant(case_id, payload)
    except CaseNotFound as exc:
        raise not_found(exc) from exc
    except StorageUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

