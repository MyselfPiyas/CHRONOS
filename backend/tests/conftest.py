import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.storage import MemoryStore, store


@pytest.fixture(autouse=True)
def reset_store():
    store.redis = None
    store.memory = MemoryStore()
    yield


@pytest.fixture
def client():
    client = TestClient(app)
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Test Investigator",
            "email": "investigator@example.test",
            "password": "TestPass123!",
            "remember": True,
        },
    )
    token = response.json()["token"]
    store.set_json("chronos:test_owner_id", response.json()["user"]["user_id"])
    client.headers.update({"Authorization": f"Bearer {token}"})
    return client

