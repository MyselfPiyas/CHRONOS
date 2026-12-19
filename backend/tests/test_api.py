import io
import json


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["storage_mode"] == "memory_fallback"
    assert response.json()["redis"] is False


def test_case_lifecycle_and_upload(client):
    created = client.post("/api/cases", json={"name": "Unauthorized access", "description": "Demo"})
    assert created.status_code == 201
    case_id = created.json()["case_id"]
    assert client.get("/api/cases").status_code == 200
    assert client.get(f"/api/cases/{case_id}").status_code == 200

    csv_data = "event_time,user,action\n2026-12-19T10:00:00+05:30,alice,login\n12/19/2026 10:05:00,bob,failed_login\ninvalid,charlie,logout\n"
    response = client.post(
        f"/api/cases/{case_id}/upload",
        files={"files": ("access.csv", io.BytesIO(csv_data.encode()), "text/csv")},
        data={"source_timezones": json.dumps({"access.csv": {"timezone": "Asia/Kolkata", "date_format": "MM/DD/YYYY"}})},
    )
    assert response.status_code == 200
    assert response.json()["created_events"] == 3
    events = client.get(f"/api/cases/{case_id}/events").json()
    assert events[0]["original_timestamp"] == "2026-12-19T10:00:00+05:30"
    assert events[1]["timestamp_status"] == "normalized"
    assert events[2]["timestamp_status"] == "invalid"

    reconstruction = client.post(f"/api/cases/{case_id}/reconstruct").json()
    assert reconstruction["unresolved_events"] == 1
    assert {"clock_drift", "correlations", "anomalies", "timestamp_validation"} <= reconstruction.keys()
    assert client.get(f"/api/cases/{case_id}/analysis").status_code == 200
    timeline = client.get(f"/api/cases/{case_id}/timeline").json()
    assert timeline["unresolved_events"] == 1
    assert client.post(f"/api/cases/{case_id}/verify-integrity").json()["verified"] is True


def test_json_unzoned_timestamp_is_flagged(client):
    case_id = client.post("/api/cases", json={"name": "Timezone test"}).json()["case_id"]
    payload = [{"timestamp": "2026-12-19 10:00:00", "host": "workstation-1"}, {"timestamp": 1766138400, "host": "server-1"}]
    response = client.post(
        f"/api/cases/{case_id}/upload",
        files={"files": ("events.json", io.BytesIO(json.dumps(payload).encode()), "application/json")},
    )
    assert response.status_code == 200
    events = client.get(f"/api/cases/{case_id}/events").json()
    assert events[0]["timestamp_status"] == "missing_timezone"
    assert events[1]["timestamp_status"] == "normalized"


def test_rejects_unsupported_extension(client):
    case_id = client.post("/api/cases", json={"name": "Validation"}).json()["case_id"]
    response = client.post(f"/api/cases/{case_id}/upload", files={"files": ("payload.exe", io.BytesIO(b"MZ"), "application/octet-stream")})
    assert response.status_code == 200
    assert response.json()["accepted_files"] == 0
    assert "supported" in response.json()["rejected_files"][0]["reason"]

