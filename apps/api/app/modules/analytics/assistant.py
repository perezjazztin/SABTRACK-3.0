"""EcoBot selects an approved view. Only server calculations supply the answer."""
import calendar
import re
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

import httpx
from pydantic import BaseModel, Field

from app.core.config import settings
from app.modules.analytics.schemas import AnalyticsOverviewResponse
from app.modules.analytics.service import AnalyticsService, PH_TZ
from app.modules.areas.models import Area
from app.modules.reports.models import ReportCategory, ReportStatus


class AnalyticsQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=500, pattern=r"\S")
    previous_topic: str = Field(default="", max_length=24)


TOPICS = {
    "actions": r"recommend|prioriti|action|should|dapat|gawin|unahin",
    "forecast": r"forecast|predict|projected|next week|susunod|inaasahan",
    "areas": r"area|hotspot|purok|location|saan",
    "categories": r"categor|type|uri ng",
    "trend": r"trend|increas|decreas|change|tumaas|bumaba|compare",
    "summary": r"summary|summarize|report|backlog|resolu|resolved|open|ulat|pending",
}


def classify(payload: AnalyticsQuestion) -> str:
    previous = payload.previous_topic if payload.previous_topic in TOPICS else ""
    if settings.GEMINI_API_KEY:
        # Send only the question and an allowlisted topic, never records or chat history.
        try:
            response = httpx.post(
                "https://generativelanguage.googleapis.com/v1beta/models/"
                "gemini-flash-lite-latest:generateContent",
                headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                json={
                    "contents": [{"parts": [{"text": (
                        "Classify this waste reporting analytics question. Return one word: "
                        "summary (counts, backlog, resolution), trend (historical submissions), "
                        "areas (hotspots), categories, forecast, actions (recommendations), "
                        "or unknown for unsupported questions. "
                        f"Previous topic: {previous}. Question: {payload.question}"
                    )}]}],
                    "generationConfig": {"temperature": 0, "maxOutputTokens": 32},
                },
                timeout=6,
            )
            response.raise_for_status()
            topic = response.json()["candidates"][0]["content"]["parts"][0]["text"].strip().lower()
            if topic in TOPICS or topic == "unknown":
                return topic
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError):
            pass
    question = payload.question.lower()
    for topic, pattern in TOPICS.items():
        if re.search(pattern, question):
            return topic
    return previous if re.search(r"more|explain|details|elaborate|pa ba", question) else "unknown"


def parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("Please use valid dates in YYYY-MM-DD format.") from exc


def resolve_dates(q: str, filters: dict, today: date):
    # Use the same inclusive Manila calendar as the dashboard.
    day = timedelta(days=1)
    monday = today - today.weekday() * day
    month = today.replace(day=1)
    periods = {
        "today": (today, today), "ngayon": (today, today),
        "yesterday": (today-day, today-day), "kahapon": (today-day, today-day),
        "this week": (monday, today), "last week": (monday-7*day, monday-day),
        "this month": (month, today), "last month": ((month-day).replace(day=1), month-day),
        "last year": (date(today.year-1, 1, 1), date(today.year-1, 12, 31)),
        "this year": (month.replace(month=1), today),
    }
    periods["nakaraang linggo"] = periods["last week"]
    periods["nakaraang buwan"] = periods["last month"]
    dates = re.findall(r"\b\d{4}-\d{2}-\d{2}\b", q)
    if re.search(r"\b\d{1,4}/\d{1,2}/\d{1,4}\b|\b\d{4}-\d{1,2}-\d{1,2}\b", q) and not dates:
        raise ValueError("Please use dates in YYYY-MM-DD format.")
    ranges = [v for k, v in periods.items() if re.search(rf"\b{k}\b", q)]
    # An unqualified month means its most recent occurrence in Manila.
    if not dates:
        for number in range(1, 13):
            month_name = calendar.month_name[number].lower()
            short = calendar.month_abbr[number].lower()
            for match in re.finditer(rf"\b(?:{month_name}|{short})\b(?:\s+(\d{{4}})\b)?", q):
                if month_name == "may" and not match[1] and not re.search(
                    r"(?:in|for|during|of|noong|sa)\s+$", q[:match.start()]
                ):
                    continue
                if re.match(r"\s+\d", q[match.end():]) or re.search(r"\d\s+$", q[:match.start()]):
                    raise ValueError("Please specify exact dates using YYYY-MM-DD.")
                year = int(match[1]) if match[1] else today.year - int(number > today.month)
                if not 1 <= year <= today.year:
                    raise ValueError("Choose a past or current month.")
                first = date(year, number, 1)
                last = first.replace(day=calendar.monthrange(year, number)[1])
                ranges.append((first, min(today, last)))
    rolling = re.findall(r"\b(?:last|past|previous|nakaraang|huling)\s+(\d+)\s*(days?|araw|weeks?|linggo)\b", q)
    all_time = bool(re.search(r"\ball (?:time|dates)\b", q))
    if len(ranges) + len(rolling) + bool(dates) + all_time > 1 or len(dates) > 2:
        raise ValueError("Ask about one historical period at a time.")
    if rolling or all_time:
        days = None
        if rolling:
            count, unit = rolling[0]
            days = int(count) * (7 if unit.startswith(("week", "linggo")) else 1)
            if not 1 <= days <= 3650:
                raise ValueError("Choose between 1 and 3650 days.")
        filters.update(days=days, start_date=None, end_date=None)
    elif dates or ranges:
        if dates:
            start = parse_date(dates[0])
            end = today if len(dates) == 1 and "since" in q else parse_date(dates[-1])
        else:
            start, end = ranges[0]
        filters.update(days=None, start_date=start.isoformat(), end_date=end.isoformat())
    elif re.search(r"\b(?:last|past|previous|this)\s+(?:\d+|year|quarter)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d", q):
        raise ValueError("Specify a date range using YYYY-MM-DD to YYYY-MM-DD.")
    if filters.get("start_date") or filters.get("end_date"):
        end = parse_date(filters.get("end_date") or today.isoformat())
        start = parse_date(filters.get("start_date") or end.isoformat())
        if not start <= end <= today or (end-start).days >= 3650:
            raise ValueError("Use a past or current date range of up to 3650 days.")
    horizon = re.search(r"\b(?:next|susunod na|forecast for|forecast)\s+(\d+)\s*(days?|araw|weeks?|linggo)\b", q)
    if not horizon and "forecast" in q:
        horizon = re.search(r"\b(\d+)[ -](days?|weeks?) forecast\b", q)
    if horizon or "next week" in q or "susunod na linggo" in q:
        days = int(horizon[1]) * (7 if horizon[2].startswith(("week", "linggo")) else 1) if horizon else 7
        if not 3 <= days <= 30:
            raise ValueError("Choose a forecast horizon of 3 to 30 days.")
        filters.update(horizon_days=days, granularity="daily")
    elif re.search(r"\b(?:next (?:month|year|quarter|\d+)|tomorrow)\b", q):
        raise ValueError("Specify a forecast horizon, for example 'next 14 days'.")


def resolve_area(q, areas, filters):
    if re.search(r"\ball (areas|puroks|zones)\b", q):
        filters["area_id"] = None
        return
    numbers = re.findall(r"\b(?:area|purok|zone|prk)[ #\-]*(\d+)\b", q)
    matches = []
    for area in areas:
        aliases = [area.name.lower(), area.code.lower()]
        if any(re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", q) for alias in aliases if alias):
            matches.append(area.id)
        elif numbers and any(int(n) == int(numbers[0]) for alias in aliases
                             for n in re.findall(r"\b(?:area|purok|zone|prk)[ #\-]*(\d+)\b", alias)):
            matches.append(area.id)
    if len(matches) > 1 or len(set(numbers)) > 1:
        raise ValueError("Please select one area on the dashboard.")
    if matches:
        filters["area_id"] = matches[0]
    elif numbers or re.search(r"\b(?:in|sa|for) (?:purok|area|zone) \w", q):
        raise ValueError("I couldn't match that area. Select it on the dashboard.")


def query_analytics(db: Session, payload: AnalyticsQuestion, **filters):
    q = payload.question.lower().replace("_", " ")
    areas = db.scalars(select(Area)).all()
    try:
        resolve_dates(q, filters, datetime.now(PH_TZ).date())
        resolve_area(q, areas, filters)
        for key, choices, clear in [
            ("category", ReportCategory, "all categories"),
            ("status", ReportStatus, "all statuses"),
        ]:
            values = [v.value for v in choices if re.search(
                rf"\b{v.value.lower().replace('_', ' ')}s?\b", q
            ) and (v.value != "OTHER" or "other category" in q)]
            # "Reports submitted last week" describes creation, not current workflow status.
            if "SUBMITTED" in values and re.search(r"\b(?:reports?|were|was)\s+submitted\b", q):
                values.remove("SUBMITTED")
            if len(values) > 1:
                raise ValueError(f"Please choose one {key} at a time.")
            if clear in q or (key == "status" and re.search(r"\b(open|unresolved|backlog|resolution rate)\b", q)):
                filters[key] = None
            elif values:
                filters[key] = values[0]
    except ValueError as exc:
        return {"topic": "unknown", "reply": str(exc)}

    topic = classify(payload)
    if re.search(r"\b(forecast|predict|next \d+|next week|susunod na)\b", q) and topic != "actions":
        topic = "forecast"
    elif topic in ("unknown", "areas", "categories", "summary") and (
        re.search(r"^\s*(what about|how about|and|paano naman)\b", q)
        and payload.previous_topic in TOPICS
    ):
        topic = payload.previous_topic
    elif topic in ("areas", "categories", "unknown") and re.search(
        r"how many|ilan|count|resolved|rejected|under review|in progress|submitted", q
    ):
        topic = "summary"
    if topic == "forecast" and filters.get("end_date") and parse_date(filters["end_date"]) < datetime.now(PH_TZ).date():
        return {"topic": "unknown", "reply": "For a current forecast, choose a period ending today."}
    overview = AnalyticsService.get_overview_analytics(db, **filters)
    area = next((a.name for a in areas if a.id == filters.get("area_id")), None)
    return answer_question(topic, overview, area)


def answer_question(topic: str, overview: AnalyticsOverviewResponse, area=None):
    d, p, f = overview.descriptive, overview.predictive, overview.filters
    reply = "Ask about report counts, trends, hotspots, categories, forecasts or recommended actions."
    if topic == "forecast":
        if p.status != "SUFFICIENT" or p.projected_horizon_reports is None:
            reply = "Forecast unavailable. " + p.sufficiency_message
        else:
            reply = (f"OLS estimates about {p.projected_horizon_reports} reports over "
                     f"{p.forecast_horizon_periods} {p.granularity} periods. "
                     f"The fitted trend is {p.trend_direction.lower()}. Actual counts can vary.")
    elif topic != "unknown" and not d.total_reports:
        reply = "No reports match these filters. Try a broader period or another dataset."
    elif topic == "summary":
        reply = (f"{d.total_reports} reports · {d.open_reports} open · "
                 f"{d.resolved_reports} resolved · {d.rejected_reports} rejected.")
        if d.resolution_rate_pct is not None:
            reply += f" Resolution rate is {d.resolution_rate_pct}%."
        if d.avg_resolution_days is not None:
            reply += f" Average resolution took {d.avg_resolution_days} days."
    elif topic == "areas":
        areas = sorted(d.area_hotspots, key=lambda a: -a.report_count)
        reply = "\n".join(f"{a.area_name} — {a.report_count} reports ({a.open_count} open)"
                          for a in areas[:5]) or "No area breakdown available."
    elif topic == "categories":
        reply = "\n".join(f"{c.category} — {c.count} reports" for c in
                          sorted(d.category_distribution, key=lambda c: -c.count))
    elif topic == "trend":
        rows = d.historical_trend_series
        n = len(rows) // 2
        reply = "At least two periods are needed to compare submissions."
        if n:
            before = sum(r.submitted_count for r in rows[-2*n:-n])
            after = sum(r.submitted_count for r in rows[-n:])
            reply = (f"Comparing the last two groups of {n} {f.granularity} periods, "
                     f"submissions went from {before} to {after} ({after-before:+d}). "
                     "Partial periods can affect this comparison. Counts alone cannot establish causes.")
    elif topic == "actions":
        reply = "\n\n".join(
            f"{r.priority_level} · {r.target_area_name}\n{r.recommended_action}\n{r.supporting_evidence}"
            for r in overview.prescriptive.recommendations[:3]
        ) or "No priority actions identified."
    period = f"Last {f.days} days" if f.days else "All dates"
    if f.start_date or f.end_date:
        period = f"{f.start_date or 'Start'} to {f.end_date or 'present'}"
    scope = " · ".join(filter(None, [period, f.dataset_mode, f.category, f.status,
                                     area or (f"Area #{f.area_id}" if f.area_id else None)]))
    if topic == "forecast":
        scope += f" · {f.horizon_days}-day horizon · {f.granularity}"
    return {"topic": topic, "filters": f.model_dump(exclude_none=True), "reply": f"{reply}\n\nSABTRACK Analytics · {scope}"}
