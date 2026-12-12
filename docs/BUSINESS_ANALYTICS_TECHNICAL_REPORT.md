# SABTRACK 3.0 — Business Analytics Technical Report, Statistical Validation, and Defense Reference

**Project Title:** SABTRACK: A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang, Lipa City  
**Prepared for:** BS Information Technology (Business Analytics Specialization) Academic Defense  
**Privacy & Governance Standard:** Aggregated operational telemetry with no resident-identifying fields displayed or transmitted to AI synthesis (Republic Act No. 10173 aligned).  
**Database Migrations / New Package Dependencies:** **None required.** Uses existing PostgreSQL/SQLAlchemy tables, Python standard library (`math`, `statistics`), TypeScript, and React SVG visualizations.

---

## Classification of Evidence in This Report

To maintain academic transparency, every finding in this report is explicitly categorized:
- **Confirmed Implementations:** Code and mathematical logic verified directly in `apps/api/app/modules/analytics/` and `apps/web/src/`.
- **Experimentally Evaluated Alternatives:** Models evaluated via the same chronological validation protocol (e.g., Multiple Linear Regression with Time + Weekday indicators; Seasonal Naive lag-7 baseline).
- **Demonstration-Only Results:** Metrics computed on the seeded 180-day synthetic demonstration dataset (`is_demo_data=True`, `2026-06-05` to `2026-12-01`), which **must not** be cited as real-world operational accuracy.
- **Unimplemented Future Recommendations:** Longer multi-quarter real-data collection, physical weighbridge/MRF tonnage tables, and weather/holiday features.
- **Outstanding Defects or Limitations:** Inherent limits of univariate count series, reporting-bias caveats, and pre-existing unrelated frontend layout test failure noted in Section 25.

---

## 1. Purpose of SABTRACK's Business Analytics Module

SABTRACK's Business Analytics module transforms operational waste incident tickets, status transition logs, and community participation records into structured intelligence across five integrated workspaces:
1. **Unified Overview:** Executive KPIs, reporting hotspots, short-term forecast, reliability warnings, and top administrative priority.
2. **Descriptive Analytics:** Historical reporting patterns, resolution turnaround, backlog aging, service-area hotspots, weekday patterns, coordinate coverage, and SAB-Points ledger summaries.
3. **Predictive Analytics:** Ordinary Least Squares (OLS) time-series forecasting of expected future waste report counts (system-wide and per service area) with ~95% model-based uncertainty bands.
4. **Model Validation:** Leak-free chronological 80/20 holdout evaluation, pre-holdout expanding-window cross-validation, 7-day rolling-origin evaluation, baseline/candidate comparisons, and regression diagnostics.
5. **Prescriptive Analytics:** Rule-based priority recommendations (`REC-01`–`REC-06`) and an interactive deterministic What-If backlog simulator for capacity planning.

---

## 2. Descriptive, Predictive, and Prescriptive Analytics Definitions & Implementations

| Pillar | Guiding Question | SABTRACK Implementation (Confirmed) | Primary Source |
| :--- | :--- | :--- | :--- |
| **Descriptive** | *What happened?* | SQLAlchemy/Python aggregations of filtered reports, resolution durations, aging buckets, area/category shares, weekday/area heatmap, coordinate coverage, and participation/points ledger. | `AnalyticsService.get_overview_analytics` (`service.py`) |
| **Predictive** | *What might happen?* | Closed-form OLS Simple Linear Regression $\hat{y} = \max(0, \beta_0 + \beta_1 t)$ on contiguous zero-filled daily/weekly report counts, plus per-area OLS models with sufficiency gates. | `build_predictive_bundle`, `build_area_forecasts` (`modeling.py`) |
| **Validation** | *How reliable is the forecast?* | Chronological 80/20 holdout, pre-holdout expanding-window CV, horizon-aligned 7-day rolling-origin check, MAE/MSE/RMSE/guarded $R^2$, 5 baselines/candidates, and residual diagnostics. | `build_model_validation` (`modeling.py`) |
| **Prescriptive** | *What should we do?* | Deterministic weighted rule engine (`REC-01`–`REC-06`) + deterministic queue-balance What-If simulator with manual influx override option. | `_build_prescriptive_analytics`, `compute_what_if_scenario` (`service.py`) |

---

## 3. Actual Data Sources and Database Attributes Used

All computations read directly from existing PostgreSQL tables via SQLAlchemy ORM (`apps/api/app/modules/`):

- **`reports` (`Report`):** `id`, `category` (`ReportCategory` enum: 6 categories), `status` (`ReportStatus` enum: `SUBMITTED`, `UNDER_REVIEW`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`), `area_id`, `location_text`, `latitude`, `longitude`, `is_demo_data`, `created_at`, `updated_at`. Resident PII (`resident_id`, user names, emails, report free-text descriptions) is **never** emitted by analytics endpoints.
- **`report_status_history` (`ReportStatusHistory`):** `report_id`, `previous_status`, `new_status`, `created_at`. Used to extract exact chronological resolution timestamps.
- **`areas` (`Area`):** `id`, `name`, `code`, `is_active`. Maps service areas (`General Luna St.`, `Sector 1`, `Sector 2`, `Sector 3`, and 3 synthetic demo zones).
- **`participation_claims` (`ParticipationClaim`):** `resident_id`, `status` (`APPROVED`, `REJECTED`, `PENDING`), `is_demo_data`, `created_at`.
- **`points_ledger` (`PointsLedger`):** `resident_id`, `claim_id`, `points`, `transaction_type` (`CLAIM_AWARD`, `CIVIC_BONUS`, `ARTICLE_READ_AWARD`, `REWARD_REDEMPTION`, `REWARD_REFUND`), `created_at`.
- **`initiatives` (`Initiative`):** `is_active`, `is_demo_data`.

---

## 4. Raw Record Count vs. Aggregated Model Observation Count

Administrators and panelists must clearly distinguish **individual database records** from **aggregated time-series periods**:

- **Raw Database Records (Live DB Inspection):**
  - **Demonstration Scope (`dataset_mode="demo"`):** `1,200` individual waste reports (`is_demo_data=True`), `400` participation claims, `149` unique participants.
  - **Production Scope (`dataset_mode="production"`):** `1` real test report (`id=8807`, created `2026-12-04 08:49 UTC` / `16:49 PHT`, `RESOLVED`), `0` claims, `+51` net ledger points.
  - **Mixed Scope (`dataset_mode="all"`):** `1,201` total reports (`1,200` demo + `1` production).
  - *Note on prior `1,199` observation:* Report primary keys span `7606..8807` (`1,202` slots for `1,201` rows), showing 1 historical record deletion prior to the current `1,200` demo + `1` production DB state. There is no `archived` or `withdrawn` status column in `ReportStatus`.
- **Aggregated Model Observations (`dataset_mode="demo"`):**
  - **Daily granularity:** `180` contiguous daily buckets (`2026-06-05` through `2026-12-01` PHT), consisting of `170` active reporting days and `10` genuine zero-report days within the confirmed observation window.
  - **Weekly granularity:** `27` ISO weeks spanned, minus `2` incomplete boundary weeks (`2026-06-01` starting Friday June 5; `2026-11-30` ending Tuesday Dec 1), leaving **`25` complete 7-day ISO weeks** (`2026-06-08` through `2026-11-23`).

---

## 5. Data Cleaning and Preprocessing

1. **Data minimization:** Location rankings use standardized street or subdivision names. Coordinate coverage counts valid pairs. Raw report text, incident coordinates, resident identities, and credentials stay out of the analytics response.
2. **Philippine Local Time Alignment (`Asia/Manila`, UTC+8):** `_to_ph_date()` converts UTC timestamps to UTC+8 before daily/weekly bucketing and weekday extraction (`Mon`–`Sun`), preventing late-night UTC boundary shifts.
3. **Chronological Resolution Timestamping (`_extract_resolved_at`):** Takes `min(created_at)` over `ReportStatusHistory` rows with `new_status == "RESOLVED"`, falling back to `Report.updated_at`. Each report currently in `RESOLVED` status is counted at most once.
4. **Contiguous Zero-Filling (`build_contiguous_count_series`):** Calendar gaps strictly inside `[series_start, series_end]` receive `0` so OLS period spacing $t = 0, 1, \dots, N-1$ remains uniform.
5. **Zero-Denominator & Sufficiency Guards:**
   - Rates (`resolution_rate_pct`, `claim_approval_rate_pct`, $R^2$) return `None` (`N/A`) when denominators or target variance ($\text{SST} \le 10^{-12}$) are zero.
   - **Forecasting (Daily):** $N \ge 14$ periods, $\ge 10$ reports, $\ge 5$ active periods (`Weekly`: $N \ge 6$, $\ge 10$ reports, $\ge 4$ active weeks).
   - **Per-Area Forecasting:** $N \ge 14$ periods, $\ge 8$ reports, $\ge 4$ active periods (`Weekly`: $N \ge 6$, $\ge 6$ reports, $\ge 3$ active weeks).
   - **Model Validation:** $N \ge 21$ daily periods ($\text{train} \ge 14$, $\text{test} \ge 5$, $\ge 15$ reports) or $N \ge 8$ complete weeks ($\text{train} \ge 5$, $\text{test} \ge 3$, $\ge 15$ reports).

---

## 6. Dataset Observation Window, Cutoff Audit, and Limitations

### Confirmed Cutoff Bug Found and Fixed
In the prior code (`service.py` line 221), the time-series end date was computed as:
$$\text{series\_end} = \text{end\_bound} \;\text{or}\; \max(\text{max\_rep\_date},\; \text{now\_date})$$
Because the synthetic seeder (`scripts/seed-synthetic-reports.py`) generated 180 days ending `2026-12-01` (`reference_date = 2026-12-02`), advancing wall-clock dates (`2026-12-02`, `2026-12-03`, `2026-12-04`) automatically appended **unobserved trailing zero-report days** (`0, 0, 0`), expanding `180` days to `183` days and artificially distorting OLS slopes, 7-day forecasts, and test-set RMSE every day the clock advanced.

**Fix Implemented (`service.py`):**
- `series_end` now anchors to `end_bound or max_rep_date or now_date`, never padding unobserved days past the confirmed dataset end (`2026-12-01` for `demo`).
- Incomplete current calendar days (`d == now_ph_date`) and incomplete boundary ISO weeks (weeks whose Monday–Sunday interval falls partially outside `[series_start, series_end]` or ends on/after `now_ph_date`) are automatically excluded from predictive modeling and validation (`incomplete_periods_excluded`), while raw descriptive KPIs still reflect all eligible reports in scope.
- **Coverage vs. Backlog Aging Distinction:** `DatasetProfile.observation_cutoff_date` governs time-series modeling (`2026-12-01` in `demo`), whereas operational backlog aging (`0-2`, `3-7`, `8-14`, `15+` days) measures ticket age from submission timestamp to the current evaluation clock (`now`).

---

## 7. Exact Predictive Algorithm and Model Formulation

**Algorithm:** Ordinary Least Squares (OLS) Simple Linear Regression with consistent non-negative post-processing.

$$\hat{y}_{\text{raw}}(t) = \beta_0 + \beta_1 t, \qquad \hat{y}(t) = \max(0.0,\; \beta_0 + \beta_1 t)$$

**Approximate 95% Normal-Theory Prediction Interval** at horizon step $t_*$ (representing model-based statistical uncertainty, **not** 95% accuracy):
$$s_e = \sqrt{\frac{\sum_{i=0}^{n-1}(y_i - (\beta_0 + \beta_1 t_i))^2}{n - 2}}, \qquad \text{margin}(t_*) = 1.96\, s_e \sqrt{1 + \frac{1}{n} + \frac{(t_* - \bar{t})^2}{\sum_{i=0}^{n-1}(t_i - \bar{t})^2}}$$
Bounds are clamped at $\ge 0.0$: $[\max(0, \hat{y}_{\text{raw}} - \text{margin}),\; \max(0, \hat{y}_{\text{raw}} + \text{margin})]$.

---

## 8. Independent and Dependent Variables

- **Independent Variable ($X = t$):** Contiguous chronological time period index ($t \in \{0, 1, \dots, N-1\}$, where $t=0$ is `2026-06-05` in daily demo scope).
- **Dependent Variable ($Y$):** Count of eligible waste reports submitted in period $t$. It models **citizen reporting volume**, not physical kilogram waste generation or collection truck tonnage.

---

## 9. Mathematical Explanation of Slope and Intercept

- **Slope ($\beta_1$):** Estimated average change in expected daily (or weekly) report count per unit increase in time index $t$:
  $$\beta_1 = \frac{\sum_{i=0}^{n-1}(t_i - \bar{t})(y_i - \bar{y})}{\sum_{i=0}^{n-1}(t_i - \bar{t})^2}$$
- **Intercept ($\beta_0$):** Expected baseline report count at $t = 0$ (start of the selected observation window):
  $$\beta_0 = \bar{y} - \beta_1 \bar{t}$$
- **Optimization Objective:** Minimizes Sum of Squared Errors $\text{SSE} = \sum_{i=0}^{n-1}(y_i - \hat{y}_i)^2$ (equivalently minimizing MSE).

---

## 10. Model Training Process

Closed-form OLS estimation **is** supervised model training because it learns parameters $(\beta_0, \beta_1)$ directly from historical input-target pairs $\{(t_i, y_i)\}$ to minimize MSE/SSE.
- **Why Gradient Descent Is Not Required:** For univariate (and low-dimensional $p \le 8$) OLS regression, the convex quadratic objective has an exact analytical global minimum computable in $O(N)$ arithmetic without step-size tuning or convergence iteration.
- **Evaluation Model vs. Final Forecasting Model:**
  1. **Validation Model** (`build_model_validation`): Fitted **only** on the chronological training slice (`144` daily periods: `2026-06-05` to `2026-10-26`) so the final `36` periods remain unseen.
  2. **Final Forecasting Model** (`build_predictive_bundle`): Fitted on **all** `180` confirmed historical periods (`2026-06-05` to `2026-12-01`) so forward projections (`2026-12-02` to `2026-12-08`) incorporate the latest confirmed observations.

---

## 11. Worked Example of Forecast Calculation (Actual Demo Scope)

Using the confirmed 180-day daily demo dataset (`2026-06-05` to `2026-12-01`, $N = 180$, indices $t = 0 \dots 179$):
- Fitted final OLS parameters: $\beta_0 \approx 4.601$, $\beta_1 \approx +0.0231$ reports/day.
- Hypothesis equation: $\hat{y}(t) = \max(0,\; 4.601 + 0.0231 \times t)$.
- Computing the next 7 days ($t = 180 \dots 186$, covering `2026-12-02` through `2026-12-08`):
  - $t = 180$: $\hat{y} = 4.601 + 0.0231(180) = 4.601 + 4.158 = \mathbf{8.76}$
  - $t = 181$: $\hat{y} = 4.601 + 0.0231(181) = \mathbf{8.78}$
  - $t = 182$: $\hat{y} = \mathbf{8.81}$
  - $t = 183$: $\hat{y} = \mathbf{8.83}$
  - $t = 184$: $\hat{y} = \mathbf{8.85}$
  - $t = 185$: $\hat{y} = \mathbf{8.88}$
  - $t = 186$: $\hat{y} = \mathbf{8.90}$
- **Total 7-Day Projected Reports:** $\sum_{t=180}^{186} \hat{y}(t) \approx \mathbf{61.8}$ reports (vs. 7-day trailing moving average baseline of $12.43 \times 7 = \mathbf{87.0}$ reports).

---

## 12. Chronological Train-Test Splitting

- **Daily Demo (`N = 180`):** Split at `split_idx = round(0.8 * 180) = 144` -> **Train = 144 days** (`2026-06-05` to `2026-10-26`), **Holdout Test = 36 days** (`2026-10-27` to `2026-12-01`).
- **Weekly Demo (`N = 25` complete weeks):** **Train = 20 weeks** (`2026-06-08` to `2026-10-19`), **Holdout Test = 5 weeks** (`2026-10-26` to `2026-11-23`).
- Zero random shuffling; zero future-target leakage.

---

## 13. Expanding-Window and 7-Day Rolling-Origin Validation

1. **Pre-Holdout Expanding-Window Cross-Validation:** Restricted strictly to `counts[:split_idx]` (`0..143`) so the 36-day holdout never participates in validation comparison. On `N=180` (`split_idx=144`), 4 folds are evaluated with step `32` (`train=14, 46, 78, 110`, each validating the next `32` days).
2. **Horizon-Aligned 7-Day Rolling-Origin Evaluation:** Evaluates 5 non-overlapping 7-day forecast origins across the unseen holdout window (`t = 144, 151, 158, 165, 172` -> `35` unseen test days). At each origin $o$, every candidate model trains strictly on `counts[:o]` and forecasts `counts[o : o+7]`.

---

## 14. Mathematical Formulas for Evaluation Metrics

Over $m$ evaluation observations $\{(y_j, \hat{y}_j)\}_{j=1}^m$:
$$\text{MAE} = \frac{1}{m}\sum_{j=1}^{m}|y_j - \hat{y}_j|, \qquad \text{MSE} = \frac{1}{m}\sum_{j=1}^{m}(y_j - \hat{y}_j)^2, \qquad \text{RMSE} = \sqrt{\text{MSE}}$$
$$R^2 = 1 - \frac{\sum_{j=1}^{m}(y_j - \hat{y}_j)^2}{\sum_{j=1}^{m}(y_j - \bar{y})^2} \quad (\text{computed only when } \sum (y_j - \bar{y})^2 > 10^{-12})$$

- **Why Classification Metrics Are Excluded:** Waste report counts are numerical quantities, not discrete classes; accuracy %, precision, recall, F1, confusion matrices, and ROC-AUC do not apply.
- **Why Ordinary MAPE Is Excluded:** Genuine zero-report days ($y_j = 0$) exist in the series (`10` days in demo scope), making percentage error $|y_j - \hat{y}_j|/y_j$ undefined.

---

## 15. Actual Before-and-After Validation Results (`dataset_mode="demo"`)

| Metric / Property | Before Audit (Dec 4 Mixed/Padded Bug) | After Audit (Confirmed Demo Cutoff) |
| :--- | :---: | :---: |
| **Raw Demo Reports** | 1,199 (prior snapshot) / 1,200 (current) | **1,200** (exact seeder count) |
| **Aggregated Daily Periods** | 183 (`2026-06-05` to `2026-12-04`, 3 fake trailing zeros) | **180** (`2026-06-05` to `2026-12-01`, 0 fake zeros) |
| **Train / Holdout Split** | 146 / 37 | **144 / 36** |
| **OLS Fitted Equation (Full)** | `y_hat = max(0, 4.888 + 0.0183 * t)` | **`y_hat = max(0, 4.601 + 0.0231 * t)`** |
| **7-Day Forecast Total** | ~58 | **61.8** |
| **Training RMSE (In-Sample)** | 4.104 | **4.118** ($R^2 = 0.0009$) |
| **Holdout Test MAE** | 5.592 | **5.3434** |
| **Holdout Test MSE** | 53.900 | **51.8662** |
| **Holdout Test RMSE** | 7.342 | **7.2018** |
| **Holdout Test $R^2$** | -0.244 | **-0.3373** |
| **Train-to-Test RMSE Ratio** | 1.79x (`POTENTIAL_OVERFITTING`) | **1.75x (`LIMITED_GENERALIZATION`)** |
| **CV Mean RMSE (OLS vs MA7)** | 5.93 vs 5.27 (leaked into holdout range) | **5.1268 vs 4.2583** (pre-holdout `0..143` only) |
| **Weekly Validation (After Partial-Week Trim)** | Un-trimmed partial boundary weeks | **25 complete weeks** (Train 20 / Test 5; Test RMSE `27.739`, $R^2 = -2.172$) |

---

## 16. Baseline and Candidate Model Comparisons (`dataset_mode="demo"`, `N=180`)

### A. 80/20 Chronological Holdout (`Train=144`, `Test=36`)
| Model | MAE | MSE | RMSE | Notes |
| :--- | ---: | ---: | ---: | :--- |
| **MLR (Time + Weekday Indicators)** *(Candidate)* | **5.0901** | **47.8163** | **6.9149** | Lowest holdout error; captures Mon/Sat peaks & Sun dip |
| **OLS Simple Linear Regression** *(Benchmark)* | 5.3434 | 51.8662 | 7.2018 | 2-parameter linear trend; $R^2 = -0.3373$ |
| Training Historical Mean | 5.4444 | 53.9074 | 7.3422 | Constant mean of first 144 days |
| Seasonal Naive (Prior Weekday, lag=7) | 5.8889 | 58.1111 | 7.6231 | Repeats last training week (`t=137..143`) |
| 7-Period Trailing Moving Average | 5.8175 | 60.2664 | 7.7631 | Trailing 7-day training mean |
| Naive Persistence (Last Train Obs.) | 5.8889 | 61.6111 | 7.8493 | Constant equal to `t=143` |

### B. 7-Day Rolling-Origin Evaluation (5 Non-Overlapping 7-Day Origins on Holdout)
| Model | MAE | MSE | RMSE | $R^2$ |
| :--- | ---: | ---: | ---: | ---: |
| **MLR (Time + Weekday Indicators)** *(Candidate)* | **4.7533** | **44.0604** | **6.6378** | **-0.1085** |
| **OLS Simple Linear Regression** *(Benchmark)* | 5.1021 | 47.3454 | 6.8808 | -0.1912 |
| 7-Period Trailing Moving Average | 5.4408 | 51.1068 | 7.1489 | -0.2858 |
| Training Historical Mean | 5.3358 | 52.4393 | 7.2415 | -0.3193 |
| Naive Persistence | 6.3714 | 76.7143 | 8.7587 | -0.9301 |
| Seasonal Naive (Prior Weekday, lag=7) | 7.1143 | 81.7429 | 9.0412 | -1.0566 |

### C. Pre-Holdout Expanding-Window CV (`0..143`, 4 Folds of `32` Validation Days)
| Fold | Train Size | Val Size | OLS RMSE | MA7 RMSE |
| :--- | ---: | ---: | ---: | ---: |
| Fold 1 | 14 | 32 | 6.1014 | **3.9986** |
| Fold 2 | 46 | 32 | **4.9019** | 4.9756 |
| Fold 3 | 78 | 32 | 5.4166 | **4.3628** |
| Fold 4 | 110 | 32 | 4.0872 | **3.6961** |
| **Mean CV** | — | — | **5.1268** | **4.2583** |

---

## 17. Interpretation of Negative vs. Positive $R^2$

$$R^2 = 1 - \frac{\text{SSE}_{\text{model}}}{\text{SST}_{\text{test}}} = 1 - \frac{\sum (y_j - \hat{y}_j)^2}{\sum (y_j - \bar{y}_{\text{test}})^2}$$
- **Positive $R^2 \in (0, 1]$:** The model's predictions have smaller squared error than predicting the test window's own observed mean $\bar{y}_{\text{test}}$.
- **Negative $R^2 < 0$:** The model's out-of-sample squared error exceeds the variance around the unseen test window's own mean ($\text{SSE} > \text{SST}$). Here, `test_R² = -0.3373` because the test window (`Oct 27 – Dec 1`) experienced a structural upward surge and spikes (up to 21 reports/day) that an earlier-window straight line (`Jun 5 – Oct 26`, including the mid-window dip) could not anticipate without knowing the future test mean.
- **$R^2$ is NOT classification accuracy** and must never be converted to a "% accuracy" figure.

---

## 18. Explanation of Model Generalization Limitations

Earlier labeling showed `POTENTIAL_OVERFITTING` based on the `1.75x–1.79x` test-to-train RMSE ratio. That was corrected to **`LIMITED_GENERALIZATION`** because:
1. A 2-parameter linear regression ($\beta_0, \beta_1$) has very low model capacity and is **not** memorizing training noise (training $R^2 = 0.0009$!).
2. Rather than overfitting, the error gap reflects **underfitting / structural distribution shift**: the 180-day series has a multi-phase curve (mild rise $\to$ enforcement dip $\to$ late surge), localized event spikes, weekday cycles, and overdispersed count noise that a single straight line over time $t$ cannot represent.

---

## 19. Regression Diagnostics (Training Split, $n = 144$)

Computed dynamically by `_compute_regression_diagnostics`:
- **Residual Mean / SD:** `0.000` / `4.1325` (range `-6.146` to `+14.922`)
- **Lag-1 Autocorrelation:** `r₁ = +0.2026` (mild positive serial correlation; residuals are not strictly independent)
- **Variance Ratio (Late Half vs. Early Half):** `0.85x` (within `[0.5, 2.0]` in training, though test-period surge raises late variance out-of-sample)
- **Outliers ($|e_i| > 2 s_e$):** `5` of `144` training days exceed $\pm 2$ residual standard errors due to spike days.
- **Residuals vs. Fitted Scatter Plot:** Expandable in Model Validation to visually inspect spread and curvature.

---

## 20. Explanation of Every Dashboard Graph

| Workspace | Visualization | X-Axis / Encoding | Y-Axis / Encoding | Purpose & Operational Interpretation |
| :--- | :--- | :--- | :--- | :--- |
| Descriptive | **Submitted vs. Resolved by Period** | Observation Date / Week | Report Count | Compares submissions and resolutions with paired bars. The Overview's line view offers a moving average for longer-term patterns. |
| Descriptive | **Cumulative Reports & Resolutions** | Observation Date / Week | Cumulative Report Count | Shows accumulated intake vs. resolutions; does not equal open backlog directly due to rejections. |
| Descriptive | **Report Status Distribution** | 5 Status Segments | Count & % of Total | Summarizes queue distribution (`Submitted` through `Rejected`) and completion denominator. |
| Descriptive | **Waste Category Distribution** | Sorted Horizontal Bars | Count & % of Total | Ranks dominant complaint categories (e.g., `Uncollected Garbage` #1 at `42.2%`). |
| Descriptive | **Reports by Service Area** | Stacked Horizontal Bars | Total, Resolved, Open, Rejected | Identifies reporting hotspots (caveat: reflects reporting activity as well as local waste issues). |
| Descriptive | **Unresolved Backlog Aging** | 4 Age Buckets (`0-2` to `15+`d) | Open Ticket Count & % | Highlights overdue tickets (`8+ days`) for immediate triage prioritization. |
| Descriptive | **Day-of-Week & Area Heatmap** | Weekday (`Mon`–`Sun`) $\times$ Area | Color-scaled Exact Count | Reveals submission timing patterns across puroks (not physical waste generation). |
| Descriptive | **Incident Coordinate Coverage** | — | Percentage | Shows the share of eligible reports with valid coordinates. Comparisons across locations use service-area counts. |
| Predictive | **Forecast Trajectory Chart** | Historical + Horizon Dates | Report Count + 95% PI Band | Compares historical actuals, OLS fit, forward forecast, ~95% uncertainty band, and MA baseline. |
| Validation | **Actual vs. Predicted Chart** | Train + Test Dates | Report Count | Shows strict chronological split and compares OLS against MA baseline on unseen test days. |
| Validation | **Residuals Over Time Bar Chart** | Chronological Period | Residual ($y - \hat{y}$) | Positive = underestimated; Negative = overestimated; 0 = exact fit. |
| Validation | **Residuals vs. Fitted Scatter** | Fitted Count ($\hat{y}$) | Residual ($y - \hat{y}$) | Diagnostic check for non-linearity and non-constant variance. |
| Validation | **Holdout & Rolling-Origin Comparison** | Candidate Models | MAE, MSE, RMSE, $R^2$ | Fair side-by-side comparison across identical origins and metrics. |
| Prescriptive | **Backlog Simulation Line Chart** | Days Ahead (`0`–`14`) | Projected Open Reports | Compares administrator-configured capacity scenario against historical resolution pace. |

---

## 21. Prescriptive Recommendation Rules & Priority Formulas

All thresholds are transparent developer-defined heuristics (not probabilities or guaranteed outcomes):
- **REC-01 (`TRIAGE_BACKLOG`):** Active when `open_reports > 0`. Score = $\min(100,\; 20 + \min(40, 1.5 \times \text{open}) + \min(40, 3.0 \times \text{aged}_{>7\text{d}}))$. Demo state: **CRITICAL (`100.0`)** (`235` open, `201` aged `>7d`).
- **REC-02 (`HOTSPOT_MONITORING`):** Evaluates top reporting area. When `total_reports >= 20`, `CRITICAL` if area share $\ge 30\%$, `ELEVATED` if $\ge 15\%$. Score = $\min(100,\; 1.1 \times \text{share}\% + \min(30, 2.0 \times \text{area\_open}))$. Demo state: **CRITICAL (`68.5`)** for `General Luna St.` (`35.0%` share, `101` open).
- **REC-03 (`CATEGORY_INTERVENTION`):** Triggered when top category $\ge 25\%$ (`HIGH` at $\ge 40\%$). Score = $\min(95,\; 1.3 \times \text{share}\%)$. Demo state: **HIGH (`54.9`)** for `Uncollected Garbage` (`42.2%`).
- **REC-04 (`SCHEDULE_ALIGNMENT`):** Triggered when peak weekday share $\ge 20\%$ (vs. $14.3\%$ uniform) with $\ge 7$ reports. (Not triggered in demo because peak `Mon` is `17.3%`.)
- **REC-05 (`CIVIC_ENGAGEMENT`):** Triggered when `pending_claims > 0` or zero approved claims with $\ge 10$ reports. Score = $\min(90,\; 35 + 4 \times \text{pending})$. Demo state: **HIGH (`75.0`)** (`10` pending claims).
- **REC-06 (`DATA_COLLECTION`):** Triggered when predictive/validation sufficiency fails or geocoded coverage is `0%`.

---

## 22. What-If Simulator Formula and Assumptions

$$B(t) = \max\Big(0,\; B_0 + (\text{Influx}_{\text{scenario}} - \text{Capacity}_{\text{assumed}}) \times t\Big)$$
- $B_0$: Current measured open backlog (`235` in demo).
- $\text{Influx}_{\text{scenario}}$: Defaults to OLS 7-day daily average (`8.83/day` in demo), or historical daily average when OLS is insufficient, or an explicit administrator `manual_daily_influx` override, scaled by $(1 + \text{adjustment}\%/100)$.
- $\text{Capacity}_{\text{assumed}}$: Manually supplied daily resolution capacity (default anchored to historical throughput `5.2/day` vs actual `5.16/day`).
- **Clearance ETA:** Finite duration $B_0 / |\text{Influx} - \text{Capacity}|$ is computed **only** when `Capacity > Influx` and $B_0 > 0$; otherwise status is `GROWING`, `STALLED`, or `ALREADY_CLEAR`.
- **Audit Note on `backlog_focus_share_pct`:** The prior UI slider had no effect on projected 7d/14d backlog totals; it was removed from the UI (kept optional with default `50.0` in backend API schema for compatibility) and replaced by an optional **Manual Daily Influx Override** input plus a **Baseline vs. Scenario Line Chart**.

---

## 23. AI-Assisted Summary Responsibilities

`AnalyticsService.generate_narrative_summary` (`BARANGAY_ADMIN` only) sends **only** the aggregated `metrics_snapshot` JSON (zero PII) to `gemini-flash-lite-latest` with strict prompt guardrails, or falls back deterministically (`deterministic-grounded-analytics-engine`). It translates computed metrics, observation coverage dates, validation limitations, and rule-based recommendations into plain-English council memos subject to human review.

---

## 24. Model Selection Justification

1. **Why Retain OLS Simple Linear Regression as the Primary Interpretable Benchmark:** Requires only 2 parameters ($\beta_0, \beta_1$), resists high-variance overfitting on short barangay production histories ($N \ge 14$), is completely transparent for non-technical officials, and serves as the coursework baseline.
2. **Why Evaluate MLR (Time + Weekday) and Moving Average Side-by-Side:** On the 180-day demo series, **MLR (Time + Weekday)** achieved the lowest 80/20 holdout RMSE (`6.915` vs OLS `7.202`) and lowest 7-day rolling-origin RMSE (`6.638` vs OLS `6.881`), while **7-Day Moving Average** achieved the lowest pre-holdout CV RMSE (`4.258` vs OLS `5.127`). Because even MLR still exhibits negative out-of-sample $R^2$ (`-0.233` holdout, `-0.109` rolling 7d) due to synthetic phase shifts, SABTRACK retains the stable 2-parameter OLS benchmark for production simplicity while transparently displaying MLR and baseline comparisons in Model Validation.

---

## 25. Actual Testing and Verification Results

- **Backend Pytest Suite** (`python -m pytest tests/test_analytics.py tests/test_reports.py tests/test_schedules.py tests/test_gamification.py tests/test_gamification_rewards.py tests/test_user_notifications.py tests/test_seed_demo.py -q`): **`60 passed`**, including leak-free chronological splitting, observation cutoff stability (no trailing fake zeros), Seasonal Naive & MLR comparisons, 7-day rolling-origin evaluation, diagnostics, and manual What-If influx.
- **Frontend Analytics Vitest Suite** (`tests/AnalyticsPage.test.tsx`): **`5 passed`** (covering Unified Overview, Net SAB-Points, Descriptive horizontal bars & Cumulative Reports and Resolutions, Predictive equations & suppression, Model Validation rolling-origin & Regression Diagnostics, Prescriptive What-If simulator, Staff View-Only RBAC, and Admin narrative/PDF report).
- **Admin Overview & Reports Vitest Suite** (`tests/AdminOverviewAndReports.test.tsx`): **Passed**. *(Note: an unrelated pre-existing test in `tests/AdminLayout.test.tsx:253` regarding sidebar sign-out redirect failed; `AdminLayout` was not modified.)*
- **TypeScript (`npx tsc --noEmit -p tsconfig.json`):** **Exit code 0** (0 errors).
- **ESLint (changed analytics files):** **Exit code 0** (0 errors/warnings).
- **Next.js Production Build (`npm run build`):** **Exit code 0** (31/31 routes compiled with Turbopack).

---

## 26. Remaining Limitations and Future Recommendations

1. **Synthetic Data Dominance:** Current analytics showcase `1,200` synthetic demo reports (`is_demo_data=True`) vs `1` production test report; operational conclusions require multi-month real barangay submissions.
2. **No Physical Waste Tonnage / Fleet Tables:** Report counts measure citizen complaints, not kilograms collected or truck fuel/capacity constraints.
3. **Future Work:** Accumulate $\ge 90$ days of verified production records, log collection route completion & MRF diversion weights, and re-evaluate `MLR (Time + Weekday)` or seasonal models once multi-quarter production history demonstrates consistent positive out-of-sample $R^2$.
