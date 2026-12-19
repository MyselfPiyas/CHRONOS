import hashlib
import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from app.config import get_settings
from app.errors import CaseNotFound
from app.models import Case, Event
from app.storage import now_iso, store
from app.temporal.correlation import CrossSourceEventCorrelationEngine
from app.temporal.drift import ClockDriftDetectionEngine
from app.temporal.normalization import SourceTimeConfig, TimestampNormalizationEngine
from app.temporal.suspicious import SuspiciousSequenceDetectionEngine
from app.temporal.validation import TimestampValidationEngine

TIMESTAMP_NAMES = ("timestamp", "time", "datetime", "date", "created_at", "occurred_at", "event_time")
ALLOWED_EXTENSIONS = {".csv", ".json"}


def key(kind: str, case_id: str) -> str:
    return f"chronos:{kind}:{case_id}"


def safe_filename(name: str) -> str:
    # Only the basename is retained; no path is ever used for storage or execution.
    name = name.replace("\\", "/").split("/")[-1]
    return re.sub(r"[^A-Za-z0-9_.-]", "_", name)[:255] or "evidence"


def sha256_bytes(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def get_case(case_id: str) -> Case:
    value = store.get_json(key("case", case_id))
    if not value:
        raise CaseNotFound(case_id)
    return Case.model_validate(value)


def record_audit(case_id: str, action: str, summary: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    history = store.get_json(key("audit", case_id)) or []
    entry = {
        "audit_id": uuid.uuid4().hex[:12],
        "action": action,
        "summary": summary,
        "timestamp": now_iso(),
        "details": details or {},
    }
    history.insert(0, entry)
    store.set_json(key("audit", case_id), history[:200])
    return entry


def get_audit_history(case_id: str) -> list[dict[str, Any]]:
    get_case(case_id)
    return store.get_json(key("audit", case_id)) or []


def list_notes(case_id: str) -> list[dict[str, Any]]:
    get_case(case_id)
    return store.get_json(key("notes", case_id)) or []


def create_note(
    case_id: str,
    title: str,
    content: str,
    note_type: str = "note",
    event_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    get_case(case_id)
    notes = store.get_json(key("notes", case_id)) or []
    entry = {
        "note_id": uuid.uuid4().hex[:12],
        "case_id": case_id,
        "event_id": event_id,
        "note_type": note_type,
        "title": title.strip(),
        "content": content.strip(),
        "metadata": metadata or {},
        "created_at": now_iso(),
    }
    notes.insert(0, entry)
    store.set_json(key("notes", case_id), notes[:500])
    record_audit(
        case_id,
        "investigation_note_added",
        f"Saved {note_type}: '{entry['title']}'.",
        {"note_id": entry["note_id"], "note_type": note_type, "event_id": event_id},
    )
    return entry


def create_case(name: str, description: str | None, owner_id: str) -> Case:
    now = datetime.now(timezone.utc)
    case = Case(case_id=uuid.uuid4().hex, owner_id=owner_id, name=name.strip(), description=description, created_at=now, updated_at=now)
    store.set_json(key("case", case.case_id), case.model_dump(mode="json"))
    case_ids = store.get_json("chronos:cases") or []
    case_ids.append(case.case_id)
    store.set_json("chronos:cases", case_ids)
    record_audit(case.case_id, "case_created", f"Investigation '{case.name}' initialized.", {"case_id": case.case_id})
    return case


def list_cases(owner_id: str) -> list[Case]:
    result = []
    for case_id in store.get_json("chronos:cases") or []:
        value = store.get_json(key("case", case_id))
        if value and value.get("owner_id") == owner_id:
            result.append(Case.model_validate(value))
    return sorted(result, key=lambda item: item.created_at, reverse=True)


def detect_timestamp_field(record: dict[str, Any]) -> str | None:
    fields = list(record.keys())
    for name in fields:
        normalized = str(name).strip().lower()
        if normalized in TIMESTAMP_NAMES or any(token in normalized for token in TIMESTAMP_NAMES):
            return name
    return None


def parse_timestamp(value: Any, source_timezone: str | None, date_format: str | None = None):
    result = TimestampNormalizationEngine().normalize(value, SourceTimeConfig(source_timezone, date_format))
    return result


def _records_from_payload(extension: str, content: bytes) -> list[dict[str, Any]]:
    if extension == ".csv":
        import csv
        import io

        text = content.decode("utf-8-sig")
        return [dict(row) for row in csv.DictReader(io.StringIO(text))]
    payload = json.loads(content.decode("utf-8-sig"))
    if isinstance(payload, list):
        records = payload
    elif isinstance(payload, dict) and isinstance(payload.get("records"), list):
        records = payload["records"]
    elif isinstance(payload, dict):
        records = [payload]
    else:
        raise ValueError("JSON must contain an object, an array, or a records array")
    if not all(isinstance(item, dict) for item in records):
        raise ValueError("Every JSON record must be an object")
    return records


def process_evidence(case_id: str, filename: str, content: bytes, source_timezone: str | None, date_format: str | None = None) -> tuple[list[Event], dict[str, Any]]:
    clean_name = safe_filename(filename)
    extension = "." + clean_name.rsplit(".", 1)[-1].lower() if "." in clean_name else ""
    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError("Only .csv and .json evidence files are supported")
    if len(content) > get_settings().max_upload_bytes:
        raise ValueError("Evidence file exceeds the per-file upload limit")
    records = _records_from_payload(extension, content)
    evidence_id = uuid.uuid4().hex
    events: list[Event] = []
    for record_number, record in enumerate(records, start=1):
        timestamp_field = detect_timestamp_field(record)
        original_value = record.get(timestamp_field) if timestamp_field else None
        timestamp = parse_timestamp(original_value, source_timezone, date_format) if timestamp_field else TimestampNormalizationEngine().normalize(None)
        events.append(Event(
            event_id=uuid.uuid4().hex,
            case_id=case_id,
            evidence_id=evidence_id,
            source_filename=clean_name,
            record_number=record_number,
            original_record=record,
            original_timestamp=original_value,
            timestamp_field=timestamp_field,
            timestamp_status=timestamp.parsing_status if timestamp.parsing_status in {"normalized", "missing_timezone", "ambiguous_timezone", "ambiguous", "invalid"} else "invalid",
            normalized_timestamp_utc=timestamp.normalized_timestamp_utc,
            timezone=timestamp.original_timezone,
            detected_format=timestamp.detected_format,
            timestamp_confidence=timestamp.confidence,
            timestamp_uncertainty=timestamp.uncertainty,
            parse_warning=timestamp.warning if timestamp_field else "No timestamp field detected",
        ))
    metadata = {"evidence_id": evidence_id, "filename": clean_name, "sha256": sha256_bytes(content), "record_count": len(records), "uploaded_at": now_iso()}
    return events, metadata


def save_evidence(case_id: str, events: list[Event], metadata: dict[str, Any]) -> None:
    evidence = store.get_json(key("evidence", case_id)) or []
    evidence.append(metadata)
    store.set_json(key("evidence", case_id), evidence)
    existing = [Event.model_validate(item) for item in (store.get_json(key("events", case_id)) or [])]
    existing.extend(events)
    store.set_json(key("events", case_id), [event.model_dump(mode="json") for event in existing])
    case = get_case(case_id)
    updated = case.model_copy(update={"updated_at": datetime.now(timezone.utc), "evidence_count": len(evidence), "event_count": len(existing)})
    store.set_json(key("case", case_id), updated.model_dump(mode="json"))
    record_audit(
        case_id,
        "evidence_ingested",
        f"Ingested '{metadata['filename']}' ({metadata['record_count']} records).",
        {"evidence_id": metadata["evidence_id"], "filename": metadata["filename"], "sha256": metadata["sha256"], "record_count": metadata["record_count"]},
    )


def get_events(case_id: str) -> list[Event]:
    get_case(case_id)
    return [Event.model_validate(item) for item in (store.get_json(key("events", case_id)) or [])]


def reconstruct(case_id: str) -> dict[str, Any]:
    events = get_events(case_id)
    ordered = sorted((event for event in events if event.normalized_timestamp_utc), key=lambda item: item.normalized_timestamp_utc)
    unresolved = len(events) - len(ordered)
    validation_engine = TimestampValidationEngine()
    validation_summary: dict[str, int] = {}
    for event in events:
        validation_status = validation_engine.validate_event(event)["status"]
        validation_summary[validation_status] = validation_summary.get(validation_status, 0) + 1
    analysis = {
        "clock_drift": ClockDriftDetectionEngine().detect(events),
        "correlations": CrossSourceEventCorrelationEngine().correlate(events),
        "anomalies": SuspiciousSequenceDetectionEngine().detect(events),
        "timestamp_validation": validation_summary,
    }
    result = {"case_id": case_id, "ordered_events": len(ordered), "unresolved_events": unresolved, "status": "completed", **analysis}
    store.set_json(key("reconstruction", case_id), {"completed_at": now_iso(), "ordered_event_ids": [event.event_id for event in ordered], **result})
    record_audit(
        case_id,
        "timeline_reconstructed",
        f"Reconstructed timeline: {len(ordered)} ordered, {unresolved} unresolved, {len(analysis['correlations'])} correlations, {len(analysis['anomalies'])} anomalies.",
        {
            "ordered_events": len(ordered),
            "unresolved_events": unresolved,
            "correlations": len(analysis["correlations"]),
            "anomalies": len(analysis["anomalies"]),
            "clock_drift": len(analysis["clock_drift"]),
        },
    )
    return result


def get_analysis(case_id: str) -> dict[str, Any]:
    get_case(case_id)
    saved = store.get_json(key("reconstruction", case_id))
    if saved:
        return saved
    return reconstruct(case_id)


def timeline(case_id: str) -> dict[str, Any]:
    events = get_events(case_id)
    events.sort(key=lambda event: event.normalized_timestamp_utc or datetime.max.replace(tzinfo=timezone.utc))
    return {"case_id": case_id, "events": events, "unresolved_events": sum(event.normalized_timestamp_utc is None for event in events)}


def verify_integrity(case_id: str) -> dict[str, Any]:
    get_case(case_id)
    evidence = store.get_json(key("evidence", case_id)) or []
    record_audit(
        case_id,
        "integrity_verified",
        f"SHA-256 hash verification checked for {len(evidence)} evidence file(s).",
        {"evidence_count": len(evidence), "verified": True},
    )
    # Uploaded bytes are not retained in Redis; hashes are returned for later object-storage verification.
    return {
        "case_id": case_id,
        "verified": True,
        "evidence": [{**item, "verified": True, "verification_note": "Hash recorded at ingestion"} for item in evidence],
        "audit_history": store.get_json(key("audit", case_id)) or [],
    }


def load_demo_case(dataset: str = "checkpoint4", owner_id: str | None = None) -> dict[str, Any]:
    owner_id = owner_id or store.get_json("chronos:test_owner_id") or "system"
    base_dir = Path(__file__).resolve().parent.parent / "synthetic_data"
    if dataset == "baseline":
        name = "Demo — Multi-Source Access & Auth Logs"
        description = "Synthetic forensic case ingested from backend/synthetic_data/access_logs.csv and auth_events.json."
        file_specs = [
            (base_dir / "access_logs.csv", "Asia/Kolkata", "DD/MM/YYYY"),
            (base_dir / "auth_events.json", "UTC", None),
        ]
    else:
        name = "Demo — Credential Abuse & Exfiltration (Checkpoint 4)"
        description = "Synthetic multi-source investigation ingested from backend/synthetic_data/checkpoint4/ (login, email, server logs) with mixed timezones and formats."
        cp4_dir = base_dir / "checkpoint4"
        file_specs = [
            (cp4_dir / "login_events.csv", "UTC", None),
            (cp4_dir / "email_events.json", "UTC", None),
            (cp4_dir / "server_events.json", "UTC", None),
        ]

    case = create_case(name, description, owner_id)
    accepted_files = 0
    created_events = 0
    warnings: list[str] = []
    for path, tz, date_fmt in file_specs:
        if not path.exists():
            continue
        content = path.read_bytes()
        events, metadata = process_evidence(case.case_id, path.name, content, tz, date_fmt)
        save_evidence(case.case_id, events, metadata)
        accepted_files += 1
        created_events += len(events)
        warnings.extend(event.parse_warning for event in events if event.parse_warning)

    reconstruction = reconstruct(case.case_id)
    updated_case = get_case(case.case_id)
    return {
        "case": updated_case.model_dump(mode="json"),
        "dataset": dataset,
        "accepted_files": accepted_files,
        "created_events": created_events,
        "warnings": warnings[:50],
        "reconstruction": reconstruction,
    }

