"""Development-only script to seed fictional test accounts, demo areas, schedules, announcements, and initiatives.

CRITICAL SECURITY AND RESEARCH INTEGRITY NOTICE:
- These accounts and records are strictly for local academic development and evaluation.
- They MUST NEVER be deployed to any staging or production environment.
- No real resident or barangay official identities are used.
"""

import os
import sys
from datetime import datetime, timezone
from typing import Dict, List, Optional
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

# Add apps/api to path so app modules import properly
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.database import SessionLocal
from app.core.security import hash_password, UserRole
from app.modules.areas.models import Area
from app.modules.identity.models import User
from app.modules.reports.models import Report, ReportStatusHistory, ReportCategory, ReportStatus
from app.modules.schedules.models import Schedule, ScheduleAdvisory, DayOfWeek, WasteType, AdvisoryType
from app.modules.announcements.models import Announcement, AnnouncementCategory
from app.modules.gamification.demo_evidence import register_demo_claim_photos
from app.modules.gamification.models import (
    Initiative,
    ParticipationClaim,
    PointsLedger,
    RewardItem,
    ClaimStatus,
    ClaimActivityType,
    TransactionType,
)
from app.modules.gamification.service import DEFAULT_REWARDS

# Development password configurable via environment variable
DEV_PASSWORD = os.getenv("DEV_SEED_PASSWORD", "SabtrackDevPass2026!")

DEMO_ACCOUNTS = [
    {
        "email": "resident.demo@sabtrack.local",
        "full_name": "Demo Resident (Fictional)",
        "role": UserRole.RESIDENT,
        "area_code": "GEN_LUNA_ST",
        "is_primary": True,
    },
    {
        "email": "staff.demo@sabtrack.local",
        "full_name": "Demo Staff Reviewer (Fictional)",
        "role": UserRole.BARANGAY_STAFF,
        "area_code": None,
        "is_primary": True,
    },
    {
        "email": "admin.demo@sabtrack.local",
        "full_name": "Demo Barangay Admin (Fictional)",
        "role": UserRole.BARANGAY_ADMIN,
        "area_code": None,
        "is_primary": True,
    },
]

DEMO_AREAS = [
    {
        "code": "GEN_LUNA_ST",
        "name": "General Luna St.",
        "description": "Main commercial and residential corridor of Barangay Sabang (Daily collection).",
    },
    {
        "code": "SECTOR_MON_THU",
        "name": "Sector 1 (Monday & Thursday)",
        "description": "Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians.",
    },
    {
        "code": "SECTOR_TUE_FRI",
        "name": "Sector 2 (Tuesday & Friday)",
        "description": "P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta.",
    },
    {
        "code": "SECTOR_WED_SAT",
        "name": "Sector 3 (Wednesday & Saturday)",
        "description": "City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino.",
    },
    {
        "code": "DEMO_ZONE_NORTH",
        "name": "Demo Zone A - North Sector",
        "description": "Synthetic demonstration north sector for analytics risk-tier evaluation.",
    },
    {
        "code": "DEMO_ZONE_CENTRAL",
        "name": "Demo Zone B - Central Sector",
        "description": "Synthetic demonstration central sector for analytics hotspot evaluation.",
    },
    {
        "code": "DEMO_ZONE_SOUTH",
        "name": "Demo Zone C - South Sector",
        "description": "Synthetic demonstration south sector for low-volume baseline evaluation.",
    },
]

DEMO_INITIATIVES = [
    {
        "title": "Barangay Sabang Riverbank Clean-Up Drive",
        "description": "Community creek and riverbank clean-up along Sabang waterways.",
        "points_reward": 50,
        "event_date": "Every 1st Saturday",
        "location": "Sabang Riverbank Corridor",
    },
    {
        "title": "Purok Recyclable PET Bottle Drive",
        "description": "Turn over sorted and rinsed PET containers at the Barangay MRF.",
        "points_reward": 35,
        "event_date": "Every Saturday Morning",
        "location": "Barangay Materials Recovery Facility (MRF)",
    },
    {
        "title": "Household Segregation at Source Audit",
        "description": "Monthly barangay eco-marshal inspection verifying bio/non-bio separation.",
        "points_reward": 25,
        "event_date": "Ongoing Monthly Campaign",
        "location": "All Puroks (Barangay Sabang)",
    },
    {
        "title": "Urban Tree Planting & Buffer Greening",
        "description": "Native sapling planting along creek easements and park buffers.",
        "points_reward": 60,
        "event_date": "Bi-Monthly Saturdays",
        "location": "Sabang Eco-Park & Riverside",
    },
    {
        "title": "Community Composting & Kitchen Scraps Drop",
        "description": "Hands-on container composting and clean kitchen scrap turnover.",
        "points_reward": 40,
        "event_date": "Wednesdays & Saturdays",
        "location": "Sabang Demonstration Garden",
    },
    {
        "title": "Eco-Brick Community Construction Drive",
        "description": "Surrender tightly packed plastic eco-bricks for park landscaping.",
        "points_reward": 45,
        "event_date": "Bi-Weekly Saturdays",
        "location": "Sector 2 Multi-Purpose Hall",
    },
    {
        "title": "Household E-Waste & Lamp Surrender",
        "description": "Safe drop-off for spent fluorescent bulbs, batteries, and small electronics.",
        "points_reward": 50,
        "event_date": "First Saturday Monthly",
        "location": "MRF Hazardous Waste Chamber",
    },
    {
        "title": "Storm Drainage Grate Clearing Patrol",
        "description": "Volunteer clearing of clogged street grates ahead of heavy rainfall.",
        "points_reward": 55,
        "event_date": "Scheduled Wet-Season Days",
        "location": "General Luna & Market Drainages",
    },
]

REQUIRED_TABLES = (
    "areas",
    "users",
    "reports",
    "report_status_history",
    "schedules",
    "schedule_advisories",
    "announcements",
    "initiatives",
    "participation_claims",
    "points_ledger",
    "reward_items",
)


def resolve_reference_now(reference_date: Optional[str] = None) -> datetime:
    """Resolves a deterministic UTC reference datetime from CLI/env or wall clock."""
    raw = (reference_date or os.getenv("SABTRACK_SEED_REFERENCE_DATE") or os.getenv("SEED_REFERENCE_DATE") or "").strip()
    if not raw:
        return datetime.now(timezone.utc)

    # Date-only ISO format (YYYY-MM-DD) maps deterministically to 23:59:59 UTC
    if len(raw) == 10:
        try:
            d = datetime.strptime(raw, "%Y-%m-%d").date()
            return datetime(d.year, d.month, d.day, 23, 59, 59, tzinfo=timezone.utc)
        except ValueError as exc:
            raise ValueError(f"Invalid reference date '{raw}'. Use YYYY-MM-DD or ISO-8601 datetime.") from exc

    normalized = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValueError(f"Invalid reference date '{raw}'. Use YYYY-MM-DD or ISO-8601 datetime.") from exc

    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def verify_schema_ready(db: Session) -> None:
    """Ensures Alembic migrations have created all required tables before seeding."""
    inspector = inspect(db.get_bind())
    existing = set(inspector.get_table_names())
    missing = [tbl for tbl in REQUIRED_TABLES if tbl not in existing]
    if missing:
        raise RuntimeError(
            f"Database schema is incomplete (missing tables: {', '.join(missing)}). "
            "Run Alembic migrations first: cd apps/api && alembic upgrade head"
        )


def seed_baseline(
    db: Session,
    reference_now: Optional[datetime] = None,
    include_sample_reports: bool = True,
    dev_password: Optional[str] = None,
) -> Dict[str, int]:
    """Idempotently seeds areas, demo role accounts, schedules, announcements, rewards, and initiatives."""
    verify_schema_ready(db)
    ref_now = reference_now or resolve_reference_now()
    password = dev_password or os.getenv("DEV_SEED_PASSWORD", DEV_PASSWORD)
    counts = {
        "areas_created": 0,
        "users_created": 0,
        "schedules_created": 0,
        "advisories_created": 0,
        "announcements_created": 0,
        "rewards_created": 0,
        "initiatives_created": 0,
    }

    # 1. Seed areas idempotently by unique code
    area_by_code: Dict[str, Area] = {}
    for area_data in DEMO_AREAS:
        area = db.scalar(select(Area).where(Area.code == area_data["code"]))
        if not area:
            area = Area(
                code=area_data["code"],
                name=area_data["name"],
                description=area_data["description"],
                is_active=True,
                is_demo_data=True,
                created_at=ref_now,
                updated_at=ref_now,
            )
            db.add(area)
            db.flush()
            counts["areas_created"] += 1
            print(f"  + Created demo area: {area_data['name']} ({area_data['code']})")
        area_by_code[area.code] = area
    db.commit()

    # 2. Seed demo users idempotently by unique email (preserve existing users untouched)
    hashed_pw = hash_password(password)
    users_by_email: Dict[str, User] = {}
    for acc in DEMO_ACCOUNTS:
        user = db.scalar(select(User).where(User.email == acc["email"]))
        if not user:
            target_area = area_by_code.get(acc["area_code"]) if acc["area_code"] else None
            user = User(
                email=acc["email"],
                hashed_password=hashed_pw,
                full_name=acc["full_name"],
                role=acc["role"],
                area_id=target_area.id if target_area else None,
                is_active=True,
                created_at=ref_now,
                updated_at=ref_now,
            )
            db.add(user)
            db.flush()
            counts["users_created"] += 1
            print(f"  + Created demo user: {acc['email']} ({acc['role'].value})")
        else:
            print(f"  . Preserved existing user: {acc['email']}")
        users_by_email[acc["email"]] = user
    db.commit()

    resident_user = users_by_email["resident.demo@sabtrack.local"]
    staff_user = users_by_email["staff.demo@sabtrack.local"]
    admin_user = users_by_email["admin.demo@sabtrack.local"]

    # 3. Seed baseline sample reports only when requested standalone and no demo reports exist
    if include_sample_reports:
        existing_demo_report = db.scalar(select(Report.id).where(Report.is_demo_data == True))
        if not existing_demo_report:
            sample_area = area_by_code.get("DEMO_ZONE_NORTH") or area_by_code.get("GEN_LUNA_ST")
            demo_reports = [
                {
                    "category": ReportCategory.UNCOLLECTED_GARBAGE,
                    "title": "Uncollected Biodegradable Waste on Corner Street",
                    "description": "Garbage bags left on the sidewalk since yesterday's scheduled pickup. Several stray dogs are tearing the bags open.",
                    "location_text": "Corner of Sitio Sampaguita and Main Road, near public water pump",
                    "status": ReportStatus.SUBMITTED,
                },
                {
                    "category": ReportCategory.ILLEGAL_DUMPING,
                    "title": "Illegal Construction Debris Dumping in Vacant Lot",
                    "description": "Concrete blocks, old tiles, and paint cans dumped near the vacant lot behind the daycare center.",
                    "location_text": "Vacant lot along Sitio Ilaya, behind Daycare Center",
                    "status": ReportStatus.UNDER_REVIEW,
                },
                {
                    "category": ReportCategory.OVERFLOWING_BIN,
                    "title": "Community Segregation Bin Completely Filled",
                    "description": "Public segregation receptacles for recyclables are overflowing. Need urgent collection dispatch.",
                    "location_text": "Barangay Sabang Plaza, near Basketball Court entrance",
                    "status": ReportStatus.RESOLVED,
                },
            ]
            for r_data in demo_reports:
                rep = Report(
                    resident_id=resident_user.id,
                    category=r_data["category"],
                    title=r_data["title"],
                    description=r_data["description"],
                    location_text=r_data["location_text"],
                    area_id=sample_area.id if sample_area else None,
                    status=r_data["status"],
                    is_demo_data=True,
                    created_at=ref_now,
                    updated_at=ref_now,
                )
                db.add(rep)
                db.flush()

                db.add(
                    ReportStatusHistory(
                        report_id=rep.id,
                        previous_status=None,
                        new_status=ReportStatus.SUBMITTED.value,
                        changed_by_user_id=resident_user.id,
                        remarks="Initial report submitted by resident.",
                        created_at=ref_now,
                    )
                )
                if r_data["status"] in [ReportStatus.UNDER_REVIEW, ReportStatus.RESOLVED]:
                    db.add(
                        ReportStatusHistory(
                            report_id=rep.id,
                            previous_status=ReportStatus.SUBMITTED.value,
                            new_status=ReportStatus.UNDER_REVIEW.value,
                            changed_by_user_id=staff_user.id,
                            remarks="Barangay staff assigned and reviewing complaint details.",
                            created_at=ref_now,
                        )
                    )
                if r_data["status"] == ReportStatus.RESOLVED:
                    db.add(
                        ReportStatusHistory(
                            report_id=rep.id,
                            previous_status=ReportStatus.UNDER_REVIEW.value,
                            new_status=ReportStatus.RESOLVED.value,
                            changed_by_user_id=staff_user.id,
                            remarks="Dispatch team collected overflow waste. Resolved with photo verification.",
                            created_at=ref_now,
                        )
                    )
            db.commit()
            print("  + Seeded 3 baseline demonstration waste reports.")

    # 4. Seed official Sabang collection schedules idempotently by (area_id, day_of_week, waste_type)
    gen_luna = area_by_code["GEN_LUNA_ST"]
    sec_mon_thu = area_by_code["SECTOR_MON_THU"]
    sec_tue_fri = area_by_code["SECTOR_TUE_FRI"]
    sec_wed_sat = area_by_code["SECTOR_WED_SAT"]

    schedule_specs = [
        # General Luna St. (Nabubulok: Mon, Wed, Fri, Sat, Sun)
        (gen_luna.id, DayOfWeek.MONDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM."),
        (gen_luna.id, DayOfWeek.WEDNESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM."),
        (gen_luna.id, DayOfWeek.FRIDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM."),
        (gen_luna.id, DayOfWeek.SATURDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM."),
        (gen_luna.id, DayOfWeek.SUNDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM."),
        # General Luna St. (Hindi Nabubulok: Tue, Thu)
        (gen_luna.id, DayOfWeek.TUESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Hindi Nabubulok (plastik, bote, papel, at lata). Mahigpit na ipinagbabawal ang hindi nakahiwalay."),
        (gen_luna.id, DayOfWeek.THURSDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "09:00 AM", "General Luna St. - Basurang Hindi Nabubulok (plastik, bote, papel, at lata). Mahigpit na ipinagbabawal ang hindi nakahiwalay."),
        # Sector 1 (Mon & Thu)
        (sec_mon_thu.id, DayOfWeek.MONDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Nabubulok (kitchen waste, tira-tirang pagkain). Alinsunod sa Ordinance No. 01-2022."),
        (sec_mon_thu.id, DayOfWeek.MONDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Hindi Nabubulok (plastik, bote, lata, papel). Dapat magkahiwalay sa selyadong lalagyan."),
        (sec_mon_thu.id, DayOfWeek.THURSDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Nabubulok (organic waste, food scraps). Nakabukod sa berdeng sako."),
        (sec_mon_thu.id, DayOfWeek.THURSDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Hindi Nabubulok (residual plastics, packaging). Mahigpit na ipinatutupad ang RA 9003."),
        # Sector 2 (Tue & Fri)
        (sec_tue_fri.id, DayOfWeek.TUESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Nabubulok (tirang pagkain, organic waste). Ihiwalay bago ilabas."),
        (sec_tue_fri.id, DayOfWeek.TUESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Hindi Nabubulok (residual, dry packaging, bote, lata). Mahigpit na ipinagbabawal ang paghalo ng basura."),
        (sec_tue_fri.id, DayOfWeek.FRIDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Nabubulok (kitchen scraps, garden cuttings). Nakabukod sa berdeng lalagyan."),
        (sec_tue_fri.id, DayOfWeek.FRIDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Hindi Nabubulok (plastik, bote, papel, lata). Ilabas bago dumating ang trak ng basura."),
        # Sector 3 (Wed & Sat)
        (sec_wed_sat.id, DayOfWeek.WEDNESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Nabubulok (kitchen scraps, food waste). Siguruhing nakahiwalay."),
        (sec_wed_sat.id, DayOfWeek.WEDNESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Hindi Nabubulok (bote, plastik, karton, lata). Ilabas sa curbside pickup point."),
        (sec_wed_sat.id, DayOfWeek.SATURDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Nabubulok (organics, kitchen waste). Nakahiwalay alinsunod sa Ordinance No. 01-2022."),
        (sec_wed_sat.id, DayOfWeek.SATURDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM", "Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Hindi Nabubulok at Mareresiklo (dry recyclables, residual). Ilabas bago dumating ang trak."),
    ]

    existing_sched_keys = {
        (s.area_id, s.day_of_week, s.waste_type)
        for s in db.scalars(select(Schedule)).all()
    }
    for area_id, dow, w_type, start_t, end_t, notes in schedule_specs:
        if (area_id, dow, w_type) not in existing_sched_keys:
            db.add(
                Schedule(
                    area_id=area_id,
                    day_of_week=dow,
                    waste_type=w_type,
                    start_time=start_t,
                    end_time=end_t,
                    notes=notes,
                    is_active=True,
                    is_demo_data=False,
                    created_at=ref_now,
                    updated_at=ref_now,
                )
            )
            counts["schedules_created"] += 1

    advisory_title = "Bagong Schedule ng Hakot ng Basura — Ordinance No. 01-2022"
    if not db.scalar(select(ScheduleAdvisory.id).where(ScheduleAdvisory.title == advisory_title)):
        db.add(
            ScheduleAdvisory(
                area_id=None,
                title=advisory_title,
                message="Alinsunod sa RA 9003 at Ordinance No. 01-2022, ang ating barangay ay nagpapatupad ng bagong schedule para sa pagkolekta ng basura simula sa ika-3 ng Pebrero 2025. Ang paglalabas ng basura ay dapat magkahiwalay ang nabubulok at hindi nabubulok. Ang sinumang lalabag ay papatawan ng kaukulang parusa.",
                advisory_type=AdvisoryType.ROUTE_CHANGE,
                effective_date="Pebrero 3, 2025",
                created_by_id=admin_user.id,
                is_active=True,
                is_demo_data=False,
                created_at=ref_now,
            )
        )
        counts["advisories_created"] += 1
    db.commit()
    if counts["schedules_created"] or counts["advisories_created"]:
        print(f"  + Seeded {counts['schedules_created']} collection schedule(s) and {counts['advisories_created']} advisory(ies).")

    # 5. Seed announcements idempotently by title
    demo_announcements = [
        {
            "title": "Barangay Sabang Community Riverbank Clean-Up Drive",
            "content": "Join your fellow residents this coming Saturday morning from 6:30 AM to 10:00 AM for our quarterly ecological river clean-up. Garbage bags, heavy-duty gloves, and refreshments will be provided at the Barangay Hall. Earn civic participation recognition!",
            "category": AnnouncementCategory.CLEANUP_DRIVE,
            "is_pinned": True,
        },
        {
            "title": "Strict Implementation of RA 9003 Waste Segregation at Source",
            "content": "Pursuant to Republic Act No. 9003 (Ecological Solid Waste Management Act) and local barangay ordinance, all households are mandated to segregate biodegradable and non-biodegradable waste. Mixed waste bags will not be collected by truck crews.",
            "category": AnnouncementCategory.POLICY_UPDATE,
            "is_pinned": False,
        },
        {
            "title": "All Saints' Day Weekend Waste Collection Timetable Shift",
            "content": "Please be advised that regular Sunday collection will be moved to Monday due to the upcoming national holiday weekend. Collection will resume normal hours on Tuesday morning.",
            "category": AnnouncementCategory.HOLIDAY_SCHEDULE,
            "is_pinned": False,
        },
    ]
    existing_ann_titles = set(db.scalars(select(Announcement.title)).all())
    for ann in demo_announcements:
        if ann["title"] not in existing_ann_titles:
            db.add(
                Announcement(
                    title=ann["title"],
                    content=ann["content"],
                    category=ann["category"],
                    is_pinned=ann["is_pinned"],
                    is_active=True,
                    is_demo_data=True,
                    author_id=admin_user.id,
                    created_at=ref_now,
                    updated_at=ref_now,
                )
            )
            counts["announcements_created"] += 1
    db.commit()
    if counts["announcements_created"]:
        print(f"  + Seeded {counts['announcements_created']} demonstration announcement(s).")

    # 6. Ensure default reward catalog items exist idempotently
    existing_reward_names = set(db.scalars(select(RewardItem.name)).all())
    for rw in DEFAULT_REWARDS:
        if rw["name"] not in existing_reward_names:
            db.add(
                RewardItem(
                    name=rw["name"],
                    description=rw["description"],
                    points_required=rw["points_required"],
                    category=rw["category"],
                    stock_quantity=rw["stock_quantity"],
                    image_url=rw.get("image_url"),
                    is_active=rw["is_active"],
                    is_demo_data=rw["is_demo_data"],
                    created_at=ref_now,
                )
            )
            counts["rewards_created"] += 1
    db.commit()
    if counts["rewards_created"]:
        print(f"  + Seeded {counts['rewards_created']} reward catalog item(s).")

    # 7. Seed gamification initiatives idempotently by title
    existing_init_titles = set(db.scalars(select(Initiative.title)).all())
    created_inits: List[Initiative] = []
    for init_spec in DEMO_INITIATIVES:
        if init_spec["title"] not in existing_init_titles:
            init_obj = Initiative(
                title=init_spec["title"],
                description=init_spec["description"],
                points_reward=init_spec["points_reward"],
                event_date=init_spec["event_date"],
                location=init_spec["location"],
                is_active=True,
                is_demo_data=True,
                created_at=ref_now,
            )
            db.add(init_obj)
            created_inits.append(init_obj)
            counts["initiatives_created"] += 1
    db.commit()
    if counts["initiatives_created"]:
        print(f"  + Seeded {counts['initiatives_created']} community participation initiative(s).")

    # Baseline claims/points only when invoked standalone and no demo claims exist yet
    if include_sample_reports:
        existing_demo_claim = db.scalar(
            select(ParticipationClaim.id).where(ParticipationClaim.is_demo_data == True)
        )
        if not existing_demo_claim:
            init1 = db.scalar(select(Initiative).where(Initiative.title == DEMO_INITIATIVES[0]["title"]))
            init2 = db.scalar(select(Initiative).where(Initiative.title == DEMO_INITIATIVES[1]["title"]))
            if init1 and init2:
                photos = register_demo_claim_photos(db)
                claim_approved = ParticipationClaim(
                    resident_id=resident_user.id,
                    initiative_id=init1.id,
                    activity_title="Riverbank Volunteer Attendance",
                    description="Attended and assisted in collecting 3 sacks of plastic bottles and floating waste.",
                    points_requested=50,
                    status=ClaimStatus.APPROVED,
                    activity_type=ClaimActivityType.COMMUNITY_CLEANUP,
                    evidence_url=photos[ClaimActivityType.COMMUNITY_CLEANUP],
                    reviewed_by_id=staff_user.id,
                    review_notes="Attendance confirmed during roll-call by Kagawad in charge of Environment.",
                    reviewed_at=ref_now,
                    is_demo_data=True,
                    created_at=ref_now,
                )
                db.add(claim_approved)
                db.flush()

                db.add(
                    PointsLedger(
                        resident_id=resident_user.id,
                        points=50,
                        transaction_type=TransactionType.CLAIM_AWARD,
                        claim_id=claim_approved.id,
                        description="Verified participation: Riverbank Volunteer Attendance",
                        task_key="demo_seed",
                        task_source_id="baseline-claim-1",
                        created_at=ref_now,
                    )
                )
                db.add(
                    PointsLedger(
                        resident_id=resident_user.id,
                        points=25,
                        transaction_type=TransactionType.CIVIC_BONUS,
                        description="Civic recognition: Perfect Purok waste segregation compliance",
                        task_key="demo_seed",
                        task_source_id="baseline-bonus-1",
                        created_at=ref_now,
                    )
                )
                db.add(
                    ParticipationClaim(
                        resident_id=resident_user.id,
                        initiative_id=init2.id,
                        activity_title="Segregated 8kg PET Bottles",
                        description="Turned over clean plastic containers to Purok MRF drop box on Saturday.",
                        points_requested=35,
                        status=ClaimStatus.PENDING,
                        activity_type=ClaimActivityType.SEGREGATION,
                        evidence_url=photos[ClaimActivityType.SEGREGATION],
                        is_demo_data=True,
                        created_at=ref_now,
                    )
                )
                db.commit()
                print("  + Seeded baseline participation claims and 75 SAB-Points in ledger.")

    return counts


def seed_database(
    reference_date: Optional[str] = None,
    include_sample_reports: bool = True,
) -> Dict[str, int]:
    print("[SABTRACK] Starting development database seeding...")
    db = SessionLocal()
    try:
        ref_now = resolve_reference_now(reference_date)
        counts = seed_baseline(
            db,
            reference_now=ref_now,
            include_sample_reports=include_sample_reports,
        )
        print("\n[SUCCESS] Baseline seeding complete!")
        print("Primary demonstration accounts:")
        for acc in DEMO_ACCOUNTS:
            if acc["is_primary"]:
                print(f"  - {acc['role'].value:18} | Email: {acc['email']}")
        return counts
    except Exception as exc:
        db.rollback()
        print(f"\n[ERROR] Seeding failed: {exc}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
