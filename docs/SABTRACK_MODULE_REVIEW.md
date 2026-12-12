# SABTRACK 3.0 module review

12 December 2026 · Local development workspace · Read-only evaluation of application behavior

## Decision

Use the current build for a controlled demonstration with clearly marked sample data. Before a resident pilot, fix pickup accuracy, the public EcoBot data boundary, misleading confirmations and profile statistics, and the separation of demo and operational data. Require a two-device walkthrough before relying on publishing and notification features.

## Verification scope

All 266 backend tests and 266 frontend tests across 44 frontend files passed. TypeScript passed and ESLint reported no findings in the web source. Backend tests emitted 398 warnings and frontend logs included React act warnings. These counts measure test outcomes, not coverage. I also checked local aggregate counts, the public API, the resident formatter and the EcoBot date resolver. Source links point to the reviewed workspace.

I did not run a production build, a live Gemini or email delivery test, a real identity capture, a load test or a complete multi-device walkthrough. No application code or operational records were changed for this review.

## What the data actually represents

| Local observation | Interpretation |
|---|---|
| 7 active areas, all 7 flagged as demo | Registered areas include three demo zones, one street and three collection sectors. They do not establish an official purok count. |
| 12 public schedules out of 33 active, covering 3 areas | The homepage counts all 7 active areas. Distinguish registered areas from areas with published pickups. |
| 151 active, unarchived resident accounts, 8 without an area | Accounts are not a census. An unassigned resident needs an explicit service-area choice. |
| 4 distinct public pickup waste types | These are collection streams. The incident-report category list is a different classification. |
| 7 public announcements out of 25 active | All seven public titles are labeled demo bulletins. Visibility is intentional. |
| 1,200 of 1,201 report records flagged demo | This is a raw table count before incident eligibility and date filters. A mixed-data forecast cannot demonstrate real operating performance. |

## Fix before a resident pilot

### 1. Make pickup information consistent

- **Reproduced** — The resident time formatter returns 7:00 AM for 07:30 AM and 1:00 AM for 01:30 PM. Three published rows start at 07:30 AM. The formatter parses the minute and meridiem together as a number. See [schedule formatter](../apps/web/src/app/resident/schedules/page.tsx#L189).
- **Code finding** — The [resident home](../apps/web/src/app/resident/page.tsx#L416) fetches all schedules, then chooses a slot by day and time without matching the resident's area. Six weekdays have multiple active areas locally.
- **Change** — Normalize times at the API boundary, share a Manila-time formatter, use the saved service area, list all matching waste streams and apply relevant advisories. If no area is set, ask the resident to choose one.
- **Pass when** — Two residents in different areas see their own pickups on the same day. Test 07:30 AM, noon, midnight, 01:30 PM and 13:30 across the public page, resident home, schedule details and reminder preview.

### 2. Give General EcoBot the same publication rules as Public Services

- **Code finding** — [General EcoBot](../apps/api/app/modules/chatbot/service.py#L275) builds context from active schedules, notes and advisories. The [public listing](../apps/api/app/api/v1/endpoints/public_services.py#L24) applies narrower publication and area rules. The assistant also supplies fixed schedules when no rows exist or the lookup fails. Standalone replies can be cached for 24 hours.
- **Change** — Use a shared public projection for guests, omit internal notes, scope advisories, and return an unavailable message for missing records. Invalidate schedule answers after edits or bypass caching for time-sensitive questions.
- **Pass when** — With public, internal and inactive fixtures, a guest receives only the published facts. Removing the last public slot must immediately remove it from answers, including offline responses.

### 3. Make confirmations and profile values truthful

- **Code finding** — [Homepage signup](../apps/web/src/app/page.tsx#L274) sets success without sending or storing the contact. The separate environmental inquiry form has an API submission path. Disable the signup promise until a real opt-in, confirmation and unsubscribe flow exists.
- **Code finding** — [Resident profile](../apps/web/src/app/resident/profile/page.tsx#L341) falls back to 150 points, Green Champion, three reports and two resolved after failed loads. The active count subtracts resolved from total, which can count rejected reports as active. Use explicit open statuses and an unavailable state with retry.
- **Code finding** — Profile channel preferences are stored locally. [Schedule reminder state](../apps/web/src/app/resident/schedules/page.tsx#L186) also uses one shared browser key containing addresses, although the reminder itself is registered with the server. Fetch subscriptions per signed-in account and provide cancellation.
- **Pass when** — Failed requests produce no confirmation or invented values. A second account on the same device sees only its own reminders. Changes follow the original account to a different device and affect delivery.

### 4. Separate operational records from demo data

- **Code finding** — [Reports](../apps/api/app/api/v1/endpoints/reports.py#L119) infer demo status from an email substring. [Schedules](../apps/api/app/modules/schedules/service.py#L86), [announcements](../apps/api/app/modules/announcements/service.py#L323) and [initiatives](../apps/api/app/modules/gamification/service.py#L549) set demo status on creation. Claims default to operational. [Ledger analytics](../apps/api/app/modules/analytics/service.py#L522) can infer origin from email suffixes.
- **Change** — Assign origin explicitly at creation, propagate it to linked records and use a seed-batch identifier for test data. Review existing records before reclassification. Default operational dashboards to production and keep demo status visible in chat and printouts.
- **Pass when** — A demo and an operational user complete the same workflow. Each dataset reconciles to its own reports, claims and ledger entries. Validate cleanup on a disposable copy only.

### 5. Publish awareness content across devices

- **Code finding** — [Awareness catalog](../apps/web/src/lib/awareness-catalog.ts#L419) reads and writes browser storage. Admin edits are not distributed to another resident's device. [Reward logic](../apps/api/app/modules/gamification/service.py#L417) maintains separate resource eligibility rules.
- **Change** — Store resources, revision, publication state and eligibility in the backend. Use the same IDs for the resident catalog, staff review and rewards. Preserve past awards when retiring a resource.
- **Pass when** — Publish from a staff browser, read on a separate resident device, earn the expected credit once, then unpublish and verify the ledger remains intact.

## Remaining modules and feature improvements

“Check” entries are proposed verification work, not claims of observed failure.

| Module | Evidence and recommendation | Acceptance check |
|---|---|---|
| Registration, OCR and face matching | Existing tests cover mismatches, retries and temporary artifact expiry. Check real device capture and recovery with consenting testers. | Low light, denied camera access and interrupted capture each have a clear retry or support path. Verify cleanup after expiry. |
| Login, recovery, roles and personnel | Keep the existing role tests and last-admin protections. Check an already open session after an account is archived or its role changes. | A second tab updates its navigation and access, while historic reports and author attribution remain intact. |
| Reports, photos and review | [Status update](../apps/api/app/api/v1/endpoints/reports.py#L488) records a history event even for a repeated status. Define how repeated saves, legitimate note edits and reopening should behave. | A repeated save produces one intended transition and no duplicate notification or reward. An intentional note edit stays auditable. |
| Uploads and evidence | Existing tests cover image size, metadata stripping and downloads. Check the lifecycle of an uploaded photo if the user cancels before submitting. | Expired unattached files are removed without breaking evidence attached to a report or claim. |
| Public announcements and scheduled publishing | Search, categories and publication states exist. The [serverless cron](../apps/api/vercel.json#L3) runs once daily. A scheduled announcement may wait almost a day if that is the only worker. | Schedule a notice just after a maintenance run, measure actual delay, and show staff scheduled time, actual publication and email status separately. |
| Contact inquiries and email | Keep the inquiry API separate from the unfinished bulletin signup. Check delivery failure and retry with a test mailbox. | A submission has a reference and observable delivery outcome. Retrying failed mail does not duplicate successful deliveries. |
| Participation and claims | [Claim creation](../apps/api/app/modules/gamification/service.py#L557) looks up an initiative by ID without checking whether it is active there. Define the submission window for closed events. | Test an expired initiative, a late claim under an approved grace period and a missing initiative. Show specific feedback. |
| SAB-Points, rewards and redemptions | Existing concurrent stock, credit and correction tests use SQLite. Repeat on a disposable PostgreSQL database with production migrations. | Last-stock competition, cancellation and retries reconcile stock, balance and ledger exactly once. |
| Admin, staff and resident dashboards | [Admin home](../apps/web/src/app/admin/page.tsx#L110) invokes seven requests per refresh and resident home invokes five. The resident sync timestamp advances even if all requests fail. | Fail one service and show which card is stale. Fail all services and preserve the last successful sync time. |
| Realtime updates | [Shared sync](../apps/web/src/lib/use-realtime-sync.ts#L17) polls every two seconds by default even when a socket is connected. The two dashboard loaders alone can trigger roughly 210 and 150 calls per visible tab per minute respectively, before event-driven updates. This is a code-based estimate. | Measure request counts and response times with multiple tabs. Coalesce overlapping requests, slow background reconciliation and retain polling fallback on serverless deployments. |
| Descriptive analytics | [Overview](../apps/api/app/modules/analytics/service.py#L224) loads matching report history before date filtering and reads the full ledger. EcoBot also calls this overview. | Push Manila date boundaries and relevant aggregates into SQL. Compare old and new results at midnight and benchmark short windows against a larger dataset. |
| Forecasting and validation | OLS, baseline comparisons and insufficient-data states exist. Local data cannot validate operational accuracy. | Show sample size, forecast period, held-out error and baseline performance together. Allow a production-only “insufficient history” result. |
| Recommendations and what-if simulation | [Successful overview refreshes](../apps/web/src/app/admin/analytics/page.tsx#L223) replace scenario assumptions and results with defaults, including silent refreshes. | Enter a custom capacity and wait through the 60-second refresh. Preserve the draft, flag changed underlying data and offer recalculation. |
| Executive briefing and PDF | [Narrative generation](../apps/api/app/modules/analytics/service.py#L1552) accepts generated summary and findings text. The numeric snapshot is separate. | Render figures from verified fields, flag inconsistent generated claims, and bind the printout to one set of filters, dataset and timestamp. |
| EcoBot Analytics, REV-07 | Reproduced with [date resolution](../apps/api/app/modules/analytics/assistant.py) on 12 Dec 2026. “How many reports in November?” retained 30 days. Explicit ISO dates worked. Area and status follow-ups also need ambiguity tests. | Resolve November to 1–30 November or request the year. Confirm the interpreted scope before returning numbers. Test English, Filipino and Taglish against the same database fixture. |
| Release and operations | No tracked GitHub Actions workflow was found. Existing tests are useful but do not establish deployed behavior. | Automate the suites, migration checks, production build and two-browser smoke tests. Verify backup restoration, mail delivery, scheduled jobs and provider outages in staging. |

## Recommended delivery order

1. **Resident trust** — correct pickup times and area selection, align public EcoBot responses, remove false success and invented profile values.
2. **Data consistency** — separate demo data, persist awareness content and preferences, reconcile subscriptions and reward eligibility across accounts.
3. **Decision support** — improve date interpretation, preserve simulations and verify each exported metric against a single snapshot.
4. **Pilot readiness** — test two devices, scheduled delivery, PostgreSQL concurrency, recovery and realistic dashboard traffic.
