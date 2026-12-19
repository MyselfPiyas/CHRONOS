from fastapi.testclient import TestClient

from app.main import app


def test_users_cannot_read_each_others_cases(client):
    created = client.post("/api/cases", json={"name": "Private investigation"})
    assert created.status_code == 201
    case_id = created.json()["case_id"]

    other = TestClient(app)
    auth = other.post(
        "/api/auth/register",
        json={
            "name": "Other Investigator",
            "email": "other@example.test",
            "password": "OtherPass123!",
            "remember": True,
        },
    )
    other.headers.update({"Authorization": f"Bearer {auth.json()['token']}"})

    assert other.get("/api/cases").json() == []
    assert other.get(f"/api/cases/{case_id}").status_code == 404
    assert other.get(f"/api/cases/{case_id}/events").status_code == 404
    assert other.post(f"/api/cases/{case_id}/reconstruct").status_code == 404


def test_case_endpoints_require_authentication():
    client = TestClient(app)
    assert client.get("/api/cases").status_code == 401
    assert client.post("/api/cases", json={"name": "Private"}).status_code == 401
