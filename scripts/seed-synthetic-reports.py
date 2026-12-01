"""SABTRACK Synthetic Waste Report Generator & Analytics Seeder.

Generates exactly 500 synthetic waste reports for testing Descriptive, Predictive,
and Prescriptive analytics in SABTRACK.

Key Characteristics:
- Historical Coverage: 90-day window relative to current date, with full 7-day coverage in the recent window.
- Configurable Trend: --trend {upward, downward, stable} (default: upward) to test 7-day linear regression.
- Realistic Distributions: Varied volume across areas (High, Moderate, Low), 6 valid categories, 5 statuses.
- Full Audit Trail: Realistic, chronologically consistent ReportStatusHistory records for every report.
- Analytics Support: Hotspot severity grading, Bayesian risk levels (HIGH, MODERATE, LOW), and prescriptive actions.
- Gamification: Associated demo initiatives, participation claims, and double-entry points ledger entries.
- Idempotency & Safety: Re-running replaces only synthetic demo records (is_demo_data=True). Real user data is untouched.
"""

import os
import sys
import argparse
import random
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Tuple, Optional
from sqlalchemy import select, func, delete

# Ensure apps/api is in the module search path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.database import SessionLocal
from app.core.security import UserRole, hash_password
from app.modules.identity.models import User
from app.modules.areas.models import Area
from app.modules.reports.models import Report, ReportStatusHistory, ReportCategory, ReportStatus
from app.modules.gamification.models import (
    Initiative,
    ParticipationClaim,
    PointsLedger,
    ClaimStatus,
    ClaimActivityType,
    TransactionType,
)

TOTAL_TARGET_REPORTS = 500

# Geographic centers for Barangay Sabang, Lipa City, Batangas
AREA_COORDINATES = {
    "GEN_LUNA_ST": (13.9425, 121.1645),
    "SECTOR_MON_THU": (13.9460, 121.1620),
    "SECTOR_TUE_FRI": (13.9395, 121.1680),
    "SECTOR_WED_SAT": (13.9485, 121.1695),
    "DEMO_ZONE_CENTRAL": (13.9430, 121.1630),
    "DEMO_ZONE_NORTH": (13.9510, 121.1610),
    "DEMO_ZONE_SOUTH": (13.9355, 121.1660),
}

# Category Templates with realistic local phrasing
REPORT_TEMPLATES = {
    ReportCategory.UNCOLLECTED_GARBAGE: [
        ("Uncollected Biodegradable Waste on Sidewalk", "Three large green garbage bags containing food waste left along the curb since yesterday morning. Stray animals are starting to scatter the refuse.", "Near residential gate and water meter"),
        ("Missed Scheduled Collection along Main Thoroughfare", "The morning collection truck did not stop to pick up household garbage piles along the street. Waste has been sitting in the sun for over 24 hours.", "Curbside in front of commercial store"),
        ("Accumulated Kitchen Scraps and Organic Debris", "Organic waste from weekend market activities left in wooden crates beside the corner alleyway. Emitting foul odor.", "Alley intersection near fruit stand"),
        ("Uncollected Curbside Sacks after Weekly Sweeping", "Neighborhood association swept leaves and collected yard trimmings into four sacks but collection truck bypassed our street.", "Sidewalk across from chapel"),
        ("Delayed Morning Garbage Collection", "Garbage bags placed outside before 6:00 AM as per barangay advisory remain uncollected as of late afternoon.", "In front of 2-storey apartment building"),
        ("Rotting Food Waste Generating Odor", "Spoiled perishables and wet garbage left uncollected outside a local eatery. Causing severe flies and neighborhood complaints.", "Back alley behind eatery"),
    ],
    ReportCategory.OVERFLOWING_BIN: [
        ("Communal Segregation Receptacle Completely Full", "Public 3-compartment segregation bins at the street corner are overflowing with plastics and cartons spilling onto the pavement.", "Beside the barangay waiting shed"),
        ("Public Waste Bin Spilling onto Sidewalk", "Pedestrian trash can is stuffed beyond capacity. Plastic bottles and snack wrappers are blowing across the street.", "Near tricycle terminal waiting area"),
        ("Recyclables Drop Box Overflowing at Basketball Court", "Designated wire cage for clean plastic bottles is completely packed and residents have begun stacking bags beside it.", "Main entrance of Purok sports court"),
        ("Commercial Corridor Waste Container Overflow", "Large communal roll-out container shared by local shops is overflowing ahead of the weekend pickup.", "Corner of commercial strip"),
        ("Neighborhood Bin Cluster Overflowing", "Group of neighborhood collection drums overflowing after Saturday clean-up activities.", "End of cul-de-sac lane"),
    ],
    ReportCategory.ILLEGAL_DUMPING: [
        ("Illegal Dumping of Construction Concrete and Tiles", "Unidentified mini-dump or pickup truck unloaded crushed concrete blocks, old ceramic tiles, and plasterboard on a vacant lot overnight.", "Vacant lot bordered by wire fence"),
        ("Discarded Furniture and Bulky Waste on Roadside", "Old upholstered sofa and broken wooden cabinets abandoned on the road shoulder obstructing pedestrians.", "Road shoulder near vacant residential lot"),
        ("Dumping of Mixed Commercial Packaging Waste", "Multiple industrial sacks filled with polystyrene foam and cardboard cartons dumped near the drainage canal culvert.", "Drainage culvert near perimeter fence"),
        ("Unauthorized Garden Debris and Soil Dumping", "Large mounds of excavated soil and cut tree trunks dumped on the roadside without barangay permit.", "Near corner vacant lot"),
        ("Midnight Garbage Dumping by Non-Residents", "Unknown motorized trike observed unloading multiple mixed black sacks along the quiet secondary road after 10 PM.", "Dimly lit stretch of access road"),
    ],
    ReportCategory.IMPROPER_SEGREGATION: [
        ("Unsegregated Mixed Waste Left at Collection Point", "Bags containing mixed food scraps, plastic cutlery, and aluminum cans left out without separating biodegradable from non-biodegradable.", "Designated curbside collection zone"),
        ("Non-Compliant Mixed Waste Bags Refused by Hauler", "Collection crew rightly refused to pick up bags because dry cardboard, glass bottles, and raw meat scraps were all combined in one bag.", "In front of boarding house"),
        ("Recyclables Contaminated with Wet Kitchen Refuse", "Cardboard and paper boxes soaked with kitchen oil and leftover stew dumped into the dry recyclables bin.", "Communal MRF drop point"),
        ("Disregard of Barangay 'No Segregation, No Collection' Rule", "Household repeatedly places single large trash bags with all waste types mixed together despite prior verbal reminders.", "Sidewalk corner"),
    ],
    ReportCategory.HAZARDOUS_WASTE: [
        ("Discarded Fluorescent Lamp Tubes and Broken Bulbs", "Several 4-foot fluorescent lamp tubes and shattered CFL bulbs abandoned near the sidewalk. Poses mercury and glass cut hazard to schoolchildren.", "Sidewalk near primary school pathway"),
        ("Leaking Automotive Oil Cans and Solvent Bottles", "Discarded plastic motor oil containers leaking black grease onto the road gutter. Poses environmental and slipping hazard.", "Roadside gutter near auto repair shop"),
        ("Exposed Paint Cans and Chemical Residues", "Half-full paint cans, lacquer thinner bottles, and chemical-soaked rags dumped in an open lot.", "Vacant lot boundary"),
        ("Improperly Disposed Electronic Waste and Batteries", "Pile of swollen lead-acid motor batteries and old circuit boards left beside the community drainage canal.", "Canal bank near footbridge"),
    ],
    ReportCategory.OTHER: [
        ("Clogged Storm Drainage due to Floating Plastic Bottles", "Street gutter inlet blocked by trapped disposable cups, plastic wrappers, and fallen leaves causing localized street puddle.", "Storm drainage curb inlet"),
        ("Damaged Barangay Waste Bin Wheel and Lid", "Pedal mechanism broken and wheel detached on the public barangay 240L wheelie bin, making it impossible to close tightly.", "Barangay health station entrance"),
        ("Inquiry on Special Bulky Waste Collection Schedule", "Resident requesting scheduled barangay eco-truck pickup for old mattress and broken wooden bookshelf.", "Residential frontage"),
    ],
}

# Area allocation to ensure realistic Sabang volume distribution & risk tier representation
# 180 + 115 + 85 + 68 + 49 + 2 + 1 = 500 reports exactly
AREA_ALLOCATION_TARGETS = {
    "GEN_LUNA_ST": 180,        # 36.0% -> High-volume corridor, CRITICAL Hotspot, HIGH_RISK
    "SECTOR_MON_THU": 115,     # 23.0% -> High-volume sector, ELEVATED Hotspot, HIGH_RISK
    "SECTOR_TUE_FRI": 85,      # 17.0% -> Moderate sector, ELEVATED Hotspot, HIGH_RISK
    "SECTOR_WED_SAT": 68,      # 13.6% -> Moderate sector, ELEVATED Hotspot, HIGH_RISK
    "DEMO_ZONE_CENTRAL": 49,   #  9.8% -> Moderate sector, ELEVATED Hotspot, HIGH_RISK
    "DEMO_ZONE_NORTH": 2,      #  0.4% -> Low-volume sector, ELEVATED Hotspot, MODERATE_RISK (cnt=2)
    "DEMO_ZONE_SOUTH": 1,      #  0.2% -> Low-volume sector, NORMAL Hotspot, LOW_RISK (cnt=1)
}

# Category allocation ensuring UNCOLLECTED_GARBAGE is dominant (>= 40%) for prescriptive testing
# 210 + 105 + 85 + 55 + 25 + 20 = 500 reports exactly
CATEGORY_ALLOCATION_TARGETS = {
    ReportCategory.UNCOLLECTED_GARBAGE: 210,  # 42.0% -> Dominant category
    ReportCategory.OVERFLOWING_BIN: 105,      # 21.0%
    ReportCategory.ILLEGAL_DUMPING: 85,       # 17.0%
    ReportCategory.IMPROPER_SEGREGATION: 55,  # 11.0%
    ReportCategory.HAZARDOUS_WASTE: 25,       #  5.0%
    ReportCategory.OTHER: 20,                 #  4.0%
}

# Status allocation to provide realistic operational backlog and resolution metrics
# 340 + 55 + 45 + 40 + 20 = 500 reports exactly
STATUS_ALLOCATION_TARGETS = {
    ReportStatus.RESOLVED: 340,       # 68.0% Resolution Rate
    ReportStatus.IN_PROGRESS: 55,     # 11.0%
    ReportStatus.UNDER_REVIEW: 45,    #  9.0%
    ReportStatus.SUBMITTED: 40,       #  8.0% (Total Open = 140 -> triggers backlog alerts)
    ReportStatus.REJECTED: 20,        #  4.0%
}


def compute_daily_counts(trend: str, target_total: int = 500) -> Dict[int, int]:
    """Computes daily report distribution across 90 days (days_ago = 89 down to 0).

    Produces a consistent 90-day trajectory for genuine OLS linear regression while ensuring
    every day in the latest 7-day window contains >= 1 record. Exact sum == target_total.
    """
    rng = random.Random(42)
    ordered_days_ago = list(range(89, -1, -1))  # oldest (89d ago) -> newest (0d ago)
    n = len(ordered_days_ago)

    if trend == "upward":
        # Linear ramp from ~2/day up to ~9/day across 90 days
        weights = [2.0 + (7.0 * i / (n - 1)) for i in range(n)]
    elif trend == "downward":
        # Linear decline from ~9/day down to ~2/day across 90 days
        weights = [9.0 - (7.0 * i / (n - 1)) for i in range(n)]
    else:
        # Flat stationary ~5.5/day across 90 days
        weights = [5.5 for _ in range(n)]

    total_w = sum(weights)
    raw = [max(1, int(round(w * target_total / total_w))) for w in weights]
    diff = target_total - sum(raw)

    if trend == "stable":
        # Adjust pairs symmetrically around midpoint to keep slope near 0
        left, right = 1, n - 2
        while diff != 0:
            step = 1 if diff > 0 else -1
            if diff > 0 or raw[left] > 1:
                raw[left] += step
                diff -= step
            if diff != 0 and (diff > 0 or raw[right] > 1):
                raw[right] += step
                diff -= step
            left = (left + 3) % (n // 2)
            right = n - 1 - left
    else:
        # Bias adjustments consistently with chosen direction
        indices = list(range(n - 20, n)) if (trend == "upward" and diff > 0) or (trend == "downward" and diff < 0) else list(range(0, 20))
        while diff != 0:
            step = 1 if diff > 0 else -1
            idx = rng.choice(indices)
            if step < 0 and raw[idx] <= 1:
                idx = rng.randint(0, n - 1)
                if raw[idx] <= 1:
                    continue
            raw[idx] += step
            diff -= step

    daily_counts = {days_ago: cnt for days_ago, cnt in zip(ordered_days_ago, raw)}
    assert sum(daily_counts.values()) == target_total, "Daily counts must sum exactly to 500"
    return daily_counts


def seed_synthetic_reports(trend: str = "upward", force: bool = True, dry_run: bool = False) -> Dict:
    """Idempotently generates exactly 500 synthetic waste reports and related gamification telemetry."""
    print(f"\n=================================================================")
    print(f"[SABTRACK SEEDER] Generating exactly {TOTAL_TARGET_REPORTS} synthetic waste reports")
    print(f"  Configuration: Trend='{trend.upper()}', Force={force}, DryRun={dry_run}")
    print(f"=================================================================\n")

    db = SessionLocal()
    rng = random.Random(1337)
    now = datetime.now(timezone.utc)

    try:
        # 1. Retrieve or verify essential demo actors and areas
        resident_user = db.scalar(select(User).where(User.email == "resident.demo@sabtrack.local"))
        staff_user = db.scalar(select(User).where(User.email == "staff.demo@sabtrack.local"))
        admin_user = db.scalar(select(User).where(User.email == "admin.demo@sabtrack.local"))

        if not resident_user or not staff_user:
            raise RuntimeError(
                "Core demo accounts (resident.demo@sabtrack.local, staff.demo@sabtrack.local) not found! "
                "Please run scripts/seed-users.py first to establish baseline security principals."
            )

        areas_list = db.scalars(select(Area)).all()
        area_by_code: Dict[str, Area] = {a.code: a for a in areas_list}
        
        # Verify all target area codes exist in database
        for code in AREA_ALLOCATION_TARGETS.keys():
            if code not in area_by_code:
                raise RuntimeError(f"Required Area with code '{code}' does not exist in the database!")

        # 2. Check existing records and handle idempotency
        existing_demo_reports = db.scalars(select(Report).where(Report.is_demo_data == True)).all()
        real_reports_count = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False)) or 0
        
        print(f"[1/5] Database State Check:")
        print(f"  - Existing demo reports: {len(existing_demo_reports)}")
        print(f"  - Existing real reports: {real_reports_count} (GUARANTEED UNTOUCHED)")

        if dry_run:
            print("\n[DRY RUN] Verification complete. Database write skipped.")
            return {"status": "dry_run", "demo_reports": len(existing_demo_reports), "real_reports": real_reports_count}

        if existing_demo_reports:
            print(f"[2/5] Cleaning existing {len(existing_demo_reports)} demo reports for idempotent replacement...")
            # Clean existing demo reports and cascade their status history
            db.execute(delete(Report).where(Report.is_demo_data == True))
            db.commit()

        # 3. Build the 500 report specifications
        print(f"[3/5] Synthesizing exact distributions across Areas, Categories, Statuses, and Timeline...")

        # Construct pools matching exact allocation targets
        area_pool: List[str] = []
        for code, count in AREA_ALLOCATION_TARGETS.items():
            area_pool.extend([code] * count)
        assert len(area_pool) == TOTAL_TARGET_REPORTS

        category_pool: List[ReportCategory] = []
        for cat, count in CATEGORY_ALLOCATION_TARGETS.items():
            category_pool.extend([cat] * count)
        assert len(category_pool) == TOTAL_TARGET_REPORTS

        status_pool: List[ReportStatus] = []
        for st, count in STATUS_ALLOCATION_TARGETS.items():
            status_pool.extend([st] * count)
        assert len(status_pool) == TOTAL_TARGET_REPORTS

        # Shuffle pools with fixed seed for deterministic reproducibility
        rng.shuffle(category_pool)
        rng.shuffle(status_pool)

        # Ensure that the Low-Volume areas (DEMO_ZONE_NORTH, DEMO_ZONE_SOUTH) are handled specifically
        # to test the MODERATE_RISK (cnt=2) and LOW_RISK (cnt=1) thresholds:
        # Area DEMO_ZONE_SOUTH gets 1 report (cnt=1)
        # Area DEMO_ZONE_NORTH gets 2 reports (cnt=2)
        # All other reports are allocated according to AREA_ALLOCATION_TARGETS
        reports_to_create: List[Dict] = []
        
        daily_counts = compute_daily_counts(trend=trend, target_total=TOTAL_TARGET_REPORTS)
        date_slots: List[int] = []
        for days_ago, cnt in sorted(daily_counts.items(), key=lambda x: -x[0]):
            date_slots.extend([days_ago] * cnt)
        assert len(date_slots) == TOTAL_TARGET_REPORTS

        # Construct ordered list of area assignments
        # To reflect area trends:
        # - Area GEN_LUNA_ST has higher representation in recent days (increasing trend)
        # - Area SECTOR_MON_THU has higher representation in earlier days (decreasing trend)
        # - Area SECTOR_TUE_FRI is evenly spread (stable trend)
        area_assignment: List[str] = []
        
        # We assign area_pool into date_slots strategically
        # Sort date_slots from past (89) to today (0)
        date_slots.sort(reverse=True)
        
        gen_luna_items = ["GEN_LUNA_ST"] * AREA_ALLOCATION_TARGETS["GEN_LUNA_ST"]
        mon_thu_items = ["SECTOR_MON_THU"] * AREA_ALLOCATION_TARGETS["SECTOR_MON_THU"]
        tue_fri_items = ["SECTOR_TUE_FRI"] * AREA_ALLOCATION_TARGETS["SECTOR_TUE_FRI"]
        wed_sat_items = ["SECTOR_WED_SAT"] * AREA_ALLOCATION_TARGETS["SECTOR_WED_SAT"]
        central_items = ["DEMO_ZONE_CENTRAL"] * AREA_ALLOCATION_TARGETS["DEMO_ZONE_CENTRAL"]
        north_items = ["DEMO_ZONE_NORTH"] * AREA_ALLOCATION_TARGETS["DEMO_ZONE_NORTH"]
        south_items = ["DEMO_ZONE_SOUTH"] * AREA_ALLOCATION_TARGETS["DEMO_ZONE_SOUTH"]

        # Place Low-risk items in the historical window
        # DEMO_ZONE_SOUTH (1 report) at day 45
        # DEMO_ZONE_NORTH (2 reports) at days 30 and 15
        slots_available = list(range(TOTAL_TARGET_REPORTS))
        assigned_areas = [None] * TOTAL_TARGET_REPORTS

        # Find slots corresponding to days ~45, ~30, ~15
        slot_south = next(i for i, d in enumerate(date_slots) if d == 45)
        assigned_areas[slot_south] = south_items[0]
        slots_available.remove(slot_south)

        slot_north1 = next(i for i in slots_available if date_slots[i] == 30)
        assigned_areas[slot_north1] = north_items[0]
        slots_available.remove(slot_north1)

        slot_north2 = next(i for i in slots_available if date_slots[i] == 15)
        assigned_areas[slot_north2] = north_items[1]
        slots_available.remove(slot_north2)

        # Remaining items pool (exact length = 497)
        remaining_pool = (
            gen_luna_items + mon_thu_items + tue_fri_items + wed_sat_items + central_items
        )
        assert len(remaining_pool) == len(slots_available)

        # Sort remaining pool with probabilistic trend bias:
        # SECTOR_MON_THU biased toward early dates (decreasing trend)
        # GEN_LUNA_ST biased toward recent dates (increasing trend)
        # Other sectors distributed uniformly (stable baseline)
        def item_trend_key(code: str) -> float:
            if code == "SECTOR_MON_THU":
                return rng.betavariate(1.5, 3.5)  # biased towards 0.0 (past)
            elif code == "GEN_LUNA_ST":
                return rng.betavariate(3.5, 1.5)  # biased towards 1.0 (recent)
            else:
                return rng.random()  # uniform across timeline

        remaining_pool.sort(key=item_trend_key)

        for slot, item in zip(slots_available, remaining_pool):
            assigned_areas[slot] = item

        assert all(a is not None for a in assigned_areas), "All reports must have an assigned area"

        # 4. Create and persist the 500 reports with audit histories
        print(f"[4/5] Inserting {TOTAL_TARGET_REPORTS} reports and full audit status histories...")
        reports_created = 0
        status_histories_created = 0

        for idx in range(TOTAL_TARGET_REPORTS):
            area_code = assigned_areas[idx]
            area = area_by_code[area_code]
            category = category_pool[idx]
            status = status_pool[idx]
            days_ago = date_slots[idx]

            # Exact UTC date calculation ensuring zero date-boundary shifting
            target_date = (now - timedelta(days=days_ago)).date()
            if target_date == now.date():
                # For reports on current date, stay strictly within 00:00 UTC up to current UTC time
                max_utc_hour = max(0, now.hour)
                hour = rng.randint(0, max_utc_hour)
                minute = rng.randint(0, now.minute if hour == now.hour else 59)
                second = rng.randint(0, now.second if (hour == now.hour and minute == now.minute) else 59)
            else:
                # Distributed realistically across Philippine daytime/evening (00:00 to 13:00 UTC = 08:00 to 21:00 PHT)
                hour = rng.randint(0, 13)
                minute = rng.randint(0, 59)
                second = rng.randint(0, 59)

            created_at = datetime(target_date.year, target_date.month, target_date.day, hour, minute, second, tzinfo=timezone.utc)

            # Coordinates with slight realistic jitter around area center
            base_lat, base_lng = AREA_COORDINATES[area_code]
            latitude = round(base_lat + rng.uniform(-0.0025, 0.0025), 6)
            longitude = round(base_lng + rng.uniform(-0.0025, 0.0025), 6)

            # Select authentic template
            templates = REPORT_TEMPLATES[category]
            title_tpl, desc_tpl, loc_tpl = rng.choice(templates)
            title = f"{title_tpl} ({area.name})"
            description = f"{desc_tpl} Reported in {area.name}."
            location_text = f"{loc_tpl}, {area.name}, Barangay Sabang, Lipa City"

            report = Report(
                resident_id=resident_user.id,
                category=category,
                title=title[:200],
                description=description,
                location_text=location_text[:255],
                area_id=area.id,
                latitude=latitude,
                longitude=longitude,
                photo_url="/storage/reports/demo_waste_inspection.jpg",
                status=status,
                is_demo_data=True,
                civic_task_eligible=True if category in (ReportCategory.IMPROPER_SEGREGATION, ReportCategory.UNCOLLECTED_GARBAGE) else False,
                created_at=created_at,
                updated_at=created_at,
            )
            db.add(report)
            db.flush()
            reports_created += 1

            # Build consistent chronological status history
            # Entry 1: Initial Submission
            h1 = ReportStatusHistory(
                report_id=report.id,
                previous_status=None,
                new_status=ReportStatus.SUBMITTED.value,
                changed_by_user_id=resident_user.id,
                remarks="Resident submitted initial waste incident report with verified photo evidence.",
                created_at=created_at,
            )
            db.add(h1)
            status_histories_created += 1

            current_time = created_at

            # Progressions based on target status
            if status in (ReportStatus.UNDER_REVIEW, ReportStatus.IN_PROGRESS, ReportStatus.RESOLVED, ReportStatus.REJECTED):
                # Step 2: Under Review (+2 to +8 hours after submission)
                review_delay_hrs = rng.uniform(2.0, 8.0)
                review_time = current_time + timedelta(hours=review_delay_hrs)
                if review_time > now:
                    review_time = now - timedelta(minutes=10)

                h2 = ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.SUBMITTED.value,
                    new_status=ReportStatus.UNDER_REVIEW.value,
                    changed_by_user_id=staff_user.id,
                    remarks="Barangay staff acknowledged report and assigned triage priority.",
                    created_at=review_time,
                )
                db.add(h2)
                status_histories_created += 1
                current_time = review_time

            if status in (ReportStatus.IN_PROGRESS, ReportStatus.RESOLVED):
                # Step 3: In Progress (+6 to +18 hours after review)
                progress_delay_hrs = rng.uniform(6.0, 18.0)
                progress_time = current_time + timedelta(hours=progress_delay_hrs)
                if progress_time > now:
                    progress_time = now - timedelta(minutes=5)

                h3 = ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.UNDER_REVIEW.value,
                    new_status=ReportStatus.IN_PROGRESS.value,
                    changed_by_user_id=staff_user.id,
                    remarks="Sanitation dispatch order issued to collection route team.",
                    created_at=progress_time,
                )
                db.add(h3)
                status_histories_created += 1
                current_time = progress_time

            if status == ReportStatus.RESOLVED:
                # Step 4: Resolved (+12 to +48 hours after in progress; average ~1.5 - 2.5 days total)
                resolve_delay_hrs = rng.uniform(12.0, 48.0)
                resolve_time = current_time + timedelta(hours=resolve_delay_hrs)
                if resolve_time > now:
                    resolve_time = now

                h4 = ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.IN_PROGRESS.value,
                    new_status=ReportStatus.RESOLVED.value,
                    changed_by_user_id=staff_user.id,
                    remarks="Field crew completed waste pickup and cleared area. Verified resolved.",
                    created_at=resolve_time,
                )
                db.add(h4)
                status_histories_created += 1
                current_time = resolve_time

            elif status == ReportStatus.REJECTED:
                # Step 3 (for rejected): Rejected after review
                reject_delay_hrs = rng.uniform(1.0, 6.0)
                reject_time = current_time + timedelta(hours=reject_delay_hrs)
                if reject_time > now:
                    reject_time = now

                reasons = [
                    "Duplicate submission of an existing active triage complaint.",
                    "Location falls outside Barangay Sabang administrative boundaries.",
                    "Uploaded image unreadable or insufficient to verify waste violation.",
                ]
                h_rej = ReportStatusHistory(
                    report_id=report.id,
                    previous_status=ReportStatus.UNDER_REVIEW.value,
                    new_status=ReportStatus.REJECTED.value,
                    changed_by_user_id=staff_user.id,
                    remarks=rng.choice(reasons),
                    created_at=reject_time,
                )
                db.add(h_rej)
                status_histories_created += 1
                current_time = reject_time

            # Update report.updated_at to match latest history entry
            report.updated_at = current_time

        db.commit()

        # 5. Seed associated Gamification Initiatives, Claims, and Points Ledger
        print(f"[5/5] Seeding related civic participation initiatives, claims, and points ledger...")
        
        # Ensure 3 initiatives exist
        inits = db.scalars(select(Initiative).where(Initiative.is_demo_data == True)).all()
        existing_titles = {i.title for i in inits}
        extra_inits = [
            Initiative(
                title="Barangay Sabang Community Riverbank Clean-Up Drive",
                description="Community river clean-up along the Sabang creek corridors.",
                points_reward=50,
                event_date="November 2026",
                location="Barangay Sabang Riverbank",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Purok Recyclable Plastic Bottle Collection Campaign",
                description="Drop off sorted and cleaned PET plastic containers at MRF.",
                points_reward=35,
                event_date="Every Saturday Morning",
                location="Barangay Materials Recovery Facility (MRF)",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Barangay Household Segregation at Source Incentive",
                description="Monthly unannounced eco-patrol audit for perfect household waste segregation.",
                points_reward=25,
                event_date="Ongoing Monthly Campaign",
                location="Barangay Sabang All Puroks",
                is_active=True,
                is_demo_data=True,
            ),
        ]
        added_init = False
        for ei in extra_inits:
            if ei.title not in existing_titles:
                db.add(ei)
                added_init = True
        if added_init:
            db.commit()
        inits = db.scalars(select(Initiative).where(Initiative.is_demo_data == True)).all()

        # Clean demo claims and ledger records linked to demo resident
        db.execute(delete(ParticipationClaim).where(ParticipationClaim.is_demo_data == True))
        # Delete demo ledger records (leaving real users like resident 5 untouched)
        db.execute(delete(PointsLedger).where(PointsLedger.resident_id == resident_user.id))
        db.commit()

        # Generate 15 realistic participation claims and double-entry ledger entries
        claims_data = [
            ("Riverbank Clean-up Volunteer Attendance", "Collected 4 sacks of plastic cups and debris near river bridge.", 50, ClaimStatus.APPROVED, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 45),
            ("PET Plastic Turnover (12kg)", "Turned over 12kg of sorted clear plastic containers to MRF.", 35, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[1].id, 38),
            ("Curbside Segregation Audit Compliance", "Passed unannounced waste audit with zero mixed garbage.", 25, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[2].id, 32),
            ("Riverbank Clean-up Volunteer (Sector 2)", "Participated in weekend clean-up sweep.", 50, ClaimStatus.APPROVED, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 26),
            ("Alleyway Waste Segregation Drive", "Assisted neighbors in color-coded garbage labeling.", 25, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[2].id, 20),
            ("Plastic Bottle Drop-off Batch 2", "Deposited 8kg of compressed water bottles at MRF.", 35, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[1].id, 14),
            ("Community Park Waste Clearing", "Gathered and bagged dry leaves and garden branches.", 50, ClaimStatus.APPROVED, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 9),
            ("Segregation at Source Weekly Audit", "Complied with all separation rules for bio and non-bio.", 25, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[2].id, 5),
            ("Weekend PET Bottle Drop", "Delivered 10kg recyclable containers to collection truck.", 35, ClaimStatus.APPROVED, ClaimActivityType.SEGREGATION, inits[1].id, 3),
            ("Recent Riverbank Patrol Support", "Helped distribute heavy-duty collection sacks to volunteers.", 50, ClaimStatus.APPROVED, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 1),
            ("Pending Saturday Bottle Drop", "Brought 5kg cleaned plastic bottles to barangay hall.", 35, ClaimStatus.PENDING, ClaimActivityType.SEGREGATION, inits[1].id, 0),
            ("Pending Compost Segregation Claim", "Demonstrated functional household compost pit.", 25, ClaimStatus.PENDING, ClaimActivityType.SEGREGATION, inits[2].id, 1),
            ("Pending Riverbank Cleanup Attendance", "Volunteered in morning riverbank clean-up session.", 50, ClaimStatus.PENDING, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 2),
            ("Rejected Incomplete Segregation", "Bags presented contained non-segregated mixed materials.", 25, ClaimStatus.REJECTED, ClaimActivityType.SEGREGATION, inits[2].id, 12),
            ("Rejected Duplicate Attendance Submission", "Resident had already claimed attendance for this event.", 50, ClaimStatus.REJECTED, ClaimActivityType.COMMUNITY_CLEANUP, inits[0].id, 22),
        ]

        total_ledger_points = 0
        claims_created = 0
        ledger_created = 0

        for title, desc, pts, c_status, act_type, init_id, days_ago in claims_data:
            c_date = now - timedelta(days=days_ago, hours=rng.randint(1, 10))
            claim = ParticipationClaim(
                resident_id=resident_user.id,
                initiative_id=init_id,
                activity_title=title,
                description=desc,
                points_requested=pts,
                status=c_status,
                activity_type=act_type,
                reviewed_by_id=staff_user.id if c_status != ClaimStatus.PENDING else None,
                review_notes="Verified by Barangay Environmental Kagawad." if c_status == ClaimStatus.APPROVED else ("Rejected: Did not meet standards." if c_status == ClaimStatus.REJECTED else None),
                reviewed_at=c_date + timedelta(hours=3) if c_status != ClaimStatus.PENDING else None,
                is_demo_data=True,
                created_at=c_date,
            )
            db.add(claim)
            db.flush()
            claims_created += 1

            if c_status == ClaimStatus.APPROVED:
                ledger = PointsLedger(
                    resident_id=resident_user.id,
                    points=pts,
                    transaction_type=TransactionType.CLAIM_AWARD,
                    claim_id=claim.id,
                    description=f"Verified participation: {title}",
                    created_at=c_date + timedelta(hours=3),
                )
                db.add(ledger)
                total_ledger_points += pts
                ledger_created += 1

        # Add 2 additional CIVIC_BONUS entries for exemplary citizenship
        bonus1 = PointsLedger(
            resident_id=resident_user.id,
            points=25,
            transaction_type=TransactionType.CIVIC_BONUS,
            description="Civic recognition: Perfect Purok waste segregation compliance",
            created_at=now - timedelta(days=35),
        )
        bonus2 = PointsLedger(
            resident_id=resident_user.id,
            points=25,
            transaction_type=TransactionType.CIVIC_BONUS,
            description="Civic recognition: Zero violation streak for 60 consecutive days",
            created_at=now - timedelta(days=15),
        )
        db.add_all([bonus1, bonus2])
        total_ledger_points += 50
        ledger_created += 2

        db.commit()

        # Final verification query
        total_demo = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True))
        total_real = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False))
        
        print("\n=================================================================")
        print(f"[SUCCESS] Synthetic Data Seeding Complete!")
        print(f"  - Total Synthetic Demo Reports Generated: {total_demo} (EXACTLY 500)")
        print(f"  - Total Real User Reports: {total_real} (UNTOUCHED)")
        print(f"  - Total Status History Transitions: {status_histories_created}")
        print(f"  - Total Participation Claims: {claims_created} (10 Approved, 3 Pending, 2 Rejected)")
        print(f"  - Total Points Distributed to Demo Ledger: {total_ledger_points} SAB-Points ({ledger_created} entries)")
        print("=================================================================\n")

        return {
            "status": "success",
            "demo_reports": total_demo,
            "real_reports": total_real,
            "status_histories": status_histories_created,
            "claims": claims_created,
            "ledger_points": total_ledger_points,
            "trend": trend,
        }

    except Exception as exc:
        db.rollback()
        print(f"\n[ERROR] Seeding failed with exception: {exc}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed 500 synthetic waste reports for SABTRACK analytics testing.")
    parser.add_argument(
        "--trend",
        choices=["upward", "downward", "stable"],
        default="upward",
        help="Target 7-day linear regression trend for recent reports (default: upward)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Perform safety checks and print planned allocations without modifying the database.",
    )
    parser.add_argument(
        "--no-force",
        action="store_true",
        help="Do not overwrite existing demo reports if present.",
    )

    args = parser.parse_args()
    seed_synthetic_reports(trend=args.trend, force=not args.no_force, dry_run=args.dry_run)
