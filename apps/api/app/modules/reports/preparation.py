"""Read-only incident eligibility shared by overview KPIs and analytics."""

from sqlalchemy import String, case, cast, func, or_, select

from app.modules.reports.models import ArchiveReason, Report, ReportCategory, ReportStatus


def _blank(column):
    text = func.coalesce(column, "")
    for char in ("\t", "\r", "\n", "\u00a0"):
        text = func.replace(text, char, " ")
    return func.trim(text) == ""


def prepared_report_rows(now, *scope):
    """Return an ID and one mutually exclusive preparation outcome per source row.

    Rank exact copies only. Separate residents, times, evidence, workflow states
    and data sources remain distinct even when they describe the same location.
    """
    invalid = or_(
        Report.created_at.is_(None), Report.created_at > now,
        Report.status.is_(None), Report.category.is_(None),
        cast(Report.status, String).not_in([item.value for item in ReportStatus]),
        cast(Report.category, String).not_in([item.value for item in ReportCategory]),
        _blank(Report.title), _blank(Report.description), _blank(Report.location_text),
    )
    linked = or_(Report.duplicate_of_id.is_not(None),
                 Report.disposition_reason == ArchiveReason.DUPLICATE.value)
    rank = func.row_number().over(
        partition_by=[
            Report.is_demo_data, Report.resident_id, Report.created_at, Report.category,
            Report.title, Report.description, Report.incident_location, Report.location_text,
            Report.area_id, Report.latitude, Report.longitude, Report.photo_url,
            Report.status, Report.disposition, Report.disposition_reason, Report.duplicate_of_id,
        ],
        order_by=Report.id,
    )
    outcome = case(
        (linked, "duplicate"),
        (Report.valid_incident_filter().is_not(True), "excluded"),
        (invalid, "invalid"),
        (rank > 1, "duplicate"),
        else_="included",
    )
    return select(Report.id, outcome.label("outcome")).where(*scope).subquery()
