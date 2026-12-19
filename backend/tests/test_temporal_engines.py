from datetime import datetime, time, timezone

from app.models import Event
from app.temporal.correlation import CrossSourceEventCorrelationEngine
from app.temporal.drift import ClockDriftDetectionEngine
from app.temporal.normalization import SourceTimeConfig, TimestampNormalizationEngine
from app.temporal.suspicious import SuspiciousSequenceDetectionEngine
from app.temporal.validation import TimestampValidationEngine


def make_event(event_id, filename, timestamp, record, status="normalized"):
    return Event(
        event_id=event_id,
        case_id="case-1",
        evidence_id=f"e-{filename}",
        source_filename=filename,
        record_number=1,
        original_record=record,
        original_timestamp=timestamp,
        timestamp_field="timestamp",
        timestamp_status=status,
        normalized_timestamp_utc=datetime.fromisoformat(timestamp.replace("Z", "+00:00")) if status == "normalized" else None,
        timezone="UTC" if status == "normalized" else None,
    )


def test_normalization_never_guesses_ambiguous_slash_date():
    engine = TimestampNormalizationEngine()
    ambiguous = engine.normalize("12/19/2026 10:05:00", SourceTimeConfig("UTC"))
    assert ambiguous.parsing_status == "ambiguous"
    explicit = engine.normalize("12/19/2026 10:05:00", SourceTimeConfig("UTC", "MM/DD/YYYY"))
    assert explicit.parsing_status == "normalized"
    assert explicit.normalized_timestamp_utc == datetime(2026, 12, 19, 10, 5, tzinfo=timezone.utc)


def test_normalization_supports_unix_seconds_and_milliseconds():
    engine = TimestampNormalizationEngine()
    seconds = engine.normalize("1766138400")
    millis = engine.normalize("1766138400000")
    assert seconds.detected_format == "Unix seconds"
    assert millis.detected_format == "Unix milliseconds"
    assert seconds.normalized_timestamp_utc == millis.normalized_timestamp_utc


def test_validation_summary_reports_uncertainty():
    engine = TimestampNormalizationEngine()
    results = [engine.normalize("2026-12-19T10:00:00Z"), engine.normalize("2026-12-19 10:00:00")]
    summary = TimestampValidationEngine().summarize(results)
    assert summary == {"normalized": 1, "missing_timezone": 1}


def test_correlation_and_clock_drift_explain_matches():
    events = [
        make_event("a", "auth.csv", "2026-12-19T10:00:00+00:00", {"ip": "10.0.0.1", "user": "alice"}),
        make_event("b", "server.json", "2026-12-19T10:05:00+00:00", {"source_ip": "10.0.0.1", "username": "alice"}),
    ]
    correlations = CrossSourceEventCorrelationEngine().correlate(events)
    drifts = ClockDriftDetectionEngine().detect(events)
    assert len(correlations) == 1
    assert {item["field"] for item in correlations[0]["shared_identifiers"]} == {"ip_address", "username"}
    assert drifts[0]["estimated_clock_difference_seconds"] == 300
    assert "original evidence timestamps" in drifts[0]["warning"]


def test_suspicious_rules_return_evidence_references_and_not_crime_confirmation():
    events = [
        make_event("f1", "auth.csv", "2026-12-19T10:00:00+00:00", {"ip": "10.0.0.2", "action": "failed_login"}),
        make_event("f2", "auth.csv", "2026-12-19T10:01:00+00:00", {"ip": "10.0.0.2", "action": "failed_login"}),
        make_event("s1", "auth.csv", "2026-12-19T10:02:00+00:00", {"ip": "10.0.0.2", "action": "login_success"}),
        make_event("d1", "server.json", "2026-12-19T10:03:00+00:00", {"ip": "10.0.0.2", "action": "file_download"}),
    ]
    findings = SuspiciousSequenceDetectionEngine().detect(events, expected_window=(time(9), time(17)))
    rules = {finding["rule_name"] for finding in findings}
    assert "multiple_failed_logins_then_success" in rules
    assert "unusual_access_followed_by_download" in rules
    assert "failed_success_download_sequence" in rules
    assert all(finding["is_confirmed_crime"] is False for finding in findings)
    assert all(finding["original_source_references"] for finding in findings)

