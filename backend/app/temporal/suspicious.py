from __future__ import annotations

from collections import defaultdict
from datetime import time
from typing import Any

from app.models import Event
from app.temporal.correlation import _identifiers


def _text(event: Event) -> str:
    values = [str(value) for key, value in event.original_record.items() if str(key).lower() in {"action", "activity", "event", "event_type", "type", "operation", "status"}]
    return " ".join(values).lower()


class SuspiciousSequenceDetectionEngine:
    def __init__(self, sequence_window_seconds: int = 1800) -> None:
        self.sequence_window_seconds = sequence_window_seconds

    def detect(self, events: list[Event], expected_window: tuple[time, time] | None = None) -> list[dict[str, Any]]:
        ordered = sorted((event for event in events if event.normalized_timestamp_utc), key=lambda item: item.normalized_timestamp_utc)
        findings: list[dict[str, Any]] = []
        findings.extend(self._failed_then_success(ordered))
        findings.extend(self._access_then_download(ordered))
        findings.extend(self._same_ip_activity(ordered))
        findings.extend(self._unusual_sequence(ordered))
        if expected_window:
            findings.extend(self._outside_expected_window(ordered, expected_window))
        return findings

    @staticmethod
    def _finding(rule: str, severity: str, events: list[Event], reason: str, confidence: str, explanation: str) -> dict[str, Any]:
        return {
            "finding_id": f"finding-{events[0].event_id[:8]}",
            "rule_name": rule,
            "severity": severity,
            "relevant_event_ids": [event.event_id for event in events],
            "original_source_references": [{"event_id": event.event_id, "source_filename": event.source_filename, "record_number": event.record_number} for event in events],
            "detection_reason": reason,
            "confidence": confidence,
            "confidence_explanation": explanation,
            "is_confirmed_crime": False,
        }

    def _failed_then_success(self, events: list[Event]) -> list[dict[str, Any]]:
        findings = []
        for index, event in enumerate(events):
            if "fail" not in _text(event):
                continue
            failures = [event]
            for candidate in events[index + 1:]:
                delta = (candidate.normalized_timestamp_utc - event.normalized_timestamp_utc).total_seconds()
                if delta > self.sequence_window_seconds:
                    break
                if "fail" in _text(candidate):
                    failures.append(candidate)
                if "success" in _text(candidate) or "login" in _text(candidate) and "fail" not in _text(candidate):
                    if len(failures) >= 2:
                        findings.append(self._finding("multiple_failed_logins_then_success", "high", failures + [candidate], "Multiple failed login events were followed by a successful login.", "high", "The rule matched at least two failed events and a later success inside the configured window."))
                    break
        return findings

    def _access_then_download(self, events: list[Event]) -> list[dict[str, Any]]:
        findings = []
        for index, event in enumerate(events):
            if not any(token in _text(event) for token in ("access", "login", "auth")):
                continue
            for candidate in events[index + 1:]:
                if (candidate.normalized_timestamp_utc - event.normalized_timestamp_utc).total_seconds() > self.sequence_window_seconds:
                    break
                if "download" in _text(candidate):
                    findings.append(self._finding("unusual_access_followed_by_download", "medium", [event, candidate], "An access-related event was followed by a file download.", "medium", "The relationship is temporal and rule-based; it is not proof of unauthorized activity."))
                    break
        return findings

    def _same_ip_activity(self, events: list[Event]) -> list[dict[str, Any]]:
        by_ip: dict[str, list[Event]] = defaultdict(list)
        for event in events:
            ip = _identifiers(event).get("ip_address")
            if ip:
                by_ip[ip].append(event)
        findings = []
        for ip, group in by_ip.items():
            if len(group) >= 3:
                findings.append(self._finding("multiple_activities_same_ip", "low", group, f"{len(group)} events were associated with IP address {ip}.", "high", "All events contain the same normalized IP identifier; this is an observation, not an attribution."))
        return findings

    def _unusual_sequence(self, events: list[Event]) -> list[dict[str, Any]]:
        for index in range(len(events) - 2):
            window = events[index:index + 3]
            texts = [_text(event) for event in window]
            if "fail" in texts[0] and "success" in texts[1] and "download" in texts[2]:
                return [self._finding("failed_success_download_sequence", "high", window, "Failed authentication, successful authentication, and download events formed a suspicious sequence.", "high", "Three ordered event categories matched the configured rule.")]
        return []

    def _outside_expected_window(self, events: list[Event], expected: tuple[time, time]) -> list[dict[str, Any]]:
        start, end = expected
        findings = []
        for event in events:
            local_time = event.normalized_timestamp_utc.time()
            inside = start <= local_time <= end if start <= end else local_time >= start or local_time <= end
            if not inside:
                findings.append(self._finding("outside_expected_time_window", "medium", [event], f"Event occurred at {local_time.isoformat()} outside the expected window {start.isoformat()}–{end.isoformat()} UTC.", "high", "The comparison used an explicitly configured UTC window."))
        return findings

