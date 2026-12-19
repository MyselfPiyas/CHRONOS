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

