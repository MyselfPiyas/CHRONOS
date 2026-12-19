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
    return TestClient(app)

