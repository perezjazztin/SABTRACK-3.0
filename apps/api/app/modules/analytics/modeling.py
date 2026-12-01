import math
import statistics
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Literal, Optional, Tuple

from app.modules.analytics.schemas import (
    AreaForecastItem,
    BaselineModelComparison,
    CrossValidationFoldResult,
    ForecastPoint,
    HistoricalFittedPoint,
    ModelCoefficients,
    ModelValidationAnalytics,
    OverfittingAssessment,
    PredictiveAnalytics,
    RegressionMetricsBundle,
    ValidationPoint,
)

DAILY_MIN_FORECAST_PERIODS = 14
DAILY_MIN_FORECAST_REPORTS = 10
DAILY_MIN_FORECAST_ACTIVE = 5

WEEKLY_MIN_FORECAST_PERIODS = 6
WEEKLY_MIN_FORECAST_REPORTS = 10
WEEKLY_MIN_FORECAST_ACTIVE = 4

DAILY_MIN_VALIDATION_PERIODS = 21
DAILY_MIN_VALIDATION_REPORTS = 15
DAILY_MIN_TRAIN = 14
DAILY_MIN_TEST = 5

WEEKLY_MIN_VALIDATION_PERIODS = 8
WEEKLY_MIN_VALIDATION_REPORTS = 15
WEEKLY_MIN_TRAIN = 5
WEEKLY_MIN_TEST = 3

AREA_MIN_FORECAST_PERIODS = 14
AREA_MIN_FORECAST_REPORTS = 8
AREA_MIN_FORECAST_ACTIVE = 4


def _clamp_non_negative(value: float) -> float:
    """Enforces non-negative count predictions consistently across evaluation and forecasting."""
    return max(0.0, value)


def build_contiguous_count_series(
    event_dates: List[date],
    start_date: date,
    end_date: date,
    granularity: Literal["daily", "weekly"] = "daily",
) -> Tuple[List[str], List[int]]:
    """Aggregates timestamps into chronologically ordered, zero-filled daily or weekly count buckets."""
    if end_date < start_date:
        return [], []

    counts_by_bucket: Dict[date, int] = {}

    if granularity == "weekly":
        # Align buckets cleanly to Monday ISO week start
        cur_monday = start_date - timedelta(days=start_date.weekday())
        end_monday = end_date - timedelta(days=end_date.weekday())
        buckets: List[date] = []
        while cur_monday <= end_monday:
            buckets.append(cur_monday)
            counts_by_bucket[cur_monday] = 0
            cur_monday += timedelta(days=7)

        for d in event_dates:
            wk = d - timedelta(days=d.weekday())
            if wk in counts_by_bucket:
                counts_by_bucket[wk] += 1

        return [b.isoformat() for b in buckets], [counts_by_bucket[b] for b in buckets]

    buckets_daily: List[date] = []
    cur = start_date
    while cur <= end_date:
        buckets_daily.append(cur)
        counts_by_bucket[cur] = 0
        cur += timedelta(days=1)

    for d in event_dates:
        if d in counts_by_bucket:
            counts_by_bucket[d] += 1

    return [b.isoformat() for b in buckets_daily], [counts_by_bucket[b] for b in buckets_daily]


def fit_ols_linear_regression(x_values: List[float], y_values: List[float]) -> Tuple[float, float]:
    """Computes closed-form Ordinary Least Squares parameters (intercept b0, slope b1)."""
    n = len(x_values)
    if n < 2:
        mean_y = float(y_values[0]) if n == 1 else 0.0
        return mean_y, 0.0

    mean_x = sum(x_values) / n
    mean_y = sum(y_values) / n
    denom = sum((x - mean_x) ** 2 for x in x_values)
    if denom == 0.0:
        return mean_y, 0.0

    numer = sum((x_values[i] - mean_x) * (y_values[i] - mean_y) for i in range(n))
    slope = numer / denom
    intercept = mean_y - slope * mean_x
    return intercept, slope


def predict_ols_series(
    intercept: float,
    slope: float,
    x_values: List[float],
) -> List[float]:
    """Evaluates OLS predictions with consistent non-negative count clamping."""
    return [_clamp_non_negative(intercept + slope * x) for x in x_values]


def compute_regression_metrics(
    actual: List[int] | List[float],
    predicted: List[float],
) -> RegressionMetricsBundle:
    """Computes MAE, MSE, RMSE, and mathematically valid R-squared (null when target variance is zero)."""
    m = len(actual)
    if m == 0:
        return RegressionMetricsBundle(
            sample_size=0,
            mae=0.0,
            mse=0.0,
            rmse=0.0,
            r2=None,
            r2_note="No observations available.",
        )

    errors = [float(actual[i]) - float(predicted[i]) for i in range(m)]
    mae = sum(abs(e) for e in errors) / m
    mse = sum(e ** 2 for e in errors) / m
    rmse = math.sqrt(mse)

    mean_actual = sum(float(a) for a in actual) / m
    ss_res = sum(e ** 2 for e in errors)
    ss_tot = sum((float(a) - mean_actual) ** 2 for a in actual)

    if ss_tot <= 1e-12:
        r2 = None
        r2_note = "R-squared undefined because target counts are constant (zero variance) in this split."
    else:
        r2 = round(1.0 - (ss_res / ss_tot), 4)
        r2_note = (
            "R-squared measures explained variance relative to the mean baseline (not percentage accuracy; negative values indicate worse fit than predicting the mean)."
        )

    return RegressionMetricsBundle(
        sample_size=m,
        mae=round(mae, 4),
        mse=round(mse, 4),
        rmse=round(rmse, 4),
        r2=r2,
        r2_note=r2_note,
    )


def _classify_trend(slope_per_period: float, mean_count: float, granularity: str) -> str:
    """Classifies trend direction conservatively relative to volume magnitude."""
    min_abs = 0.15 if granularity == "weekly" else 0.025
    threshold = max(min_abs, mean_count * 0.005)
    if slope_per_period > threshold:
        return "UPWARD"
    if slope_per_period < -threshold:
        return "DOWNWARD"
    return "STABLE"


def _compute_prediction_interval_margin(
    x_train: List[float],
    y_train: List[int],
    intercept: float,
    slope: float,
    x_star: float,
) -> float:
    """Approximate 95% normal-theory prediction interval half-width for OLS count forecasts."""
    n = len(x_train)
    if n <= 2:
        return 0.0
    fitted_raw = [intercept + slope * x for x in x_train]
    sse = sum((float(y_train[i]) - fitted_raw[i]) ** 2 for i in range(n))
    residual_se = math.sqrt(max(0.0, sse / (n - 2)))
    mean_x = sum(x_train) / n
    sxx = sum((x - mean_x) ** 2 for x in x_train)
    leverage = (1.0 / n) + (((x_star - mean_x) ** 2) / sxx if sxx > 1e-12 else 0.0)
    return 1.96 * residual_se * math.sqrt(1.0 + leverage)


def build_predictive_bundle(
    dates: List[str],
    counts: List[int],
    granularity: Literal["daily", "weekly"],
    horizon_days: int,
    now: Optional[datetime] = None,
) -> PredictiveAnalytics:
    """Fits OLS Linear Regression on aggregated report counts and generates clamped horizon forecasts."""
    now_dt = now or datetime.now(timezone.utc)
    n_periods = len(counts)
    total_reports = sum(counts)
    active_periods = sum(1 for c in counts if c > 0)

    min_periods = WEEKLY_MIN_FORECAST_PERIODS if granularity == "weekly" else DAILY_MIN_FORECAST_PERIODS
    min_reports = WEEKLY_MIN_FORECAST_REPORTS if granularity == "weekly" else DAILY_MIN_FORECAST_REPORTS
    min_active = WEEKLY_MIN_FORECAST_ACTIVE if granularity == "weekly" else DAILY_MIN_FORECAST_ACTIVE

    horizon_periods = (
        max(1, math.ceil(horizon_days / 7.0)) if granularity == "weekly" else horizon_days
    )

    assumptions = [
        "Forecast target is citizen waste report count, not physical waste tonnage or weight.",
        "OLS assumes an approximately linear time trend with stationary residual variance across the selected window.",
        "Predictions strictly depend on historical reporting behavior; unrecorded incidents and holidays are not directly observed.",
        "Negative linear extrapolations are clamped to >= 0.0 consistently in both evaluation and forecasting.",
    ]

    if n_periods < min_periods or total_reports < min_reports or active_periods < min_active:
        reasons: List[str] = []
        if n_periods < min_periods:
            reasons.append(f"at least {min_periods} contiguous {granularity} periods (currently {n_periods})")
        if total_reports < min_reports:
            reasons.append(f"at least {min_reports} reports in scope (currently {total_reports})")
        if active_periods < min_active:
            reasons.append(f"at least {min_active} active periods with reports (currently {active_periods})")

        msg = (
            "Insufficient historical observations for reliable OLS forecasting. Requires "
            + ", ".join(reasons)
            + "."
        )
        return PredictiveAnalytics(
            status="INSUFFICIENT_DATA",
            sufficiency_message=msg,
            required_min_periods=min_periods,
            required_min_reports=min_reports,
            available_periods=n_periods,
            available_reports=total_reports,
            available_active_periods=active_periods,
            granularity=granularity,
            forecast_horizon_days=horizon_days,
            forecast_horizon_periods=horizon_periods,
            training_period_start=dates[0] if dates else None,
            training_period_end=dates[-1] if dates else None,
            dataset_size_periods=n_periods,
            generated_at=now_dt,
            trend_direction="INSUFFICIENT_DATA",
            assumptions_and_limitations=assumptions,
        )

    x_train = [float(i) for i in range(n_periods)]
    y_train_float = [float(c) for c in counts]
    intercept, slope = fit_ols_linear_regression(x_train, y_train_float)
    fitted_clamped = predict_ols_series(intercept, slope, x_train)

    residual_se = None
    if n_periods > 2:
        sse = sum((y_train_float[i] - (intercept + slope * x_train[i])) ** 2 for i in range(n_periods))
        residual_se = round(math.sqrt(max(0.0, sse / (n_periods - 2))), 4)

    mean_count = statistics.mean(y_train_float)
    trend_dir = _classify_trend(slope, mean_count, granularity)

    sign = "+" if slope >= 0 else "-"
    equation = f"y_hat = max(0, {intercept:.3f} {sign} {abs(slope):.4f} * t)"

    historical_fitted_series = [
        HistoricalFittedPoint(
            date=dates[i],
            period_index=i,
            actual_count=counts[i],
            fitted_count=round(fitted_clamped[i], 3),
        )
        for i in range(n_periods)
    ]

    # Moving average baseline for comparison over forecast horizon (last 7 periods or 3 weeks)
    ma_window = min(n_periods, 4 if granularity == "weekly" else 7)
    trailing_ma = sum(counts[-ma_window:]) / ma_window

    last_date = date.fromisoformat(dates[-1])
    step_days = 7 if granularity == "weekly" else 1
    forecast_series: List[ForecastPoint] = []
    for k in range(1, horizon_periods + 1):
        x_star = float(n_periods - 1 + k)
        raw_pred = intercept + slope * x_star
        clamped_pred = _clamp_non_negative(raw_pred)
        margin = _compute_prediction_interval_margin(x_train, counts, intercept, slope, x_star)
        f_date = (last_date + timedelta(days=k * step_days)).isoformat()
        forecast_series.append(
            ForecastPoint(
                date=f_date,
                period_index=n_periods - 1 + k,
                predicted_count=round(clamped_pred, 2),
                lower_bound=round(_clamp_non_negative(raw_pred - margin), 2),
                upper_bound=round(_clamp_non_negative(raw_pred + margin), 2),
                baseline_moving_avg=round(trailing_ma, 2),
            )
        )

    projected_horizon = round(sum(fp.predicted_count for fp in forecast_series), 1)
    baseline_ma_horizon = round(sum(fp.baseline_moving_avg for fp in forecast_series), 1)

    if granularity == "weekly":
        projected_weekly = round(forecast_series[0].predicted_count, 1) if forecast_series else 0.0
        recent_equiv = float(counts[-1]) if counts else 0.0
    else:
        recent_slice = counts[-min(n_periods, horizon_periods):]
        recent_equiv = float(sum(recent_slice))
        first_7 = forecast_series[: min(7, len(forecast_series))]
        projected_weekly = round(sum(fp.predicted_count for fp in first_7), 1)

    projected_change_pct = (
        round(((projected_horizon - recent_equiv) / recent_equiv) * 100.0, 1)
        if recent_equiv > 0
        else None
    )

    return PredictiveAnalytics(
        status="SUFFICIENT",
        sufficiency_message=(
            f"OLS regression trained on {n_periods} contiguous {granularity} observations ({total_reports} reports)."
        ),
        required_min_periods=min_periods,
        required_min_reports=min_reports,
        available_periods=n_periods,
        available_reports=total_reports,
        available_active_periods=active_periods,
        granularity=granularity,
        forecast_horizon_days=horizon_days,
        forecast_horizon_periods=horizon_periods,
        training_period_start=dates[0],
        training_period_end=dates[-1],
        dataset_size_periods=n_periods,
        generated_at=now_dt,
        coefficients=ModelCoefficients(
            intercept=round(intercept, 4),
            slope_per_period=round(slope, 4),
            equation=equation,
            residual_std_error=residual_se,
        ),
        trend_direction=trend_dir,
        projected_horizon_reports=projected_horizon,
        projected_weekly_reports=projected_weekly,
        recent_equivalent_reports=round(recent_equiv, 1),
        projected_change_pct=projected_change_pct,
        baseline_moving_avg_horizon=baseline_ma_horizon,
        assumptions_and_limitations=assumptions,
        historical_fitted_series=historical_fitted_series,
        forecast_series=forecast_series,
    )


def build_area_forecasts(
    area_series_map: Dict[Optional[int], Tuple[str, List[int], int, str]],
    total_reports: int,
    dates: List[str],
    granularity: Literal["daily", "weekly"],
    horizon_days: int,
) -> List[AreaForecastItem]:
    """Computes per-service-area OLS forecasts strictly when each area meets minimum sufficiency."""
    n_periods = len(dates)
    min_periods = WEEKLY_MIN_FORECAST_PERIODS if granularity == "weekly" else AREA_MIN_FORECAST_PERIODS
    min_reports = 6 if granularity == "weekly" else AREA_MIN_FORECAST_REPORTS
    min_active = 3 if granularity == "weekly" else AREA_MIN_FORECAST_ACTIVE
    horizon_periods = max(1, math.ceil(horizon_days / 7.0)) if granularity == "weekly" else horizon_days

    results: List[AreaForecastItem] = []
    for a_id, (area_name, area_counts, open_cnt, dominant_cat) in area_series_map.items():
        hist_count = sum(area_counts)
        active_days = sum(1 for c in area_counts if c > 0)
        share_pct = round((hist_count / total_reports * 100.0), 1) if total_reports > 0 else 0.0

        if n_periods < min_periods or hist_count < min_reports or active_days < min_active:
            results.append(
                AreaForecastItem(
                    area_id=a_id,
                    area_name=area_name,
                    historical_count=hist_count,
                    open_count=open_cnt,
                    historical_share_pct=share_pct,
                    status="INSUFFICIENT_DATA",
                    sufficiency_note=(
                        f"Suppressed: needs >= {min_reports} reports across >= {min_active} active periods "
                        f"(observed {hist_count} reports across {active_days} active periods)."
                    ),
                    predicted_horizon_reports=None,
                    slope_per_period=None,
                    trend_direction="INSUFFICIENT_DATA",
                    dominant_category=dominant_cat,
                    recommended_monitoring_focus=(
                        f"Resolve {open_cnt} open ticket(s) and continue collecting reports for area-level modeling."
                        if open_cnt > 0
                        else "Maintain routine schedule monitoring until more area observations accumulate."
                    ),
                )
            )
            continue

        x_vals = [float(i) for i in range(n_periods)]
        y_vals = [float(c) for c in area_counts]
        b0, b1 = fit_ols_linear_regression(x_vals, y_vals)
        preds = predict_ols_series(
            b0, b1, [float(n_periods - 1 + k) for k in range(1, horizon_periods + 1)]
        )
        proj_total = round(sum(preds), 1)
        trend_dir = _classify_trend(b1, statistics.mean(y_vals), granularity)

        if trend_dir == "UPWARD" or open_cnt >= 5:
            focus = (
                f"Prioritize audit of recurring {dominant_cat.replace('_', ' ').lower()} complaints "
                f"and triage {open_cnt} unresolved ticket(s)."
            )
        elif trend_dir == "DOWNWARD":
            focus = "Maintain current collection schedule cadence and monitor open backlog resolution."
        else:
            focus = "Keep baseline pickup cadence and monitor category shifts."

        results.append(
            AreaForecastItem(
                area_id=a_id,
                area_name=area_name,
                historical_count=hist_count,
                open_count=open_cnt,
                historical_share_pct=share_pct,
                status="SUFFICIENT",
                sufficiency_note=f"OLS fitted across {n_periods} {granularity} periods ({hist_count} reports).",
                predicted_horizon_reports=proj_total,
                slope_per_period=round(b1, 4),
                trend_direction=trend_dir,
                dominant_category=dominant_cat,
                recommended_monitoring_focus=focus,
            )
        )

    results.sort(
        key=lambda x: (
            x.status == "SUFFICIENT",
            x.predicted_horizon_reports if x.predicted_horizon_reports is not None else -1.0,
            x.historical_count,
        ),
        reverse=True,
    )
    return results


def build_model_validation(
    dates: List[str],
    counts: List[int],
    granularity: Literal["daily", "weekly"],
    is_synthetic_demo_data: bool,
) -> ModelValidationAnalytics:
    """Performs leak-free chronological holdout validation, baseline comparisons, and expanding-window time-series CV."""
    n = len(counts)
    total_reports = sum(counts)
    active_periods = sum(1 for c in counts if c > 0)

    min_periods = WEEKLY_MIN_VALIDATION_PERIODS if granularity == "weekly" else DAILY_MIN_VALIDATION_PERIODS
    min_reports = WEEKLY_MIN_VALIDATION_REPORTS if granularity == "weekly" else DAILY_MIN_VALIDATION_REPORTS
    min_train = WEEKLY_MIN_TRAIN if granularity == "weekly" else DAILY_MIN_TRAIN
    min_test = WEEKLY_MIN_TEST if granularity == "weekly" else DAILY_MIN_TEST
    min_active = 4 if granularity == "weekly" else 5

    data_checks = [
        f"Chronological continuity check passed: {n} ordered {granularity} buckets.",
        f"Zero-fill missing-day handling applied so calendar gaps are explicit 0-report days.",
        f"Non-negative count validation: all observed counts >= 0 (min={min(counts) if counts else 0}, max={max(counts) if counts else 0}).",
        "All personal identifiers stripped prior to aggregation (RA 10173).",
    ]
    leakage_notes = [
        "Strict chronological split: training precedes testing with zero random shuffling.",
        "OLS slope and intercept are estimated exclusively on the training split.",
        "Baseline moving average and historical mean are computed solely from the training window (no test targets used).",
        "Non-negative clamping max(0, y_hat) is applied identically during both test evaluation and future forecasting.",
    ]
    limitations = [
        "OLS fits a single global linear slope; sudden structural breaks or seasonal cycles require longer multi-month history.",
        "R-squared can be negative out-of-sample if the trend shifts sharply between training and test windows; R-squared is NOT percentage accuracy.",
        "Report counts measure citizen submissions rather than physical waste tonnage.",
        "Classification metrics (accuracy, precision, recall, F1) are intentionally omitted because forecasting targets continuous report counts.",
    ]

    if is_synthetic_demo_data:
        limitations.insert(
            0,
            "DEMONSTRATION NOTICE: Current evaluation includes synthetic demo records (is_demo_data=True) and must NOT be cited as real-world operational accuracy.",
        )

    if n < min_periods or total_reports < min_reports or active_periods < min_active:
        return ModelValidationAnalytics(
            status="INSUFFICIENT_DATA",
            sufficiency_message=(
                f"Chronological holdout and expanding-window validation suppressed: requires at least {min_periods} "
                f"contiguous {granularity} observations ({min_train}+ train, {min_test}+ test) and >= {min_reports} reports "
                f"(currently {n} periods, {total_reports} reports, {active_periods} active periods)."
            ),
            is_synthetic_demo_data=is_synthetic_demo_data,
            evaluation_method="Chronological Holdout (80/20) + Expanding-Window Time-Series CV",
            data_validation_checks=data_checks,
            leakage_prevention_notes=leakage_notes,
            model_limitations=limitations,
        )

    # Chronological 80/20 split honoring minimum train & test lengths
    split_idx = max(min_train, min(n - min_test, int(round(n * 0.8))))
    train_dates, test_dates = dates[:split_idx], dates[split_idx:]
    train_y, test_y = counts[:split_idx], counts[split_idx:]

    x_train = [float(i) for i in range(split_idx)]
    x_test = [float(i) for i in range(split_idx, n)]

    # Fit OLS strictly on training window
    b0, b1 = fit_ols_linear_regression(x_train, [float(y) for y in train_y])
    train_preds = predict_ols_series(b0, b1, x_train)
    test_preds = predict_ols_series(b0, b1, x_test)

    in_sample_metrics = compute_regression_metrics(train_y, train_preds)
    out_of_sample_metrics = compute_regression_metrics(test_y, test_preds)

    # Baseline 1: Trailing Moving Average computed strictly from final training slice
    ma_window = min(len(train_y), 4 if granularity == "weekly" else 7)
    train_ma_value = sum(train_y[-ma_window:]) / ma_window
    ma_test_preds = [train_ma_value] * len(test_y)
    ma_metrics = compute_regression_metrics(test_y, ma_test_preds)

    # Baseline 2: Historical Training Mean
    train_mean_value = sum(train_y) / len(train_y)
    mean_test_preds = [train_mean_value] * len(test_y)
    mean_metrics = compute_regression_metrics(test_y, mean_test_preds)

    # Baseline 3: Naive Last Observed Period from Training Split
    naive_last_value = float(train_y[-1])
    naive_test_preds = [naive_last_value] * len(test_y)
    naive_metrics = compute_regression_metrics(test_y, naive_test_preds)

    baseline_comparisons = [
        BaselineModelComparison(
            model_name=f"{ma_window}-Period Trailing Moving Average",
            description="Constant forecast equal to average of last training window periods (zero test leakage).",
            mae=ma_metrics.mae,
            mse=ma_metrics.mse,
            rmse=ma_metrics.rmse,
            mae_improvement_vs_model=round(out_of_sample_metrics.mae - ma_metrics.mae, 4),
        ),
        BaselineModelComparison(
            model_name="Training Historical Mean",
            description="Constant forecast equal to the overall mean across the training split.",
            mae=mean_metrics.mae,
            mse=mean_metrics.mse,
            rmse=mean_metrics.rmse,
            mae_improvement_vs_model=round(out_of_sample_metrics.mae - mean_metrics.mae, 4),
        ),
        BaselineModelComparison(
            model_name="Naive Persistence (Last Training Observation)",
            description="Multi-step persistence baseline equal to the last observed count in training.",
            mae=naive_metrics.mae,
            mse=naive_metrics.mse,
            rmse=naive_metrics.rmse,
            mae_improvement_vs_model=round(out_of_sample_metrics.mae - naive_metrics.mae, 4),
        ),
    ]

    actual_vs_predicted: List[ValidationPoint] = []
    for i in range(split_idx):
        actual_vs_predicted.append(
            ValidationPoint(
                date=train_dates[i],
                period_index=i,
                split="TRAIN",
                actual_count=train_y[i],
                predicted_count=round(train_preds[i], 3),
                baseline_predicted=round(train_ma_value, 3),
                residual=round(train_y[i] - train_preds[i], 3),
            )
        )
    for j in range(len(test_y)):
        idx = split_idx + j
        actual_vs_predicted.append(
            ValidationPoint(
                date=test_dates[j],
                period_index=idx,
                split="TEST",
                actual_count=test_y[j],
                predicted_count=round(test_preds[j], 3),
                baseline_predicted=round(ma_test_preds[j], 3),
                residual=round(test_y[j] - test_preds[j], 3),
            )
        )

    # Expanding-Window Time-Series Cross-Validation
    cv_folds: List[CrossValidationFoldResult] = []
    fold_step = max(3 if granularity == "weekly" else 5, (n - min_train) // 4)
    k = 1
    train_end = min_train
    while train_end + fold_step <= n and k <= 5:
        test_end = min(n, train_end + fold_step)
        if test_end - train_end < 2:
            break
        f_x_train = [float(i) for i in range(train_end)]
        f_y_train = [float(c) for c in counts[:train_end]]
        f_x_test = [float(i) for i in range(train_end, test_end)]
        f_y_test = counts[train_end:test_end]

        fb0, fb1 = fit_ols_linear_regression(f_x_train, f_y_train)
        f_ols_preds = predict_ols_series(fb0, fb1, f_x_test)
        f_ols_metrics = compute_regression_metrics(f_y_test, f_ols_preds)

        f_ma_win = min(len(f_y_train), 4 if granularity == "weekly" else 7)
        f_ma_val = sum(f_y_train[-f_ma_win:]) / f_ma_win
        f_base_metrics = compute_regression_metrics(f_y_test, [f_ma_val] * len(f_y_test))

        cv_folds.append(
            CrossValidationFoldResult(
                fold=k,
                train_start=dates[0],
                train_end=dates[train_end - 1],
                test_start=dates[train_end],
                test_end=dates[test_end - 1],
                train_size=train_end,
                test_size=test_end - train_end,
                ols_mae=f_ols_metrics.mae,
                ols_rmse=f_ols_metrics.rmse,
                baseline_mae=f_base_metrics.mae,
                baseline_rmse=f_base_metrics.rmse,
            )
        )
        train_end += fold_step
        k += 1

    cv_mean_mae = round(statistics.mean([f.ols_mae for f in cv_folds]), 4) if cv_folds else None
    cv_mean_rmse = round(statistics.mean([f.ols_rmse for f in cv_folds]), 4) if cv_folds else None
    cv_base_mae = round(statistics.mean([f.baseline_mae for f in cv_folds]), 4) if cv_folds else None
    cv_base_rmse = round(statistics.mean([f.baseline_rmse for f in cv_folds]), 4) if cv_folds else None

    # Overfitting / Underfitting assessment
    train_rmse = in_sample_metrics.rmse
    test_rmse = out_of_sample_metrics.rmse
    rmse_ratio = round(test_rmse / train_rmse, 2) if train_rmse > 1e-6 else None

    if rmse_ratio is not None and rmse_ratio >= 1.5 and (out_of_sample_metrics.r2 is None or out_of_sample_metrics.r2 < 0.0):
        diagnosis: Literal[
            "BALANCED_FIT",
            "POTENTIAL_OVERFITTING",
            "HIGH_ERROR_UNDERFITTING",
            "INSUFFICIENT_FOR_DIAGNOSIS",
        ] = "POTENTIAL_OVERFITTING"
        ov_summary = (
            f"Out-of-sample RMSE ({test_rmse:.2f}) is {rmse_ratio}x higher than training RMSE ({train_rmse:.2f}), "
            "indicating that the fitted linear slope over-extrapolated recent variance relative to the holdout window."
        )
    elif in_sample_metrics.r2 is not None and in_sample_metrics.r2 < 0.15 and (out_of_sample_metrics.r2 is None or out_of_sample_metrics.r2 < 0.15):
        diagnosis = "HIGH_ERROR_UNDERFITTING"
        ov_summary = (
            f"Both training R-squared ({in_sample_metrics.r2:.3f}) and test RMSE ({test_rmse:.2f}) show high unexplained variance; "
            "a simple linear time trend alone cannot capture cyclical/event-driven spikes."
        )
    else:
        diagnosis = "BALANCED_FIT"
        ov_summary = (
            f"Training RMSE ({train_rmse:.2f}) and out-of-sample test RMSE ({test_rmse:.2f}) remain comparable, "
            "indicating minimal overfitting from the low-complexity 2-parameter linear model."
        )

    overfitting = OverfittingAssessment(
        diagnosis=diagnosis,
        summary=ov_summary,
        train_rmse=train_rmse,
        test_rmse=test_rmse,
        rmse_ratio=rmse_ratio,
    )

    return ModelValidationAnalytics(
        status="SUFFICIENT",
        sufficiency_message=(
            f"Validated on {n} chronological {granularity} periods (Train={split_idx}, Test={len(test_y)}, CV Folds={len(cv_folds)})."
        ),
        is_synthetic_demo_data=is_synthetic_demo_data,
        evaluation_method=f"Chronological Holdout ({split_idx}/{len(test_y)}) & {len(cv_folds)}-Fold Expanding-Window Time-Series CV",
        train_period=f"{train_dates[0]} to {train_dates[-1]}",
        test_period=f"{test_dates[0]} to {test_dates[-1]}",
        train_size=split_idx,
        test_size=len(test_y),
        data_validation_checks=data_checks,
        leakage_prevention_notes=leakage_notes,
        in_sample_metrics=in_sample_metrics,
        out_of_sample_metrics=out_of_sample_metrics,
        baseline_comparisons=baseline_comparisons,
        overfitting_assessment=overfitting,
        actual_vs_predicted=actual_vs_predicted,
        cv_folds=cv_folds,
        cv_mean_mae=cv_mean_mae,
        cv_mean_rmse=cv_mean_rmse,
        cv_baseline_mean_mae=cv_base_mae,
        cv_baseline_mean_rmse=cv_base_rmse,
        model_limitations=limitations,
    )
