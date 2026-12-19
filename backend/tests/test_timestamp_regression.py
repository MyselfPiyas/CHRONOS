import io
from datetime import datetime, timezone

from app.services import process_evidence
from app.temporal.normalization import TimestampNormalizationEngine


def test_iso8601_timezone_variants_normalize_to_utc():
    engine = TimestampNormalizationEngine()

    cases = [
        ("2026-12-20T09:00:00+05:30", datetime(2026, 12, 20, 3, 30, tzinfo=timezone.utc), "+05:30"),
        ("2026-12-20T09:00:00Z", datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc), "UTC"),
        ("2026-12-20T03:30:00+00:00", datetime(2026, 12, 20, 3, 30, tzinfo=timezone.utc), "+00:00"),
        ("2026-12-20T09:00:00.123+05:30", datetime(2026, 12, 20, 3, 30, 0, 123000, tzinfo=timezone.utc), "+05:30"),
    ]

    for value, expected_utc, expected_timezone in cases:
        result = engine.normalize(value)
        assert result.parsing_status == "normalized"
        assert result.warning is None
        assert result.normalized_timestamp_utc == expected_utc
        assert result.original_timestamp == value
        assert result.original_timezone == expected_timezone


def test_unix_seconds_and_milliseconds_remain_supported():
    engine = TimestampNormalizationEngine()
    seconds = engine.normalize("1797757200")
    milliseconds = engine.normalize("1797757200000")

    assert seconds.parsing_status == "normalized"
    assert milliseconds.parsing_status == "normalized"
    assert seconds.normalized_timestamp_utc == milliseconds.normalized_timestamp_utc


def test_missing_timezone_is_flagged_without_guessing():
    result = TimestampNormalizationEngine().normalize("2026-12-20T09:00:00")

    assert result.parsing_status == "missing_timezone"
    assert result.normalized_timestamp_utc is None
    assert "Timezone is missing" in (result.uncertainty or "")


def test_invalid_iso_timestamp_is_rejected():
    result = TimestampNormalizationEngine().normalize("2026-99-20T09:00:00+05:30")

    assert result.parsing_status == "invalid"
    assert result.warning == "Invalid ISO 8601 timestamp"


def test_bom_csv_with_sample_records_has_no_timestamp_warnings():
    csv_data = """\ufeff timestamp ,event,location
2026-12-20T09:00:00+05:30,Order received,Online store
2026-12-20T09:15:00+05:30,Order packed,Warehouse
2026-12-20T09:45:00+05:30,Package dispatched,Warehouse
2026-12-20T10:30:00+05:30,Package arrived,Distribution centre
2026-12-20T11:00:00+05:30,Out for delivery,Delivery route
2026-12-20T11:40:00+05:30,Package delivered,Customer address
""".encode()

    events, metadata = process_evidence("regression-case", "orders.csv", csv_data, None)

    assert metadata["record_count"] == 6
    assert len(events) == 6
    assert all(event.timestamp_status == "normalized" for event in events)
    assert all(event.parse_warning is None for event in events)
    assert [event.normalized_timestamp_utc for event in events] == [
        datetime(2026, 12, 20, 3, 30, tzinfo=timezone.utc),
        datetime(2026, 12, 20, 3, 45, tzinfo=timezone.utc),
        datetime(2026, 12, 20, 4, 15, tzinfo=timezone.utc),
        datetime(2026, 12, 20, 5, 0, tzinfo=timezone.utc),
        datetime(2026, 12, 20, 5, 30, tzinfo=timezone.utc),
        datetime(2026, 12, 20, 6, 10, tzinfo=timezone.utc),
    ]
    assert events[0].original_timestamp == "2026-12-20T09:00:00+05:30"


def test_sample_csv_upload_endpoint_returns_six_clean_events(client):
    case_id = client.post("/api/cases", json={"name": "Orders regression"}).json()["case_id"]
    csv_data = """timestamp,event,location
2026-12-20T09:00:00+05:30,Order received,Online store
2026-12-20T09:15:00+05:30,Order packed,Warehouse
2026-12-20T09:45:00+05:30,Package dispatched,Warehouse
2026-12-20T10:30:00+05:30,Package arrived,Distribution centre
2026-12-20T11:00:00+05:30,Out for delivery,Delivery route
2026-12-20T11:40:00+05:30,Package delivered,Customer address
"""

    response = client.post(
        f"/api/cases/{case_id}/upload",
        files={"files": ("orders.csv", io.BytesIO(csv_data.encode()), "text/csv")},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["accepted_files"] == 1
    assert body["created_events"] == 6
    assert body["rejected_files"] == []
    assert body["warnings"] == []

    events = client.get(f"/api/cases/{case_id}/events").json()
    assert len(events) == 6
    assert all(event["timestamp_status"] == "normalized" for event in events)
    assert all(event["parse_warning"] is None for event in events)
    assert events[0]["normalized_timestamp_utc"].startswith("2026-12-20T03:30:00")
