import re
from datetime import datetime, timezone
from typing import Any

from app.assistant.models import AssistantQueryRequest
from app.models import Event
from app.services import get_analysis, get_case, get_events

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "was", "were", "are",
    "why", "what", "when", "where", "which", "who", "how", "about", "into",
    "any", "all", "can", "you", "show", "tell", "explain", "flagged", "event",
    "events", "case", "log", "logs", "has", "have", "been", "there", "did",
}


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z0-9_.:/-]{2,}", text.lower())
        if tok not in _STOPWORDS
    }


def _to_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _extract_field_values(record: dict[str, Any], candidates: tuple[str, ...]) -> list[str]:
    values: list[str] = []
    for key, val in record.items():
        norm_key = str(key).strip().lower()
        if any(cand in norm_key for cand in candidates) and val is not None:
            values.append(str(val).strip().lower())
    return values


def _event_matches_filters(event: Event, req: AssistantQueryRequest) -> bool:
    if req.event_ids and event.event_id not in req.event_ids:
        return False

    if req.source_filenames:
        allowed_files = {name.strip().lower() for name in req.source_filenames if name.strip()}
        if allowed_files and event.source_filename.lower() not in allowed_files:
            return False

    start_utc = _to_utc(req.date_from)
    end_utc = _to_utc(req.date_to)
    if start_utc or end_utc:
        ev_utc = _to_utc(event.normalized_timestamp_utc)
        if ev_utc is None:
            return False
        if start_utc and ev_utc < start_utc:
            return False
        if end_utc and ev_utc > end_utc:
            return False

    record = event.original_record or {}
    checks: list[tuple[str | None, tuple[str, ...]]] = [
        (req.ip_address, ("ip", "src_ip", "dst_ip", "source_ip", "remote_addr", "client_ip")),
        (req.username, ("user", "username", "actor", "principal")),
        (req.account_id, ("account", "account_id", "uid")),
        (req.device_id, ("device", "device_id", "host", "hostname", "endpoint")),
        (req.session_id, ("session", "session_id", "sid")),
        (req.event_type, ("event_type", "action", "event", "activity", "type", "operation")),
    ]
    for needle, keys in checks:
        if needle and needle.strip():
            target = needle.strip().lower()
            candidates = _extract_field_values(record, keys)
            if not any(target in val for val in candidates):
                return False

    return True


def _serialize_event(event: Event) -> dict[str, Any]:
    return {
        "event_id": event.event_id,
        "source_filename": event.source_filename,
        "record_number": event.record_number,
        "original_timestamp": event.original_timestamp,
        "timestamp_field": event.timestamp_field,
        "normalized_timestamp_utc": (
            event.normalized_timestamp_utc.isoformat() if event.normalized_timestamp_utc else None
        ),
        "timestamp_status": event.timestamp_status,
        "timezone": event.timezone,
        "parse_warning": event.parse_warning,
        "original_record": event.original_record,
    }


def _score_event(
    event: Event,
    tokens: set[str],
    flagged_ids: set[str],
    correlated_ids: set[str],
) -> int:
    score = 0
    if event.event_id in flagged_ids:
        score += 6
    if event.event_id in correlated_ids:
        score += 3
    if event.timestamp_status != "normalized":
        score += 1

    if tokens:
        haystack = " ".join([
            event.event_id,
            event.source_filename,
            str(event.original_timestamp or ""),
            str(event.parse_warning or ""),
            " ".join(f"{k} {v}" for k, v in (event.original_record or {}).items()),
        ]).lower()
        for tok in tokens:
            if tok in haystack:
                score += 4
    return score


def retrieve_case_evidence(case_id: str, req: AssistantQueryRequest) -> dict[str, Any]:
    """
    Retrieve a bounded, read-only snapshot of evidence and deterministic findings
    strictly scoped to the requested investigation case.
    """
    case = get_case(case_id)
    events = get_events(case_id)
    analysis = get_analysis(case_id)

    anomalies: list[dict[str, Any]] = list(analysis.get("anomalies") or [])
    correlations: list[dict[str, Any]] = list(analysis.get("correlations") or [])
    clock_drift: list[dict[str, Any]] = list(analysis.get("clock_drift") or [])

    flagged_ids: set[str] = {
        eid
        for item in anomalies
        for eid in (item.get("relevant_event_ids") or [])
    }
    correlated_ids: set[str] = {
        eid
        for item in correlations
        for eid in (item.get("event_ids") or [])
    }

    filtered = [ev for ev in events if _event_matches_filters(ev, req)]
    tokens = _tokenize(req.question)

    ranked = sorted(
        filtered,
        key=lambda ev: (
            _score_event(ev, tokens, flagged_ids, correlated_ids),
            -(ev.record_number),
        ),
        reverse=True,
    )
    selected_events = ranked[: req.max_results]
    selected_ids = {ev.event_id for ev in selected_events}

    # Include only deterministic findings linked to the selected events
    # (or all if user asked a broad question with no explicit event filter).
    def _touches_selected(ids: list[str] | None) -> bool:
        if not ids:
            return False
        return any(eid in selected_ids for eid in ids)

    matched_anomalies = [
        {
            "finding_id": a.get("finding_id"),
            "rule_name": a.get("rule_name"),
            "severity": a.get("severity"),
            "relevant_event_ids": a.get("relevant_event_ids", []),
            "original_source_references": a.get("original_source_references", []),
            "detection_reason": a.get("detection_reason"),
            "confidence": a.get("confidence"),
            "confidence_explanation": a.get("confidence_explanation"),
            "is_confirmed_crime": False,
        }
        for a in anomalies
        if _touches_selected(a.get("relevant_event_ids"))
    ]
    matched_correlations = [
        {
            "relationship_id": c.get("relationship_id"),
            "event_ids": c.get("event_ids", []),
            "source_references": c.get("source_references", []),
            "shared_identifiers": c.get("shared_identifiers", []),
            "temporal_distance_seconds": c.get("temporal_distance_seconds"),
            "explanation": c.get("explanation"),
            "confidence": c.get("confidence"),
        }
        for c in correlations
        if _touches_selected(c.get("event_ids"))
    ]
    matched_drift = [
        {
            "event_ids": d.get("event_ids", []),
            "source_references": d.get("source_references", []),
            "matching_identifiers": d.get("matching_identifiers", []),
            "estimated_clock_difference_seconds": d.get("estimated_clock_difference_seconds"),
            "estimated_clock_difference_minutes": d.get("estimated_clock_difference_minutes"),
            "explanation": d.get("explanation"),
            "warning": d.get("warning"),
            "confidence": d.get("confidence"),
        }
        for d in clock_drift
        if _touches_selected(d.get("event_ids"))
    ]

    return {
        "case": {
            "case_id": case.case_id,
            "name": case.name,
            "total_events": len(events),
            "retrieved_events_count": len(selected_events),
        },
        "events": [_serialize_event(ev) for ev in selected_events],
        "deterministic_analysis": {
            "ordered_events": analysis.get("ordered_events", 0),
            "unresolved_events": analysis.get("unresolved_events", 0),
            "timestamp_validation": analysis.get("timestamp_validation", {}),
            "suspicious_sequences": matched_anomalies,
            "correlations": matched_correlations,
            "clock_drift_hypotheses": matched_drift,
        },
        "retrieved_events_map": {ev.event_id: ev for ev in selected_events},
    }
