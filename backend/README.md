# CHRONOS backend

## Setup

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Redis credentials are optional for local tests. Without them, the API uses a non-persistent in-memory fallback and reports that limitation in deployment documentation. Production should provide `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

## Run

```powershell
uvicorn app.main:app --reload
```

## Test

```powershell
pytest -q
```

## Timestamp configuration

`source_timezones` is a JSON object keyed by the uploaded filename. A string supplies only the source timezone. Use an object when a slash date format must be explicit:

```json
{
  "access.csv": {"timezone": "Asia/Kolkata", "date_format": "MM/DD/YYYY"},
  "server.json": {"timezone": "UTC"}
}
```

Ambiguous slash dates are rejected unless `date_format` is explicitly `DD/MM/YYYY` or `MM/DD/YYYY`. Missing timezones remain unresolved and are never silently converted.

## Upload example

```powershell
curl.exe -X POST http://localhost:8000/api/cases -H "Content-Type: application/json" -d "{\"name\":\"Demo investigation\"}"
curl.exe -X POST http://localhost:8000/api/cases/{case_id}/upload -F "files=@synthetic_data\access_logs.csv" -F "source_timezones={\"access_logs.csv\":{\"timezone\":\"Asia/Kolkata\",\"date_format\":\"DD/MM/YYYY\"}}"
```

After upload, run `POST /api/cases/{case_id}/reconstruct`. The response and `GET /api/cases/{case_id}/analysis` include deterministic correlations, clock-drift hypotheses, timestamp validation counts, and suspicious-sequence findings. No external AI API is used.

## Optional Free Cloud-Hosted AI Investigation Assistant (Google Gemini / NVIDIA NIM)

CHRONOS includes an **optional, read-only, evidence-grounded** cloud AI assistant supporting **Google Gemini** (default free tier) and **NVIDIA NIM** (`build.nvidia.com`) — no OpenAI required.

- **Deterministic analysis remains authoritative.** The assistant never modifies original evidence, timestamps, SHA-256 hashes, correlations, clock-drift hypotheses, or anomaly findings.
- **Opt-in by default.** Disabled unless `CHRONOS_AI_ENABLED=true` and `CLOUD_AI_API_KEY` is configured. Note that when enabled, sanitized case-scoped evidence excerpts are sent to the configured cloud provider.
- **Safe fallback by design.** When disabled, when no API key is set, when the provider is unavailable/rate-limited, when no matching evidence exists, on timeout, or on invalid model output, the API returns a structured `fallback` response summarizing the deterministic evidence (`ai_generated: false`).

### Security Model
- Case-scoped deterministic retrieval guarantees only the selected investigation's records are placed in the prompt.
- Prompt sanitization defensively redacts secret-like keys (tokens, passwords, API keys, Redis credentials).
- Strict Pydantic validation rejects malformed model responses.
- Anti-hallucination citation filtering strips any `event_id` not present in the retrieved evidence set.
- Every query is recorded in the case audit log (`action: "assistant_query"`) with `case_id`, `question`, `provider`, `model`, `retrieved_event_ids`, `response_timestamp`, and `fallback_used`.

### Enabling with Google Gemini (Default)

1. Get a free API key from [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Update `backend/.env`:
   ```env
   CHRONOS_AI_ENABLED=true
   CLOUD_AI_PROVIDER=gemini
   CLOUD_AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
   CLOUD_AI_API_KEY=your_gemini_api_key_here
   CLOUD_AI_MODEL=gemini-2.0-flash
   CHRONOS_AI_TIMEOUT_SECONDS=30
   ```
3. Restart `uvicorn app.main:app --reload`.

### Alternative: Enabling with NVIDIA NIM

1. Get a free API key from [https://build.nvidia.com](https://build.nvidia.com).
2. Update `backend/.env`:
   ```env
   CHRONOS_AI_ENABLED=true
   CLOUD_AI_PROVIDER=nvidia
   CLOUD_AI_BASE_URL=https://integrate.api.nvidia.com/v1
   CLOUD_AI_API_KEY=nvapi-your_nvidia_key_here
   CLOUD_AI_MODEL=meta/llama-3.1-70b-instruct
   CHRONOS_AI_TIMEOUT_SECONDS=30
   ```

### API Endpoints

- `GET /api/ai/status`
  ```json
  {
    "enabled": false,
    "provider": "gemini",
    "available": false,
    "model": null
  }
  ```
- `POST /api/cases/{case_id}/assistant/query`
  Request:
  ```json
  {
    "question": "Why was this sequence flagged?",
    "event_ids": [],
    "source_filenames": [],
    "max_results": 12
  }
  ```
  Response:
  ```json
  {
    "case_id": "<case_id>",
    "question": "Why was this sequence flagged?",
    "answer": "Potential anomaly sequence involving repeated failed logins...",
    "evidence_references": [
      {
        "event_id": "<event_id>",
        "source_filename": "login_events.csv",
        "record_number": 1,
        "reason": "Direct match from selected case evidence."
      }
    ],
    "limitations": ["Potential anomaly only — verify against original evidence."],
    "confidence": "medium",
    "ai_generated": true,
    "provider": "gemini"
  }
  ```


