# CHRONOS

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the recommended hosting setup, launch gates, and operational checklist.

## Live deployment

- **Frontend:** [https://chronos-frontend-wmbr.onrender.com](https://chronos-frontend-wmbr.onrender.com)
- **Backend API:** [https://chronos-srwe.onrender.com](https://chronos-srwe.onrender.com)
- **API health check:** [https://chronos-srwe.onrender.com/api/health](https://chronos-srwe.onrender.com/api/health)

The frontend is a Render Static Site and the backend is a Render Web Service. The frontend calls the backend at `https://chronos-srwe.onrender.com/api`.

## Render environment variables

Set these on the **frontend Static Site**:

| Key | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://chronos-srwe.onrender.com/api` |

Set these on the **backend Web Service**:

| Key | Value |
| --- | --- |
| `ALLOWED_ORIGINS` | `["https://chronos-frontend-wmbr.onrender.com"]` |
| `UPSTASH_REDIS_REST_URL` | Your Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Your Upstash Redis REST token |

The optional Gemini investigation assistant is configured on the backend only:

| Key | Value |
| --- | --- |
| `CHRONOS_AI_ENABLED` | `true` to enable, `false` to disable |
| `CLOUD_AI_PROVIDER` | `gemini` |
| `CLOUD_AI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` |
| `CLOUD_AI_API_KEY` | Your Gemini API key; keep this secret |
| `CLOUD_AI_MODEL` | `gemini-3.5-flash-lite` |
| `CHRONOS_AI_TIMEOUT_SECONDS` | `30` |

Add secret values in the Render backend service's Environment settings. Never commit API keys or Redis tokens to the repository or expose them in frontend variables. Free-tier AI requests may be used by the provider to improve its services, so use synthetic data unless your evidence-handling policy allows sharing case data externally.