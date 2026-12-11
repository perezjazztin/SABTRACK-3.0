"""SABTRACK Comprehensive Synthetic Demonstration Dataset Seeder.

Generates a realistic, reproducible, and safely isolated 180-day synthetic
demonstration dataset covering users, areas, schedules, advisories, announcements,
waste reports with status histories, environmental initiatives, participation claims,
double-entry SAB-Points ledger transactions, rewards, redemptions, and notifications.

Safety & Isolation:
- Refuses execution when ENVIRONMENT=production.
- Uses reserved example/local domains (@sabtrack.example, @sabtrack.local) and fictional names.
- Marks supported entities with is_demo_data=True.
- Idempotent replacement and explicit --cleanup remove only synthetic seeder records,
  leaving genuine barangay/user records untouched.
"""

import argparse
import math
import os
import random
import sys
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

from sqlalchemy import create_engine, delete, func, inspect, select
from sqlalchemy.orm import Session, sessionmaker

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

# Ensure apps/api is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.config import settings
from app.core.security import UserRole, hash_password
from app.modules.announcements.models import Announcement, AnnouncementCategory
from app.modules.areas.models import Area
from app.modules.gamification.models import (
    ArticleReadAward,
    ClaimActivityType,
    ClaimStatus,
    Initiative,
    ParticipationClaim,
    PointsLedger,
    RedemptionRequest,
    RedemptionStatus,
    RewardItem,
    TransactionType,
)
from app.modules.gamification.service import DEFAULT_REWARDS, ELIGIBLE_ARTICLE_IDS
from app.modules.identity.models import User
from app.modules.notifications.models import UserNotification
from app.modules.reports.demo_evidence import load_demo_evidence, register_demo_image
from app.modules.gamification.demo_evidence import register_demo_claim_photos
from app.modules.reports.models import Report, ReportCategory, ReportStatus, ReportStatusHistory
from app.modules.schedules.models import (
    AdvisoryType,
    DayOfWeek,
    Schedule,
    ScheduleAdvisory,
    WasteType,
)

DEFAULT_TARGET_DAYS = 180
DEFAULT_TARGET_REPORTS = 1200
DEFAULT_RANDOM_SEED = int(os.getenv("SABTRACK_SEED_RANDOM_SEED") or os.getenv("SEED_RANDOM_SEED") or "20261202")
SYNTHETIC_EMAIL_DOMAIN = "sabtrack.example"
CORE_DEMO_EMAILS = {
    "resident": "resident.demo@sabtrack.local",
    "staff": "staff.demo@sabtrack.local",
    "admin": "admin.demo@sabtrack.local",
}
DEMO_NOTIF_PREFIX = "demo_seed:"
REQUIRED_TABLES = (
    "areas",
    "users",
    "reports",
    "stored_images",
    "report_status_history",
    "schedules",
    "schedule_advisories",
    "announcements",
    "initiatives",
    "participation_claims",
    "points_ledger",
    "article_read_awards",
    "reward_items",
    "redemption_requests",
    "user_notifications",
)


def _as_utc(dt: datetime) -> datetime:
    """Normalizes naive DB datetimes (e.g. SQLite in tests) to timezone-aware UTC."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def resolve_reference_context(
    reference_date: Optional[Union[date, datetime, str]] = None,
) -> Tuple[datetime, date]:
    """Resolves deterministic UTC (now, ref_date) from CLI/argument/env, or current UTC clock."""
    raw = reference_date
    if raw is None:
        env_ref = (os.getenv("SABTRACK_SEED_REFERENCE_DATE") or os.getenv("SEED_REFERENCE_DATE") or "").strip()
        raw = env_ref or None

    if raw is None:
        now = datetime.now(timezone.utc)
        return now, now.date()

    if isinstance(raw, datetime):
        dt = raw.replace(tzinfo=timezone.utc) if raw.tzinfo is None else raw.astimezone(timezone.utc)
        return dt, dt.date()

    if isinstance(raw, date):
        dt = datetime(raw.year, raw.month, raw.day, 23, 59, 59, tzinfo=timezone.utc)
        return dt, raw

    raw_str = str(raw).strip()
    if len(raw_str) == 10:
        d = date.fromisoformat(raw_str)
        return datetime(d.year, d.month, d.day, 23, 59, 59, tzinfo=timezone.utc), d

    normalized = raw_str[:-1] + "+00:00" if raw_str.endswith("Z") else raw_str
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt, dt.date()


def verify_schema_ready(db: Session) -> None:
    """Ensures Alembic migrations have created all required tables before seeding."""
    existing = set(inspect(db.get_bind()).get_table_names())
    missing = [tbl for tbl in REQUIRED_TABLES if tbl not in existing]
    if missing:
        raise RuntimeError(
            f"Database schema is incomplete (missing tables: {', '.join(missing)}). "
            "Run Alembic migrations first: cd apps/api && alembic upgrade head"
        )

# Service areas matching Sabang barangay configuration
AREA_DEFINITIONS = [
    {
        "code": "GEN_LUNA_ST",
        "name": "General Luna St.",
        "description": "Main commercial and residential corridor of Barangay Sabang (Daily collection).",
        "coords": (13.9425, 121.1645),
        "weight": 0.350,
    },
    {
        "code": "SECTOR_MON_THU",
        "name": "Sector 1 (Monday & Thursday)",
        "description": "Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians.",
        "coords": (13.9460, 121.1620),
        "weight": 0.230,
    },
    {
        "code": "SECTOR_TUE_FRI",
        "name": "Sector 2 (Tuesday & Friday)",
        "description": "P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta.",
        "coords": (13.9395, 121.1680),
        "weight": 0.180,
    },
    {
        "code": "SECTOR_WED_SAT",
        "name": "Sector 3 (Wednesday & Saturday)",
        "description": "City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino.",
        "coords": (13.9485, 121.1695),
        "weight": 0.140,
    },
    {
        "code": "DEMO_ZONE_CENTRAL",
        "name": "Demo Zone B - Central Sector",
        "description": "Synthetic demonstration zone covering central commercial/civic perimeter.",
        "coords": (13.9430, 121.1630),
        "weight": 0.094,
    },
    {
        "code": "DEMO_ZONE_NORTH",
        "name": "Demo Zone A - North Sector",
        "description": "Low-volume demonstration zone testing area sufficiency safeguards.",
        "coords": (13.9510, 121.1610),
        "fixed_count": 4,
    },
    {
        "code": "DEMO_ZONE_SOUTH",
        "name": "Demo Zone C - South Sector",
        "description": "Low-volume demonstration zone testing baseline risk thresholds.",
        "coords": (13.9355, 121.1660),
        "fixed_count": 3,
    },
]

# Fictional names strictly for synthetic academic data (never real resident identities)
FIRST_NAMES = [
    "Mateo", "Camila", "Gabriel", "Sofia", "Lucas", "Elena", "Rafael", "Isabela",
    "Miguel", "Beatriz", "Joaquin", "Lucia", "Tomas", "Valeria", "Andres", "Clara",
    "Emilio", "Nina", "Marco", "Patricia", "Diego", "Rosa", "Daniel", "Teresa",
    "Paolo", "Lorna", "Ramon", "Marisol", "Victor", "Cecilia",
]
LAST_NAMES = [
    "Mendoza", "Reyes", "Santos", "Cruz", "Bautista", "Ocampo", "Garcia", "Torres",
    "Navarro", "Castillo", "Morales", "Aquino", "Ramos", "Delgado", "Fernandez",
    "Salazar", "Villanueva", "Mercado", "Pascual", "Flores", "Soriano", "Padilla",
    "Domingo", "Cortez", "Guerrero",
]

REPORT_TEMPLATES = {
    ReportCategory.UNCOLLECTED_GARBAGE: [
        ("Uncollected Biodegradable Waste on Curbside", "Green waste bags containing organic scraps left uncollected past the morning route.", "Near barangay waiting shed"),
        ("Missed Scheduled Collection on Main Corridor", "Household waste piles along the street corner were bypassed during morning haul.", "Street corner near public water pump"),
        ("Accumulated Market Organic Debris", "Produce trimmings and wet refuse left in crates beside the market access lane.", "Public market alley entrance"),
        ("Uncollected Yard Trimmings After Sweeping", "Sacks of swept leaves and dried branches waiting beside the perimeter fence.", "Sidewalk across from community chapel"),
        ("Delayed Afternoon Curbside Pickup", "Segregated sacks placed out before 6:00 AM remain uncollected as of late afternoon.", "Frontage of multi-unit apartment row"),
        ("Odor from Uncollected Wet Kitchen Waste", "Spoiled kitchen refuse sitting near commercial row causing flies and odor.", "Service lane behind commercial stalls"),
    ],
    ReportCategory.OVERFLOWING_BIN: [
        ("Communal Segregation Receptacle Overflowing", "Three-compartment public segregation bins are full with wrappers spilling out.", "Beside barangay basketball court"),
        ("Pedestrian Street Bin Beyond Capacity", "Sidewalk trash bin is packed full and light plastics are blowing onto the gutter.", "Near tricycle terminal waiting area"),
        ("MRF Recyclables Drop Cage Full", "Wire drop cage for clean PET bottles is full with extra sacks stacked beside it.", "MRF perimeter drop point"),
        ("Commercial Strip Waste Drum Overflow", "Shared neighborhood roll-out drum overflowing ahead of weekend collection.", "Commercial strip corner"),
        ("Plaza Clean-Up Bin Cluster Full", "Public receptacles around the plaza perimeter require immediate emptying.", "Barangay plaza west entrance"),
    ],
    ReportCategory.ILLEGAL_DUMPING: [
        ("Unauthorized Construction Concrete & Tiles", "Crushed concrete blocks and broken ceramic tiles unloaded on a vacant lot overnight.", "Vacant lot along perimeter fence"),
        ("Abandoned Bulky Furniture on Road Shoulder", "Broken wooden cabinet and old sofa left on the road shoulder blocking pedestrians.", "Road shoulder near access lane"),
        ("Mixed Commercial Packaging Dumped by Culvert", "Sacks of polystyrene foam and crushed cartons left near the drainage culvert.", "Drainage culvert embankment"),
        ("Unpermitted Garden Soil & Branch Dumping", "Mounds of excavated soil and cut limbs left beside the secondary access road.", "Secondary road corner lot"),
        ("Overnight Dumping of Mixed Black Sacks", "Unidentified motorized vehicle unloaded mixed unsegregated sacks after dark.", "Dimly lit stretch of service road"),
    ],
    ReportCategory.IMPROPER_SEGREGATION: [
        ("Unsegregated Mixed Bags at Collection Point", "Bags combining kitchen scraps, PET bottles, and cans left without separation.", "Designated curbside collection zone"),
        ("Mixed Waste Refused by Collection Crew", "Collection crew flagged mixed food waste and cardboard placed inside one sack.", "Boarding house curbside bay"),
        ("Recyclables Bin Contaminated with Wet Refuse", "Dry cardboard and paper bin contaminated with cooking oil and food leftovers.", "Communal MRF sorting station"),
        ("Repeated Non-Segregation at Corner Drop", "Mixed residual and biodegradable bags placed outside outside designated color coding.", "Purok corner collection post"),
    ],
    ReportCategory.HAZARDOUS_WASTE: [
        ("Discarded Fluorescent Tubes Near Pathway", "Spent 4-foot fluorescent tubes and broken CFL bulbs left near pedestrian walk.", "Pathway near public school gate"),
        ("Leaking Automotive Oil Containers", "Used motor oil jugs leaking grease onto the roadside storm gutter.", "Roadside gutter near repair bay"),
        ("Abandoned Paint Cans & Solvent Tins", "Half-empty enamel paint tins and thinner bottles dumped along vacant lot edge.", "Vacant lot boundary wall"),
        ("Improper E-Waste & Battery Disposal", "Swollen lead-acid batteries and obsolete circuit boards left beside drainage canal.", "Canal footbridge approach"),
    ],
    ReportCategory.OTHER: [
        ("Storm Drain Inlet Clogged by Plastic Litter", "Street gutter grate blocked by disposable cups and wrappers causing pooling.", "Storm drainage curb inlet"),
        ("Damaged Public 240L Wheelie Bin Lid", "Broken hinge and detached wheel on communal waste bin preventing closure.", "Barangay health station frontage"),
        ("Bulky Waste Special Pickup Request", "Requesting barangay eco-truck scheduling for broken wooden shelving and mattress.", "Purok multi-purpose hall frontage"),
    ],
}

# Category probabilities summing to 1.0 (UNCOLLECTED_GARBAGE >= 40% dominant)
CATEGORY_WEIGHTS = [
    (ReportCategory.UNCOLLECTED_GARBAGE, 0.415),
    (ReportCategory.OVERFLOWING_BIN, 0.210),
    (ReportCategory.ILLEGAL_DUMPING, 0.170),
    (ReportCategory.IMPROPER_SEGREGATION, 0.110),
    (ReportCategory.HAZARDOUS_WASTE, 0.052),
    (ReportCategory.OTHER, 0.043),
]

# Day-of-week multipliers (0=Mon .. 6=Sun): Mon & Sat peak, Sun & Wed lower
DOW_MULTIPLIERS = {
    0: 1.32,  # Mon (weekend accumulation + daily start)
    1: 1.05,  # Tue
    2: 0.85,  # Wed
    3: 1.02,  # Thu
    4: 1.06,  # Fri
    5: 1.22,  # Sat (weekend cleanups / commercial surge)
    6: 0.54,  # Sun (low reporting activity)
}


def _sample_poisson(rng: random.Random, lam: float) -> int:
    """Pure-Python Knuth/normal Poisson sampler without external dependencies."""
    if lam <= 0.0:
        return 0
    if lam > 30.0:
        return max(0, int(round(rng.gauss(lam, math.sqrt(lam)))))
    limit = math.exp(-lam)
    k = 0
    p = 1.0
    while p > limit:
        k += 1
        p *= rng.random()
    return k - 1


def _sample_overdispersed_count(rng: random.Random, mean_rate: float, dispersion: float = 0.22) -> int:
    """Gamma-Poisson (Negative Binomial) count sampler for realistic reporting variance."""
    if mean_rate <= 0.0:
        return 0
    shape = 1.0 / dispersion
    scale = mean_rate * dispersion
    lam = rng.gammavariate(shape, scale)
    return _sample_poisson(rng, lam)


def compute_daily_counts(
    trend: str = "realistic",
    target_total: int = DEFAULT_TARGET_REPORTS,
    num_days: int = DEFAULT_TARGET_DAYS,
    seed: int = DEFAULT_RANDOM_SEED,
    reference_date: Optional[Union[date, datetime, str]] = None,
) -> Dict[int, int]:
    """Generates noisy, realistic daily report counts across `num_days` ending before `reference_date`.

    Keys are `days_ago` from `num_days` (oldest) down to `1` (yesterday).
    """
    rng = random.Random(seed)
    _, ref_date = resolve_reference_context(reference_date)
    ordered_days_ago = list(range(num_days, 0, -1))  # oldest -> newest (ending yesterday)
    n = len(ordered_days_ago)

    if trend == "sparse":
        # Intentionally sparse: few scattered active days & low total (~28 reports across window)
        sparse_total = min(target_total, 28)
        counts = {d: 0 for d in ordered_days_ago}
        chosen_days = rng.sample(ordered_days_ago, k=min(18, n))
        for d in chosen_days:
            counts[d] = 1
        for d in rng.sample(chosen_days, k=max(0, sparse_total - len(chosen_days))):
            counts[d] += 1
        return counts

    # Build expected daily intensity before scaling to target_total
    raw_rates: List[float] = []
    spike_offsets = {
        int(n * 0.16): 7.5,
        int(n * 0.38): 9.0,
        int(n * 0.61): 6.5,
        int(n * 0.84): 8.5,
        int(n * 0.93): 5.5,
    }
    lull_windows = [(int(n * 0.44), int(n * 0.49)), (int(n * 0.71), int(n * 0.74))]

    for i, days_ago in enumerate(ordered_days_ago):
        u = i / max(1, n - 1)
        obs_date = ref_date - timedelta(days=days_ago)
        dow_mult = DOW_MULTIPLIERS[obs_date.weekday()]

        if trend == "realistic":
            # Multi-phase trajectory: early mild growth -> mid enforcement dip -> later upward pressure
            if u < 0.30:
                base = 5.0 + 4.5 * u
            elif u < 0.58:
                base = 6.35 - 5.2 * (u - 0.30)
            else:
                base = 4.9 + 9.2 * (u - 0.58)
            seasonal = 0.8 * math.sin(2.0 * math.pi * i / 30.0)
            rate = max(0.8, (base + seasonal) * dow_mult)
        elif trend == "upward":
            rate = max(0.8, (3.2 + 7.2 * u) * dow_mult)
        elif trend == "downward":
            rate = max(0.8, (10.2 - 7.0 * u) * dow_mult)
        elif trend == "stable":
            rate = max(1.0, 6.6 * dow_mult)
        elif trend == "irregular":
            wave = 3.2 * math.sin(2.0 * math.pi * i / 19.0) + 2.1 * math.cos(2.0 * math.pi * i / 43.0)
            rate = max(0.5, (6.2 + wave) * dow_mult)
        else:
            rate = 6.5 * dow_mult

        # Apply localized spikes & occasional quiet lulls
        if i in spike_offsets:
            rate += spike_offsets[i]
        for lo, hi in lull_windows:
            if lo <= i <= hi:
                rate *= 0.42

        raw_rates.append(rate)

    # Scale rates so expected sum approximates target_total, then sample overdispersed counts
    rate_sum = sum(raw_rates)
    scale = target_total / rate_sum if rate_sum > 0 else 1.0
    sampled = [_sample_overdispersed_count(rng, r * scale, dispersion=0.20) for r in raw_rates]

    # Force a handful of realistic zero-activity Sundays/holidays if none occurred naturally
    if sampled.count(0) < 6:
        sunday_indices = [
            i for i, d in enumerate(ordered_days_ago)
            if (ref_date - timedelta(days=d)).weekday() == 6 and i < n - 3
        ]
        for idx in rng.sample(sunday_indices, k=min(6 - sampled.count(0), len(sunday_indices))):
            sampled[idx] = 0

    # Gently reconcile exact total without erasing zero-count days
    non_zero_indices = [i for i, v in enumerate(sampled) if v > 0] or list(range(n))
    diff = target_total - sum(sampled)
    while diff != 0:
        idx = rng.choice(non_zero_indices)
        if diff > 0:
            sampled[idx] += 1
            diff -= 1
        elif sampled[idx] > 1:
            sampled[idx] -= 1
            diff += 1

    daily_counts = {days_ago: cnt for days_ago, cnt in zip(ordered_days_ago, sampled)}
    assert sum(daily_counts.values()) == target_total
    return daily_counts


def _create_session_factory(database_url: Optional[str]) -> Tuple[Any, sessionmaker]:
    db_url = database_url or os.getenv("DATABASE_URL") or settings.DATABASE_URL
    engine = create_engine(db_url, pool_pre_ping=True)
    return engine, sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _get_synthetic_user_ids(db: Session) -> List[int]:
    """Returns IDs of synthetic accounts only (never real resident accounts)."""
    users = db.scalars(select(User)).all()
    return [
        u.id
        for u in users
        if u.email.lower().endswith(f"@{SYNTHETIC_EMAIL_DOMAIN}")
        or u.email.lower() in CORE_DEMO_EMAILS.values()
    ]


def _get_example_only_user_ids(db: Session) -> List[int]:
    return list(
        db.scalars(
            select(User.id).where(User.email.ilike(f"%@{SYNTHETIC_EMAIL_DOMAIN}"))
        ).all()
    )


def _synthetic_catalog_titles() -> Dict[str, set[str]]:
    return {
        "announcements": {f"[Demo Bulletin] {t}" for t in _ANNOUNCEMENT_TITLES},
        "advisories": {f"[Demo Advisory] {t}" for t in _ADVISORY_TITLES},
        "initiatives": {item[0] for item in _INITIATIVE_CATALOG},
        "rewards": {item["name"] for item in _REWARD_CATALOG},
    }


def cleanup_synthetic_data(
    db: Session,
    *,
    remove_example_users: bool = True,
    dry_run: bool = False,
) -> Dict[str, int]:
    """Safely removes ONLY seeder-generated synthetic records, leaving genuine records intact."""
    synth_user_ids = _get_synthetic_user_ids(db)
    example_user_ids = _get_example_only_user_ids(db)
    catalog = _synthetic_catalog_titles()

    demo_claim_ids = (
        list(
            db.scalars(
                select(ParticipationClaim.id).where(
                    ParticipationClaim.is_demo_data == True,
                    ParticipationClaim.resident_id.in_(synth_user_ids),
                )
            ).all()
        )
        if synth_user_ids
        else []
    )
    demo_report_ids = (
        list(
            db.scalars(
                select(Report.id).where(
                    Report.is_demo_data == True,
                    Report.resident_id.in_(synth_user_ids),
                )
            ).all()
        )
        if synth_user_ids
        else []
    )

    counts = {
        "notifications": db.scalar(
            select(func.count(UserNotification.id)).where(
                UserNotification.dedup_key.like(f"{DEMO_NOTIF_PREFIX}%")
                | UserNotification.recipient_id.in_(example_user_ids or [-1])
            )
        ) or 0,
        "article_awards": db.scalar(
            select(func.count(ArticleReadAward.id)).where(
                ArticleReadAward.resident_id.in_(synth_user_ids or [-1])
            )
        ) or 0,
        "redemptions": db.scalar(
            select(func.count(RedemptionRequest.id)).where(
                RedemptionRequest.is_demo_data == True,
                RedemptionRequest.resident_id.in_(synth_user_ids or [-1]),
            )
        ) or 0,
        "points_ledger": db.scalar(
            select(func.count(PointsLedger.id)).where(
                PointsLedger.resident_id.in_(synth_user_ids or [-1])
                | PointsLedger.claim_id.in_(demo_claim_ids or [-1])
            )
        ) or 0,
        "claims": len(demo_claim_ids),
        "reports": len(demo_report_ids),
        "advisories": db.scalar(
            select(func.count(ScheduleAdvisory.id)).where(
                ScheduleAdvisory.is_demo_data == True,
                ScheduleAdvisory.title.in_(catalog["advisories"]),
            )
        ) or 0,
        "announcements": db.scalar(
            select(func.count(Announcement.id)).where(
                Announcement.is_demo_data == True,
                Announcement.title.in_(catalog["announcements"]),
            )
        ) or 0,
        "schedules": db.scalar(
            select(func.count(Schedule.id)).where(
                Schedule.is_demo_data == True,
                Schedule.notes.like("[Demo Schedule]%"),
            )
        ) or 0,
        "initiatives": db.scalar(
            select(func.count(Initiative.id)).where(
                Initiative.is_demo_data == True,
                Initiative.title.in_(catalog["initiatives"]),
            )
        ) or 0,
        "example_users": len(example_user_ids) if remove_example_users else 0,
    }

    if dry_run:
        return counts

    # Delete in strict foreign-key safe order
    db.execute(
        delete(UserNotification).where(
            UserNotification.dedup_key.like(f"{DEMO_NOTIF_PREFIX}%")
            | UserNotification.recipient_id.in_(example_user_ids or [-1])
        )
    )
    if synth_user_ids:
        db.execute(delete(ArticleReadAward).where(ArticleReadAward.resident_id.in_(synth_user_ids)))
        db.execute(
            delete(RedemptionRequest).where(
                RedemptionRequest.is_demo_data == True,
                RedemptionRequest.resident_id.in_(synth_user_ids),
            )
        )
    if synth_user_ids or demo_claim_ids:
        db.execute(
            delete(PointsLedger).where(
                PointsLedger.resident_id.in_(synth_user_ids or [-1])
                | PointsLedger.claim_id.in_(demo_claim_ids or [-1])
            )
        )
    if demo_claim_ids:
        db.execute(delete(ParticipationClaim).where(ParticipationClaim.id.in_(demo_claim_ids)))
    if demo_report_ids:
        db.execute(delete(Report).where(Report.id.in_(demo_report_ids)))

    db.execute(
        delete(ScheduleAdvisory).where(
            ScheduleAdvisory.is_demo_data == True,
            ScheduleAdvisory.title.in_(catalog["advisories"]),
        )
    )
    db.execute(
        delete(Announcement).where(
            Announcement.is_demo_data == True,
            Announcement.title.in_(catalog["announcements"]),
        )
    )
    db.execute(
        delete(Schedule).where(
            Schedule.is_demo_data == True,
            Schedule.notes.like("[Demo Schedule]%"),
        )
    )
    db.execute(
        delete(Initiative).where(
            Initiative.is_demo_data == True,
            Initiative.title.in_(catalog["initiatives"]),
        )
    )
    if remove_example_users and example_user_ids:
        db.execute(delete(User).where(User.id.in_(example_user_ids)))

    db.commit()
    return counts


_ANNOUNCEMENT_TITLES = [
    "Quarterly Barangay Riverbank Clean-Up Drive",
    "Strict Enforcement of RA 9003 Waste Segregation",
    "Holiday Weekend Garbage Collection Shift",
    "Barangay MRF Recyclables Buy-Back Saturday",
    "Monsoon Drainage Desiltation Schedule",
    "Green Bin Distribution for Registered Puroks",
    "No Segregation, No Collection Reminder",
    "Household E-Waste & Battery Surrender Day",
    "Youth Eco-Marshal Orientation Session",
    "Composting Workshop at Sabang Demo Garden",
    "Purok Cleanest Street Quarterly Audit",
    "Special Bulky Waste Curbside Pickup Week",
    "Open Burning (Pagsisiga) Prohibition Notice",
    "Updated Commercial Corridor Collection Hours",
    "Market Perishables Composting Partnership",
    "Eco-Brick Community Bench Build Update",
    "Typhoon Preparedness Waste Securing Notice",
    "SAB-Points Rewards Catalog Refresh",
    "School Zone Anti-Littering Campaign",
    "MRF Plastic Shredder Maintenance Notice",
    "Rainy Season Culvert Clearing Operation",
    "Biodegradable Bagging Standards Advisory",
    "Barangay Sabang Zero-Waste Week Kickoff",
    "Weekend Truck Dispatch Route Adjustment",
    "Purok Volunteers Appreciation Day",
    "Hazardous Chemical & Paint Disposal Rules",
    "Community Garden Vermicompost Harvest",
    "Undas Weekend Waste Management Plan",
    "Year-End Solid Waste Compliance Briefing",
    "SABTRACK Digital Reporting Adoption Update",
]

_ADVISORY_TITLES = [
    "Truck 1 Scheduled Preventive Maintenance",
    "General Luna Morning Route 1-Hour Delay",
    "Sector 1 Heavy Rain Collection Adjustment",
    "Special Bulky Waste Sweep - Sector 2",
    "Holiday Shift: Monday Pickup Moved Earlier",
    "MRF Access Road Temporary Detour",
    "Extra Biodegradable Truck for Market Corridor",
    "Sector 3 Afternoon Residual Recovery Trip",
    "Drainage Clearing Crew Priority Stop",
    "Bridge Repair Route Modification Notice",
    "Post-Storm Debris Collection Dispatch",
    "Truck 2 Hydraulic Inspection Delay",
    "Special E-Waste Pickup Window",
    "Sector 1 Cul-de-Sac Manual Cart Collection",
    "Market Day Early Curbside Window (5:30 AM)",
    "Purok Fiesta Clean-Up Extra Route",
    "School Opening Week Corridor Clearing",
    "Temporary Transfer Point Relocation",
    "Sector 2 Narrow Lane Transfer Advisory",
    "Weekend Segregation Audit Support Truck",
    "Holiday Suspension - Morning Routes Only",
    "Special Garden Waste Chipping Dispatch",
    "Road Resurfacing Detour - Sector 3",
    "Year-End Peak Volume Extended Shift",
]

_INITIATIVE_CATALOG = [
    ("Barangay Sabang Riverbank Clean-Up Drive", "Community creek and riverbank clean-up along Sabang waterways.", 50, "Every 1st Saturday", "Sabang Riverbank Corridor", True),
    ("Purok Recyclable PET Bottle Drive", "Turn over sorted and rinsed PET containers at the Barangay MRF.", 35, "Every Saturday Morning", "Barangay Materials Recovery Facility (MRF)", True),
    ("Household Segregation at Source Audit", "Monthly barangay eco-marshal inspection verifying bio/non-bio separation.", 25, "Ongoing Monthly Campaign", "All Puroks (Barangay Sabang)", True),
    ("Urban Tree Planting & Buffer Greening", "Native sapling planting along creek easements and park buffers.", 60, "Bi-Monthly Saturdays", "Sabang Eco-Park & Riverside", True),
    ("Community Composting & Kitchen Scraps Drop", "Hands-on container composting and clean kitchen scrap turnover.", 40, "Wednesdays & Saturdays", "Sabang Demonstration Garden", True),
    ("Eco-Brick Community Construction Drive", "Surrender tightly packed plastic eco-bricks for park landscaping.", 45, "Bi-Weekly Saturdays", "Sector 2 Multi-Purpose Hall", True),
    ("Household E-Waste & Lamp Surrender", "Safe drop-off for spent fluorescent bulbs, batteries, and small electronics.", 50, "First Saturday Monthly", "MRF Hazardous Waste Chamber", True),
    ("Storm Drainage Grate Clearing Patrol", "Volunteer clearing of clogged street grates ahead of heavy rainfall.", 55, "Scheduled Wet-Season Days", "General Luna & Market Drainages", True),
    ("Zero-Waste Market Vendor Pledge", "Plastic reduction and organic scrap sorting support for stallholders.", 30, "Weekly Market Audit", "Sabang Public Market Zone", True),
    ("School Perimeter Clean-Up & Sorting", "Weekend youth and parent volunteer clean-up around school pathways.", 40, "Third Saturday Monthly", "Sabang Elementary Perimeter", True),
    ("Q2 Monsoon Canal Desiltation Sweep", "Completed seasonal waterway clearing drive before monsoon onset.", 55, "June 2026", "Sector 1 Drainage Canal", False),
    ("Mid-Year MRF Plastic Recovery Push", "Completed high-volume PET and HDPE recovery campaign.", 40, "July 2026", "Barangay MRF Yard", False),
    ("Clean Alleyway Barangay Challenge", "Completed inter-purok alleyway cleanliness and bin upkeep drive.", 45, "August 2026", "General Luna Side Alleys", False),
    ("Back-to-School Eco-Sorting Workshop", "Completed household recycling orientation for families.", 30, "August 2026", "Barangay Sabang Covered Court", False),
    ("September Creek Cleanup & Hauling", "Completed community riverbanks restoration and debris sorting.", 50, "September 2026", "Sabang Creek West Bank", False),
    ("October Bulky Waste & Scrap Drive", "Completed bulky household item collection and metal recovery.", 45, "October 2026", "Sector 3 Central Lot", False),
    ("Undas Cemetery Perimeter Clean-Up", "Completed pre- and post-holiday zero-litter volunteer brigade.", 50, "November 2026", "Public Access Road & Plaza", False),
    ("Barangay Compost Harvest Distribution", "Completed organic fertilizer bagging from community composters.", 35, "November 2026", "Sabang Demonstration Garden", False),
]

_REWARD_CATALOG = DEFAULT_REWARDS + [
    {
        "name": "Reusable Eco-Tote Bag",
        "description": "In-app academic demonstration only. Recorded for academic demonstration and does not issue physical goods.",
        "points_required": 150,
        "category": "GOODS",
        "stock_quantity": 80,
        "image_url": "/images/rewards/eco_tote.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
    {
        "name": "Household Compost Starter Kit",
        "description": "In-app academic demonstration only. Recorded for academic demonstration and does not issue physical goods.",
        "points_required": 300,
        "category": "GOODS",
        "stock_quantity": 45,
        "image_url": "/images/rewards/compost_kit.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
]


def _as_utc(dt: datetime) -> datetime:
    """Normalizes naive DB datetimes (e.g., SQLite) to UTC-aware datetimes."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _pick_weighted(rng: random.Random, weighted_items: Sequence[Tuple[Any, float]]) -> Any:
    r = rng.random() * sum(w for _, w in weighted_items)
    acc = 0.0
    for item, weight in weighted_items:
        acc += weight
        if r <= acc:
            return item
    return weighted_items[-1][0]


def _ensure_areas(db: Session) -> Dict[str, Area]:
    existing = {a.code: a for a in db.scalars(select(Area)).all()}
    for ad in AREA_DEFINITIONS:
        if ad["code"] not in existing:
            area = Area(
                code=ad["code"],
                name=ad["name"],
                description=ad["description"],
                is_active=True,
                is_demo_data=True,
            )
            db.add(area)
            db.flush()
            existing[ad["code"]] = area
    db.commit()
    return existing


def _ensure_synthetic_users(
    db: Session,
    area_by_code: Dict[str, Area],
    rng: random.Random,
    now: datetime,
    num_days: int,
) -> Tuple[List[User], List[User], List[User]]:
    """Ensures exactly 150 synthetic residents, 5 staff, and 2 admins exist."""
    dev_password = os.getenv("DEV_SEED_PASSWORD", "SabtrackDevPass2026!")
    pw_hash = hash_password(dev_password)

    existing_by_email = {u.email.lower(): u for u in db.scalars(select(User)).all()}
    area_weights = [
        (area_by_code[ad["code"]].id, ad.get("weight", 0.01))
        for ad in AREA_DEFINITIONS
    ]

    def _upsert_user(email: str, full_name: str, role: UserRole, area_id: Optional[int], days_old: int) -> User:
        key = email.lower()
        user = existing_by_email.get(key)
        if user is None:
            created = now - timedelta(days=days_old, hours=rng.randint(1, 12))
            user = User(
                email=key,
                hashed_password=pw_hash,
                full_name=full_name,
                role=role,
                area_id=area_id,
                is_active=True,
                created_at=created,
                updated_at=created,
            )
            db.add(user)
            db.flush()
            existing_by_email[key] = user
        elif user.area_id is None and area_id is not None:
            user.area_id = area_id
        return user

    residents: List[User] = []
    residents.append(
        _upsert_user(
            CORE_DEMO_EMAILS["resident"],
            "Demo Resident (Fictional)",
            UserRole.RESIDENT,
            area_by_code["GEN_LUNA_ST"].id,
            num_days + 5,
        )
    )
    for idx in range(1, 150):
        fn = FIRST_NAMES[(idx * 7) % len(FIRST_NAMES)]
        ln = LAST_NAMES[(idx * 11) % len(LAST_NAMES)]
        area_id = None if idx % 20 == 0 else _pick_weighted(rng, area_weights)
        days_old = rng.randint(10, num_days + 15)
        residents.append(
            _upsert_user(
                f"resident.{idx:03d}@{SYNTHETIC_EMAIL_DOMAIN}",
                f"{fn} {ln} (Demo #{idx:03d})",
                UserRole.RESIDENT,
                area_id,
                days_old,
            )
        )

    staff_list: List[User] = [
        _upsert_user(
            CORE_DEMO_EMAILS["staff"],
            "Demo Staff Reviewer (Fictional)",
            UserRole.BARANGAY_STAFF,
            None,
            num_days + 10,
        )
    ]
    for idx in range(1, 5):
        fn = FIRST_NAMES[(idx * 5 + 3) % len(FIRST_NAMES)]
        ln = LAST_NAMES[(idx * 3 + 7) % len(LAST_NAMES)]
        staff_list.append(
            _upsert_user(
                f"staff.{idx:02d}@{SYNTHETIC_EMAIL_DOMAIN}",
                f"{fn} {ln} (Demo Staff {idx:02d})",
                UserRole.BARANGAY_STAFF,
                None,
                num_days + 10,
            )
        )

    admin_list: List[User] = [
        _upsert_user(
            CORE_DEMO_EMAILS["admin"],
            "Demo Barangay Admin (Fictional)",
            UserRole.BARANGAY_ADMIN,
            None,
            num_days + 15,
        ),
        _upsert_user(
            f"admin.01@{SYNTHETIC_EMAIL_DOMAIN}",
            "Elena Morales (Demo Admin 01)",
            UserRole.BARANGAY_ADMIN,
            None,
            num_days + 15,
        ),
    ]

    db.commit()
    return residents, staff_list, admin_list


def _seed_schedules_and_advisories(
    db: Session,
    area_by_code: Dict[str, Area],
    admin_list: List[User],
    rng: random.Random,
    now: datetime,
    num_days: int,
) -> Tuple[int, List[ScheduleAdvisory]]:
    """Seeds 25 area-based collection schedules and 24 collection advisories."""
    schedule_specs = [
        # General Luna St. (7 slots)
        ("GEN_LUNA_ST", DayOfWeek.MONDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.TUESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.WEDNESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.THURSDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.FRIDAY, WasteType.BIODEGRADABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.SATURDAY, WasteType.RECYCLABLE, "06:00 AM", "09:00 AM"),
        ("GEN_LUNA_ST", DayOfWeek.SUNDAY, WasteType.BIODEGRADABLE, "06:00 AM", "08:30 AM"),
        # Sector 1 (4 slots)
        ("SECTOR_MON_THU", DayOfWeek.MONDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_MON_THU", DayOfWeek.MONDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_MON_THU", DayOfWeek.THURSDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_MON_THU", DayOfWeek.THURSDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        # Sector 2 (4 slots)
        ("SECTOR_TUE_FRI", DayOfWeek.TUESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_TUE_FRI", DayOfWeek.TUESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_TUE_FRI", DayOfWeek.FRIDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_TUE_FRI", DayOfWeek.FRIDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        # Sector 3 (4 slots)
        ("SECTOR_WED_SAT", DayOfWeek.WEDNESDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_WED_SAT", DayOfWeek.WEDNESDAY, WasteType.NON_BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_WED_SAT", DayOfWeek.SATURDAY, WasteType.BIODEGRADABLE, "06:00 AM", "10:00 AM"),
        ("SECTOR_WED_SAT", DayOfWeek.SATURDAY, WasteType.RECYCLABLE, "06:00 AM", "10:00 AM"),
        # Demo Zones (6 slots covering special/recyclable streams)
        ("DEMO_ZONE_CENTRAL", DayOfWeek.MONDAY, WasteType.BIODEGRADABLE, "07:00 AM", "10:00 AM"),
        ("DEMO_ZONE_CENTRAL", DayOfWeek.THURSDAY, WasteType.RECYCLABLE, "07:00 AM", "10:00 AM"),
        ("DEMO_ZONE_CENTRAL", DayOfWeek.SATURDAY, WasteType.SPECIAL_HAZARDOUS, "08:00 AM", "11:00 AM"),
        ("DEMO_ZONE_NORTH", DayOfWeek.TUESDAY, WasteType.BIODEGRADABLE, "07:30 AM", "10:30 AM"),
        ("DEMO_ZONE_NORTH", DayOfWeek.FRIDAY, WasteType.NON_BIODEGRADABLE, "07:30 AM", "10:30 AM"),
        ("DEMO_ZONE_SOUTH", DayOfWeek.WEDNESDAY, WasteType.BIODEGRADABLE, "07:30 AM", "10:30 AM"),
    ]
    existing_slots = {
        (s.area_id, s.day_of_week, s.waste_type)
        for s in db.scalars(select(Schedule).where(Schedule.is_active == True)).all()
    }
    schedules_created = 0
    for code, dow, wtype, st, et in schedule_specs:
        area = area_by_code[code]
        if (area.id, dow, wtype) in existing_slots:
            continue
        existing_slots.add((area.id, dow, wtype))
        db.add(
            Schedule(
                area_id=area.id,
                day_of_week=dow,
                waste_type=wtype,
                start_time=st,
                end_time=et,
                notes=f"[Demo Schedule] {area.name} — {wtype.value.replace('_', ' ').title()} curbside window.",
                is_active=True,
                is_demo_data=True,
            )
        )
        schedules_created += 1

    adv_types = list(AdvisoryType)
    area_pool = [None, area_by_code["GEN_LUNA_ST"].id, area_by_code["SECTOR_MON_THU"].id, area_by_code["SECTOR_TUE_FRI"].id, area_by_code["SECTOR_WED_SAT"].id, area_by_code["DEMO_ZONE_CENTRAL"].id]
    advisories: List[ScheduleAdvisory] = []
    for i, raw_title in enumerate(_ADVISORY_TITLES):
        days_ago = max(1, int(round((len(_ADVISORY_TITLES) - i) * (num_days / len(_ADVISORY_TITLES)))))
        c_at = now - timedelta(days=days_ago, hours=rng.randint(1, 8))
        eff_date = (now - timedelta(days=max(0, days_ago - 1))).date().isoformat()
        is_active = days_ago <= 45  # Recent 6+ weeks active, older historical archived
        adv = ScheduleAdvisory(
            area_id=area_pool[i % len(area_pool)],
            title=f"[Demo Advisory] {raw_title}",
            message=f"Synthetic demonstration operational bulletin regarding {raw_title.lower()}. Please place segregated sacks neatly curbside.",
            advisory_type=adv_types[i % len(adv_types)],
            effective_date=eff_date,
            created_by_id=admin_list[i % len(admin_list)].id,
            is_active=is_active,
            is_demo_data=True,
            created_at=c_at,
        )
        db.add(adv)
        advisories.append(adv)

    db.flush()
    return schedules_created, advisories


def _seed_announcements(
    db: Session,
    staff_list: List[User],
    admin_list: List[User],
    rng: random.Random,
    now: datetime,
    num_days: int,
) -> List[Announcement]:
    """Seeds 30 chronological announcements across all 5 categories."""
    cats = list(AnnouncementCategory)
    authors = admin_list + staff_list[:2]
    announcements: List[Announcement] = []
    for i, raw_title in enumerate(_ANNOUNCEMENT_TITLES):
        days_ago = max(1, int(round((len(_ANNOUNCEMENT_TITLES) - i) * (num_days / len(_ANNOUNCEMENT_TITLES)))))
        c_at = now - timedelta(days=days_ago, hours=rng.randint(1, 9))
        cat = cats[i % len(cats)]
        is_pinned = i >= len(_ANNOUNCEMENT_TITLES) - 3
        is_active = days_ago <= 120 or is_pinned
        ann = Announcement(
            title=f"[Demo Bulletin] {raw_title}",
            content=(
                f"Barangay Sabang synthetic demonstration announcement #{i + 1}: {raw_title}. "
                f"Residents are encouraged to follow RA 9003 waste segregation guidelines and check updated schedules."
            ),
            category=cat,
            is_pinned=is_pinned,
            is_active=is_active,
            is_demo_data=True,
            author_id=authors[i % len(authors)].id,
            created_at=c_at,
            updated_at=c_at,
        )
        db.add(ann)
        announcements.append(ann)
    db.flush()
    return announcements


def _build_area_assignments(
    date_slots: List[int],
    area_by_code: Dict[str, Area],
    rng: random.Random,
    num_days: int,
) -> List[str]:
    """Assigns areas to report slots with realistic per-area volume & diverging trends."""
    total = len(date_slots)
    assigned: List[Optional[str]] = [None] * total

    # Low-volume demo zones keep exact small counts to exercise area sufficiency guards
    fixed_defs = [ad for ad in AREA_DEFINITIONS if "fixed_count" in ad]
    available_indices = list(range(total))
    for ad in fixed_defs:
        cnt = min(ad["fixed_count"], len(available_indices))
        step_pool = [idx for idx in available_indices if 5 <= date_slots[idx] <= max(10, num_days - 5)] or available_indices
        chosen = rng.sample(step_pool, k=cnt)
        for idx in chosen:
            assigned[idx] = ad["code"]
            available_indices.remove(idx)

    # Weighted remaining slots
    rem_count = len(available_indices)
    weighted_defs = [ad for ad in AREA_DEFINITIONS if "weight" in ad]
    w_sum = sum(ad["weight"] for ad in weighted_defs)
    area_pool: List[str] = []
    for ad in weighted_defs:
        area_pool.extend([ad["code"]] * int(round(rem_count * ad["weight"] / w_sum)))
    while len(area_pool) < rem_count:
        area_pool.append("GEN_LUNA_ST")
    while len(area_pool) > rem_count:
        area_pool.pop()

    # Sort available_indices chronologically (oldest days_ago -> newest days_ago)
    available_indices.sort(key=lambda idx: -date_slots[idx])

    # GEN_LUNA_ST leans upward recently; SECTOR_MON_THU improves (downward); others relatively balanced
    def _trend_key(code: str) -> float:
        if code == "GEN_LUNA_ST":
            return rng.betavariate(2.6, 1.4)
        if code == "SECTOR_MON_THU":
            return rng.betavariate(1.4, 2.6)
        return rng.random()

    area_pool.sort(key=_trend_key)
    for slot_idx, code in zip(available_indices, area_pool):
        assigned[slot_idx] = code

    assert all(a is not None for a in assigned)
    return [a for a in assigned if a is not None]


def _seed_reports(
    db: Session,
    daily_counts: Dict[int, int],
    area_by_code: Dict[str, Area],
    residents: List[User],
    staff_list: List[User],
    rng: random.Random,
    now: datetime,
    ref_date: date,
    num_days: int,
    demo_evidence: Dict[ReportCategory, Tuple[str, bytes]],
) -> Tuple[List[Report], int]:
    """Seeds historical waste reports and chronologically valid ReportStatusHistory trails."""
    evidence_urls = {
        category: register_demo_image(db, filename, contents)
        for category, (filename, contents) in demo_evidence.items()
    }
    date_slots: List[int] = []
    for days_ago, cnt in sorted(daily_counts.items(), key=lambda kv: -kv[0]):
        date_slots.extend([days_ago] * cnt)

    assigned_areas = _build_area_assignments(date_slots, area_by_code, rng, num_days)
    area_coords = {ad["code"]: ad["coords"] for ad in AREA_DEFINITIONS}

    # Index residents by preferred area for realistic locality
    residents_by_area: Dict[Optional[int], List[User]] = {}
    for res in residents:
        residents_by_area.setdefault(res.area_id, []).append(res)
    showcase_resident = residents[0]

    reports: List[Report] = []
    history_count = 0

    for idx, days_ago in enumerate(date_slots):
        area_code = assigned_areas[idx]
        area = area_by_code[area_code]
        target_date = ref_date - timedelta(days=days_ago)

        # Keep timestamps strictly in Philippine daytime/evening (00:00..13:59 UTC) and strictly < now
        hour = rng.randint(0, 13)
        minute = rng.randint(0, 59)
        second = rng.randint(0, 59)
        created_at = datetime(target_date.year, target_date.month, target_date.day, hour, minute, second, tzinfo=timezone.utc)
        if created_at >= now:
            created_at = now - timedelta(hours=rng.randint(2, 20))

        # Slight category shift by area while preserving global dominance of UNCOLLECTED_GARBAGE
        if area_code == "GEN_LUNA_ST":
            cat_weights = [
                (ReportCategory.UNCOLLECTED_GARBAGE, 0.44),
                (ReportCategory.OVERFLOWING_BIN, 0.25),
                (ReportCategory.ILLEGAL_DUMPING, 0.13),
                (ReportCategory.IMPROPER_SEGREGATION, 0.10),
                (ReportCategory.HAZARDOUS_WASTE, 0.04),
                (ReportCategory.OTHER, 0.04),
            ]
        elif area_code == "SECTOR_WED_SAT":
            cat_weights = [
                (ReportCategory.UNCOLLECTED_GARBAGE, 0.36),
                (ReportCategory.OVERFLOWING_BIN, 0.18),
                (ReportCategory.ILLEGAL_DUMPING, 0.24),
                (ReportCategory.IMPROPER_SEGREGATION, 0.12),
                (ReportCategory.HAZARDOUS_WASTE, 0.06),
                (ReportCategory.OTHER, 0.04),
            ]
        else:
            cat_weights = CATEGORY_WEIGHTS
        category = _pick_weighted(rng, cat_weights)

        # Status progression probabilities depend on report age to yield realistic unresolved backlog across all 4 aging buckets
        if days_ago > 21:
            st_weights = [
                (ReportStatus.RESOLVED, 0.81),
                (ReportStatus.REJECTED, 0.04),
                (ReportStatus.IN_PROGRESS, 0.06),
                (ReportStatus.UNDER_REVIEW, 0.05),
                (ReportStatus.SUBMITTED, 0.04),
            ]
        elif days_ago > 7:
            st_weights = [
                (ReportStatus.RESOLVED, 0.68),
                (ReportStatus.REJECTED, 0.04),
                (ReportStatus.IN_PROGRESS, 0.12),
                (ReportStatus.UNDER_REVIEW, 0.09),
                (ReportStatus.SUBMITTED, 0.07),
            ]
        else:
            st_weights = [
                (ReportStatus.RESOLVED, 0.32),
                (ReportStatus.REJECTED, 0.03),
                (ReportStatus.IN_PROGRESS, 0.22),
                (ReportStatus.UNDER_REVIEW, 0.21),
                (ReportStatus.SUBMITTED, 0.22),
            ]
        target_status = _pick_weighted(rng, st_weights)

        # Ensure primary demo resident owns a representative mix of reports (~18 reports)
        if idx % 65 == 0 and area_code == "GEN_LUNA_ST":
            owner = showcase_resident
        else:
            local_pool = residents_by_area.get(area.id) or residents
            owner = rng.choice(local_pool if rng.random() < 0.78 else residents)

        base_lat, base_lng = area_coords[area_code]
        has_geo = rng.random() < 0.90
        latitude = round(base_lat + rng.uniform(-0.0025, 0.0025), 6) if has_geo else None
        longitude = round(base_lng + rng.uniform(-0.0025, 0.0025), 6) if has_geo else None

        title_tpl, desc_tpl, loc_tpl = rng.choice(REPORT_TEMPLATES[category])
        report = Report(
            resident_id=owner.id,
            category=category,
            title=f"{title_tpl} ({area.name})"[:200],
            description=f"{desc_tpl} Observed in {area.name} during routine community monitoring.",
            location_text=f"{loc_tpl}, {area.name}, Barangay Sabang, Lipa City"[:255],
            area_id=area.id,
            latitude=latitude,
            longitude=longitude,
            photo_url=evidence_urls[category],
            status=target_status,
            is_demo_data=True,
            civic_task_eligible=category in (ReportCategory.IMPROPER_SEGREGATION, ReportCategory.UNCOLLECTED_GARBAGE, ReportCategory.ILLEGAL_DUMPING),
            created_at=created_at,
            updated_at=created_at,
        )
        db.add(report)
        db.flush()

        # Entry 1: SUBMITTED
        db.add(
            ReportStatusHistory(
                report_id=report.id,
                previous_status=None,
                new_status=ReportStatus.SUBMITTED.value,
                changed_by_user_id=owner.id,
                remarks="Resident submitted waste report with location details.",
                created_at=created_at,
            )
        )
        history_count += 1
        cur_time = created_at
        reviewer = rng.choice(staff_list)

        if target_status in (ReportStatus.UNDER_REVIEW, ReportStatus.IN_PROGRESS, ReportStatus.RESOLVED, ReportStatus.REJECTED):
            cap_review = now - timedelta(minutes=6)
            review_dt = min(cap_review, cur_time + timedelta(hours=rng.uniform(1.0, 10.0)))
            if review_dt <= cur_time:
                review_dt = cur_time + timedelta(seconds=60)
            db.add(
                ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.SUBMITTED.value,
                    new_status=ReportStatus.UNDER_REVIEW.value,
                    changed_by_user_id=reviewer.id,
                    remarks="Barangay staff acknowledged submission and scheduled field check.",
                    created_at=review_dt,
                )
            )
            history_count += 1
            cur_time = review_dt

        if target_status in (ReportStatus.IN_PROGRESS, ReportStatus.RESOLVED):
            cap_prog = now - timedelta(minutes=4)
            prog_dt = min(cap_prog, cur_time + timedelta(hours=rng.uniform(2.5, 20.0)))
            if prog_dt <= cur_time:
                prog_dt = cur_time + timedelta(seconds=60)
            db.add(
                ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.UNDER_REVIEW.value,
                    new_status=ReportStatus.IN_PROGRESS.value,
                    changed_by_user_id=reviewer.id,
                    remarks="Sanitation crew dispatched for site cleanup and verification.",
                    created_at=prog_dt,
                )
            )
            history_count += 1
            cur_time = prog_dt

        if target_status == ReportStatus.RESOLVED:
            # Lognormal-like turnaround (fast 4h up to 5-6 days)
            cap_res = now - timedelta(minutes=2)
            resolve_hours = min(132.0, max(4.0, rng.lognormvariate(3.15, 0.65)))
            res_dt = min(cap_res, cur_time + timedelta(hours=resolve_hours))
            if res_dt <= cur_time:
                res_dt = cur_time + timedelta(seconds=60)
            db.add(
                ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.IN_PROGRESS.value,
                    new_status=ReportStatus.RESOLVED.value,
                    changed_by_user_id=reviewer.id,
                    remarks="Area cleared and verified resolved by field personnel.",
                    created_at=res_dt,
                )
            )
            history_count += 1
            cur_time = res_dt
        elif target_status == ReportStatus.REJECTED:
            cap_rej = now - timedelta(minutes=2)
            rej_dt = min(cap_rej, cur_time + timedelta(hours=rng.uniform(1.0, 8.0)))
            if rej_dt <= cur_time:
                rej_dt = cur_time + timedelta(seconds=60)
            reasons = [
                "Duplicate submission of an active complaint in the same block.",
                "Location falls outside Barangay Sabang administrative boundary.",
                "Uploaded photo insufficient to verify reported waste concern.",
            ]
            db.add(
                ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.UNDER_REVIEW.value,
                    new_status=ReportStatus.REJECTED.value,
                    changed_by_user_id=reviewer.id,
                    remarks=rng.choice(reasons),
                    created_at=rej_dt,
                )
            )
            history_count += 1
            cur_time = rej_dt

        report.updated_at = cur_time
        reports.append(report)

    db.commit()
    return reports, history_count


def _seed_gamification_and_rewards(
    db: Session,
    residents: List[User],
    staff_list: List[User],
    reports: List[Report],
    rng: random.Random,
    now: datetime,
    ref_date: date,
    num_days: int,
) -> Dict[str, Any]:
    """Seeds 18 initiatives, 400 participation claims, consistent ledger entries, rewards, and redemptions."""
    # 1. Seed 18 environmental initiatives
    initiatives: List[Initiative] = []
    for idx, (title, desc, pts, ev_date, loc, active) in enumerate(_INITIATIVE_CATALOG):
        c_at = now - timedelta(days=max(2, num_days - idx * 8))
        init = Initiative(
            title=title,
            description=desc,
            points_reward=pts,
            event_date=ev_date,
            location=loc,
            is_active=active,
            is_demo_data=True,
            created_at=c_at,
        )
        db.add(init)
        initiatives.append(init)
    db.flush()

    # 2. Seed rewards catalog (preserve existing or insert missing catalog items)
    existing_rewards = {r.name: r for r in db.scalars(select(RewardItem)).all()}
    rewards: List[RewardItem] = []
    for rw_spec in _REWARD_CATALOG:
        rw = existing_rewards.get(rw_spec["name"])
        if rw is None:
            rw = RewardItem(**rw_spec)
            db.add(rw)
            db.flush()
        else:
            rw.is_active = True
            rw.stock_quantity = max(rw.stock_quantity, rw_spec["stock_quantity"])
        rewards.append(rw)

    # Track per-resident ledger balance chronologically so redemptions never overdraw
    resident_events: Dict[int, List[Tuple[datetime, int, TransactionType, Optional[int], str, Optional[str], Optional[str]]]] = {
        r.id: [] for r in residents
    }

    # 3. Award CIVIC_BONUS for eligible resolved reports (matches award_verified_report rules)
    first_report_awarded: set[int] = set()
    evidence_awarded: set[int] = set()
    for rep in sorted(reports, key=lambda r: _as_utc(r.updated_at)):
        if not rep.civic_task_eligible or rep.status != ReportStatus.RESOLVED:
            continue
        rid = rep.resident_id
        rep_ts = _as_utc(rep.updated_at)
        if rid not in first_report_awarded:
            first_report_awarded.add(rid)
            resident_events[rid].append((
                rep_ts, 50, TransactionType.CIVIC_BONUS, None,
                "Verified first community report", "first_report", str(rep.id),
            ))
        has_geo = rep.latitude is not None and rep.longitude is not None and bool(rep.photo_url)
        if has_geo and rid not in evidence_awarded:
            evidence_awarded.add(rid)
            resident_events[rid].append((
                rep_ts, 100, TransactionType.CIVIC_BONUS, None,
                "Verified report with geotagged photo evidence", "reporting_violations_with_evidence", str(rep.id),
            ))

    # 4. Seed 400 participation claims with gradual participation growth over 180 days
    target_claims = 400
    claim_days: List[int] = []
    for _ in range(target_claims):
        # Beta(1.8, 1.1) biases slightly toward more recent dates (gradual adoption growth)
        frac = rng.betavariate(1.8, 1.1)
        days_ago = max(1, min(num_days, int(round((1.0 - frac) * (num_days - 1))) + 1))
        claim_days.append(days_ago)
    claim_days.sort(reverse=True)  # chronological oldest -> newest

    activity_pool = [
        (ClaimActivityType.SEGREGATION, 0.36),
        (ClaimActivityType.COMMUNITY_CLEANUP, 0.22),
        (ClaimActivityType.RECYCLING_DRIVE, 0.16),
        (ClaimActivityType.COMPOSTING_WORKSHOP, 0.10),
        (ClaimActivityType.ECO_BRICK_DROPOFF, 0.06),
        (ClaimActivityType.TREE_PLANTING, 0.05),
        (ClaimActivityType.EWASTE_COLLECTION, 0.03),
        (ClaimActivityType.OTHER, 0.02),
    ]
    seg_counts: Dict[int, int] = {r.id: 0 for r in residents}
    waste_warrior_awarded: set[int] = set()
    claims_created: List[ParticipationClaim] = []
    participation_photos = register_demo_claim_photos(db)
    # Focus higher participation among first 65 residents + showcase resident[0] so some qualify for higher-tier rewards
    active_participants = residents[:65]

    for idx, days_ago in enumerate(claim_days):
        c_date = ref_date - timedelta(days=days_ago)
        created_at = datetime(c_date.year, c_date.month, c_date.day, rng.randint(1, 12), rng.randint(0, 59), 0, tzinfo=timezone.utc)
        if created_at >= now:
            created_at = now - timedelta(hours=3)

        # Ensure showcase resident gets ~10 varied claims and top 4 residents reach 10+ segregation claims
        if idx < 10:
            res = residents[0]
        elif idx < 54:
            res = residents[1 + (idx % 4)]
            act_type = ClaimActivityType.SEGREGATION
        else:
            res = rng.choice(active_participants if rng.random() < 0.72 else residents)
            act_type = None

        if idx < 10 or idx >= 54:
            act_type = _pick_weighted(rng, activity_pool)

        init = rng.choice(initiatives)
        pts_req = 25 if act_type == ClaimActivityType.SEGREGATION else init.points_reward

        if days_ago <= 8 and rng.random() < 0.55:
            c_status = ClaimStatus.PENDING
        elif rng.random() < 0.11:
            c_status = ClaimStatus.REJECTED
        else:
            c_status = ClaimStatus.APPROVED

        reviewer = rng.choice(staff_list) if c_status != ClaimStatus.PENDING else None
        reviewed_at = min(now - timedelta(minutes=5), created_at + timedelta(hours=rng.uniform(2.0, 36.0))) if c_status != ClaimStatus.PENDING else None
        if reviewed_at is not None and reviewed_at < created_at:
            reviewed_at = created_at

        title_map = {
            ClaimActivityType.SEGREGATION: "Household Waste Segregation Compliance Check",
            ClaimActivityType.COMMUNITY_CLEANUP: f"{init.title} Volunteer",
            ClaimActivityType.RECYCLING_DRIVE: "Sorted PET & Cardboard MRF Drop-Off",
            ClaimActivityType.COMPOSTING_WORKSHOP: "Kitchen Scraps & Composting Submission",
            ClaimActivityType.ECO_BRICK_DROPOFF: "Compressed Plastic Eco-Brick Turnover",
            ClaimActivityType.TREE_PLANTING: "Sabang Eco-Park Sapling Planting",
            ClaimActivityType.EWASTE_COLLECTION: "Hazardous Bulb & Battery Surrender",
            ClaimActivityType.OTHER: "Purok Cleanliness Patrol Support",
        }
        notes = None
        if c_status == ClaimStatus.APPROVED:
            notes = "Verified by Barangay Environmental Staff against submission proof."
        elif c_status == ClaimStatus.REJECTED:
            notes = rng.choice([
                "Submitted evidence photo could not verify segregation compliance.",
                "Duplicate claim for the same activity date.",
                "Incomplete activity details provided.",
            ])

        claim = ParticipationClaim(
            resident_id=res.id,
            initiative_id=init.id,
            activity_title=title_map[act_type][:150],
            description=f"Synthetic civic participation record ({act_type.value.lower().replace('_', ' ')}) at {init.location}.",
            evidence_url=participation_photos[act_type],
            activity_type=act_type,
            points_requested=pts_req,
            status=c_status,
            reviewed_by_id=reviewer.id if reviewer else None,
            review_notes=notes,
            reviewed_at=reviewed_at,
            is_demo_data=True,
            created_at=created_at,
        )
        db.add(claim)
        db.flush()
        claims_created.append(claim)

        if c_status == ClaimStatus.APPROVED and reviewed_at is not None:
            is_seg = act_type == ClaimActivityType.SEGREGATION
            resident_events[res.id].append((
                reviewed_at,
                25 if is_seg else pts_req,
                TransactionType.CLAIM_AWARD,
                claim.id,
                f"Verified participation: {claim.activity_title}",
                "proper_segregation" if is_seg else None,
                str(claim.id) if is_seg else None,
            ))
            if is_seg:
                seg_counts[res.id] += 1
                if seg_counts[res.id] >= 10 and res.id not in waste_warrior_awarded:
                    waste_warrior_awarded.add(res.id)
                    resident_events[res.id].append((
                        reviewed_at + timedelta(seconds=1),
                        100,
                        TransactionType.CIVIC_BONUS,
                        None,
                        "Waste Warrior milestone: 10 verified segregation claims",
                        "waste_warrior",
                        str(res.id),
                    ))

    # 5. Seed Awareness Hub article read awards for ~35 residents (respecting <=3/day PHT rule)
    article_awards_count = 0
    for r_idx, res in enumerate(residents[:35]):
        num_articles = 3 if r_idx == 0 else rng.randint(1, 3)
        chosen_articles = rng.sample(list(ELIGIBLE_ARTICLE_IDS), k=num_articles)
        award_day = ref_date - timedelta(days=rng.randint(3, min(45, num_days)))
        for a_offset, art_id in enumerate(chosen_articles):
            a_dt = datetime(award_day.year, award_day.month, award_day.day, 2 + a_offset, 15, 0, tzinfo=timezone.utc)
            if a_dt >= now:
                a_dt = now - timedelta(days=1)
            ledger_entry = PointsLedger(
                resident_id=res.id,
                points=5,
                transaction_type=TransactionType.ARTICLE_READ_AWARD,
                description=f"Awareness Hub article read: {art_id}",
                task_key="awareness_article_reading",
                task_source_id=art_id,
                created_at=a_dt,
            )
            db.add(ledger_entry)
            db.flush()
            db.add(
                ArticleReadAward(
                    resident_id=res.id,
                    article_id=art_id,
                    ledger_entry_id=ledger_entry.id,
                    awarded_at=a_dt,
                )
            )
            resident_events[res.id].append((a_dt, 5, TransactionType.ARTICLE_READ_AWARD, None, "__ALREADY_PERSISTED__", None, None))
            article_awards_count += 1

    # Persist all earned ledger events first (except pre-persisted article awards)
    ledger_count = article_awards_count
    for rid, ev_list in resident_events.items():
        for ts, pts, ttype, cid, desc, tkey, tsrc in ev_list:
            if desc == "__ALREADY_PERSISTED__":
                continue
            db.add(
                PointsLedger(
                    resident_id=rid,
                    points=pts,
                    transaction_type=ttype,
                    claim_id=cid,
                    description=desc[:255],
                    task_key=tkey,
                    task_source_id=tsrc,
                    created_at=ts,
                )
            )
            ledger_count += 1

    # 6. Seed valid reward redemptions (strictly only when resident balance >= points_required)
    redemption_statuses = (
        [RedemptionStatus.FULFILLED] * 20
        + [RedemptionStatus.APPROVED] * 8
        + [RedemptionStatus.PENDING] * 7
        + [RedemptionStatus.CANCELLED] * 5
    )
    rng.shuffle(redemption_statuses)

    rewards_sorted = sorted(rewards, key=lambda rw: rw.points_required)
    candidate_residents = [
        (rid, sum(ev[1] for ev in evs))
        for rid, evs in resident_events.items()
        if sum(ev[1] for ev in evs) >= rewards_sorted[0].points_required
    ]
    candidate_residents.sort(key=lambda x: -x[1])

    redemptions_created: List[RedemptionRequest] = []
    used_codes: set[str] = set()
    balance_map = {rid: bal for rid, bal in candidate_residents}
    latest_earn_map = {
        rid: max((ev[0] for ev in resident_events[rid]), default=now - timedelta(days=30))
        for rid, _ in candidate_residents
    }

    for idx, target_status in enumerate(redemption_statuses):
        eligible_rids = [rid for rid, bal in balance_map.items() if bal >= rewards_sorted[0].points_required]
        if not eligible_rids:
            break
        rid = eligible_rids[idx % len(eligible_rids)]
        avail_bal = balance_map[rid]
        affordable = [rw for rw in rewards_sorted if rw.points_required <= avail_bal and rw.stock_quantity > 5]
        if not affordable:
            continue
        rw = rng.choice(affordable)

        # Ensure redemption timestamp strictly follows resident's prior earnings and <= now
        base_ts = latest_earn_map[rid]
        red_ts = min(now - timedelta(hours=2), base_ts + timedelta(hours=rng.uniform(4.0, 72.0)))
        if red_ts < base_ts:
            red_ts = base_ts

        code = f"DEMO{idx + 1:04d}"
        while code in used_codes:
            code = f"DM{rng.randint(100000, 999999)}"
        used_codes.add(code)

        reviewer = rng.choice(staff_list) if target_status != RedemptionStatus.PENDING else None
        fulfilled_ts = (
            min(now - timedelta(minutes=10), red_ts + timedelta(hours=rng.uniform(4.0, 48.0)))
            if target_status == RedemptionStatus.FULFILLED
            else None
        )
        red = RedemptionRequest(
            resident_id=rid,
            reward_id=rw.id,
            points_spent=rw.points_required,
            claim_code=code,
            status=target_status,
            reviewed_by_id=reviewer.id if reviewer else None,
            review_notes=(
                "Academic demonstration voucher fulfilled." if target_status == RedemptionStatus.FULFILLED
                else ("Approved for demonstration pickup." if target_status == RedemptionStatus.APPROVED
                else ("Cancelled by resident request; points refunded." if target_status == RedemptionStatus.CANCELLED else None))
            ),
            fulfilled_at=fulfilled_ts,
            is_demo_data=True,
            created_at=red_ts,
        )
        db.add(red)
        db.flush()
        redemptions_created.append(red)

        # Debit ledger
        db.add(
            PointsLedger(
                resident_id=rid,
                points=-rw.points_required,
                transaction_type=TransactionType.REWARD_REDEMPTION,
                description=f"Redeemed: {rw.name} (Voucher: {code})",
                created_at=red_ts,
            )
        )
        ledger_count += 1
        balance_map[rid] -= rw.points_required

        if target_status == RedemptionStatus.CANCELLED:
            refund_ts = min(now - timedelta(minutes=5), red_ts + timedelta(hours=rng.uniform(1.0, 12.0)))
            db.add(
                PointsLedger(
                    resident_id=rid,
                    points=rw.points_required,
                    transaction_type=TransactionType.REWARD_REFUND,
                    description=f"Refunded cancelled redemption: {rw.name} (Voucher: {code})",
                    created_at=refund_ts,
                )
            )
            ledger_count += 1
            balance_map[rid] += rw.points_required
        else:
            rw.stock_quantity -= 1

    db.commit()
    return {
        "initiatives": len(initiatives),
        "claims": len(claims_created),
        "claims_approved": sum(1 for c in claims_created if c.status == ClaimStatus.APPROVED),
        "claims_pending": sum(1 for c in claims_created if c.status == ClaimStatus.PENDING),
        "claims_rejected": sum(1 for c in claims_created if c.status == ClaimStatus.REJECTED),
        "ledger_entries": ledger_count,
        "article_awards": article_awards_count,
        "rewards": len(rewards),
        "redemptions": len(redemptions_created),
    }


def _seed_targeted_notifications(
    db: Session,
    residents: List[User],
    staff_list: List[User],
    admin_list: List[User],
    reports: List[Report],
    announcements: List[Announcement],
    advisories: List[ScheduleAdvisory],
    now: datetime,
) -> int:
    """Seeds a realistic, bounded set of read/unread notifications for valid synthetic accounts only."""
    notifications_added = 0
    seen_pairs: set[Tuple[int, str]] = set()

    def _add_notif(
        recipient: User,
        module: str,
        sub_key: Optional[str],
        event_type: str,
        entity_type: str,
        entity_id: Any,
        title: str,
        message: str,
        is_read: bool,
        created_at: datetime,
    ) -> None:
        nonlocal notifications_added
        dedup_key = f"{DEMO_NOTIF_PREFIX}{entity_type}:{entity_id}:{event_type}"[:140]
        if (recipient.id, dedup_key) in seen_pairs:
            return
        seen_pairs.add((recipient.id, dedup_key))
        created_utc = _as_utc(created_at)
        read_at = min(now, created_utc + timedelta(hours=3)) if is_read else None
        db.add(
            UserNotification(
                recipient_id=recipient.id,
                module=module,
                sub_key=sub_key,
                event_type=event_type,
                entity_type=entity_type,
                entity_id=str(entity_id),
                dedup_key=dedup_key,
                title=title[:200],
                message=message,
                is_read=is_read,
                read_at=read_at,
                created_at=created_utc,
            )
        )
        notifications_added += 1

    # 1. Resident showcase + top 8 sample residents
    sample_residents = residents[:9]
    active_anns = [a for a in announcements if a.is_active][-4:]
    active_advs = [a for a in advisories if a.is_active][-3:]

    for res in sample_residents:
        own_reports = [r for r in reports if r.resident_id == res.id][-4:]
        for idx, rep in enumerate(own_reports):
            is_read = idx < len(own_reports) - 1
            _add_notif(
                res, "reports", rep.status.value, "REPORT_STATUS_CHANGED", "report", rep.id,
                f"Report #{rep.id} Status: {rep.status.value.replace('_', ' ').title()}",
                rep.location_text, is_read, rep.updated_at,
            )
        for idx, ann in enumerate(active_anns[:3]):
            _add_notif(
                res, "announcements", ann.category.value, "ANNOUNCEMENT_PUBLISHED", "announcement", ann.id,
                ann.title, ann.content[:200], idx < 2, ann.created_at,
            )
        for idx, adv in enumerate(active_advs[:2]):
            _add_notif(
                res, "schedules", None, "ADVISORY_BROADCAST", "advisory", adv.id,
                adv.title, adv.message[:200], idx == 0, adv.created_at,
            )

    # 2. Staff & Admin notifications (recent open reports + announcements + pending claims)
    pending_reports = [r for r in reports if r.status == ReportStatus.SUBMITTED][-8:]
    resolved_reports = [r for r in reports if r.status == ReportStatus.RESOLVED][-4:]
    for personnel in staff_list + admin_list:
        for idx, rep in enumerate(pending_reports[:4]):
            _add_notif(
                personnel, "reports", ReportStatus.SUBMITTED.value, "REPORT_CREATED", "report", rep.id,
                f"New Waste Report #{rep.id}: {rep.title}", rep.location_text, idx < 1, rep.created_at,
            )
        for rep in resolved_reports[:2]:
            _add_notif(
                personnel, "reports", ReportStatus.RESOLVED.value, "REPORT_STATUS_CHANGED", "report", rep.id,
                f"Report #{rep.id} Resolved", rep.location_text, True, rep.updated_at,
            )
        if active_anns:
            latest_ann = active_anns[-1]
            _add_notif(
                personnel, "announcements", None, "ANNOUNCEMENT_PUBLISHED", "announcement", latest_ann.id,
                latest_ann.title, latest_ann.content[:200], False, latest_ann.created_at,
            )

    db.commit()
    return notifications_added


def seed_synthetic_reports(
    trend: str = "realistic",
    force: bool = True,
    dry_run: bool = False,
    days: int = DEFAULT_TARGET_DAYS,
    reports_target: int = DEFAULT_TARGET_REPORTS,
    seed: Optional[int] = None,
    database_url: Optional[str] = None,
    reference_date: Optional[Union[date, datetime, str]] = None,
    db_session: Optional[Session] = None,
) -> Dict[str, Any]:
    """Idempotently generates the comprehensive SABTRACK synthetic demonstration dataset."""
    if settings.ENVIRONMENT.lower() == "production":
        raise RuntimeError("Refusing to seed synthetic demonstration data when ENVIRONMENT=production.")

    seed_val = DEFAULT_RANDOM_SEED if seed is None else int(seed)
    now, ref_date = resolve_reference_context(reference_date)

    owns_session = db_session is None
    if owns_session:
        engine, SessionFactory = _create_session_factory(database_url)
        db = SessionFactory()
    else:
        engine = None
        db = db_session

    rng = random.Random(seed_val)

    try:
        verify_schema_ready(db)
        db_target = str(db.get_bind().url).split("@")[-1]
        print(f"\n=================================================================")
        print(f"[SABTRACK SEEDER] Target DB: {db_target}")
        print(
            f"  Days={days}, ReportsTarget={reports_target}, Trend='{trend}', "
            f"Seed={seed_val}, ReferenceDate={ref_date.isoformat()}, DryRun={dry_run}"
        )
        print(f"=================================================================\n")

        existing_demo_reports = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True)) or 0
        real_reports_count = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False)) or 0

        if dry_run:
            preview_counts = cleanup_synthetic_data(db, remove_example_users=True, dry_run=True)
            print(f"[DRY RUN] Existing demo reports: {existing_demo_reports}, real reports: {real_reports_count}")
            print(f"[DRY RUN] Synthetic records eligible for idempotent replacement: {preview_counts}")
            return {"status": "dry_run", "demo_reports": existing_demo_reports, "real_reports": real_reports_count}

        if existing_demo_reports > 0 and not force:
            print("[SKIP] Existing demo reports present and --no-force specified.")
            return {"status": "skipped", "demo_reports": existing_demo_reports, "real_reports": real_reports_count}

        demo_evidence = load_demo_evidence()

        print("[1/6] Cleaning prior seeder-managed synthetic records (real records untouched)...")
        cleanup_synthetic_data(db, remove_example_users=False, dry_run=False)

        print("[2/6] Ensuring service areas and 157 synthetic accounts (150 residents, 5 staff, 2 admins)...")
        area_by_code = _ensure_areas(db)
        residents, staff_list, admin_list = _ensure_synthetic_users(db, area_by_code, random.Random(seed_val + 1), now, days)

        print("[3/6] Seeding 25 area-based collection schedules, 24 advisories, and 30 announcements...")
        rng_ops = random.Random(seed_val + 2)
        schedules_cnt, advisories = _seed_schedules_and_advisories(db, area_by_code, admin_list, rng_ops, now, days)
        announcements = _seed_announcements(db, staff_list, admin_list, rng_ops, now, days)

        print(f"[4/6] Synthesizing {reports_target} waste reports across {days} historical days...")
        daily_counts = compute_daily_counts(
            trend=trend,
            target_total=reports_target,
            num_days=days,
            seed=seed_val,
            reference_date=ref_date,
        )
        reports, status_histories_cnt = _seed_reports(
            db, daily_counts, area_by_code, residents, staff_list, random.Random(seed_val + 3), now, ref_date, days,
            demo_evidence,
        )

        print("[5/6] Seeding 18 initiatives, 400 claims, SAB-Points ledger, rewards, and redemptions...")
        gamif = _seed_gamification_and_rewards(db, residents, staff_list, reports, random.Random(seed_val + 4), now, ref_date, days)

        print("[6/6] Seeding targeted read/unread user notifications...")
        notifs_cnt = _seed_targeted_notifications(
            db, residents, staff_list, admin_list, reports, announcements, advisories, now
        )

        total_demo = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True)) or 0
        total_real = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False)) or 0
        ledger_sum = db.scalar(select(func.coalesce(func.sum(PointsLedger.points), 0))) or 0

        print("\n=================================================================")
        print("[SUCCESS] Comprehensive Synthetic Demonstration Seeding Complete!")
        print(f"  - Residents: {len(residents)} | Staff: {len(staff_list)} | Admins: {len(admin_list)}")
        print(f"  - Demo Reports: {total_demo} | Real Reports (Untouched): {total_real}")
        print(f"  - Status Histories: {status_histories_cnt}")
        print(f"  - Schedules: {schedules_cnt} | Advisories: {len(advisories)} | Announcements: {len(announcements)}")
        print(f"  - Initiatives: {gamif['initiatives']} | Claims: {gamif['claims']} | Rewards: {gamif['rewards']} | Redemptions: {gamif['redemptions']}")
        print(f"  - Ledger Entries: {gamif['ledger_entries']} (Net Total Points: {ledger_sum})")
        print(f"  - Notifications Seeded: {notifs_cnt}")
        print(f"  - Seed: {seed_val} | ReferenceDate: {ref_date.isoformat()}")
        print("=================================================================\n")

        return {
            "status": "success",
            "demo_reports": total_demo,
            "real_reports": total_real,
            "status_histories": status_histories_cnt,
            "residents": len(residents),
            "staff": len(staff_list),
            "admins": len(admin_list),
            "schedules": schedules_cnt,
            "advisories": len(advisories),
            "announcements": len(announcements),
            "notifications": notifs_cnt,
            "ledger_points": int(ledger_sum),
            "trend": trend,
            "seed": seed_val,
            "reference_date": ref_date.isoformat(),
            **gamif,
        }
    except Exception:
        db.rollback()
        raise
    finally:
        if owns_session:
            db.close()
            if engine is not None:
                engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed comprehensive synthetic demonstration data for SABTRACK.")
    parser.add_argument(
        "--trend",
        choices=["realistic", "upward", "downward", "stable", "irregular", "sparse"],
        default="realistic",
        help="Daily report trajectory regime (default: realistic)",
    )
    parser.add_argument("--days", type=int, default=DEFAULT_TARGET_DAYS, help="Historical day span (default: 180)")
    parser.add_argument("--reports", type=int, default=DEFAULT_TARGET_REPORTS, help="Target report count (default: 1200)")
    parser.add_argument("--seed", type=int, default=None, help=f"Fixed RNG seed (default: {DEFAULT_RANDOM_SEED} or SEED_RANDOM_SEED env)")
    parser.add_argument("--database-url", type=str, default=None, help="Target SQLAlchemy PostgreSQL URL")
    parser.add_argument("--reference-date", type=str, default=None, help="End reference YYYY-MM-DD (default: today UTC or SEED_REFERENCE_DATE env)")
    parser.add_argument("--dry-run", action="store_true", help="Inspect without writing to database")
    parser.add_argument("--no-force", action="store_true", help="Skip if demo reports already exist")
    parser.add_argument("--cleanup", action="store_true", help="Safely remove ONLY generated synthetic demonstration data")
    args = parser.parse_args()

    if args.cleanup:
        if settings.ENVIRONMENT.lower() == "production":
            raise RuntimeError("Refusing cleanup when ENVIRONMENT=production.")
        eng, Sess = _create_session_factory(args.database_url)
        session = Sess()
        try:
            verify_schema_ready(session)
            removed = cleanup_synthetic_data(session, remove_example_users=True, dry_run=args.dry_run)
            mode_label = "DRY RUN" if args.dry_run else "CLEANUP COMPLETE"
            print(f"[{mode_label}] Synthetic records targeted: {removed}")
        finally:
            session.close()
            eng.dispose()
    else:
        seed_synthetic_reports(
            trend=args.trend,
            force=not args.no_force,
            dry_run=args.dry_run,
            days=args.days,
            reports_target=args.reports,
            seed=args.seed,
            database_url=args.database_url,
            reference_date=args.reference_date,
        )
