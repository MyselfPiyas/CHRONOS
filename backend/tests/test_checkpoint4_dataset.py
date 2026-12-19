import io
import json
from pathlib import Path

from app.services import process_evidence
from app.temporal.correlation import CrossSourceEventCorrelationEngine
from app.temporal.suspicious import SuspiciousSequenceDetectionEngine


DATASET = Path(__file__).parents[1] / "synthetic_data" / "checkpoint4"


def test_checkpoint4_reads_all_30_events_and_detects_patterns():
    files = [
        ("login_events.csv", (DATASET / "login_events.csv").read_bytes(), "Asia/Kolkata", "DD/MM/YYYY"),
        ("email_events.json", (DATASET / "email_events.json").read_bytes(), "UTC", "MM/DD/YYYY"),
        ("server_events.json", (DATASET / "server_events.json").read_bytes(), "UTC", None),
    ]
    all_events = []
    for filename, content, timezone_name, date_format in files:
        events, _ = process_evidence("checkpoint4", filename, content, timezone_name, date_format)
        assert len(events) == 10
        all_events.extend(events)

    assert len(all_events) == 30
    assert all(event.original_record for event in all_events)
    assert {event.source_filename for event in all_events} == {"login_events.csv", "email_events.json", "server_events.json"}
    assert any(event.timestamp_status == "ambiguous" for event in all_events)
    assert sum(event.normalized_timestamp_utc is not None for event in all_events) == 27
    assert sum(event.timestamp_status == "invalid" for event in all_events) == 2

    ordered = sorted((event for event in all_events if event.normalized_timestamp_utc), key=lambda item: item.normalized_timestamp_utc)
    assert ordered[0].normalized_timestamp_utc <= ordered[-1].normalized_timestamp_utc

    relationships = CrossSourceEventCorrelationEngine().correlate(all_events)
    assert relationships
    assert any("ip_address" in {item["field"] for item in relationship["shared_identifiers"]} for relationship in relationships)

    findings = SuspiciousSequenceDetectionEngine().detect(all_events)
    rules = {finding["rule_name"] for finding in findings}
    assert "multiple_failed_logins_then_success" in rules
    assert "unusual_access_followed_by_download" in rules
    assert all(finding["is_confirmed_crime"] is False for finding in findings)


def test_checkpoint4_uploads_all_files_through_api(client):
    case_id = client.post("/api/cases", json={"name": "Checkpoint 4 synthetic investigation"}).json()["case_id"]
    files = [
        ("files", ("login_events.csv", io.BytesIO((DATASET / "login_events.csv").read_bytes()), "text/csv")),
        ("files", ("email_events.json", io.BytesIO((DATASET / "email_events.json").read_bytes()), "application/json")),
        ("files", ("server_events.json", io.BytesIO((DATASET / "server_events.json").read_bytes()), "application/json")),
    ]
    config = {
        "login_events.csv": {"timezone": "Asia/Kolkata", "date_format": "DD/MM/YYYY"},
        "email_events.json": {"timezone": "UTC", "date_format": "MM/DD/YYYY"},
        "server_events.json": {"timezone": "UTC"},
    }
    response = client.post(f"/api/cases/{case_id}/upload", files=files, data={"source_timezones": json.dumps(config)})
    assert response.status_code == 200
    assert response.json()["accepted_files"] == 3
    assert response.json()["created_events"] == 30
    assert len(client.get(f"/api/cases/{case_id}/events").json()) == 30
    analysis = client.post(f"/api/cases/{case_id}/reconstruct").json()
    assert analysis["ordered_events"] == 27
    assert analysis["anomalies"]
    assert analysis["correlations"]

