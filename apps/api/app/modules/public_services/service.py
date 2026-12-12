from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.areas.models import Area
from app.modules.public_services.schemas import PublicAdvisory, PublicCollectionSchedules, PublicSchedule
from app.modules.schedules.models import Schedule, ScheduleAdvisory
from app.modules.schedules.service import DAY_TO_WEEKDAY


def public_schedules_query(*columns):
    return (
        select(*columns)
        .select_from(Schedule)
        .join(Area, Schedule.area_id == Area.id)
        .where(Schedule.is_active.is_(True), Schedule.is_public.is_(True), Area.is_active.is_(True))
    )


def public_collection_schedules(db: Session) -> PublicCollectionSchedules:
    schedule_rows = db.execute(
        public_schedules_query(
            Schedule.id, Schedule.area_id, Area.name.label("area_name"),
            Schedule.day_of_week, Schedule.waste_type, Schedule.start_time, Schedule.end_time,
        )
        .order_by(Area.name, Schedule.id)
    ).mappings()
    schedules = [PublicSchedule.model_validate(row) for row in schedule_rows]
    schedules.sort(key=lambda schedule: DAY_TO_WEEKDAY[schedule.day_of_week])

    advisory_rows = db.execute(
        select(
            ScheduleAdvisory.id, ScheduleAdvisory.area_id, Area.name.label("area_name"),
            ScheduleAdvisory.title, ScheduleAdvisory.message,
            ScheduleAdvisory.advisory_type, ScheduleAdvisory.effective_date,
        )
        .outerjoin(Area, ScheduleAdvisory.area_id == Area.id)
        .where(
            ScheduleAdvisory.is_active.is_(True),
            ScheduleAdvisory.is_public.is_(True),
            or_(ScheduleAdvisory.area_id.is_(None), Area.is_active.is_(True)),
        )
        .order_by(ScheduleAdvisory.created_at.desc(), ScheduleAdvisory.id.desc())
    ).mappings()
    return PublicCollectionSchedules(
        schedules=schedules,
        advisories=[PublicAdvisory.model_validate(row) for row in advisory_rows],
    )
