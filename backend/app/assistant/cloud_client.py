import json
import re
from typing import Any

import httpx


class CloudAIError(Exception):
    """Base exception for cloud AI provider communication failures."""


class CloudAIUnavailable(CloudAIError):
    """Raised when the cloud AI API cannot be reached or returns an HTTP error."""


class CloudAITimeout(CloudAIError):
    """Raised when a cloud AI request exceeds the configured timeout."""


class CloudAIInvalidResponse(CloudAIError):
    """Raised when the cloud AI provider returns malformed or non-JSON content."""


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


class CloudAIClient:
    """
    Lightweight HTTP client supporting:
    - Google Gemini native REST API (default free tier: gemini-2.0-flash)
    - NVIDIA NIM API (build.nvidia.com, e.g. meta/llama-3.1-70b-instruct)
    """

    def __init__(
        self,
        provider: str,
        base_url: str,
        api_key: str,
        model: str,
        timeout_seconds: float = 30.0,
    ) -> None:
        self.provider = (provider or "gemini").strip().lower()
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key.strip()
        self.model = model
        self.timeout_seconds = max(1.0, float(timeout_seconds))

    def is_configured(self) -> bool:
        return bool(self.base_url and self.api_key and self.model)

    def _parse_json_content(self, content: str) -> dict[str, Any]:
        if not content.strip():
            raise CloudAIInvalidResponse("Cloud AI returned an empty response")
        try:
            parsed = json.loads(_strip_json_fences(content))
        except ValueError as exc:
            raise CloudAIInvalidResponse("Model output was not valid JSON") from exc
        if not isinstance(parsed, dict):
            raise CloudAIInvalidResponse("Model output JSON must be an object")
        return parsed

    def _call_gemini(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        url = f"{self.base_url}/models/{self.model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
            },
        }
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                response = client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException as exc:
            raise CloudAITimeout("Gemini request timed out") from exc
        except httpx.HTTPError as exc:
            raise CloudAIUnavailable("Gemini service is unavailable") from exc

        if response.status_code >= 400:
            raise CloudAIUnavailable(f"Gemini returned HTTP {response.status_code}")

        try:
            envelope = response.json()
        except ValueError as exc:
            raise CloudAIInvalidResponse("Gemini returned non-JSON HTTP body") from exc

        content = ""
        if isinstance(envelope, dict):
            candidates = envelope.get("candidates")
            if isinstance(candidates, list) and candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if isinstance(parts, list) and parts and isinstance(parts[0].get("text"), str):
                    content = parts[0]["text"]

        return self._parse_json_content(content)

    def _call_nvidia(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
        }
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                response = client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException as exc:
            raise CloudAITimeout("NVIDIA NIM request timed out") from exc
        except httpx.HTTPError as exc:
            raise CloudAIUnavailable("NVIDIA NIM service is unavailable") from exc

        if response.status_code >= 400:
            raise CloudAIUnavailable(f"NVIDIA NIM returned HTTP {response.status_code}")

        try:
            envelope = response.json()
        except ValueError as exc:
            raise CloudAIInvalidResponse("NVIDIA NIM returned non-JSON HTTP body") from exc

        content = ""
        if isinstance(envelope, dict):
            choices = envelope.get("choices")
            if isinstance(choices, list) and choices:
                message = choices[0].get("message") if isinstance(choices[0], dict) else None
                if isinstance(message, dict) and isinstance(message.get("content"), str):
                    content = message["content"]

        return self._parse_json_content(content)

    def generate_json(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        if not self.is_configured():
            raise CloudAIUnavailable("Cloud AI API key is not configured")
        if self.provider == "nvidia":
            return self._call_nvidia(system_prompt, user_prompt)
        return self._call_gemini(system_prompt, user_prompt)
