# PerLink

Centralized link and credential management. FastAPI + SQLAlchemy backend, React + Vite + Tailwind frontend.

## Run locally

Needs Python 3.13 and Node 22.

```bash
# Terminal 1: API
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env        # then fill in JWT_SECRET, ENCRYPTION_KEY, ADMIN_PASSWORD
alembic upgrade head
uvicorn app.main:app --reload

# Terminal 2: web app
cd frontend
npm ci
npm run dev                 # http://localhost:5173
```

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. API docs (development only): http://localhost:8000/api/docs

Tests: `cd backend && pytest`. To run them on PostgreSQL, set `TEST_DATABASE_URL` to a throwaway database (the tests drop all tables).

## Deploy (Render for both, Neon for the database)

1. Create a Neon database and copy its connection string.
2. Generate `ENCRYPTION_KEY` (command in `backend/.env.example`) and back it up.
3. Push this folder to GitHub so that `render.yaml` is at the repository root.
4. In Render choose New, then Blueprint, select the repository and fill in the prompted values.
5. If either URL differs from `perlink-api` / `perlink-web`.onrender.com, update `render.yaml` and `CORS_ORIGINS`.
6. Sign in, **reload the page** (you should stay signed in), change the admin password, then remove `ADMIN_PASSWORD`.

`netlify.toml` is only needed if you host the frontend on Netlify instead.

### Check after deploying

- **Client IP addresses.** Sign in, open *Security Settings*, and compare the session IP with your real public IP. If it differs, raise `TRUSTED_PROXY_HOPS` by one and repeat until it matches. Until then, the per-IP login limit may be shared by all users. Do not set it higher than needed: clients could then fake their IP.
- **Cold starts.** A Render instance that sleeps when idle makes the first request slow, and it may time out through the proxy.

## Security design

- Account passwords: Argon2id. External passwords: AES-256-GCM, bound to their assignment.
- Admins can set or replace external passwords but the API never returns them to admins.
- A user can see a link only if the assignment and the link are both active.
- Access token (15 min) is held in memory. Refresh token is an HttpOnly, SameSite=Strict cookie, rotated on use; reuse ends the session.
- Disabling a user, resetting a password or ending a session takes effect on the next request.

### Limits to understand

- A user who can view a password can copy and keep it. **When you remove someone's access, also change the password on the external site.**
- Anyone with both the database and `ENCRYPTION_KEY` can decrypt everything. That includes whoever controls the Render account.
- There is no multi-factor authentication. Add it before storing high-value credentials.
- There is no key rotation tool. Changing `ENCRYPTION_KEY` makes stored passwords unreadable.

## Choices made where the spec was silent

The spec ended partway through the schema (`link_credentials`), so these were designed from the earlier sections:

- Tables: `link_credentials` (login, encrypted password, instructions, status), `refresh_tokens`, `login_attempts`, `activity_logs`.
- Added `links.notes` (in the link form but not the schema) and `users.token_version`.
- Added endpoints: copy logging, assignment history, log filters, security overview, end session.
- One Super Admin role, created from environment variables.
- Deleting a user, assignment or link also deletes its stored credentials, after confirmation. Activity logs are kept.
- "Security Settings" shows policy, sessions and failed logins; policy values are changed through environment variables.
- Activity logs have no automatic expiry.

## Attendance and activity check

- A user's first login of each day (in `APP_TIMEZONE`, default `Asia/Kolkata`) is recorded as their login time.
- Every `PRESENCE_INTERVAL_MINUTES` (60) users are asked "Are you active?" and have `PRESENCE_RESPONSE_SECONDS` (60) to answer, or they are logged out. The server enforces this too, with a 60-second allowance.
- Admins are not tracked or checked.
- Browsers can delay timers in background tabs, and sleeping computers pause them. Ask users to turn on activity reminders.
