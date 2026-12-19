from __future__ import annotations

from datetime import datetime
from itertools import combinations
from typing import Any

from app.models import Event


IDENTIFIER_ALIASES = {
    "ip_address": {"ip", "ip_address", "source_ip", "client_ip", "remote_ip", "destination_ip"},
    "account_id": {"account_id", "accountid", "account", "user_id", "userid"},
    "username": {"user", "username", "actor", "principal", "sender"},
    "device_id": {"device_id", "deviceid", "device", "host", "hostname", "machine"},
    "session_id": {"session_id", "sessionid", "session", "request_id", "transaction_id"},
}


def _identifiers(event: Event) -> dict[str, str]:
    found: dict[str, str] = {}
    for raw_key, raw_value in event.original_record.items():
        key = str(raw_key).strip().lower()
        value = str(raw_value).strip()
        if not value:
            continue
        for identifier, aliases in IDENTIFIER_ALIASES.items():
            if key in aliases:
                found[identifier] = value
    return found


class CrossSourceEventCorrelationEngine:
    def __init__(self, proximity_seconds: int = 900) -> None:
        self.proximity_seconds = proximity_seconds

    def correlate(self, events: list[Event]) -> list[dict[str, Any]]:
        relationships: list[dict[str, Any]] = []
        for left, right in combinations(events, 2):
            if left.source_filename == right.source_filename:
                continue
            shared = []
            left_ids, right_ids = _identifiers(left), _identifiers(right)
            for identifier in left_ids.keys() & right_ids.keys():
                if left_ids[identifier] == right_ids[identifier]:
                    shared.append({"field": identifier, "value": left_ids[identifier]})
            if not shared:
                continue
            delta = None
            if left.normalized_timestamp_utc and right.normalized_timestamp_utc:
                delta = abs((left.normalized_timestamp_utc - right.normalized_timestamp_utc).total_seconds())
                if delta > self.proximity_seconds:
                    continue
            relationships.append({
                "relationship_id": f"rel-{left.event_id[:8]}-{right.event_id[:8]}",
                "event_ids": [left.event_id, right.event_id],
                "source_references": [left.source_filename, right.source_filename],
                "shared_identifiers": shared,
                "temporal_distance_seconds": delta,
                "explanation": f"Events share {', '.join(item['field'] for item in shared)}" + (f" and occur within {self.proximity_seconds} seconds" if delta is not None else "."),
                "confidence": "high" if len(shared) > 1 or delta is not None else "medium",
            })
        return relationships

