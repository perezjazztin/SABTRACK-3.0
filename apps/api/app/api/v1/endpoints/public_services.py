from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import NO_STORE, disable_cache
from app.core.pagination import PageResponse, paginate, pagination_params
from app.modules.announcements.models import Announcement, AnnouncementCategory, PublicationState
from app.modules.areas.models import Area
from app.modules.public_services.schemas import (
    PublicAdvisory,
    PublicAnnouncement,
    PublicCollectionSchedules,
    PublicSchedule,
)
from app.modules.schedules.models import Schedule, ScheduleAdvisory
from app.modules.schedules.service import DAY_TO_WEEKDAY


router = APIRouter(dependencies=[Depends(disable_cache)])


@router.get("/collection-schedules", response_model=PublicCollectionSchedules)
def list_public_collection_schedules(db: Session = Depends(get_db)):
    schedule_rows = db.execute(
        select(
            Schedule.id, Schedule.area_id, Area.name.label("area_name"),
            Schedule.day_of_week, Schedule.waste_type, Schedule.start_time, Schedule.end_time,
        )
        .join(Area, Schedule.area_id == Area.id)
        .where(Schedule.is_active.is_(True), Schedule.is_public.is_(True), Area.is_active.is_(True))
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


def public_announcements_query():
    return select(
        Announcement.id, Announcement.title, Announcement.content, Announcement.category,
        Announcement.is_pinned, Announcement.created_at, Announcement.published_at,
    ).where(Announcement.is_active.is_(True), Announcement.is_public.is_(True),
            Announcement.publication_state == PublicationState.PUBLISHED)


@router.get("/announcements", response_model=list[PublicAnnouncement] | PageResponse[PublicAnnouncement])
def list_public_announcements(
    search: str | None = Query(None, max_length=200),
    category: AnnouncementCategory | None = None,
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
):
    query = public_announcements_query().order_by(
        Announcement.is_pinned.desc(), func.coalesce(Announcement.published_at, Announcement.created_at).desc(),
        Announcement.id.desc(),
    )
    if category:
        query = query.where(Announcement.category == category)
    if search and (term := search.strip()):
        query = query.where(or_(
            Announcement.title.icontains(term, autoescape=True),
            Announcement.content.icontains(term, autoescape=True),
        ))
    query, info = paginate(db, query, paging)
    items = [PublicAnnouncement.model_validate(row) for row in db.execute(query).mappings()]
    return PageResponse(items=items, total=info.total, pagination=info) if info else items


@router.get("/announcements/{announcement_id}", response_model=PublicAnnouncement)
def get_public_announcement(
    announcement_id: int = Path(ge=1, le=2_147_483_647),
    db: Session = Depends(get_db),
):
    query = public_announcements_query().where(Announcement.id == announcement_id)
    row = db.execute(query).mappings().one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Announcement not found.", headers=NO_STORE)
    return PublicAnnouncement.model_validate(row)
