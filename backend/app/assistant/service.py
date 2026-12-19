from typing import Any

from pydantic import ValidationError

from app.assistant.cloud_client import (
    CloudAIClient,
    CloudAIInvalidResponse,
    CloudAITimeout,
    CloudAIUnavailable,
)
from app.assistant.models import (
    AIStatusResponse,
    AssistantLLMOutput,
    AssistantQueryRequest,
    AssistantQueryResponse,
    EvidenceReference,
)
from app.assistant.prompts import SYSTEM_PROMPT, build_user_prompt
from app.assistant.retrieval import retrieve_case_evidence
from app.config import get_settings
from app.models import Event
from app.services import get_case, record_audit
from app.storage import now_iso


def _build_client() -> CloudAIClient:
    settings = get_settings()
    return CloudAIClient(
        provider=settings.cloud_ai_provider,
        base_url=settings.cloud_ai_base_url,
        api_key=settings.cloud_ai_api_key or "",
        model=settings.cloud_ai_model,
        timeout_seconds=settings.chronos_ai_timeout_seconds,
    )


def get_ai_status() -> AIStatusResponse:
    settings = get_settings()
    provider_name = settings.cloud_ai_provider.strip().lower() or "gemini"
    if not settings.chronos_ai_enabled:
        return AIStatusResponse(
            enabled=False,
            provider=provider_name,
            available=False,
            model=None,
        )
    client = _build_client()
    available = client.is_configured()
    return AIStatusResponse(
        enabled=True,
        provider=provider_name,
        available=available,
        model=settings.cloud_ai_model if available else None,
    )


def _fallback_references(events_map: dict[str, Event], max_refs: int = 6) -> list[EvidenceReference]:
    refs: list[EvidenceReference] = []
    for event in list(events_map.values())[:max_refs]:
        ts_note = (
            f"Original timestamp: {event.original_timestamp!r} "
            f"(status: {event.timestamp_status}"
            + (f", UTC: {event.normalized_timestamp_utc.isoformat()}" if event.normalized_timestamp_utc else "")
            + ")."
        )
        refs.append(
            EvidenceReference(
                event_id=event.event_id,
                source_filename=event.source_filename,
                record_number=event.record_number,
                reason=ts_note,
            )
        )
    return refs


def _build_deterministic_summary(context: dict[str, Any]) -> str:
    analysis = context["deterministic_analysis"]
    events_count = len(context["events"])
    anomalies = analysis.get("suspicious_sequences") or []
    correlations = analysis.get("correlations") or []
    drift = analysis.get("clock_drift_hypotheses") or []
    unresolved = sum(
        1 for ev in context["events"] if ev.get("timestamp_status") != "normalized"
    )
    parts = [
        f"Retrieved {events_count} matching event(s) from this investigation.",
        f"Deterministic findings linked to these events: "
        f"{len(anomalies)} potential anomaly sequence(s), "
        f"{len(correlations)} correlation(s), and "
        f"{len(drift)} clock-drift hypothesis(es).",
    ]
    if unresolved:
        parts.append(
            f"{unresolved} retrieved event(s) have non-normalized or ambiguous timestamps — review parse warnings carefully."
        )
    if anomalies:
        top = anomalies[0]
        parts.append(
            f"Top flagged rule: {top.get('rule_name')} (severity: {top.get('severity')}) — {top.get('detection_reason')}"
        )
    parts.append("Deterministic findings remain authoritative; potential anomalies are not confirmed crimes.")
    return " ".join(parts)


def _record_assistant_audit(
    case_id: str,
    question: str,
    provider: str,
    model: str | None,
    retrieved_event_ids: list[str],
    fallback_used: bool,
    reason: str | None = None,
) -> None:
    record_audit(
        case_id,
        "assistant_query",
        f"Investigation assistant query processed via {provider}"
        + (" (fallback)" if fallback_used else "")
        + ".",
        {
            "case_id": case_id,
            "question": question.strip()[:500],
            "provider": provider,
            "model": model,
            "retrieved_event_ids": retrieved_event_ids,
            "response_timestamp": now_iso(),
            "fallback_used": fallback_used,
            **({"fallback_reason": reason} if reason else {}),
        },
    )


def _fallback_response(
    case_id: str,
    question: str,
    answer: str,
    events_map: dict[str, Event],
    limitations: list[str],
    confidence: str = "low",
    reason: str | None = None,
) -> AssistantQueryResponse:
    settings = get_settings()
    _record_assistant_audit(
        case_id=case_id,
        question=question,
        provider="fallback",
        model=settings.cloud_ai_model if settings.chronos_ai_enabled else None,
        retrieved_event_ids=list(events_map.keys()),
        fallback_used=True,
        reason=reason,
    )
    return AssistantQueryResponse(
        case_id=case_id,
        question=question,
        answer=answer,
        evidence_references=_fallback_references(events_map),
        limitations=limitations,
        confidence=confidence if confidence in {"low", "medium", "high"} else "low",  # type: ignore[arg-type]
        ai_generated=False,
        provider="fallback",
    )


def query_assistant(case_id: str, req: AssistantQueryRequest) -> AssistantQueryResponse:
    # Always validate the case exists (raises CaseNotFound -> HTTP 404).
    get_case(case_id)

    settings = get_settings()
    provider_name = settings.cloud_ai_provider.strip().lower() or "gemini"
    retrieved = retrieve_case_evidence(case_id, req)
    events_map: dict[str, Event] = retrieved.pop("retrieved_events_map")

    if not events_map:
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                "No evidence records in this investigation matched your question or metadata filters. "
                "Adjust the filters or upload relevant CSV/JSON logs first."
            ),
            events_map=events_map,
            limitations=["Insufficient matching evidence in the selected investigation."],
            confidence="low",
            reason="no_relevant_evidence",
        )

    summary = _build_deterministic_summary(retrieved)

    if not settings.chronos_ai_enabled:
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                "Cloud AI assistant is disabled (CHRONOS_AI_ENABLED=false). "
                f"Deterministic summary: {summary}"
            ),
            events_map=events_map,
            limitations=[
                "Cloud AI assistance is disabled by server configuration.",
                "Showing deterministic evidence summary only — verify against original records.",
            ],
            confidence="low",
            reason="ai_disabled",
        )

    client = _build_client()
    if not client.is_configured():
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                "Cloud AI API key is missing (set CLOUD_AI_API_KEY in backend/.env). "
                f"Deterministic summary: {summary}"
            ),
            events_map=events_map,
            limitations=[
                f"No API key configured for cloud provider '{provider_name}'.",
                "Showing deterministic evidence summary only.",
            ],
            confidence="low",
            reason="missing_api_key",
        )

    user_prompt = build_user_prompt(req.question, retrieved)

    try:
        raw_output = client.generate_json(SYSTEM_PROMPT, user_prompt)
        validated = AssistantLLMOutput.model_validate(raw_output)
    except CloudAITimeout:
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                f"The cloud AI provider ({provider_name}) timed out before completing a response. "
                f"Deterministic summary: {summary}"
            ),
            events_map=events_map,
            limitations=[
                f"Cloud AI request exceeded {settings.chronos_ai_timeout_seconds}s timeout.",
                "Showing deterministic evidence summary only.",
            ],
            confidence="low",
            reason="cloud_ai_timeout",
        )
    except CloudAIUnavailable:
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                f"Cloud AI provider ({provider_name}) is currently unavailable. "
                f"Deterministic summary: {summary}"
            ),
            events_map=events_map,
            limitations=[
                "Cloud AI endpoint could not be reached or rejected the request.",
                "Showing deterministic evidence summary only.",
            ],
            confidence="low",
            reason="cloud_ai_unavailable",
        )
    except (CloudAIInvalidResponse, ValidationError):
        return _fallback_response(
            case_id=case_id,
            question=req.question,
            answer=(
                "The cloud AI model returned an invalid or unverified response format, so it was rejected safely. "
                f"Deterministic summary: {summary}"
            ),
            events_map=events_map,
            limitations=[
                "Model output failed strict structured schema validation.",
                "Showing deterministic evidence summary only.",
            ],
            confidence="low",
            reason="invalid_model_output",
        )

    # Anti-hallucination guardrail: keep only citations pointing to actually retrieved events.
    verified_refs: list[EvidenceReference] = []
    for ref in validated.evidence_references:
        ev = events_map.get(ref.event_id)
        if ev is None:
            continue
        verified_refs.append(
            EvidenceReference(
                event_id=ev.event_id,
                source_filename=ev.source_filename,
                record_number=ev.record_number,
                reason=ref.reason,
            )
        )

    limitations = list(validated.limitations)
    if len(verified_refs) < len(validated.evidence_references):
        limitations.append("Some unverified or non-retrieved event citations were removed automatically.")
    if not verified_refs:
        verified_refs = _fallback_references(events_map, max_refs=4)
        limitations.append("Model did not cite valid retrieved event IDs; showing top matching evidence references.")

    _record_assistant_audit(
        case_id=case_id,
        question=req.question,
        provider=provider_name,
        model=settings.cloud_ai_model,
        retrieved_event_ids=list(events_map.keys()),
        fallback_used=False,
    )

    return AssistantQueryResponse(
        case_id=case_id,
        question=req.question,
        answer=validated.answer,
        evidence_references=verified_refs,
        limitations=limitations,
        confidence=validated.confidence,
        ai_generated=True,
        provider=provider_name,
    )
