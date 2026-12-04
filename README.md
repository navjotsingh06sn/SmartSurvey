# Smart Survey & Live Field Survey Management System

A full-stack, production-oriented Smart Survey and Live Field Survey Management System built with **FastAPI**, **PostgreSQL** (SQLAlchemy + Alembic), **WebSockets**, **ReportLab**, and **React (Vite + JavaScript + Leaflet + Recharts + IndexedDB PWA)**.

---

## Architecture Overview

- `backend/` — FastAPI application (`app/main.py`)
  - `app/core/` — Configuration (`config.py`), Argon2 & JWT security (`security.py`), RBAC dependencies (`deps.py`)
  - `app/models/` — PostgreSQL ORM models (`user.py`, `survey.py`, `operations.py`, `field_live.py`, `audit.py`)
  - `app/routers/` — REST & WebSocket routers (`auth`, `users`, `surveys`, `assignments`, `field_sessions`, `responses`, `uploads`, `live_tracking`, `teams`, `notifications`, `analytics`, `dashboard`)
  - `app/services/` — Email (SMTP), Audit logging, Notifications, Response persistence & idempotent sync, ReportLab PDF generation
  - `alembic/` — Database migrations
- `frontend/` — React + Vite (JavaScript) PWA
  - `src/contexts/AuthContext.jsx` — JWT session & refresh token lifecycle
  - `src/services/api.js` — Axios client with automatic token refresh
  - `src/services/offlineDb.js` & `src/hooks/useOfflineSync.js` — IndexedDB survey caching & offline submission sync queue
  - `src/hooks/useSessionGpsTracker.js` — Session-scoped Browser Geolocation + WebSocket tracker
  - `src/pages/` — Auth, Role-specific Dashboards, Dynamic Survey Builder, Assignments, Field Workspace, Public Anonymous Runner (`/s/:slug`), Live Field Map (Leaflet + OpenStreetMap), Teams & Permissions, Notifications, Analytics & PDF Reports

---

## Prerequisites

- **Python** 3.11+ (tested on Python 3.15.2)
- **Node.js** 18+ and **npm**
- **PostgreSQL** 14+ (tested on PostgreSQL 18.6)

---

## 1. Database & Backend Setup

1. Create the PostgreSQL database:
   ```sql
   CREATE DATABASE smart_survey;
   ```
2. Configure `backend/.env` from `backend/.env.example`:
   ```env
   DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/smart_survey
   SECRET_KEY=replace-with-a-long-random-secret-key
   FRONTEND_URL=http://localhost:5173
   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
   ```
   Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_USE_TLS` in `backend/.env` for SMTP. To use Brevo's HTTPS API, set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and `BREVO_SENDER_EMAIL` to a sender verified in Brevo. Set your own `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`; public registration only offers Surveyor and Collaborator. Without an email provider configured, development mode logs the OTP for local testing.
3. Install dependencies and apply Alembic migrations:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\alembic.exe revision --autogenerate -m "initial schema"
   .\.venv\Scripts\alembic.exe upgrade head
   ```
4. Start the FastAPI server:
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
   API docs are available at `http://localhost:8000/api/docs`.

---

## 2. Frontend Setup

1. Install dependencies and start the Vite dev server:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
2. Open `http://localhost:5173`.
   - Create the initial Admin with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` using `python -m app.utils.seed_admin`.
   - Public **Surveyor** and **Collaborator** registrations require email verification and Admin approval under **Users & Approvals**.

---

## 3. Running Tests & Production Build

```powershell
# Backend tests (from backend/)
.\.venv\Scripts\pytest.exe -v

# Frontend production build (from frontend/)
npm run build
```

## Production Deployment Notes

- Set `ENVIRONMENT=production`, `DEBUG=false`, and a strong random `SECRET_KEY` in `backend/.env`.
- On Render, set `DATABASE_URL` on the **backend Web Service** to a hosted PostgreSQL connection string. Keep `sslmode=require` in the URL when your provider requires it. Do not use the local `localhost:5432` development URL.
- Set the backend service's pre-deploy command to `alembic upgrade head` so the existing Alembic migrations are applied to the configured database before the new release starts. Set the service root directory to `backend` if its commands run from that folder.
- Set `ENVIRONMENT=production` and `DEBUG=false` in the Render backend environment. Production startup rejects a local database URL rather than serving login and session requests that will fail with HTTP 500.
- Render's Free web service plan blocks outbound SMTP on ports 465 and 587. Use `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and a verified `BREVO_SENDER_EMAIL` to send mail over HTTPS on Free, or retain SMTP on a plan that permits outbound SMTP. The backend accepts both `SMTP_USER` and the legacy `SMTP_USERNAME` variable name.
- Run FastAPI behind a reverse proxy (e.g., Nginx/Caddy) with HTTPS/WSS enabled so Browser Geolocation, Service Workers, and `wss://` WebSockets operate securely.
- Serve `frontend/dist/` via your reverse proxy or static host and proxy `/api/*` and `/uploads/*` to Uvicorn (`uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4`).

## Live Surveyor Tracking

- A surveyor starts an assigned field session from the Field Survey Workspace. The browser asks for location permission and records GPS only while the session is active and the page is open. Pause and resume keep the same server-side session and route; ending the session stores its end location when the GPS fix is reliable.
- Admins can view live locations, session status, distance, duration, start/end points, and saved route history from **Live Field Map**. GPS routes are drawn over OpenStreetMap; ordinary browser GPS may drift and is not guaranteed to snap exactly to a road.
- Tracking requires a secure origin (HTTPS, or localhost for development). Mobile browsers may suspend location when the page is backgrounded, the device is locked, or the browser is closed; background tracking is not guaranteed.
- The `20261204_live_routes` Alembic migration adds pause state, survey association, distance totals, and the single-open-session constraint. Apply migrations before deploying the updated backend.
