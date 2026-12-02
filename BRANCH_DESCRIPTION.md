# Branch: `added-data-and-improve-some-features`

## Summary of Accomplishments & Changes

This branch adds unified deterministic demonstration data seeding alongside major improvements to identity verification, role-based portal isolation, authentication/session security, automated schedule reminders, EcoBot safety guardrails, and printable analytics reporting.

---

### 1. Unified Demonstration & Synthetic Data Seeding
- **Unified Demo CLI (`scripts/seed-demo.py`, `scripts/seed-demo.bat`, `scripts/init-database.bat`):**
  - Consolidated user, schedule, and synthetic report seeding into a reproducible, idempotent CLI supporting `--seed`, `--reference-date`, `--trend`, `--no-force`, `--verify`, and `--clean` (with `--dry-run`).
  - Added deterministic configuration examples (`DEV_SEED_PASSWORD`, `SEED_RANDOM_SEED`, `SEED_REFERENCE_DATE`) in `apps/api/.env.example` and updated `README.md`.
- **Enhanced Seeders & Verification (`scripts/seed-users.py`, `scripts/seed-synthetic-reports.py`, `scripts/verify-synthetic-data.py`):**
  - Expanded baseline accounts, schedules, and multi-trajectory historical waste reports with gamification claims, ledger transactions, redemptions, and notifications.
  - Added `apps/api/tests/test_seed_demo.py` to validate seeder determinism and cleanup behavior.

---

### 2. Identity Verification, ID Type Matching & Biometric Liveness
- **ID Type Classification & Mismatch Rejection (`apps/api/app/modules/identity_verification/services/ocr_service.py`, `schemas.py`, `endpoints/identity_verification.py`):**
  - Added independent front-ID type detection (`PHILIPPINE_NATIONAL_ID`, `DRIVERS_LICENSE`, `PASSPORT`, `UMID`, `OTHER_ID`, `NOT_AN_ID`), returning HTTP `422` on ID type mismatch along with `detected_id_type` / `detected_id_label`.
  - Added automatic cleanup of expired/completed temporary ID artifacts.
- **Face Clarity & Multi-Pose Liveness (`apps/api/app/modules/identity_verification/services/face_matching_service.py`, `apps/api/requirements.txt`):**
  - Added `check_face_clarity` / `is_unclear` detection, multi-key `GEMINI_API_KEYS` failover, and `numpy>=2.0.0` / `opencv-python-headless>=4.10.0`.
- **Registration & Liveness UI (`apps/web/src/app/register/page.tsx`, `FaceCaptureModal.tsx`, `types/verification.ts`, `api-client.ts`):**
  - Added front/back ID image capture, mismatch feedback banners, scan-state reset on ID type change, and guided multi-pose liveness capture (`closer`/`farther` visibility & lighting checks).

---

### 3. Role-Based Portal Isolation, Server-Side Proxy & Security Hardening
- **Dedicated Staff Portal & Forbidden Screen (`apps/web/src/app/staff/`, `apps/web/src/app/forbidden/`, `apps/web/src/lib/portal-routes.ts`):**
  - Separated `BARANGAY_STAFF` routes under `/staff` from `BARANGAY_ADMIN` routes under `/admin` and removed `USERS_READ` from staff permissions in `apps/api/app/core/security.py`.
  - Added `apps/web/src/proxy.ts` (`getRequiredRolesForPath`, `getModuleNameForPath`) to enforce role access on `/admin/*`, `/staff/*`, and `/resident/*` on the server, returning a branded HTTP `403` via `/forbidden`.
  - Added `no-store` cache headers for protected portal routes in `apps/web/next.config.ts`.
- **Upload Access Control (`apps/api/app/api/v1/endpoints/uploads.py`, `apps/api/app/modules/storage/service.py`):**
  - Restricted `GET /api/v1/uploads/{filename}` to authorized barangay personnel or the owning resident (`_user_can_access_upload`) to prevent cross-user IDOR.
- **EcoBot Safety & XSS Sanitization (`apps/api/app/modules/chatbot/service.py`, `apps/web/src/components/EcoBotWidget.tsx`):**
  - Added cyber/data-breach, prompt-injection, and off-topic coding guardrails in `evaluate_content_safety` plus `escapeHtml` sanitization in `EcoBotWidget`.

---

### 4. Authentication, Password Reset, Lockouts & Cross-Tab Session Sync
- **Self-Service Password Reset (`0016_password_reset_tokens.py`, `a50b4dba85be_merge_user_notifications_and_password_.py`, `auth.py`, `apps/web/src/app/forgot-password/`):**
  - Added `PasswordResetToken` model, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`, session invalidation on reset, and frontend `/forgot-password` flow.
- **Per-Account Lockouts & Cross-Tab Sync (`auth.py`, `login/page.tsx`, `auth-context.tsx`, `ProtectedRoute.tsx`):**
  - Enforced per-account `429` lockout countdowns (`sabtrack_login_lockouts`) and cross-tab session synchronization (`sabtrack_auth_sync`, `sabtrack:unauthorized`).

---

### 5. Automated Schedule Reminders, Broadcasts & Printable Analytics
- **Schedule Reminders & Notifications (`0015_schedule_reminders.py`, `schedules/models.py`, `schedules/service.py`, `main.py`, `notifications/service.py`, `announcements.py`, `notifications.py`):**
  - Added `ScheduleNotificationSubscription` with automated 15-minute background dispatch (`DAY_BEFORE`, `ON_DAY`, `CONFIRMED`), announcement email broadcasts, and `POST /api/v1/notifications/inquiry` wired to the landing page form.
- **Analytics & Printable Memorandum (`apps/api/app/api/v1/endpoints/analytics.py`, `analytics/service.py`, `PrintableAnalyticsReport.tsx`, `admin/analytics/page.tsx`):**
  - Added filter forwarding (`start_date`, `end_date`, `status`, `granularity`, `horizon_days`) to prescriptive simulation and narrative briefing endpoints plus printable executive report output.

---

### 6. Testing & Verification
- **Backend Pytest (`apps/api/tests/`):** **201 / 201 passed** (including new `test_forgot_password.py` and `test_seed_demo.py`).
- **Frontend Vitest (`apps/web/tests/`):** **215 / 215 passed across 38 test files** (including new `AuthSessionSync.test.tsx`, `EnvironmentalInquiry.test.tsx`, `ForgotPasswordPage.test.tsx`, and `MiddlewareAuth.test.ts`).
