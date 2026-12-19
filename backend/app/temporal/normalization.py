from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.tz import datetime_ambiguous, gettz


@dataclass(frozen=True)
class SourceTimeConfig:
    timezone: str | None = None
    date_format: str | None = None


@dataclass(frozen=True)
class NormalizedTimestamp:
    original_timestamp: Any
    normalized_timestamp_utc: datetime | None
    original_timezone: str | None
    detected_format: str | None
    parsing_status: str
    confidence: str
    uncertainty: str | None = None
    warning: str | None = None


class TimestampNormalizationEngine:
    """Parse timestamps conservatively and never infer an ambiguous date format."""

    _numeric = re.compile(r"^\d+(?:\.\d+)?$")
    _slash_date = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{4})(?:\s+(.*))?$")
    _iso_like = re.compile(r"^\d{4}-\d{2}-\d{2}(?:$|[T\s])")

    def normalize(self, value: Any, config: SourceTimeConfig | None = None) -> NormalizedTimestamp:
        config = config or SourceTimeConfig()
        if value is None or str(value).strip() == "":
            return NormalizedTimestamp(value, None, None, None, "invalid", "none", warning="Timestamp is missing")

        text = str(value).strip()
        if self._numeric.fullmatch(text):
            return self._normalize_unix(text)

        slash_match = self._slash_date.fullmatch(text)
        if slash_match:
            return self._normalize_slash_date(text, slash_match, config)

        if self._iso_like.match(text):
            return self._normalize_date_text(text, config, "ISO 8601")

        # Only accept unambiguous, explicitly known common formats here.
        for fmt, label in (
            ("%Y.%m.%d %H:%M:%S", "YYYY.MM.DD HH:MM:SS"),
            ("%Y-%m-%d %H:%M:%S", "YYYY-MM-DD HH:MM:SS"),
            ("%Y-%m-%d %H:%M", "YYYY-MM-DD HH:MM"),
        ):
            try:
                parsed = datetime.strptime(text, fmt)
                return self._finish(value, parsed, label, config)
            except ValueError:
                continue

        return NormalizedTimestamp(value, None, None, None, "invalid", "none", warning="Unsupported timestamp format")

    def _normalize_unix(self, text: str) -> NormalizedTimestamp:
        try:
            number = float(text)
            digits = len(text.split(".", 1)[0])
            if digits >= 13:
                seconds = number / 1000
                label = "Unix milliseconds"
            elif digits <= 10:
                seconds = number
                label = "Unix seconds"
            else:
                return NormalizedTimestamp(text, None, "UTC", None, "invalid", "none", warning="Unix timestamp has unsupported precision")
            parsed = datetime.fromtimestamp(seconds, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return NormalizedTimestamp(text, None, "UTC", None, "invalid", "none", warning="Unix timestamp is out of range")
        return NormalizedTimestamp(text, parsed, "UTC", label, "normalized", "high")

    def _normalize_slash_date(self, text: str, match: re.Match[str], config: SourceTimeConfig) -> NormalizedTimestamp:
        first, second = int(match.group(1)), int(match.group(2))
        if config.date_format not in {"DD/MM/YYYY", "MM/DD/YYYY"}:
            if first <= 12 and second <= 12:
                return NormalizedTimestamp(text, None, config.timezone, None, "ambiguous", "low", "Date could be DD/MM/YYYY or MM/DD/YYYY; configure date_format")
            # A value above 12 makes the order unambiguous; MM/DD is explicitly required otherwise.
            if first > 12:
                date_format = "DD/MM/YYYY"
            else:
                return NormalizedTimestamp(text, None, config.timezone, None, "ambiguous", "low", "MM/DD/YYYY must be explicitly configured")
        else:
            date_format = config.date_format
        fmt = "%d/%m/%Y" if date_format == "DD/MM/YYYY" else "%m/%d/%Y"
        suffix = match.group(4)
        try:
            parsed = datetime.strptime(f"{match.group(1)}/{match.group(2)}/{match.group(3)}" + (f" {suffix}" if suffix else ""), f"{fmt}" + (" %H:%M:%S" if suffix and len(suffix.split(":") ) == 3 else " %H:%M" if suffix else ""))
        except ValueError:
            return NormalizedTimestamp(text, None, config.timezone, date_format, "invalid", "none", warning="Invalid date or time value")
        return self._finish(text, parsed, date_format, config)

    def _normalize_date_text(self, text: str, config: SourceTimeConfig, label: str) -> NormalizedTimestamp:
        # `datetime.fromisoformat` accepts ISO 8601 offsets (`+05:30`, `+00:00`)
        # and fractional seconds.  Python's parser does not accept the ISO `Z`
        # designator directly on all supported runtimes, so translate only that
        # designator to its equivalent explicit UTC offset.  Do not strip or
        # replace any other part of the evidence value.
        iso_text = f"{text[:-1]}+00:00" if text.endswith("Z") else text
        try:
            parsed = datetime.fromisoformat(iso_text)
        except (ValueError, TypeError):
            return NormalizedTimestamp(text, None, config.timezone, label, "invalid", "none", warning="Invalid ISO 8601 timestamp")
        return self._finish(text, parsed, label, config)

    def _finish(self, original: Any, parsed: datetime, label: str, config: SourceTimeConfig) -> NormalizedTimestamp:
        if parsed.tzinfo is None:
            if not config.timezone:
                return NormalizedTimestamp(original, None, None, label, "missing_timezone", "low", "Timezone is missing; provide a source timezone")
            try:
                zone = ZoneInfo(config.timezone)
            except ZoneInfoNotFoundError:
                zone = gettz(config.timezone)
            if zone is None:
                return NormalizedTimestamp(original, None, config.timezone, label, "invalid_timezone", "none", f"Unknown timezone: {config.timezone}")
            parsed = parsed.replace(tzinfo=zone)
            if datetime_ambiguous(parsed):
                return NormalizedTimestamp(original, None, config.timezone, label, "ambiguous_timezone", "low", "Local time occurs twice because of a timezone transition")
            original_timezone = config.timezone
        else:
            original_text = str(original).strip()
            if original_text.endswith("Z"):
                original_timezone = "UTC"
            else:
                offset_match = re.search(r"([+-]\d{2}:?\d{2})$", original_text)
                original_timezone = offset_match.group(1) if offset_match else str(parsed.tzinfo)
        return NormalizedTimestamp(original, parsed.astimezone(timezone.utc), original_timezone, label, "normalized", "high")

