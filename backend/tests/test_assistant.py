import json
from copy import deepcopy

import pytest

from app.assistant.cloud_client import (
    CloudAIClient,
    CloudAIInvalidResponse,
    CloudAITimeout,
    CloudAIUnavailable,
)
from app.assistant.prompts import build_user_prompt
from app.config import get_settings
from app.services import get_analysis, get_audit_history, get_events, load_demo_case


def _set_ai_env(
    monkeypatch,
    enabled: bool = True,
    provider: str = "gemini",
    api_key: str = "test-cloud-key-123",
    model: str = "gemini-2.0-flash",
    timeout: str = "30",
):
    monkeypatch.setenv("CHRONOS_AI_ENABLED", "true" if enabled else "false")
    monkeypatch.setenv("CLOUD_AI_PROVIDER", provider)
    monkeypatch.setenv(
        "CLOUD_AI_BASE_URL",
        "https://integrate.api.nvidia.com/v1"
        if provider == "nvidia"
        else "https://generativelanguage.googleapis.com/v1beta",
    )
    monkeypatch.setenv("CLOUD_AI_API_KEY", api_key)
    monkeypatch.setenv("CLOUD_AI_MODEL", model)
    monkeypatch.setenv("CHRONOS_AI_TIMEOUT_SECONDS", timeout)
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def clear_settings_cache():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_ai_status_disabled_by_default(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=False)
    res = client.get("/api/ai/status")
    assert res.status_code == 200
    assert res.json() == {
        "enabled": False,
        "provider": "gemini",
        "available": False,
        "model": None,
    }


def test_ai_status_enabled_but_missing_key(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True, api_key="")
    res = client.get("/api/ai/status")
    assert res.status_code == 200
    assert res.json() == {
        "enabled": True,
        "provider": "gemini",
        "available": False,
        "model": None,
    }


def test_ai_status_enabled_and_available(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True, provider="gemini", model="gemini-2.0-flash")
    res = client.get("/api/ai/status")
    assert res.status_code == 200
    assert res.json() == {
        "enabled": True,
        "provider": "gemini",
        "available": True,
        "model": "gemini-2.0-flash",
    }


def test_query_case_not_found(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=False)
    res = client.post(
        "/api/cases/nonexistent-case-id/assistant/query",
        json={"question": "Why was this flagged?"},
    )
    assert res.status_code == 404


def test_query_ai_disabled_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=False)
    loaded = load_demo_case("baseline")
    case_id = loaded["case"]["case_id"]

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "What happened in these logs?", "max_results": 8},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["case_id"] == case_id
    assert data["provider"] == "fallback"
    assert data["ai_generated"] is False
    assert data["confidence"] == "low"
    assert "disabled" in data["answer"].lower()
    assert len(data["evidence_references"]) > 0
    assert any("disabled" in lim.lower() for lim in data["limitations"])

    audit = get_audit_history(case_id)
    assistant_entries = [entry for entry in audit if entry["action"] == "assistant_query"]
    assert len(assistant_entries) == 1
    details = assistant_entries[0]["details"]
    assert details["case_id"] == case_id
    assert details["provider"] == "fallback"
    assert details["fallback_used"] is True
    assert len(details["retrieved_event_ids"]) > 0
    assert "response_timestamp" in details


def test_query_missing_api_key_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True, api_key="")
    loaded = load_demo_case("baseline")
    case_id = loaded["case"]["case_id"]

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "Summarize findings."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "fallback"
    assert data["ai_generated"] is False
    assert "api key" in data["answer"].lower()


def test_query_cloud_ai_unavailable_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True)
    loaded = load_demo_case("baseline")
    case_id = loaded["case"]["case_id"]

    def _fail(self, system_prompt, user_prompt):
        raise CloudAIUnavailable("Service unavailable")

    monkeypatch.setattr(CloudAIClient, "generate_json", _fail)

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "Summarize suspicious sequences."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "fallback"
    assert data["ai_generated"] is False
    assert "unavailable" in data["answer"].lower()
    assert len(data["evidence_references"]) > 0


def test_query_cloud_ai_timeout_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True, timeout="5")
    loaded = load_demo_case("baseline")
    case_id = loaded["case"]["case_id"]

    def _timeout(self, system_prompt, user_prompt):
        raise CloudAITimeout("timed out")

    monkeypatch.setattr(CloudAIClient, "generate_json", _timeout)

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "Explain clock drift."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "fallback"
    assert data["ai_generated"] is False
    assert "timed out" in data["answer"].lower()


def test_query_invalid_cloud_ai_response_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True)
    loaded = load_demo_case("baseline")
    case_id = loaded["case"]["case_id"]

    def _invalid(self, system_prompt, user_prompt):
        raise CloudAIInvalidResponse("not json")

    monkeypatch.setattr(CloudAIClient, "generate_json", _invalid)
    res1 = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "Explain events."},
    )
    assert res1.status_code == 200
    assert res1.json()["provider"] == "fallback"
    assert res1.json()["ai_generated"] is False

    monkeypatch.setattr(
        CloudAIClient,
        "generate_json",
        lambda self, sp, up: {
            "answer": "Some answer",
            "evidence_references": [],
            "limitations": [],
            "confidence": "certain",
            "ai_generated": True,
        },
    )
    res2 = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={"question": "Explain events."},
    )
    assert res2.status_code == 200
    assert res2.json()["provider"] == "fallback"
    assert res2.json()["ai_generated"] is False


def test_query_mocked_cloud_ai_success_and_strips_fake_citations(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True, provider="gemini", model="gemini-2.0-flash")
    loaded = load_demo_case("checkpoint4")
    case_id = loaded["case"]["case_id"]
    events = get_events(case_id)
    target = events[0]

    before_analysis = deepcopy(get_analysis(case_id))

    def _mock_generate(self, system_prompt, user_prompt):
        assert "not confirmed crimes" in system_prompt.lower() or "never claim a crime" in system_prompt.lower()
        return {
            "answer": (
                f"Event {target.event_id} in {target.source_filename} had original timestamp "
                f"{target.original_timestamp}. This is a potential anomaly requiring review."
            ),
            "evidence_references": [
                {
                    "event_id": target.event_id,
                    "source_filename": target.source_filename,
                    "record_number": target.record_number,
                    "reason": "Direct match from selected case evidence.",
                },
                {
                    "event_id": "fabricated-event-id-999",
                    "source_filename": "fake.csv",
                    "record_number": 99,
                    "reason": "Hallucinated citation that must be stripped.",
                },
            ],
            "limitations": ["Potential anomaly only; verify against original logs."],
            "confidence": "medium",
            "ai_generated": True,
        }

    monkeypatch.setattr(CloudAIClient, "generate_json", _mock_generate)

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={
            "question": "Why was this sequence flagged?",
            "event_ids": [target.event_id],
            "max_results": 5,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "gemini"
    assert data["ai_generated"] is True
    assert data["confidence"] == "medium"
    assert len(data["evidence_references"]) == 1
    assert data["evidence_references"][0]["event_id"] == target.event_id
    assert any("unverified" in lim.lower() or "removed" in lim.lower() for lim in data["limitations"])

    after_analysis = get_analysis(case_id)
    assert after_analysis == before_analysis

    audit = get_audit_history(case_id)
    entry = next(a for a in audit if a["action"] == "assistant_query")
    assert entry["details"]["provider"] == "gemini"
    assert entry["details"]["model"] == "gemini-2.0-flash"
    assert entry["details"]["fallback_used"] is False


def test_prompt_contains_only_selected_case_and_redacts_secrets(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True)
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "super-secret-redis-token-xyz")
    get_settings.cache_clear()

    case_a = load_demo_case("baseline")["case"]["case_id"]
    case_b = load_demo_case("checkpoint4")["case"]["case_id"]
    events_a = get_events(case_a)
    events_b = get_events(case_b)
    ids_b = {e.event_id for e in events_b}

    captured_prompts: list[str] = []

    def _capture(self, system_prompt, user_prompt):
        captured_prompts.append(user_prompt)
        return {
            "answer": "Case A summary.",
            "evidence_references": [
                {
                    "event_id": events_a[0].event_id,
                    "source_filename": events_a[0].source_filename,
                    "record_number": events_a[0].record_number,
                    "reason": "Belongs to Case A.",
                }
            ],
            "limitations": [],
            "confidence": "medium",
            "ai_generated": True,
        }

    monkeypatch.setattr(CloudAIClient, "generate_json", _capture)

    res = client.post(
        f"/api/cases/{case_a}/assistant/query",
        json={"question": "List timestamps.", "max_results": 10},
    )
    assert res.status_code == 200
    assert len(captured_prompts) == 1
    prompt = captured_prompts[0]

    assert case_a in prompt
    assert case_b not in prompt
    for bid in ids_b:
        assert bid not in prompt

    assert any(str(ev.original_timestamp) in prompt for ev in events_a if ev.original_timestamp)
    assert "super-secret-redis-token-xyz" not in prompt
    assert "test-cloud-key-123" not in prompt

    sanitized = build_user_prompt(
        "Check record",
        {
            "events": [
                {
                    "original_record": {
                        "user": "alice",
                        "api_key": "live-key-123",
                        "redis_url": "https://secret.upstash.io",
                        "password": "hunter2",
                    }
                }
            ]
        },
    )
    assert "live-key-123" not in sanitized
    assert "https://secret.upstash.io" not in sanitized
    assert "hunter2" not in sanitized
    assert "[REDACTED]" in sanitized
    parsed = json.loads(
        sanitized.split("SELECTED CASE EVIDENCE & DETERMINISTIC ANALYSIS (JSON):\n", 1)[1].split("\n\nReturn ONLY", 1)[0]
    )
    assert parsed["events"][0]["original_record"]["user"] == "alice"


def test_query_no_matching_evidence_returns_fallback(client, monkeypatch):
    _set_ai_env(monkeypatch, enabled=True)
    case_id = load_demo_case("baseline")["case"]["case_id"]

    res = client.post(
        f"/api/cases/{case_id}/assistant/query",
        json={
            "question": "Find nonexistent ip",
            "ip_address": "203.0.113.250",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider"] == "fallback"
    assert data["ai_generated"] is False
    assert "no evidence records" in data["answer"].lower()
