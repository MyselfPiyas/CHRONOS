import json
import re
from typing import Any

SYSTEM_PROMPT = """You are the CHRONOS forensic investigation assistant.
Your role is strictly read-only analysis and explanation of the supplied case evidence.

MANDATORY SAFETY & ACCURACY RULES:
1. Use ONLY the supplied evidence records and deterministic analysis findings.
2. NEVER invent events, timestamps, users, IPs, accounts, devices, sessions, or explanations.
3. Preserve original timestamps EXACTLY as provided in the evidence.
4. Always clearly distinguish original timestamps from normalized UTC timestamps.
5. Treat flagged sequences and anomalies strictly as POTENTIAL anomalies — NEVER claim a crime or malicious intent is confirmed.
6. Explicitly mention when any timestamp is missing_timezone, ambiguous_timezone, ambiguous, invalid, or has parse warnings.
7. Cite supporting evidence using exact event_id, source_filename, and record_number values from the supplied evidence.
8. Explicitly state when the supplied evidence is insufficient to answer the question.
9. NEVER expose secrets, environment variables, Redis credentials, passwords, tokens, or API keys.

You MUST respond with valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "answer": "Clear, concise, evidence-grounded explanation.",
  "evidence_references": [
    {
      "event_id": "exact event_id from supplied evidence",
      "source_filename": "exact source_filename",
      "record_number": 1,
      "reason": "Why this event is relevant"
    }
  ],
  "limitations": ["Specific evidence or timestamp limitations"],
  "confidence": "low|medium|high",
  "ai_generated": true
}"""

_SECRET_KEY_PATTERN = re.compile(
    r"(token|secret|password|passwd|api_?key|credential|authorization|redis_url|upstash)",
    re.IGNORECASE,
)


def _sanitize_value(value: Any) -> Any:
    """Redact secret-like keys defensively before constructing any model prompt."""
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            key_str = str(k)
            if _SECRET_KEY_PATTERN.search(key_str):
                cleaned[key_str] = "[REDACTED]"
            else:
                cleaned[key_str] = _sanitize_value(v)
        return cleaned
    if isinstance(value, list):
        return [_sanitize_value(item) for item in value]
    return value


def build_user_prompt(question: str, context: dict[str, Any]) -> str:
    """Build a bounded, sanitized, evidence-grounded prompt containing only selected case data."""
    safe_context = _sanitize_value(context)
    serialized = json.dumps(safe_context, indent=2, default=str)
    return (
        "INVESTIGATOR QUESTION:\n"
        f"{question.strip()}\n\n"
        "SELECTED CASE EVIDENCE & DETERMINISTIC ANALYSIS (JSON):\n"
        f"{serialized}\n\n"
        "Return ONLY a valid JSON object matching the required schema."
    )
