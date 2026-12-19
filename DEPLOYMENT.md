# CHRONOS deployment strategy

## Recommendation

Deploy CHRONOS as two services with a managed Redis store:

- **Frontend:** Render Static Site, built from `frontend/`.
- **API:** Render Web Service, built from `backend/` and run with Uvicorn.
- **Persistence:** Upstash Redis, configured through the existing REST URL and token settings.

This keeps the React/Vite app on static hosting and the Python API on a persistent web-service runtime. The frontend already supports a separately configured API URL through `VITE_API_BASE_URL`; the API already supports Upstash and reports its storage mode from `/api/health`.

This is a deployment plan, not a production-readiness certification. Do not put real investigative or customer evidence into a public deployment until the launch gates below are met.

## Current launch blockers

1. **Case data is not access-controlled.** The API exposes case listing, case contents, events, notes, audit history, and uploads without requiring a session or checking case ownership. Login exists, but it does not protect those routes. Add authorization and per-case ownership checks before using non-public data.
2. **Memory storage is not durable.** Without valid Upstash credentials, data is held in process memory and disappears on restart or redeploy. A healthy production release must report `status: "ok"` and `storage_mode: "upstash"` at `/api/health`.
3. **Redis keys expire.** The default Redis TTL is seven days; case data and related records use that default unless explicitly overridden. Agree on retention requirements and implement suitable TTLs or archival before relying on long-term case retention.
4. **No deployment pipeline is present.** Add automated backend tests and a frontend production build check before enabling automatic production deploys.
5. **Evidence handling needs an operational policy.** Define who may upload or view evidence, retention/deletion rules, backup/restore expectations, and what data is allowed in the hosted environment.

## Environments and release flow

Maintain separate **staging** and **production** services, Redis databases, and secrets. Never copy production evidence into staging. Use synthetic data for smoke tests.

### Step-by-step staging/demo deployment

1. **Confirm the scope.** Deploy staging/demo only while the launch blockers below remain. Use generated demo data, never real investigative or customer evidence.
2. **Prepare the local backend environment.** In PowerShell, run:

   ```powershell
   Set-Location .\backend
   Copy-Item .env.example .env
   ```

   Edit `backend/.env` and add the staging Upstash URL and token. Keep `.env` local; it is ignored by Git. The `ALLOWED_ORIGINS` value must be a JSON array, as shown in `.env.example`.
3. **Create staging persistence.** In Upstash, create a Redis database for staging, preferably in a region near the API service. Copy its REST URL and token into the API service's secret settings, not into source code or frontend variables.
4. **Run local checks.** From the repository root:

   ```powershell
   Set-Location backend
   .\.venv\Scripts\python.exe -m pytest -q
   Set-Location ..\frontend
   npm ci
   npm run build
   ```

   Fix any failures before deploying. If the Python virtual environment is not set up yet, follow `backend/README.md`.
5. **Create the API service in Render.** Connect the GitHub repository and create a Web Service with root directory `backend`, build command `python -m pip install -r requirements.txt`, and start command `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Add the staging Redis credentials. Set `REDIS_TTL_SECONDS`, `MAX_UPLOAD_SIZE_MB`, and `MAX_TOTAL_UPLOAD_SIZE_MB` to agreed staging values; do not assume the seven-day default is appropriate for production. Set the health check path to `/api/health`.
6. **Wait for the API deployment.** Open `https://<api-service-host>/api/health`. Continue only when the response reports `status: "ok"` and `storage_mode: "upstash"`. Copy the API's HTTPS URL.
7. **Create the frontend Static Site in Render.** Use root directory `frontend`, build command `npm ci && npm run build`, and publish directory `dist`. Set the build-time variable `VITE_API_BASE_URL` to `https://<api-service-host>/api`. Add the SPA rewrite `/*` → `/index.html`, then deploy.
8. **Set the API's allowed frontend origin.** Copy the exact frontend origin (scheme plus hostname, with no trailing slash) and set the API's `ALLOWED_ORIGINS` to a JSON array, for example `["https://chronos-ui.onrender.com"]`. Save the setting and redeploy the API.
9. **Smoke test the deployed app.** Open the frontend over HTTPS. Check browser developer tools for failed API requests or CORS errors. Test sign-up/sign-in, create a case, load the demo dataset, reconstruct the timeline, and verify integrity. Refresh a client-side route to confirm the SPA rewrite works.
10. **Decide whether production is allowed.** Do not deploy production until case authorization and ownership checks, evidence retention/deletion, verified backup/restore, and CI release checks are complete. When ready, repeat steps 3–9 with separate production services, Redis, secrets, and domain.
11. **Rollback if a release fails.** In Render, redeploy the last known-good revision for the affected service. Verify the health endpoint and smoke tests again. Back up or export data before releases that change Redis key formats; the current storage has no migration mechanism.

The same sequence is summarized as: validate locally → deploy API → confirm persistent health → deploy frontend → configure exact CORS origin → smoke test → promote only after launch gates pass.

## Render service configuration

### API Web Service

- Root directory: `backend`
- Build command: `python -m pip install -r requirements.txt`
- Start command: `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Add these secret/environment settings in the service dashboard:
  - `UPSTASH_REDIS_REST_URL`
  - `UPSTASH_REDIS_REST_TOKEN`
  - `ALLOWED_ORIGINS` as a JSON array containing the exact deployed frontend origin, for example `["https://chronos.example.com"]`
  - `REDIS_TTL_SECONDS` set only after the retention policy is agreed
  - `MAX_UPLOAD_SIZE_MB` and `MAX_TOTAL_UPLOAD_SIZE_MB` set to values supported by the host and the intended workload
- Use the platform-provided HTTPS URL; do not enable permissive wildcard CORS for production.
- Health check path: `/api/health`. Treat `degraded` or `memory_fallback` as a failed release check.

### Frontend Static Site

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Publish directory: `dist`
- Set `VITE_API_BASE_URL` to the API's HTTPS base URL ending in `/api`, for example `https://chronos-api.example.com/api`.
- Add an SPA rewrite from `/*` to `/index.html` so client-side routes continue to work after refresh.
- Add the final static-site origin to the API's `ALLOWED_ORIGINS`; use the exact scheme and hostname.

`VITE_API_BASE_URL` is compiled into the browser bundle and is not a secret. Redis credentials belong only in the API service's secret settings.

## CI and release checks

Before production deploys are enabled, configure CI to:

- install backend dependencies and run `pytest -q` from `backend/`;
- run `npm ci` and `npm run build` from `frontend/`;
- deploy pull-request previews or staging only after both checks pass;
- require review before a production deployment.

After each deployment, check:

- `GET /api/health` returns `status: "ok"` and `storage_mode: "upstash"`;
- browser requests use HTTPS and reach the configured API;
- login and logout work against Redis-backed sessions;
- demo-case creation, upload, reconstruction, timeline, and integrity verification work;
- no secrets, evidence contents, passwords, or bearer tokens are written to client-visible logs.

## Operations and security

- Store credentials in the hosting provider's secret manager; rotate them if exposed and keep separate credentials per environment.
- Monitor API availability, 5xx responses, upload failures, Redis connectivity, and Redis usage. Alert on health degradation and unexpected usage spikes.
- Set a budget/usage alert for the hosting and Redis accounts before opening access publicly.
- Document evidence retention and deletion, backup frequency, and a tested restore procedure. Redis availability is not a substitute for a verified recovery plan.
- Use synthetic/demo data until route authorization, ownership isolation, and the evidence-handling policy are in place.
- Revisit storage architecture if workload or retention grows: relational case/user ownership and durable evidence-file storage may be a better fit than storing all application records as Redis JSON values.

## Launch decision

**Current recommendation: staging/demo deployment only.** Production use with real evidence is blocked on case authorization and ownership, a defined retention policy, verified Redis persistence/recovery, and automated release checks.
