from __future__ import annotations

from typing import Any

from app.temporal.normalization import NormalizedTimestamp


class TimestampValidationEngine:
    """Convert normalization outcomes into investigator-facing validation issues."""

    def validate(self, result: NormalizedTimestamp) -> dict[str, Any]:
        valid = result.parsing_status == "normalized" and result.normalized_timestamp_utc is not None
        issue = None if valid else result.warning or f"Timestamp status is {result.parsing_status}"
        return {
            "valid": valid,
            "status": result.parsing_status,
            "confidence": result.confidence,
            "uncertainty": result.uncertainty or (None if valid else issue),
            "issue": issue,
        }

    def validate_event(self, event: Any) -> dict[str, Any]:
        """Validate a persisted Event without mutating it."""
        result = NormalizedTimestamp(
            original_timestamp=event.original_timestamp,
            normalized_timestamp_utc=event.normalized_timestamp_utc,
            original_timezone=event.timezone,
            detected_format=event.detected_format,
            parsing_status=event.timestamp_status,
            confidence=event.timestamp_confidence,
            uncertainty=event.timestamp_uncertainty,
            warning=event.parse_warning,
        )
        return self.validate(result)

    def summarize(self, results: list[NormalizedTimestamp]) -> dict[str, int]:
        summary: dict[str, int] = {}
        for result in results:
            summary[result.parsing_status] = summary.get(result.parsing_status, 0) + 1
        return summary

