# SABTRACK 3.0

> **A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang**

![Academic Project](https://img.shields.io/badge/Course-IT_313_System_Analysis_%26_Design-blue.svg)
![SDG 11](https://img.shields.io/badge/SDG-11_Sustainable_Cities_%26_Communities-forestgreen.svg)
![SDG 12](https://img.shields.io/badge/SDG-12_Responsible_Consumption_%26_Production-darkgreen.svg)

![FastAPI](https://img.shields.io/badge/Backend-FastAPI_0.115-009688.svg)![Next.js](https://img.shields.io/badge/Frontend-Next.js_16_(Turbopack)-black.svg)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL_16-336791.svg)
![Tests Passing](https://img.shields.io/badge/Tests-283%2F283_Passed_(100%25)-brightgreen.svg)
![Production Build](https://img.shields.io/badge/Build-20_Routes_Prerendered_%E2%9C%85-brightgreen.svg)

---

## 1. Project Background &amp; Governance

**SABTRACK** is an academic digital governance and environmental management platform engineered under **IT 313 (System Analysis and Design)** at **Batangas State University – The National Engineering University, Lipa Campus**. Developed in active cooperation with **Barangay Sabang, Lipa City, Batangas**, the platform modernizes grassroots solid waste operations, drives community civic engagement, and enforces municipal accountability:

- **Official Approved Topic Title:**  
*SABTRACK: A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang*
- **Client Agency:** Barangay Sabang (Barangay Council / Local Government Unit), Lipa City, Batangas
- **Proponents:**
  - Jazztin H. Perez
  - Faith A. Valencia
  - May Sigrid M. Dimaano
- **Primary SDG Alignments:**
  - **SDG 11 (Sustainable Cities &amp; Communities):** Target 11.6 — Reduce environmental impact of municipal waste.
  - **SDG 12 (Responsible Consumption &amp; Production):** Target 12.5 — Substantially reduce waste generation through prevention, reduction, recycling, and reuse.

---

## 2. Core System Modules

SABTRACK 3.0 delivers a cohesive municipal waste governance ecosystem with specialized experiences for Residents, Barangay Staff, and Barangay Administrators:

### ♻️ Collection Schedules &amp; Route Notifications

- Interactive calendar and table views of garbage collection routes filtered by Purok (Purok 1 through Purok 7).
- Real-time resident notification registration via email advisories for collection days, delays, or emergency schedule changes.
- Administrative schedule editor with real-time broadcast propagation.

### 📸 Verified Community Waste Reporting

- Resident incident filing with mandatory photo evidence, incident category (Violations, Uncollected Garbage, Illegal Dumping, Overflowing Bins), and Purok geolocation.
- **Privacy Enforcement (RA 10173):** Server-side camera EXIF GPS scrubbing upon image ingestion to protect resident privacy.
- Interactive **PhotoZoom Modal** allowing reviewers to inspect evidence with pan, zoom, and reset controls.
- Immutable status lifecycle: `PENDING` ➔ `INVESTIGATING` ➔ `IN_PROGRESS` ➔ `RESOLVED` / `DISMISSED` with full reviewer audit timestamps.

### 🎖️ SAB-Points Gamification &amp; Rewards Store

- **Audited Civic Ledger:** Cryptographically signed ledger records for all point earnings, claims, and voucher redemptions.
- **Civic Action Tasks:** Earn points for daily waste segregation (25 pts), reporting violations with verified evidence (50 pts), and zero-violation monthly records (100 pts).
- **Physical Goods &amp; Airtime Redemption:** Redeem earned points for physical rewards (5kg/10kg Rice packs, Grocery packages, Mobile Load 100 PHP).
- **Secure 8-Character Vouchers:** Instant generation of unique alphanumeric redemption vouchers with one-click copy and QR verification codes.

### 🛡️ Integrated Identity Verification (OCR + Face Biometrics)

- **Government ID OCR Scanning:** Browser and server-side OCR supporting PhilSys National ID, Driver's License, SSS/UMID, Postal ID, Passport, Voter's ID, and Senior/PWD IDs.
- **Liveness Face Biometrics:** Live webcam/mobile camera capture with posture detection, alignment overlays, and facial verification against government ID photos.
- Automated validation of citizen identity upon registration with verified badges displayed on resident profiles.

### 📚 Awareness Hub &amp; Continuous Reading Rewards

- Interactive educational repository with segregation matrices, Philippine legal bases (RA 9003, Clean Air Act, EPR Act of 2022), and Barangay Sabang sustainability benchmarks.
- **45-Second Heartbeat Reward Engine:** Residents reading verified educational guides earn +5 SAB-Points upon completion, enforced by active heartbeat timers.
- Verified educational video catalogs with direct YouTube tutorials and expandable FAQ accordions.

### 🤖 EcoGabay AI Chatbot

- Bilingual (Tagalog / English) assistant for waste segregation, local collection rules, and upcycling ideas.
- Embedded upcycling project catalog with materials lists, step-by-step procedures, and academic citations.
- Movable, draggable floating widget with auto-close outside and keyboard dismissal.

### 📊 Executive Business Analytics &amp; Memorandum Export

- 6-stage analytics procedure analyzing report volumes, resolution rates, and Purok compliance patterns.
- Geographic hotspot matrix identifying high-frequency violation areas across Purok 1–7.
- Predictive forecasting model for waste volume trends and municipal risk assessment.
- One-click generation of printable/downloadable official PDF memoranda for barangay council sessions.

---

## 3. Technology Stack &amp; Architecture

SABTRACK 3.0 is built as a **Modular Monolith** with decoupled frontend and backend services:

```mermaid
flowchart LR
    Resident[Resident / Admin Portal] -->|Next.js 16 App Router / Port 3000| Web[Frontend Web App]
    Web -->|JSON REST API /api/v1 HttpOnly Cookie + CSRF| API[FastAPI Backend / Port 8000]
    Web <-->|WebSockets /ws/sync| API
    API --> DB[(PostgreSQL 16 Database)]
    API --> Store[(Private Object Storage)]
    API --> AI[(EcoGabay Gemini AI / Local Knowledge)]
```


| Layer        | Technologies                                                     | Key Features                                                                                                   |
| ------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Frontend** | Next.js 16 (Turbopack), React 19, TypeScript, Tailwind CSS       | Minimal Green Neumorphic Design (`#0F5132`, `#198754`, `#f4f8f5`), Responsive Layout, Real-time WebSocket sync |
| **Backend**  | Python 3.13, FastAPI 0.115, Pydantic v2, SQLAlchemy 2.0, Alembic | Modular API architecture, background tasks, OCR service, facial biometric matching                             |
| **Database** | PostgreSQL 16, psycopg 3.x                                       | 14 Alembic schema migrations, relational constraints, foreign keys, audited ledger                             |
| **Security** | Argon2id, Secure HttpOnly Cookies, Double-Submit CSRF            | 3-Role RBAC (`RESIDENT`, `BARANGAY_STAFF`, `BARANGAY_ADMIN`), IP/Account rate limiting with live countdown     |
| **Testing**  | Pytest, Starlette TestClient, Vitest, React Testing Library      | 283 hermetic tests covering 100% of core APIs, RBAC rules, and UI components                                   |


---

## 4. Project Directory Layout

```text
SABTRACK-3.0/
├── apps/
│   ├── api/                           # Backend Application
│   │   ├── alembic/                   # Alembic migrations (0001 - 0014)
│   │   ├── app/                       # FastAPI application
│   │   │   ├── api/v1/endpoints/      # REST API route controllers
│   │   │   ├── core/                  # Security, database, websocket, errors
│   │   │   └── modules/               # Domain services (identity, reports, gamification...)
│   │   ├── tests/                     # 22 Hermetic Pytest test suites (141 tests)
│   │   ├── requirements.txt           # Python dependency specifications
│   │   ├── alembic.ini                # Alembic database configuration
│   │   └── Dockerfile                 # Backend containerization
│   └── web/                           # Frontend Application
│       ├── public/                    # Badges, rewards, task images, civic assets
│       ├── src/                       # Next.js 16 App Router
│       │   ├── app/                   # App Router pages (/resident, /admin, /login...)
│       │   ├── components/            # Reusable UI widgets, modals, headers, footers
│       │   ├── lib/                   # API clients, auth context, real-time sync
│       │   └── types/                 # TypeScript type definitions
│       ├── tests/                     # 29 Vitest UI component test suites (142 tests)
│       └── package.json               # Node.js dependencies
├── scripts/                           # Operational Batch & Seeder Runners
│   ├── dev.bat                        # Concurrent full-stack dev server launcher
│   ├── init-database.bat              # Migrate PostgreSQL schema & seed demo dataset
│   ├── install-postgres.bat           # PostgreSQL installer helper
│   ├── run-api.bat                    # Start backend server
│   ├── run-web.bat                    # Start frontend server
│   ├── run-tests.bat                  # Full automated test suite runner
│   ├── seed-demo.bat                  # Unified complete demonstration dataset runner
│   ├── seed-demo.py                   # Unified seed, verify, and cleanup CLI
│   ├── seed-synthetic-reports.bat     # Synthetic 500-report analytics generator wrapper
│   ├── seed-synthetic-reports.py      # Deterministic 90-day synthetic report generator
│   ├── seed-users.bat                 # Baseline accounts & schedules seeder wrapper
│   ├── seed-users.py                  # Baseline areas, role accounts, & schedules seeder
│   └── verify-synthetic-data.py       # Portable analytics & integrity verification suite
├── .gitignore                         # Project ignore specifications
├── docker-compose.yml                 # Database & container configuration
└── README.md                          # Primary project documentation
```

---

## 5. Local Quick Start & Team Synchronization

### Prerequisites

- **Python 3.13+** installed (with virtual environment at `apps/api/.venv`)
- **Node.js v22+** installed
- **Git** installed
- **PostgreSQL 16+** (or run `.\scripts\install-postgres.bat`)

### 1. Configure Local PostgreSQL via Environment Variables

Copy the example environment file and adjust `DATABASE_URL` to match your local PostgreSQL username, password, host, port, and database name:

```cmd
copy apps\api\.env.example apps\api\.env
```

`apps/api/.env` is gitignored — never commit `.env` files, database dumps, or real credentials. Both the API server and all seeding scripts read `DATABASE_URL` from shell environment variables first, then `apps\api\.env` (or `ENV_FILE`).

Optional deterministic seeder environment variables (also configurable via CLI flags):
- `DEV_SEED_PASSWORD` — overrides the default development-only password for seeded demo accounts.
- `SEED_RANDOM_SEED` — fixes the PRNG seed (default: `20261202`).
- `SEED_REFERENCE_DATE` — fixes the UTC reference date (`YYYY-MM-DD` or ISO-8601 datetime) so teammates generate byte-for-byte identical historical timelines.

For the optional Docker Compose setup, set `POSTGRES_PASSWORD` in a local `.env` at the repository root or in your shell before running Compose. Use a URL-safe password because Compose also inserts it into the API's database URL. If the Compose database volume already exists, use its current password or change that password in PostgreSQL before updating the local setting.

#### Source submission

After committing the reviewed submission changes, export the commit from the repository root:

```sh
git archive --format=zip --prefix=SABTRACK-3.0/ --output=../SABTRACK-3.0-submission.zip HEAD
```

Review the ZIP contents and scan the source and Git history for secrets before submitting. The source package includes the placeholder environment template. Keep real environment files, credentials, database dumps, and local uploads outside the package. Set required secrets locally or in the deployment provider's backend environment.

### 2. Initialize, Migrate, and Seed in One Step

```cmd
REM 1. Clone repository
git clone https://github.com/perezjazztin/SABTRACK-3.0.git
cd SABTRACK-3.0

REM 2. Run Alembic migrations and seed the complete demonstration dataset
.\scripts\init-database.bat

REM 3. Launch both Backend and Frontend concurrently
.\scripts\dev.bat
```

### 3. Seeding, Reproducibility, Verification, and Cleanup Commands

When pulling subsequent backend updates or database migrations from GitHub, **always apply migrations first** before re-seeding:

```cmd
cd apps\api
.\.venv\Scripts\python.exe -m alembic upgrade head
cd ..\..
```

#### Generate Complete Demonstration Dataset (Idempotent)

Generates all 7 Barangay Sabang / demo areas, the 3 role-based demo accounts plus 154 synthetic community accounts (`@sabtrack.example`), collection schedules, advisories, announcements, rewards catalog, initiatives, 1,200 deterministic 180-day waste reports with status histories, 400 participation claims, `SAB-Points` ledger transactions, redemptions, and notifications while preserving any existing real user accounts and non-demo records:

```cmd
.\scripts\seed-demo.bat
```

Cross-platform Python equivalent with optional deterministic flags:

```cmd
.\apps\api\.venv\Scripts\python.exe scripts\seed-demo.py --seed 20261202 --reference-date 2026-12-02 --trend realistic
```

Useful flags:
- `--trend {realistic,upward,downward,stable,irregular,sparse}` — tests multi-phase, rising, declining, or stationary OLS regression trajectories (default: `realistic`).
- `--seed <int>` — fixed random seed for reproducible generation (default: `20261202`).
- `--reference-date <YYYY-MM-DD>` — anchors the 180-day historical window to a fixed UTC date (defaults to today's UTC date when omitted so recent trends align with the current day).
- `--no-force` — skips replacing existing demo reports if already seeded.
- `--dry-run` — checks schema readiness and existing counts without modifying the database.

#### Attach evidence to existing synthetic reports

Run this from the repository root after applying the current Alembic migrations. The backfill fills blank photo references and replaces the old demo placeholder in reports marked `is_demo_data=True`. It preserves other photo references, timestamps, and report history.

```powershell
.\apps\api\.venv\Scripts\python.exe scripts\seed-demo.py --backfill-evidence --dry-run
.\apps\api\.venv\Scripts\python.exe scripts\seed-demo.py --backfill-evidence
```

The seeder and backfill share six generated, illustrative JPEGs. The backfill stores each image once in PostgreSQL `stored_images` and serves it through the authenticated upload route. For a hosted demo database, run the same commands from a trusted checkout with `DATABASE_URL` set securely to that database. Run the backfill once per database. Repeated runs are safe. The sample scenes are fictional and may be reused across demo reports.

### Report lifecycle and analytics

Residents can edit or withdraw their own active Submitted reports until barangay personnel first move them into review or another status. Staff can update active report statuses. Administrators can archive reports, optionally link a duplicate to its original, and restore an administrative archive. Withdrawals remain visible to administrators in the archived and withdrawn queue. All these actions retain the original report and record the acting account, timestamp, and reason or edited fields in the report history.

Valid incident counts, categories, locations, resolution rates, forecasting and model validation exclude withdrawn reports and archives marked duplicate, invalid, accidental, or inappropriate. Administrative corrections retain the underlying historical incident. All dispositions stay out of the active queue and operational backlog until an administrator restores an archive. Dashboard historical KPIs and Business Analytics use the same valid-incident filter. Inactive reports cannot earn a resolution award. Previously posted bonuses stay in the ledger because the existing reward refund workflow does not reverse report awards.

Apply `python -m alembic upgrade head` from `apps/api` before starting the updated local API or rolling out the hosted backend. Migration `0019_report_lifecycle` adds nullable metadata and a duplicate-report foreign key. Existing reports remain active and their historical status entries stay intact.

#### Verify Seeded Data & Business Analytics

Run the portable database, analytics, and multi-scenario verification suite (pass `--check-idempotency` to re-run seeding and verify zero duplicates):

```cmd
REM Verify current database, gamification, notifications, & analytics benchmarks
.\apps\api\.venv\Scripts\python.exe scripts\verify-synthetic-data.py

REM Full verification including idempotent re-seeding check
.\apps\api\.venv\Scripts\python.exe scripts\verify-synthetic-data.py --check-idempotency
```

#### Clean Up Synthetic Demonstration Data

Safely removes synthetic demonstration records (`is_demo_data=True` and `@sabtrack.example` synthetic accounts) while preserving all real user accounts, non-demo reports, schedules, and manual records:

```cmd
.\scripts\seed-demo.bat --clean
```

Preview what cleanup would remove without modifying the database:

```cmd
.\scripts\seed-demo.bat --clean --dry-run
```

### Service Endpoints

- **Frontend Web Application:** [http://localhost:3000](http://localhost:3000)
- **Backend REST API:** [http://127.0.0.1:8000](http://127.0.0.1:8000)
- **Interactive Swagger Documentation:** [http://127.0.0.1:8000/api/v1/docs](http://127.0.0.1:8000/api/v1/docs)
- **Health Diagnostics:** [http://127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health)

---

## 6. Demonstration Accounts

Navigate to [http://localhost:3000/login](http://localhost:3000/login) to evaluate the system under any of the 3 role-isolated access levels (development-only; password configurable via `DEV_SEED_PASSWORD`):


| Role               | Email                          | Password               | Access Scope                                                                          |
| ------------------ | ------------------------------ | ---------------------- | ------------------------------------------------------------------------------------- |
| **Resident**       | `resident.demo@sabtrack.local` | `SabtrackDevPass2026!` | Resident Portal, Incident Reporting, SAB-Points, Awareness Hub, Schedules             |
| **Barangay Staff** | `staff.demo@sabtrack.local`    | `SabtrackDevPass2026!` | Staff Console, Incident Review &amp; Verification, Announcements, View-Only Analytics |
| **Barangay Admin** | `admin.demo@sabtrack.local`    | `SabtrackDevPass2026!` | Admin Console, Full Analytics, Memorandum Export, User Management, Schedules          |

An additional 154 synthetic community accounts (`@sabtrack.example` residents, staff, and admin) are also generated so the User Management directory, Leaderboard, and Waste Reports views reflect realistic multi-user activity.


---

## 7. Running Automated Tests

Run the full unified test suite across both frontend and backend:

```cmd
.\scripts\run-tests.bat
```

### Verified Test Results

- ✅ **Backend Pytest:** **141 / 141 passed (100%)** across 22 test files (Identity, RBAC, Reports, Gamification, Schedules, Storage, Chatbot, Analytics, WebSockets, OCR &amp; Biometrics)
- ✅ **Frontend Vitest:** **142 / 142 passed (100%)** across 29 test files
- ✅ **Total Test Suite:** **283 / 283 passed (100%)**
- ✅ **Next.js Production Build:** **20 / 20 static routes prerendered cleanly (0 TypeScript errors)**

---

## 8. Research Ethics &amp; Data Privacy

SABTRACK strictly complies with the **Philippine Data Privacy Act of 2012 (RA 10173)**:

- **Telemetry Stripping:** All uploaded community violation photos have camera EXIF metadata (GPS coordinates, camera serials, timestamps) stripped at ingestion before storage.
- **Data Minimization:** Complainant identities are strictly shielded from public view and restricted to authorized officials.
- **Secure Tokenization:** User passwords use Argon2id hashing; authentication tokens are stored exclusively as SHA-256 hashes at rest in the database.
- **Synthetic Demonstration:** All development and demonstration accounts operate on synthetic data (`is_demo_data=True`).

## Deploying on Vercel with Supabase Postgres

### Scheduled announcement publishing

The Announcements editor accepts publication dates in Philippine Standard Time
(Asia/Manila, UTC+8). The API stores UTC timestamps and checks eligibility at
publication. A continuously running API checks for due notices on startup and
every 15 seconds between passes. An eligible notice that became due during
downtime is published on the next check. Announcements currently have no
expiration field. Accounts that are archived or lose publication access
place their pending schedules in Drafts for an administrator to review.

Serverless deployments use the existing authenticated
`/internal/scheduled-maintenance` endpoint. Its checked-in cron runs once daily.
For a shorter publication delay, use an authenticated scheduler with the
required cadence or run the API continuously. Use the existing `CRON_SECRET`
as the bearer credential. Hosted timing has not been verified.

Publication and in-app notifications are committed together. Configured email
is dispatched after commit. Delivery failures are logged with the number of
successful recipients. The worker does not replay an email broadcast with
an uncertain delivery outcome, which could duplicate messages.

Create two Vercel projects for this repository.

| Vercel project | Root directory | Framework |
| --- | --- | --- |
| Backend | `apps/api` | FastAPI |
| Frontend | `apps/web` | Next.js |

Set these environment variables on the **backend** project before deploying.

| Variable | Value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Supabase **Transaction pooler** URL with `sslmode=require`. Copy the host and username from **Connect** and percent-encode special characters in the password. |
| `FRONTEND_URL` | Public frontend origin, such as `https://sabtrack.example.com` |
| `CORS_ORIGINS` | JSON array of allowed frontend origins, such as `["https://sabtrack.example.com"]` |
| `GEMINI_API_KEY` | Server-side key for live government ID OCR and the existing Vision face matcher |
| `RESEND_API_KEY` | Resend sending key |
| `SMTP_FROM_EMAIL` | From address on your verified Resend domain |
| `CRON_SECRET` | Long random secret for the backend maintenance cron |

For SMTP delivery instead of Resend, set `SMTP_ENABLED=true` and the SMTP host, port, credentials and sender on the backend. Port 587 with TLS or 465 with SSL is supported. SABTRACK uses its own FastAPI authentication and direct SQL, so the frontend needs only `INTERNAL_API_URL` set to the backend's reachable HTTPS origin. Vercel's backend deployment protection must allow requests from the frontend rewrite. Keep all provider credentials on the backend.

Before deploying the updated code, run the migration from `apps/api` with `DATABASE_URL` pointing to the target Supabase project. Use the Supabase **Session pooler** URL for this one-time migration. Keep the application's Supabase schema accessible only to trusted database roles. If this project has no other consumers of the Supabase Data API, disable it.

```sh
python -m alembic upgrade head
```

After redeploying both projects, open `/api/v1/health` on the frontend and confirm `database` is `connected` and `serverless` is `true`. Sign in from the frontend domain, submit a report with a phone photo and reopen it, run a real ID scan and fresh face capture with consent, and send a diagnostic email from the staff or admin portal. The backend cron runs daily at midnight Manila time to dispatch schedule reminders and remove expired verification images. Portal updates use polling on Vercel.

New biometric enrollment images persist in Postgres. On Vercel, new evidence photos use the private Supabase Storage bucket when `SUPABASE_URL` and `SUPABASE_STORAGE_SERVICE_ROLE_KEY` are configured, and fall back to Postgres if the bucket is unavailable. Set `EVIDENCE_STORAGE_BUCKET` if your bucket uses a name other than `report-evidence`. Existing report photos and facial templates stored on a previous server's disk require the original files for migration. Residents without a reachable template can still sign in with their password.
