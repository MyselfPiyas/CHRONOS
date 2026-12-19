from __future__ import annotations

from itertools import combinations
from typing import Any

from app.models import Event
from app.temporal.correlation import _identifiers


class ClockDriftDetectionEngine:
    def __init__(self, max_match_distance_seconds: int = 3600, minimum_drift_seconds: int = 1) -> None:
        self.max_match_distance_seconds = max_match_distance_seconds
        self.minimum_drift_seconds = minimum_drift_seconds

    def detect(self, events: list[Event]) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for left, right in combinations(events, 2):
            if left.source_filename == right.source_filename or not left.normalized_timestamp_utc or not right.normalized_timestamp_utc:
                continue
            shared = []
            left_ids, right_ids = _identifiers(left), _identifiers(right)
            for identifier in left_ids.keys() & right_ids.keys():
                if left_ids[identifier] == right_ids[identifier]:
                    shared.append(identifier)
            if not shared:
                continue
            delta = (right.normalized_timestamp_utc - left.normalized_timestamp_utc).total_seconds()
            if abs(delta) <= self.minimum_drift_seconds or abs(delta) > self.max_match_distance_seconds:
                continue
            results.append({
                "event_ids": [left.event_id, right.event_id],
                "source_references": [left.source_filename, right.source_filename],
                "matching_identifiers": shared,
                "estimated_clock_difference_seconds": delta,
                "estimated_clock_difference_minutes": round(delta / 60, 2),
                "explanation": "Potential clock drift: matching identifiers have timestamps separated by a consistent-looking offset.",
                "warning": "Hypothesis only; original evidence timestamps were not changed.",
                "confidence": "medium",
            })
        return results

