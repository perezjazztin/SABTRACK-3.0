# SABTRACK 3.0 — Business Analytics Academic Defense Reviewer

**Target Audience:** BS Information Technology (Business Analytics Specialization) Proponents  
**Platform:** SABTRACK: A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang, Lipa City  
**Rule of Thumb for Defense:** Explain the **plain-English operational meaning first**, then give the **exact formula and live source code location**, and always stay honest about **model limitations and synthetic data**.

---

## 1. What Business Analytics Means in SABTRACK

Think of Business Analytics in SABTRACK as turning everyday citizen waste reports and barangay cleanup logs into answers to four practical questions:
1. **Descriptive Analytics (*What happened?*)**: Summarizes historical complaints, resolution speed, overdue tickets, top problem areas, and resident participation points.
2. **Predictive Analytics (*What might happen next?*)**: Estimates how many waste reports Barangay Sabang might receive over the next 7–21 days using historical daily or weekly report trends.
3. **Model Validation (*How much should we trust that forecast?*)**: Tests our forecasting formula on unseen past dates and compares it against simple rules of thumb so officials know when the forecast is reliable or only a rough guide.
4. **Prescriptive Analytics (*What should we do about it?*)**: Converts backlog counts, hotspots, and capacity assumptions into ranked administrative next steps and a What-If workload simulator.

### Why the Three Analytics Types Are Interconnected
- **Descriptive feeds Predictive:** You cannot forecast future report counts until historical timestamps are cleaned, grouped into Philippine local calendar days (`Asia/Manila`, UTC+8), and zero-filled for quiet days.
- **Predictive & Validation feed Prescriptive:** The What-If Backlog Simulator uses the OLS forecast's expected daily incoming reports (when reliable, or historical average/manual input when not) alongside current unresolved backlog from Descriptive Analytics to test whether staff resolution capacity can shrink the queue.

---

## 2. Where the Dataset Comes From & How Raw Reports Become Time-Series Data

### Database Sources (Zero Resident PII Exposed)
All analytics read from PostgreSQL tables defined in `apps/api/app/modules/`:
- `reports` (`category`, `status`, `area_id`, `location_text`, `latitude`, `longitude`, `is_demo_data`, `created_at`, `updated_at`)
- `report_status_history` (`new_status`, `created_at`) — used to find the earliest `RESOLVED` timestamp for accurate turnaround days
- `areas` (`id`, `name`) — maps service areas (`General Luna St.`, `Sector 1`–`3`, plus 3 synthetic demo zones)
- `participation_claims`, `points_ledger`, `initiatives` — tracks community cleanup claims and net SAB-Points

### From Raw Tickets to Aggregated Time-Series (`service.py` & `modeling.py`)
1. **Individual DB Records vs. Model Observations:** In the demonstration dataset (`dataset_mode="demo"`), there are **1,200 individual waste reports** (`is_demo_data=True`), plus **1 real production test report** (`id=8807`) in the live database (`1,201` in `all` mode).
2. **Grouping by Philippine Calendar Day:** Each report's `created_at` is converted to `Asia/Manila` (UTC+8) and counted into daily (or Monday-aligned ISO weekly) buckets.
3. **Zero-Filling Inside Confirmed Bounds:** Between `2026-06-05` and `2026-12-01`, there are `170` days with at least 1 report and `10` quiet days with `0` reports. Filling those `10` quiet days with `0` yields **`180` contiguous daily observations** ($t = 0 \dots 179$).
4. **Observation Cutoff Protection:** The series stops at the confirmed dataset end (`2026-12-01` for `demo`), never padding unobserved future calendar days with fake zeros. In weekly mode, incomplete boundary weeks (`2026-06-01` and `2026-11-30`) are excluded, leaving **`25` complete 7-day ISO weeks**.

---

## 3. What Every Dashboard Visualization Means & Why It Was Chosen

| Chart / Table | Plain-Language Meaning | Why This Chart Was Selected |
| :--- | :--- | :--- |
| **Submitted vs. Resolved by Period** | Compares new submissions and resolutions per day or week with paired bars. The Overview also offers a trend line with an optional 7-day or 4-week moving average. | Paired bars make individual periods easy to compare. The line view helps show sustained changes over time. |
| **Cumulative Reports and Resolutions** | Shows running totals of submitted and resolved reports over time. | Visualizes overall volume growth; explicitly notes that `cum. submitted - cum. resolved` does not equal open backlog because of rejected/reopened items. |
| **Report Status Distribution (Doughnut)** | Shows the split across `Submitted`, `Under Review`, `In Progress`, `Resolved`, and `Rejected`. | Quickly communicates part-to-whole queue status and the `Resolved / Total` completion denominator. |
| **Waste Category Distribution (Sorted Horizontal Bars)** | Ranks complaint types from most common (`Uncollected Garbage`: 507 / 42.2%) to least common (`Other`: 46 / 3.8%). | Horizontal bars are much easier to compare accurately than pie/doughnut slices for nontechnical readers. |
| **Reports by Service Area (Stacked Bars)** | Shows total reports per purok split into Resolved, Unresolved Backlog, and Rejected. | Highlights *reporting hotspots* and unresolved concentrations simultaneously. |
| **Unresolved Backlog Aging** | Groups open reports (`235` in demo) into `0-2`, `3-7`, `8-14`, and `15+` days waiting. | Highlights overdue tickets (`201` aged `> 7` days) for urgent triage. |
| **Day-of-Week & Area Heatmap** | Color-coded grid of report counts by weekday (`Mon`–`Sun`) and service area. | Reveals when residents submit complaints most often across areas (note: measures reporting timing, not garbage generated). |
| **Incident Coordinate Coverage** | Share of eligible reports with valid coordinates. | Shows how complete the location data is. Use the service-area chart to compare reporting hotspots. |
| **Frequently Reported Streets and Subdivisions (Top 10)** | Ranked table of standard Barangay Sabang location labels with total and open counts. | Highlights recurring reporting locations using the location registry. |
| **Forecast Trajectory Chart** | Shows historical counts, OLS straight-line fit, 7-day forecast, ~95% uncertainty band, and 7-day Moving Average baseline. | Lets officials see both the trend line and how wide the uncertainty range is. |
| **Actual vs. Predicted & Residuals Charts** | Compares predicted vs. actual counts across Train and Test splits, plus residuals over time and expandable Residuals vs. Fitted scatter. | Makes prediction misses (`Residual = Actual - Predicted`) and structural shifts visible. |
| **Holdout & Rolling-Origin Comparisons** | Compares OLS against Moving Average, Historical Mean, Naive, Seasonal Naive, and candidate Multiple Linear Regression. | Demonstrates honest, fair benchmarking instead of assuming one algorithm always wins. |
| **Backlog Simulation Line Chart** | Compares hypothetical 14-day backlog under user capacity settings vs. historical resolution pace. | Helps administrators visualize how many daily resolutions are needed to shrink backlog. |

---

## 4. Linear Regression, OLS Training, and Why Gradient Descent Is Not Needed

### How Linear Regression Works (Plain Language First)
Imagine plotting daily report counts on a calendar from June to December and drawing the single best straight line through the cloud of points.
- **Independent Variable ($X = t$):** Time step ($0, 1, 2, \dots, 179$).
- **Dependent Variable ($Y$):** Number of waste reports submitted on day $t$ (report volume, **not** garbage weight in kg).
- **Hypothesis Function:** $\hat{y} = \max(0,\; \beta_0 + \beta_1 t)$
  - $\beta_0$ (**Intercept**): Starting baseline level at $t = 0$.
  - $\beta_1$ (**Slope**): Average daily increase (if positive) or decrease (if negative) in report count.

### Was the Model Trained?
**Yes.** In supervised learning, "training" means estimating model parameters from historical input-output pairs $\{(t_i, y_i)\}$ to minimize a loss function — here, **Mean Squared Error (MSE)** / **Sum of Squared Errors (SSE)**:
$$\text{SSE} = \sum_{i=0}^{n-1} (y_i - (\beta_0 + \beta_1 t_i))^2$$
Because OLS Simple Linear Regression has an **exact closed-form mathematical solution**:
$$\beta_1 = \frac{\sum (t_i - \bar{t})(y_i - \bar{y})}{\sum (t_i - \bar{t})^2}, \qquad \beta_0 = \bar{y} - \beta_1 \bar{t}$$
it finds the **exact global minimum** in a single pass. **Gradient Descent is not required** (Gradient Descent is only needed when an analytical closed-form solution is unavailable or matrices are too huge to invert, e.g., deep neural networks).

### Worked Forecast Example (Live Demo Dataset: `N = 180`)
From the 180 confirmed daily periods (`2026-06-05` to `2026-12-01`):
- Fitted equation: $\hat{y} = \max(0,\; 4.601 + 0.0231 \times t)$
- For the next 7 days ($t = 180$ to $t = 186$):
  - Day 1 ($t=180$, `2026-12-02`): $4.601 + 0.0231(180) = 8.76$
  - Day 2 ($t=181$): $8.78$
  - Day 3 ($t=182$): $8.81$
  - Day 4 ($t=183$): $8.83$
  - Day 5 ($t=184$): $8.85$
  - Day 6 ($t=185$): $8.88$
  - Day 7 ($t=186$, `2026-12-08`): $8.90$
- **7-Day Projected Total:** $8.76 + 8.78 + 8.81 + 8.83 + 8.85 + 8.88 + 8.90 \approx \mathbf{61.8}$ reports (about `8.83` reports/day).

---

## 5. Evaluation Metrics & Model Validation Explained Simply

### Regression Metrics (Worked Logic)
Suppose over $m = 3$ test days, actual counts are `[10, 6, 8]` and predicted counts are `[8, 8, 8]`:
- Errors ($y_j - \hat{y}_j$): `+2`, `-2`, `0`. (Positive = model underestimated; Negative = overestimated; 0 = exact.)
- **MAE (Mean Absolute Error):** $(|2| + |-2| + |0|) / 3 = 4/3 = \mathbf{1.33}$ reports/day — *average miss regardless of direction*.
- **MSE (Mean Squared Error):** $(2^2 + (-2)^2 + 0^2) / 3 = 8/3 = \mathbf{2.67}$ — *penalizes big misses more heavily*.
- **RMSE (Root Mean Squared Error):** $\sqrt{2.67} = \mathbf{1.63}$ reports/day — *typical error back in report units, sensitive to spikes*.
- **$R^2$ (Coefficient of Determination):** $1 - \frac{\text{SSE}}{\text{SST}}$, where $\text{SST} = \sum (y_j - \bar{y})^2$. Here $\bar{y} = 8$, $\text{SST} = (10-8)^2 + (6-8)^2 + (8-8)^2 = 8$, $\text{SSE} = 8$, so $R^2 = 1 - 8/8 = \mathbf{0.0}$.
  - **Why can $R^2$ be negative?** On unseen future test data, if the test period's average shifts higher than the training period predicted, your squared error ($\text{SSE}$) can be larger than the spread around the test period's own mean ($\text{SST}$), making $1 - \text{SSE}/\text{SST} < 0$.
  - **$R^2$ is NOT % accuracy!** And we intentionally exclude classification metrics (Accuracy %, Precision, Recall, F1, ROC-AUC) because we predict numerical report counts, not categories.

### Chronological Splitting, CV, Baselines & Actual Results
- **Why Chronological Splitting?** Random shuffling would let future December reports leak into training when predicting October — unrealistic in production.
- **80/20 Holdout (`144` Train / `36` Test):**
  - OLS Test: `MAE = 5.343`, `MSE = 51.866`, `RMSE = 7.202`, `R² = -0.337`.
  - Baselines on same 36-day holdout:
    - **MLR (Time + Weekday, Monday reference)** *(Candidate)*: `RMSE = 6.915`, `MAE = 5.090` (**Lowest holdout error**)
    - **Training Historical Mean:** `RMSE = 7.342`
    - **Seasonal Naive (lag=7 prior weekday):** `RMSE = 7.623`
    - **7-Day Trailing Moving Average:** `RMSE = 7.763`
    - **Naive Persistence (last train day):** `RMSE = 7.849`
- **7-Day Rolling-Origin Evaluation (5 non-overlapping 7-day blocks on holdout):**
  - **MLR (Time + Weekday):** `RMSE = 6.638`, `MAE = 4.753` (**Best 7-day horizon**)
  - **OLS Simple Linear Regression:** `RMSE = 6.881`, `MAE = 5.102`
  - **7-Day Trailing Moving Average:** `RMSE = 7.149`
- **Pre-Holdout Expanding-Window CV (4 folds inside `0..143`):**
  - **7-Day Trailing Moving Average** won CV (`mean RMSE = 4.258` vs OLS `5.127`) because local trailing averages adapted faster during the mid-window dip.
- **What `LIMITED_GENERALIZATION` Means (Replacing "Potential Overfitting"):**
  - Overfitting means a complex model memorized training noise. OLS only has 2 parameters and `Train R² = 0.0009` — it is **not** memorizing noise. Instead, a straight line over time $t$ **underfits** spikes, weekday cycles, and the late-window surge, giving limited out-of-sample generalization.

---

## 6. Prescriptive Engine, What-If Simulator & Gemini AI

- **Prescriptive Engine (`REC-01`–`REC-06`):** Deterministic threshold rules inspect open/aged tickets (`REC-01`), top reporting hotspot (`REC-02`), dominant category (`REC-03`), weekday peaks (`REC-04`), pending claims (`REC-05`), and data gaps (`REC-06`). Priority scores (`0–100`) are advisory triage rankings — **not** incident probabilities or guaranteed outcomes.
- **What-If Simulator Formula:**
  $$\text{Backlog}(t) = \max\Big(0,\; B_0 + (\text{Scenario Influx} - \text{Assumed Capacity}) \times t\Big)$$
  - Default demo state: `235` open reports, `8.83/day` OLS influx, `5.2/day` default capacity (vs `5.16/day` historical resolved pace) $\implies$ `+3.63/day` net growth (`260.4` in 7d, `285.8` in 14d).
  - If an admin increases capacity to `12.0/day`: net change $= 8.83 - 12.0 = -3.17$/day $\implies$ clears in $235 / 3.17 \approx \mathbf{74.1}$ days.
  - Because predictive $R^2$ is negative, admins can also enter a **Manual Daily Influx Override** directly.
- **Gemini AI & Deterministic Fallback:** `gemini-flash-lite-latest` receives only aggregated JSON metrics (no resident names/emails) and turns them into plain-English memos; if unavailable, the deterministic engine builds the exact same grounded memo.
- **How Synthetic Data Affects Validity:** Synthetic data (`1,200` demo reports) proves the math, pipelines, and UI work end-to-end, but **does not represent real Barangay Sabang waste behavior** until replaced by multi-month live resident submissions.

---

## 7. Relevant Source Files

- **OLS, MLR, Metrics, Validation, Diagnostics:** `apps/api/app/modules/analytics/modeling.py`
- **Aggregations, Cutoff, Prescriptive Rules, Simulator, Gemini:** `apps/api/app/modules/analytics/service.py`
- **API Schemas & Endpoints:** `apps/api/app/modules/analytics/schemas.py`, `apps/api/app/api/v1/endpoints/analytics.py`
- **Frontend Dashboard, Charts, Narrative, Printable PDF:** `apps/web/src/app/admin/analytics/page.tsx`, `apps/web/src/components/analytics/AnalyticsCharts.tsx`, `apps/web/src/components/analytics/NarrativeBriefingPanel.tsx`, `apps/web/src/components/analytics/PrintableAnalyticsReport.tsx`
- **Synthetic Seeder & Verifier:** `scripts/seed-synthetic-reports.py`, `scripts/verify-synthetic-data.py`

---

## 8. 28 Likely Panel Questions & Defense-Ready Answers

1. **Q: Why did you choose Ordinary Least Squares (OLS) Linear Regression instead of Random Forest or Deep Learning?**  
   **A:** Barangay waste reporting begins with short univariate time-series data (tens to ~180 days). OLS estimates only two parameters ($\beta_0, \beta_1$), avoids high-variance overfitting, is closed-form reproducible, and gives barangay staff an interpretable daily trend slope.
2. **Q: Was your regression model actually "trained," or is it just a static formula?**  
   **A:** It is trained via supervised learning: closed-form OLS learns $\beta_0$ and $\beta_1$ directly from historical `(time_index, report_count)` pairs to minimize Mean Squared Error on the training slice.
3. **Q: Why didn't you use Gradient Descent?**  
   **A:** OLS for 1–7 predictors has an exact analytical global optimum ($\beta_1 = S_{xy}/S_{xx}$). Gradient Descent approximates the same minimum iteratively and isn't needed when the closed-form solution is exact and instant.
4. **Q: What are your independent and dependent variables?**  
   **A:** Independent variable $X$ is chronological period index $t$; dependent variable $Y$ is eligible waste report count per period (reporting volume, not physical waste weight).
5. **Q: Why is your Test $R^2$ negative (`-0.337`)? Does that mean your code is broken?**  
   **A:** No — negative out-of-sample $R^2$ is mathematically valid when the unseen test window shifts away from the earlier training trend (here, late-period surges and spikes). It honestly warns officials not to over-trust straight-line extrapolation.
6. **Q: Why didn't you report Accuracy %, Precision, Recall, or F1 Score?**  
   **A:** Those are classification metrics for categorical labels. Our target is numerical report counts, so regression metrics (MAE, MSE, RMSE, $R^2$) are the mathematically appropriate choice.
7. **Q: Why did you avoid MAPE?**  
   **A:** Our series contains genuine zero-report days (`10` days in demo scope), where dividing by actual count $y_j = 0$ is mathematically undefined.
8. **Q: Why did the dashboard previously say "Potential Overfitting" and why did you change it to "Limited Generalization"?**  
   **A:** A 1.75x test-to-train RMSE ratio on a 2-parameter line isn't overfitting — training $R^2$ is only `0.0009`. The gap comes from underfitting structural shifts and weekday variation using time $t$ alone.
9. **Q: What did you find when you audited the December 1 vs. December 4 date range?**  
   **A:** The old code padded `series_end` up to `now_date`, appending fake `0` counts for unobserved days after the synthetic seeder's Dec 1 cutoff. Fixing `series_end` to the confirmed observation bound keeps `N=180` stable across days.
10. **Q: How do you handle Philippine time vs. UTC?**  
    **A:** All report and claim timestamps are converted to `Asia/Manila` (UTC+8) before daily/weekly bucketing and weekday classification so midnight PHT reports aren't shifted to the wrong calendar day.
11. **Q: Why did you add Multiple Linear Regression (Time + Weekday) as a candidate, and did it replace OLS?**  
    **A:** Adding weekday dummy variables (with Monday as the reference category to prevent multicollinearity) reduced holdout RMSE from `7.202` to `6.915` and 7-day rolling RMSE from `6.881` to `6.638`. However, because $R^2$ stayed negative (`-0.233`), we retained simple OLS as the stable benchmark and display MLR transparently in Model Validation.
12. **Q: What is the "dummy variable trap" and how did you avoid it in MLR?**  
    **A:** Including all 7 weekday dummies alongside an intercept creates perfect multicollinearity ($X^T X$ becomes singular). Dropping Monday as the reference baseline keeps 6 weekday indicators linearly independent.
13. **Q: Why is random train-test splitting invalid for SABTRACK?**  
    **A:** Random shuffling leaks future December patterns into training when evaluating October. Chronological splitting ensures training strictly precedes testing.
14. **Q: How do you prevent data leakage in Model Validation?**  
    **A:** Test split targets are never used to fit OLS, MLR, Moving Average, Historical Mean, or Seasonal Naive, and expanding-window CV folds are restricted strictly to the pre-holdout training slice (`0..143`). We also verify this with an automated perturbation test (`test_analytics.py`).
15. **Q: What is 7-day rolling-origin evaluation and why add it?**  
    **A:** Our operational forecast horizon is 7 days, while 80/20 holdout tested 36 days at once. Rolling-origin evaluation tests five consecutive 7-day horizons (`t=144..178`) from expanding histories so validation matches the real operational task.
16. **Q: Why did 7-Day Moving Average beat OLS in pre-holdout CV (`4.258` vs `5.127`)?**  
    **A:** During the mid-window enforcement dip, a trailing 7-day average adapted quickly to the local level, whereas a global line fitted from day 0 lagged behind the change in slope.
17. **Q: What does the ~95% prediction interval band mean?**  
    **A:** It reflects model-based normal-theory uncertainty around the regression prediction, **not** "95% accuracy."
18. **Q: What do your regression diagnostics show?**  
    **A:** On the 144-day training split, lag-1 residual autocorrelation is `+0.203`, late-vs-early variance ratio is `0.85x`, and `5` days exceed $\pm 2$ residual standard errors — showing mild serial dependence and count spikes.
19. **Q: Why does Descriptive Analytics distinguish "reporting hotspots" from "waste severity"?**  
    **A:** High report counts in General Luna St. (`35.0%`) may reflect higher foot traffic or platform adoption rather than physical waste tonnage.
20. **Q: Why doesn't `Cumulative Submitted - Cumulative Resolved` equal `Open Backlog`?**  
    **A:** Rejected tickets leave the active open queue without being counted as Resolved, and reopened tickets can shift counts.
21. **Q: How is Resolution Rate calculated and what is its limitation?**  
    **A:** `Resolved / Total Eligible Reports × 100` (`77.3%` in demo). It measures ticket closure progress, not physical waste reduction or predictive accuracy.
22. **Q: Why did you change the Waste Category doughnut chart to a sorted horizontal bar chart?**  
    **A:** Human perception compares bar lengths much more accurately than pie angles across 6 categories.
23. **Q: How do you calculate "Approval Rate Among Reviewed Claims" (`88.2%`)?**  
    **A:** `Approved / (Approved + Rejected) × 100`, excluding pending claims so unreviewed tickets don't distort reviewer approval ratio.
24. **Q: What did your audit of the What-If Backlog Simulator find?**  
    **A:** The old "Aging Backlog Focus Share" slider didn't change the 7d/14d backlog projection equation. We removed the misleading UI slider and added an optional Manual Daily Influx Override plus a Baseline-vs-Scenario line chart.
25. **Q: Are your prescriptive priority scores probabilities?**  
    **A:** No — they are transparent, developer-defined weighted heuristics (`0–100`) ranking administrative urgency. Final dispatch remains under Barangay Admin authority.
26. **Q: Does Gemini AI generate forecasts or invent statistics?**  
    **A:** Never. Gemini (`gemini-flash-lite-latest`) only summarizes verified JSON aggregates with zero resident PII; if unavailable, a deterministic fallback template runs.
27. **Q: How is resident privacy (RA 10173) protected in analytics?**  
    **A:** Analytics returns counts, standard location names, and geographic coverage. Report free text, incident coordinates, resident identities, and credentials stay out of analytics responses. Administrators and staff can read analytics. Only administrators can generate an AI summary. This applies the proportionality principle in section 11 of the [Data Privacy Act of 2012](https://privacy.gov.ph/data-privacy-act/).
28. **Q: Can you cite your synthetic results as real Barangay Sabang performance?**  
    **A:** No. All 1,200 demo reports are isolated via `is_demo_data=True` and clearly labeled as demonstration data for academic validation until real production records accumulate.

---

## 9. Three-Minute Business Analytics Defense Script

> "Good morning, panelists. Today we present the Business Analytics and Decision Intelligence module of **SABTRACK 3.0** for Barangay Sabang, Lipa City.
>
> Our analytics module answers four connected operational questions across five workspaces while displaying zero resident personal information:
>
> First, in **Descriptive Analytics** — *What happened?* — the platform aggregates verified waste reports in Philippine local time. Using our 180-day demonstration dataset of 1,200 reports (`2026-06-05` to `2026-12-01`), the barangay achieved a 77.3% resolution rate with a 1.89-day mean turnaround, leaving 235 open reports—201 of which are aged over 7 days. Sorted horizontal bars show Uncollected Garbage is the #1 category at 42.2%, while General Luna St. is the top reporting hotspot at 35.0%.
>
> Second, in **Predictive Analytics** — *What might happen?* — we transform individual reports into 180 contiguous zero-filled daily periods and train a closed-form **Ordinary Least Squares (OLS) Simple Linear Regression** model minimizing squared error. The fitted line, $\hat{y} = \max(0, 4.601 + 0.0231 t)$, projects approximately 61.8 reports over the next 7 days. Importantly, our system forecasts citizen reporting volume—not physical waste tonnage—and suppresses forecasts automatically when production history falls below 14 periods or 10 reports, as shown when switching to Production Only mode (`1` report).
>
> Third, in **Model Validation** — *How reliable is it?* — we enforce strict chronological separation with zero future leakage: an 80/20 holdout (`144` train / `36` test), pre-holdout expanding-window cross-validation, and a 7-day rolling-origin check aligned with our operational horizon. Honestly, on the 36-day holdout, OLS achieves `MAE = 5.34`, `RMSE = 7.20`, and `R² = -0.337`. We also evaluated a candidate **Multiple Linear Regression (Time + Weekday)** model, which improved holdout RMSE to `6.91` and 7-day rolling RMSE to `6.64`, while **7-Day Moving Average** won pre-holdout CV (`RMSE = 4.26`). Because negative $R^2$ reflects structural shifts and spikes that a straight time line cannot capture, the dashboard displays a clear **Limited Generalization** warning rather than hiding poor fit or claiming overfitting.
>
> Finally, in **Prescriptive Analytics** — *What should we do?* — transparent weighted rules (`REC-01`–`REC-06`) prioritize aging-backlog triage and hotspot checks, paired with a deterministic **What-If Queue Simulator** where officials can adjust daily resolution capacity or enter manual influx estimates to see when the open queue will clear. Combined with Gemini-assisted, human-reviewed executive memos and PDF export, SABTRACK turns raw barangay tickets into transparent, defensible decision support. Thank you."

---

## 10. Recommended Live Demonstration Sequence (5–7 Minutes)

1. **Unified Overview (`?tab=all`, `dataset_mode=demo`):** Point out the 4 KPIs (`1,200` Total Reports, `235` Open Backlog, `77.3%` Resolution Rate, `27,129` Net SAB-Points), the demonstration dataset banner (`2026-06-05` to `2026-12-01`), and the Forecast Reliability Warning.
2. **Dataset Isolation Check:** Switch `Dataset Scope` to `Production Only` (`1` report) $\to$ show that Predictive & Validation cleanly display `INSUFFICIENT_DATA` suppression instead of fabricating metrics! Switch back to `Demo Synthetic Only`.
3. **Descriptive Analytics (`?tab=descriptive`):** Compare submitted and resolved counts using paired bars. Open **View exact report counts** to show the values behind the chart. The count axis starts at zero and uses whole-report ticks. The Overview's Period Trend view offers the moving average overlay.
4. **Predictive Analytics (`?tab=predictive`):** Show the OLS equation, ~95% uncertainty band (noting it is model uncertainty, not accuracy), and per-area matrix (showing `Demo Zone A` and `Demo Zone C` cleanly suppressed).
5. **Model Validation (`?tab=validation`):** Show `Limited Generalization`, Train/Test split chart, Residuals over time, 7-day Rolling-Origin table comparing OLS vs. MLR vs. Baselines, and expand `Regression Diagnostics & Residuals vs. Fitted Values`.
6. **Prescriptive Analytics (`?tab=prescriptive`):** Expand `Rule Formula, Assumptions & Limitations` on `REC-01`, then raise `Assumed Daily Resolution Capacity` to `12.0/day` in the What-If Simulator and click `Run Scenario` to watch the backlog trajectory chart flip from `GROWING` to `CLEARING`.
7. **Executive Summary & PDF Export (Admin):** Click `Summarize Reports` and `Export PDF Report` to show the grounded plain-language council memorandum.

## 11. BAT 401 live grading checks

Use a test database and the current dashboard values. Rehearse the sequence within the instructor's allotted time. Present in the dashboard from KPIs through analysis and recommendations.

1. **New record after refresh.** As a resident test account, submit one new waste report. In the administrator's Analytics Overview, select a scope that includes the new report and click **Refresh**. Show the increase in Total Reports and the matching bar.
2. **KPI matches SQL.** Select Production Only, Illegal Dumping, and Submitted, with all dates and areas. Run this query in the same test database and compare the displayed Total Reports.

   ```sql
   SELECT COUNT(*) AS total_reports
   FROM reports
   WHERE is_demo_data = FALSE
     AND category = 'ILLEGAL_DUMPING'
     AND status = 'SUBMITTED'
     AND (
       disposition IS NULL OR
       (disposition = 'ARCHIVED' AND disposition_reason = 'ADMINISTRATIVE_CORRECTION')
     );
   ```

3. **Filters update charts.** Apply a category and area together, then narrow the reporting period. Compare the updated Total Reports, grouped bars, and category distribution. Choose Production Only to demonstrate how the forecast behaves when available history is insufficient.
4. **Insight backed by data.** Open a recommendation and point to its supporting metric. For backlog triage, show Open Backlog and the aging buckets, state how many reports exceed seven days, and show the proposed change in resolution capacity in the What-If simulator. Explain that reporting hotspots support field checks and that the dataset alone cannot establish the cause of an incident.

Each member should rehearse one implementation walkthrough using the source files in section 7 and answer one practice question about a different part. For example, the data presenter can explain the report eligibility query, while the dashboard presenter can explain why daily counts use bars and forecasts use a line.
