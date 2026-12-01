# SABTRACK 3.0 — Technical Business Analytics, Predictive Modeling, and Model Validation Report

**System:** SABTRACK: A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang, Lipa City  
**Prepared for:** BS Information Technology (Business Analytics Specialization) Academic Defense  
**Privacy Standard:** Republic Act No. 10173 (Data Privacy Act of 2012) — zero resident PII is aggregated, modeled, or transmitted.  
**Schema Migrations / New Dependencies:** **None required.** Reuses existing PostgreSQL tables (`reports`, `report_status_history`, `areas`, `participation_claims`, `points_ledger`, `initiatives`), Python standard library (`math`, `statistics`), TypeScript, and React SVG components.

---

## 0. Audit of Prior Implementation (Key Corrections Made)

Prior to enhancement, an audit of `apps/api/app/modules/analytics/service.py` identified several unsupported heuristics that misrepresented underlying logic:

1. **Non-Standard Forecasting Formula:** Previously computed only an OLS slope across 7 days and projected `(avg_daily + slope * 3.5) * 7.0` clamped at `>= 1.0`, without solving the OLS intercept $\beta_0$ or evaluating $\hat{y} = \beta_0 + \beta_1 t$.
2. **Fabricated "Bayesian Overflow Probability":** Used `min(95, max(5, ((cnt + 1) / (total + areas * 1.5)) * 100 * 2.2))`, multiplying an area share proportion by an arbitrary `2.2` factor despite the absence of physical bin fill sensors or waste weight data.
3. **Unvalidated Fleet, Cost & Risk Reduction Figures:** Hardcoded truck IDs (`TRUCK-01 4-Ton Compactor`), `35L Diesel`, `PHP` cost/savings rates (`* 1450`, `* 850`), and fixed reductions (`40%` clearance compression, `-25%` to `-55%` risk reduction) with no operational vehicle or budget database tables.
4. **Missing Validation & Sufficiency Guards:** Performed no chronological train/test split, no baseline comparisons, no MAE/RMSE/R², and emitted confident projections even when the database held only 0–3 reports.
5. **Resolution Timestamp Ordering Bug:** Previously read `status_history[0]` for `RESOLVED` duration, even though `Report.status_history` was ordered descending (`order_by="ReportStatusHistory.created_at.desc()"`), risking incorrect turnaround calculation if multiple transitions existed.

All five issues were corrected in the enhanced backend (`modeling.py`, `service.py`, `schemas.py`, `analytics.py`) and redesigned frontend (`admin/analytics/page.tsx`, `AnalyticsCharts.tsx`, `NarrativeBriefingPanel.tsx`).

---

## 1. Implemented Analytical Techniques & Algorithms

1. **Descriptive Analytics (`AnalyticsService.get_overview_analytics`):**
   - SQLAlchemy extraction + Python exact aggregations across filtered `reports`, `areas`, `participation_claims`, `points_ledger`, and `initiatives`.
   - Resolution rate, mean/median turnaround (from chronologically earliest `RESOLVED` history entry), unresolved backlog aging buckets (`0-2`, `3-7`, `8-14`, `15+` days), day-of-week & Area $\times$ Day-of-Week temporal heatmap, top reported locations (`location_text`), geographic coordinate cluster summary, claim approval/rejection rates, and double-entry `TransactionType` breakdown.
2. **Predictive Analytics (`app/modules/analytics/modeling.py`):**
   - **Ordinary Least Squares (OLS) Simple Linear Regression** on contiguous zero-filled daily or ISO-weekly **waste report counts** ($y_t \ge 0$), paired with consistent non-negative post-processing $\hat{y} = \max(0, \beta_0 + \beta_1 t)$ and approximate 95% normal-theory prediction intervals.
3. **Model Validation & Baseline Comparison (`build_model_validation`):**
   - **Chronological 80/20 Holdout Split** (training precedes testing with zero random shuffling).
   - **Expanding-Window Walk-Forward Time-Series Cross-Validation** (up to 5 chronological folds).
   - **Baselines:** 7-Period Trailing Moving Average, Training Historical Mean, and Naive Persistence (last training observation).
   - **Metrics:** MAE, MSE, RMSE, mathematically guarded $R^2$, residual analysis, and Train vs. Test RMSE overfitting/underfitting diagnostic.
4. **Prescriptive Analytics & What-If Scenario Simulator (`_build_prescriptive_analytics`, `compute_what_if_scenario`):**
   - **Transparent Weighted Rule Engine** (`REC-01` through `REC-06`) scoring backlog urgency, hotspot concentration, dominant category, peak reporting day, engagement review, and data sufficiency.
   - **Deterministic Queueing What-If Simulator** evaluating open backlog trajectory given administrator-configured daily resolution capacity and scenario influx adjustments.

---

## 2. Justification for Algorithm Selection

- **Why OLS Simple Linear Regression (instead of Random Forest / Neural Networks):** Barangay waste reporting in early platform adoption produces short, sparse univariate count series (tens of days/weeks, not tens of thousands of multivariate rows). OLS requires estimating only two parameters ($\beta_0, \beta_1$), resists high-variance overfitting on small datasets, provides exact closed-form reproducibility, and yields interpretable coefficients ($\text{reports/day}$ slope) directly aligned with defense coursework.
- **Why Report Counts (not Physical Tonnage):** SABTRACK's PostgreSQL schema records citizen incident submissions and statuses; no weighbridge or sensor weight logs exist.
- **Why Rule-Based Advisories + Queue Balance Simulation:** No fleet, fuel, crew shift, or budget tables exist in the schema, making integer vehicle routing or peso cost-benefit optimization invalid. Transparent threshold rules and queue balance equations avoid fabricating operational parameters.

---

## 3. Dataset Source & Feature Definitions

- **Operational Sources:** PostgreSQL tables `reports` (`id`, `category`, `status`, `area_id`, `location_text`, `latitude`, `longitude`, `is_demo_data`, `created_at`, `updated_at`), `report_status_history` (`new_status`, `created_at`), `areas` (`id`, `name`), `participation_claims` (`status`, `is_demo_data`, `created_at`), `points_ledger` (`points`, `transaction_type`, `created_at`), and `initiatives` (`is_active`, `is_demo_data`).
- **Extracted Time-Series Features:**
  - `date`: Calendar day (`YYYY-MM-DD`) or ISO week Monday start (`granularity="weekly"`).
  - `period_index` ($t \in \{0, 1, \dots, N-1\}$): Contiguous chronological step index.
  - `actual_count` ($y_t$): Number of reports submitted in bucket $t$.
  - **Causal Baseline Features (training-only):** Trailing 7-period moving average, historical training mean, last training value.
- **Synthetic vs. Production Isolation:** `is_demo_data` distinguishes seeded demonstration data (`scripts/seed-synthetic-reports.py`) from real barangay submissions (`dataset_mode = "all" | "production" | "demo"`). Mixed or demo-only views display an explicit demonstration banner.

---

## 4. Data Preprocessing Procedures

1. **PII Stripping:** Resident user IDs, names, emails, and descriptions are excluded prior to statistical computation; only counts, categories, statuses, area IDs/names, rounded coordinates, and `location_text` are retained.
2. **Contiguous Zero-Filling (`build_contiguous_count_series`):** Missing calendar days within `[series_start, series_end]` are explicitly populated with `0` counts so OLS time index spacing $t$ remains uniform.
3. **Chronological Resolution Timestamping (`_extract_resolved_at`):** Normalizes timezone-aware UTC timestamps and takes `min(created_at)` over `ReportStatusHistory` entries where `new_status == "RESOLVED"`, falling back to `Report.updated_at`.
4. **Zero-Denominator & Empty Dataset Guards:** Rates (`resolution_rate_pct`, `claim_approval_rate_pct`, `R²`) return `None` (`N/A` in UI) when denominators or target variance equal zero.
5. **Minimum Data Sufficiency Gates:**
   - **Forecasting (Daily):** $N \ge 14$ periods, $\ge 10$ reports, $\ge 5$ active days (`Weekly`: $N \ge 6$, $\ge 10$ reports, $\ge 4$ active weeks).
   - **Per-Area Forecasting:** $N \ge 14$ periods, $\ge 8$ area reports, $\ge 4$ active area days.
   - **Model Validation:** $N \ge 21$ daily periods ($\text{train} \ge 14$, $\text{test} \ge 5$) and $\ge 15$ reports (`Weekly`: $N \ge 8$ weeks, $\text{train} \ge 5$, $\text{test} \ge 3$).
   - Insufficient subsets automatically return `status = "INSUFFICIENT_DATA"` and suppress predictions/metrics.

---

## 5. Mathematical Formulas

1. **OLS Linear Regression Parameters** on training slice $\{(t_i, y_i)\}_{i=0}^{n-1}$:
   $$\beta_1 = \frac{\sum_{i=0}^{n-1}(t_i - \bar{t})(y_i - \bar{y})}{\sum_{i=0}^{n-1}(t_i - \bar{t})^2}, \qquad \beta_0 = \bar{y} - \beta_1 \bar{t}$$
2. **Consistent Non-Negative Clamping** (applied in both evaluation and forecasting):
   $$\hat{y}_t = \max\left(0.0,\; \beta_0 + \beta_1 t\right)$$
3. **Approximate 95% Normal-Theory Prediction Interval** at forecast step $t_*$:
   $$s_e = \sqrt{\frac{\sum_{i=0}^{n-1}(y_i - (\beta_0 + \beta_1 t_i))^2}{n - 2}}, \qquad \text{margin}(t_*) = 1.96\, s_e \sqrt{1 + \frac{1}{n} + \frac{(t_* - \bar{t})^2}{\sum_{i=0}^{n-1}(t_i - \bar{t})^2}}$$
   Clamped bounds: $[\max(0, \hat{y}_{\text{raw}} - \text{margin}),\; \max(0, \hat{y}_{\text{raw}} + \text{margin})]$.
4. **Regression Evaluation Metrics** over $m$ evaluation periods:
   $$\text{MAE} = \frac{1}{m}\sum_{j=1}^{m}|y_j - \hat{y}_j|, \qquad \text{MSE} = \frac{1}{m}\sum_{j=1}^{m}(y_j - \hat{y}_j)^2, \qquad \text{RMSE} = \sqrt{\text{MSE}}$$
   $$R^2 = 1 - \frac{\sum_{j=1}^{m}(y_j - \hat{y}_j)^2}{\sum_{j=1}^{m}(y_j - \bar{y})^2} \quad \text{(computed only when } \sum(y_j - \bar{y})^2 > 10^{-12}\text{)}$$
5. **What-If Queue Balance Equation:**
   $$\Delta B = \text{Influx}_{\text{scenario}} - \text{Capacity}_{\text{assumed}}, \qquad B(t) = \max\!\left(0,\; B_0 + \Delta B \cdot t\right)$$
   If $\Delta B < 0$ and $B_0 > 0$, $\text{ETA} = \frac{B_0}{|\Delta B|}$ days.

---

## 6. Training & Validation Methodology

- **Chronological Holdout Validation:** Sorts series strictly ascending by date and splits at `split_idx = max(min_train, min(n - min_test, round(0.8 * n)))`. OLS parameters $(\beta_0, \beta_1)$ and baseline values are fitted **exclusively** on `series[:split_idx]` and evaluated untouched on `series[split_idx:]`.
- **Expanding-Window Walk-Forward CV:** Progressively expands training end across up to 5 folds (`0..train_end`), predicting the next contiguous block without lookahead.
- **Data Leakage Prevention:** Verified by automated test asserting that extreme perturbation (`999`) applied to test-split observations produces **zero** change in training or test predictions generated from training parameters.
- **Overfitting & Underfitting Assessment:** Compares In-Sample Training RMSE against Out-of-Sample Test RMSE (`rmse_ratio = test_rmse / train_rmse`) and $R^2$ (`BALANCED_FIT`, `POTENTIAL_OVERFITTING`, or `HIGH_ERROR_UNDERFITTING`).

---

## 7. Actual Evaluation Results & Observed DB State

1. **Current Live PostgreSQL Database State (Observed):**
   - `reports_total = 3` (`reports_demo = 3`, `reports_real = 0`, single date `2026-10-29`, `reports_with_geo = 0`).
   - Because $N = 1 < 14$ and $3 < 10$, both `predictive.status` and `model_validation.status` correctly return **`INSUFFICIENT_DATA`**, suppressing all forecast counts and error metrics cleanly.
2. **Reproducible 90-Day Synthetic Benchmark Run (Upward Trajectory, 500 Reports via `compute_daily_counts("upward")` — Demonstration Only):**
   - **OLS Equation:** $\hat{y} = \max(0,\; 1.967 + 0.0806 \cdot t)$
   - **7-Day Forecast vs. Moving Avg Baseline:** `66.3` projected reports vs. `63.0` (7-day trailing MA baseline)
   - **Holdout Split:** `Train = 72 days`, `Test = 18 days`
   - **In-Sample Fit ($n=72$):** `MAE = 0.2526`, `MSE = 0.0850`, `RMSE = 0.2915`, `R² = 0.9709`
   - **Out-of-Sample Holdout ($n=18$):** `MAE = 0.2091`, `MSE = 0.0646`, `RMSE = 0.2541`, `R² = 0.7385`
   - **Expanding-Window CV Mean RMSE:** `0.3653` (OLS) vs. `1.1450` (Moving Average Baseline)

---

## 8. Baseline Model Comparison (90-Day Synthetic Benchmark — Demonstration Only)

| Model (Holdout Test Set, $n = 18$) | MAE | RMSE | Notes |
| --- | ---: | ---: | --- |
| **OLS Simple Linear Regression** | **0.2091** | **0.2541** | Captures continuous upward daily trend |
| Naive Persistence (Last Train Obs.) | 0.4444 | 0.6667 | Constant at last observed training day |
| 7-Period Trailing Moving Average | 1.0159 | 1.1309 | Lags behind trending growth |
| Training Historical Mean | 3.6111 | 3.6451 | Ignores temporal drift across 72 days |

*(Note: On stationary/flat or abrupt step-change real datasets, OLS may not outperform Moving Average; the Model Validation UI reports both side-by-side without bias.)*

---

## 9. Prescriptive Recommendation Logic

Rules evaluated deterministically in `AnalyticsService._build_prescriptive_analytics`:
- **REC-01 (`TRIAGE_BACKLOG`):** Active when `open_reports > 0`; score `min(100, 20 + min(40, open*1.5) + min(40, aged_gt_7d*3.0))`.
- **REC-02 (`HOTSPOT_MONITORING`):** Active for top area concentration; integrates verified area share % and area-level OLS forecast when area meets sufficiency.
- **REC-03 (`CATEGORY_INTERVENTION`):** Triggered when top category share $\ge 25\%$ (`HIGH` at $\ge 40\%$), mapping each category to RA 9003 administrative guidance.
- **REC-04 (`SCHEDULE_ALIGNMENT`):** Triggered when peak day-of-week share $\ge 20\%$ (vs. $14.3\%$ uniform expectation) across $\ge 7$ reports.
- **REC-05 (`CIVIC_ENGAGEMENT`):** Triggered on pending claims $> 0$ or zero verified claims despite $\ge 10$ reports.
- **REC-06 (`DATA_COLLECTION`):** Triggered when time-series sufficiency thresholds or geospatial coordinate coverage gaps exist.

---

## 10. Limitations & Future Improvements

1. **Univariate Linear Trend Assumption:** OLS captures monotonic linear drift over the selected window but does not model weekly seasonality or sharp weather/holiday spikes natively without longer multi-month history.
2. **Count-vs-Volume Proxy:** Citizen complaints measure reported incidents, not physical kilogram waste generation.
3. **Reporting Behavior Bias:** Changes in resident app adoption can raise report counts even if underlying waste accumulation is constant.
4. **Future Work:** Accumulate $\ge 90$ days of real barangay production logs, integrate optional weighbridge/MRF diversion tonnage tables before enabling physical resource optimization, and evaluate seasonal-trend regression (e.g., weekend indicator or Fourier terms) only when multi-quarter history validates lower out-of-sample RMSE.

---

## 11. Relevant Source Files & API Endpoints

- **Backend Statistical & ML Engine:** [modeling.py](file:///d:/3rd%20Year/SABTRACK-3.0/apps/api/app/modules/analytics/modeling.py)
- **Backend Aggregation, Prescriptive & Narrative Service:** [service.py](file:///d:/3rd%20Year/SABTRACK-3.0/apps/api/app/modules/analytics/service.py)
- **Backend Schemas:** [schemas.py](file:///d:/3rd%20Year/SABTRACK-3.0/apps/api/app/modules/analytics/schemas.py)
- **API Endpoints:** [analytics.py](file:///d:/3rd%20Year/SABTRACK-3.0/apps/api/app/api/v1/endpoints/analytics.py)
  - `GET /api/v1/analytics/overview` (RBAC: `analytics:read`)
  - `POST /api/v1/analytics/prescriptive/simulate` (RBAC: `analytics:read`)
  - `POST /api/v1/analytics/narrative-summary` (RBAC: `BARANGAY_ADMIN`)
- **Frontend Workspace, Types, Charts & Memo Panel:** [page.tsx](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/app/admin/analytics/page.tsx), [AnalyticsCharts.tsx](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/components/analytics/AnalyticsCharts.tsx), [NarrativeBriefingPanel.tsx](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/components/analytics/NarrativeBriefingPanel.tsx), [analytics.ts](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/types/analytics.ts), [api-client.ts](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/lib/api-client.ts), [AdminNavigation.tsx](file:///d:/3rd%20Year/SABTRACK-3.0/apps/web/src/components/AdminNavigation.tsx)
- **Synthetic Seeder & Benchmark Verification:** [seed-synthetic-reports.py](file:///d:/3rd%20Year/SABTRACK-3.0/scripts/seed-synthetic-reports.py), [verify-synthetic-data.py](file:///d:/3rd%20Year/SABTRACK-3.0/scripts/verify-synthetic-data.py)

---

## 12. Actual Automated Testing Results

- **Backend Pytest Suite** (`pytest tests/test_analytics.py tests/test_reports.py tests/test_schedules.py tests/test_gamification.py tests/test_gamification_rewards.py tests/test_user_notifications.py -q`): **`53 passed`** (`16.17s`), covering RBAC (`admin`/`staff`/`resident`/unauthenticated), empty dataset & zero-denominator handling, dataset isolation (`is_demo_data`), OLS math & non-negative clamping, chronological split data-leakage prevention, CV folds, baseline comparisons, insufficient-data suppression, What-If simulation, and Gemini/deterministic grounded narrative generation.
- **Frontend Vitest Suite** (`npx vitest run tests/AnalyticsPage.test.tsx tests/AdminLayout.test.tsx tests/ResidentLayout.test.tsx tests/NotificationsFlow.test.tsx`): **`4 passed` files, `21 passed` tests**, covering all 5 analytics tabs, interactive What-If simulation, insufficient-data suppression UI, Staff View-Only RBAC, and Admin summary/print flows.
- **TypeScript (`npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.json`)**: **Exit code 0** (zero type errors).
- **ESLint (`npx eslint` across all new/updated analytics & layout test files)**: **Exit code 0** (zero errors).
