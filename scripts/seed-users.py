"""Development-only script to seed fictional test accounts, demo areas, and sample reports.

CRITICAL SECURITY AND RESEARCH INTEGRITY NOTICE:
- These accounts and reports are strictly for local academic development and evaluation.
- They MUST NEVER be deployed to any staging or production environment.
- No real resident or barangay official identities are used.
"""

import os
import sys
from datetime import datetime, timezone
from sqlalchemy import select

# Add apps/api to path so app modules import properly
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.database import SessionLocal, engine, Base
from app.core.security import hash_password, UserRole
from app.modules.areas.models import Area
from app.modules.identity.models import User
from app.modules.reports.models import Report, ReportStatusHistory, ReportCategory, ReportStatus
from app.modules.schedules.models import Schedule, ScheduleAdvisory, DayOfWeek, WasteType, AdvisoryType
from app.modules.announcements.models import Announcement, AnnouncementCategory
from app.modules.gamification.models import (
    Initiative,
    ParticipationClaim,
    PointsLedger,
    ClaimStatus,
    TransactionType,
)

# Development password configurable via environment variable
DEV_PASSWORD = os.getenv("DEV_SEED_PASSWORD", "SabtrackDevPass2026!")

DEMO_ACCOUNTS = [
    {
        "email": "resident.demo@sabtrack.local",
        "full_name": "Demo Resident (Fictional)",
        "role": UserRole.RESIDENT,
    },
    {
        "email": "staff.demo@sabtrack.local",
        "full_name": "Demo Staff Reviewer (Fictional)",
        "role": UserRole.BARANGAY_STAFF,
    },
    {
        "email": "admin.demo@sabtrack.local",
        "full_name": "Demo Barangay Admin (Fictional)",
        "role": UserRole.BARANGAY_ADMIN,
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
]


def seed_database() -> None:
    print("[SABTRACK] Starting development database seeding...")
    db = SessionLocal()

    try:
        # 1. Seed demo areas
        for area_data in DEMO_AREAS:
            existing = db.scalar(select(Area).where(Area.code == area_data["code"]))
            if not existing:
                area = Area(
                    code=area_data["code"],
                    name=area_data["name"],
                    description=area_data["description"],
                    is_active=True,
                    is_demo_data=True,
                )
                db.add(area)
                print(f"  + Created demo area: {area_data['name']}")
        db.commit()

        # 2. Seed demo users
        hashed_pw = hash_password(DEV_PASSWORD)
        users_map = {}
        for acc in DEMO_ACCOUNTS:
            user = db.scalar(select(User).where(User.email == acc["email"]))
            if not user:
                user = User(
                    email=acc["email"],
                    hashed_password=hashed_pw,
                    full_name=acc["full_name"],
                    role=acc["role"],
                    is_active=True,
                )
                db.add(user)
                db.flush()
                print(f"  + Created demo user: {acc['email']} ({acc['role'].value})")
            else:
                print(f"  . User already exists: {acc['email']}")
            users_map[acc["role"]] = user

        db.commit()

        # 3. Seed demo reports for resident
        resident_user = users_map.get(UserRole.RESIDENT)
        staff_user = users_map.get(UserRole.BARANGAY_STAFF)
        sample_area = db.scalar(select(Area).where(Area.code == "DEMO_ZONE_NORTH"))

        if resident_user:
            existing_report = db.scalar(select(Report).where(Report.resident_id == resident_user.id))
            if not existing_report:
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
                    )
                    db.add(rep)
                    db.flush()

                    # Initial submission history
                    h1 = ReportStatusHistory(
                        report_id=rep.id,
                        previous_status=None,
                        new_status=ReportStatus.SUBMITTED.value,
                        changed_by_user_id=resident_user.id,
                        remarks="Initial report submitted by resident.",
                    )
                    db.add(h1)

                    # If under review or resolved, add history progression
                    if r_data["status"] in [ReportStatus.UNDER_REVIEW, ReportStatus.RESOLVED] and staff_user:
                        h2 = ReportStatusHistory(
                            report_id=rep.id,
                            previous_status=ReportStatus.SUBMITTED.value,
                            new_status=ReportStatus.UNDER_REVIEW.value,
                            changed_by_user_id=staff_user.id,
                            remarks="Barangay staff assigned and reviewing complaint details.",
                        )
                        db.add(h2)

                    if r_data["status"] == ReportStatus.RESOLVED and staff_user:
                        h3 = ReportStatusHistory(
                            report_id=rep.id,
                            previous_status=ReportStatus.UNDER_REVIEW.value,
                            new_status=ReportStatus.RESOLVED.value,
                            changed_by_user_id=staff_user.id,
                            remarks="Dispatch team collected overflow waste. Resolved with photo verification.",
                        )
                        db.add(h3)

                db.commit()
                print("  + Seeded 3 demonstration waste reports with immutable history.")

        existing_schedules = db.scalars(select(Schedule)).all()
        all_areas = db.scalars(select(Area)).all()
        if not existing_schedules and all_areas:
            zone_a = all_areas[0]
            zone_b = all_areas[1] if len(all_areas) > 1 else all_areas[0]

            area_map = {a.code: a for a in all_areas}
            gen_luna = area_map.get("GEN_LUNA_ST", all_areas[0])
            sec_mon_thu = area_map.get("SECTOR_MON_THU", all_areas[1] if len(all_areas) > 1 else all_areas[0])
            sec_tue_fri = area_map.get("SECTOR_TUE_FRI", all_areas[2] if len(all_areas) > 2 else all_areas[0])
            sec_wed_sat = area_map.get("SECTOR_WED_SAT", all_areas[3] if len(all_areas) > 3 else all_areas[0])

            demo_schedules = [
                # General Luna St. (Nabubulok: Mon, Wed, Fri, Sat, Sun)
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.MONDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM.", is_active=True, is_demo_data=False),
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.WEDNESDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM.", is_active=True, is_demo_data=False),
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.FRIDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM.", is_active=True, is_demo_data=False),
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.SATURDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM.", is_active=True, is_demo_data=False),
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.SUNDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Nabubulok (tirang pagkain at mga nabubulok na bagay). Ilabas bago ang 6:00 AM.", is_active=True, is_demo_data=False),
                # General Luna St. (Hindi Nabubulok: Tue, Thu)
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.TUESDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Hindi Nabubulok (plastik, bote, papel, at lata). Mahigpit na ipinagbabawal ang hindi nakahiwalay.", is_active=True, is_demo_data=False),
                Schedule(area_id=gen_luna.id, day_of_week=DayOfWeek.THURSDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="09:00 AM", notes="General Luna St. - Basurang Hindi Nabubulok (plastik, bote, papel, at lata). Mahigpit na ipinagbabawal ang hindi nakahiwalay.", is_active=True, is_demo_data=False),

                # Sector 1 (Mon & Thu)
                Schedule(area_id=sec_mon_thu.id, day_of_week=DayOfWeek.MONDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Nabubulok (kitchen waste, tira-tirang pagkain). Alinsunod sa Ordinance No. 01-2022.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_mon_thu.id, day_of_week=DayOfWeek.MONDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Hindi Nabubulok (plastik, bote, lata, papel). Dapat magkahiwalay sa selyadong lalagyan.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_mon_thu.id, day_of_week=DayOfWeek.THURSDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Nabubulok (organic waste, food scraps). Nakabukod sa berdeng sako.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_mon_thu.id, day_of_week=DayOfWeek.THURSDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: Centro, Cabal, Duhatan, South Valley, Sauz, Llamar, Liams, Ladeco, Lynville, Athenians. Basurang Hindi Nabubulok (residual plastics, packaging). Mahigpit na ipinatutupad ang RA 9003.", is_active=True, is_demo_data=False),

                # Sector 2 (Tue & Fri)
                Schedule(area_id=sec_tue_fri.id, day_of_week=DayOfWeek.TUESDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Nabubulok (tirang pagkain, organic waste). Ihiwalay bago ilabas.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_tue_fri.id, day_of_week=DayOfWeek.TUESDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Hindi Nabubulok (residual, dry packaging, bote, lata). Mahigpit na ipinagbabawal ang paghalo ng basura.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_tue_fri.id, day_of_week=DayOfWeek.FRIDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Nabubulok (kitchen scraps, garden cuttings). Nakabukod sa berdeng lalagyan.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_tue_fri.id, day_of_week=DayOfWeek.FRIDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: P. Laygo, GBLMIS, Monte Claro, Monte Flora, Monte Carlo, Silverlaz, Sona, Greenville, Mindanao, Malleta. Basurang Hindi Nabubulok (plastik, bote, papel, lata). Ilabas bago dumating ang trak ng basura.", is_active=True, is_demo_data=False),

                # Sector 3 (Wed & Sat)
                Schedule(area_id=sec_wed_sat.id, day_of_week=DayOfWeek.WEDNESDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Nabubulok (kitchen scraps, food waste). Siguruhing nakahiwalay.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_wed_sat.id, day_of_week=DayOfWeek.WEDNESDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Hindi Nabubulok (bote, plastik, karton, lata). Ilabas sa curbside pickup point.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_wed_sat.id, day_of_week=DayOfWeek.SATURDAY, waste_type=WasteType.BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Nabubulok (organics, kitchen waste). Nakahiwalay alinsunod sa Ordinance No. 01-2022.", is_active=True, is_demo_data=False),
                Schedule(area_id=sec_wed_sat.id, day_of_week=DayOfWeek.SATURDAY, waste_type=WasteType.NON_BIODEGRADABLE, start_time="06:00 AM", end_time="10:00 AM", notes="Covered Places: City Park & 105, SVDL II Phase 1 to Phase 3, SVDL III, Lucky Homes, Golden Homes, Bahayang Pilipino. Basurang Hindi Nabubulok at Mareresiklo (dry recyclables, residual). Ilabas bago dumating ang trak.", is_active=True, is_demo_data=False),
            ]
            db.add_all(demo_schedules)

            admin_user = db.scalar(select(User).where(User.email == "admin.demo@sabtrack.local"))
            if admin_user:
                advisory = ScheduleAdvisory(
                    area_id=None,
                    title="Bagong Schedule ng Hakot ng Basura — Ordinance No. 01-2022",
                    message="Alinsunod sa RA 9003 at Ordinance No. 01-2022, ang ating barangay ay nagpapatupad ng bagong schedule para sa pagkolekta ng basura simula sa ika-3 ng Pebrero 2025. Ang paglalabas ng basura ay dapat magkahiwalay ang nabubulok at hindi nabubulok. Ang sinumang lalabag ay papatawan ng kaukulang parusa.",
                    advisory_type=AdvisoryType.ROUTE_CHANGE,
                    effective_date="Pebrero 3, 2025",
                    created_by_id=admin_user.id,
                    is_active=True,
                    is_demo_data=False,
                )
                db.add(advisory)

            db.commit()
            print("  + Seeded 19 official collection schedules and 1 advisory.")

        # Seed announcements if none exist
        existing_announcements = db.scalars(select(Announcement)).all()
        if not existing_announcements:
            admin_user = db.scalar(select(User).where(User.email == "admin.demo@sabtrack.local"))
            staff_user = db.scalar(select(User).where(User.email == "staff.demo@sabtrack.local"))
            author = admin_user or staff_user

            if author:
                demo_announcements = [
                    Announcement(
                        title="Barangay Sabang Community Riverbank Clean-Up Drive",
                        content="Join your fellow residents this coming Saturday morning from 6:30 AM to 10:00 AM for our quarterly ecological river clean-up. Garbage bags, heavy-duty gloves, and refreshments will be provided at the Barangay Hall. Earn civic participation recognition!",
                        category=AnnouncementCategory.CLEANUP_DRIVE,
                        is_pinned=True,
                        is_active=True,
                        is_demo_data=True,
                        author_id=author.id,
                    ),
                    Announcement(
                        title="Strict Implementation of RA 9003 Waste Segregation at Source",
                        content="Pursuant to Republic Act No. 9003 (Ecological Solid Waste Management Act) and local barangay ordinance, all households are mandated to segregate biodegradable and non-biodegradable waste. Mixed waste bags will not be collected by truck crews.",
                        category=AnnouncementCategory.POLICY_UPDATE,
                        is_pinned=False,
                        is_active=True,
                        is_demo_data=True,
                        author_id=author.id,
                    ),
                    Announcement(
                        title="All Saints' Day Weekend Waste Collection Timetable Shift",
                        content="Please be advised that regular Sunday collection will be moved to Monday due to the upcoming national holiday weekend. Collection will resume normal hours on Tuesday morning.",
                        category=AnnouncementCategory.HOLIDAY_SCHEDULE,
                        is_pinned=False,
                        is_active=True,
                        is_demo_data=True,
                        author_id=author.id,
                    ),
                ]
                db.add_all(demo_announcements)
                db.commit()
                print("  + Seeded 3 demonstration announcements.")

        # Seed gamification initiatives and points ledger
        existing_inits = db.scalars(select(Initiative)).all()
        existing_titles = {i.title for i in existing_inits}
        all_demo_inits = [
            Initiative(
                title="Barangay Sabang Riverbank Clean-Up Drive",
                description="Community clean-up along the Sabang creek and river pathways. Refreshments and certificates provided.",
                points_reward=50,
                event_date="November 7, 2026",
                location="Barangay Sabang Plaza",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Purok Recyclable Plastic Bottle Collection Campaign",
                description="Drop off segregated and cleaned plastic bottles at the barangay materials recovery station.",
                points_reward=35,
                event_date="Every Saturday Morning",
                location="Barangay Materials Recovery Facility (MRF)",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Urban Tree Planting & Green Buffer Zone Drive",
                description="Plant native trees and fruit saplings along river buffer zones to prevent soil erosion and improve green canopy.",
                points_reward=60,
                event_date="December 5, 2026",
                location="Sabang Eco-Park & Riverside Buffer",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Community Composting Workshop & Kitchen Scraps Turnover",
                description="Hands-on workshop teaching container and vermicomposting; turnover clean food scraps for barangay organic fertilizer.",
                points_reward=40,
                event_date="Every Wednesday & Saturday",
                location="Barangay Sabang Demonstration Garden",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Eco-Brick Turnover & Upcycling Drive",
                description="Surrender tightly packed, clean plastic eco-bricks for use in community eco-park construction and landscape borders.",
                points_reward=45,
                event_date="Bi-weekly Saturdays",
                location="Purok 2 Multi-Purpose Hall",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Household E-Waste & Busted Lamp Surrender Drive",
                description="Drop off busted fluorescent bulbs, lithium batteries, and obsolete small electronics for accredited hazardous waste treatment.",
                points_reward=50,
                event_date="First Saturday of the Month",
                location="MRF Special Waste Chamber",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Drainage Canal Clearing & Desiltation Action",
                description="Volunteer clearing of blocked waterway grates and drainage channels to prevent rainy-season flooding.",
                points_reward=55,
                event_date="December 12, 2026",
                location="Sitio Sampaguita Waterway",
                is_active=True,
                is_demo_data=True,
            ),
            Initiative(
                title="Zero-Waste Purok Neighborhood Inspection & Segregation Audit",
                description="Community environmental volunteers assist barangay eco-marshals in verifying household segregation compliance.",
                points_reward=30,
                event_date="Monthly Purok Inspection",
                location="All Purok Zones (Purok 1-7)",
                is_active=True,
                is_demo_data=True,
            ),
        ]

        new_inits_to_add = [init for init in all_demo_inits if init.title not in existing_titles]
        if new_inits_to_add:
            db.add_all(new_inits_to_add)
            db.flush()
            print(f"  + Seeded {len(new_inits_to_add)} community participation initiatives.")

        if not existing_inits:
            init1 = all_demo_inits[0]
            init2 = all_demo_inits[1]

            # Seed demo claims and points for demo resident
            resident_user = db.scalar(select(User).where(User.email == "resident.demo@sabtrack.local"))
            staff_user = db.scalar(select(User).where(User.email == "staff.demo@sabtrack.local"))

            if resident_user and staff_user:
                # 1. Approved claim with ledger points
                claim_approved = ParticipationClaim(
                    resident_id=resident_user.id,
                    initiative_id=init1.id,
                    activity_title="Riverbank Volunteer Attendance",
                    description="Attended and assisted in collecting 3 sacks of plastic bottles and floating waste.",
                    points_requested=50,
                    status=ClaimStatus.APPROVED,
                    reviewed_by_id=staff_user.id,
                    review_notes="Attendance confirmed during roll-call by Kagawad in charge of Environment.",
                    reviewed_at=datetime.now(timezone.utc),
                    is_demo_data=True,
                )
                db.add(claim_approved)
                db.flush()

                # Add double-entry ledger record
                ledger1 = PointsLedger(
                    resident_id=resident_user.id,
                    points=50,
                    transaction_type=TransactionType.CLAIM_AWARD,
                    claim_id=claim_approved.id,
                    description="Verified participation: Riverbank Volunteer Attendance",
                    created_at=datetime.now(timezone.utc),
                )
                db.add(ledger1)

                # 2. Bonus points for early waste segregation compliance
                ledger2 = PointsLedger(
                    resident_id=resident_user.id,
                    points=25,
                    transaction_type=TransactionType.CIVIC_BONUS,
                    description="Civic recognition: Perfect Purok waste segregation compliance",
                    created_at=datetime.now(timezone.utc),
                )
                db.add(ledger2)

                # 3. Pending claim awaiting staff review
                claim_pending = ParticipationClaim(
                    resident_id=resident_user.id,
                    initiative_id=init2.id,
                    activity_title="Segregated 8kg PET Bottles",
                    description="Turned over clean plastic containers to Purok MRF drop box on Saturday.",
                    points_requested=35,
                    status=ClaimStatus.PENDING,
                    is_demo_data=True,
                )
                db.add(claim_pending)

            db.commit()
            print("  + Seeded 2 initiatives, 2 participation claims, and 75 SAB-Points in ledger.")

        print("\n[SUCCESS] Seeding complete!")
        print(f"Default development password: '{DEV_PASSWORD}'")
        print("Accounts available for testing:")
        for acc in DEMO_ACCOUNTS:
            print(f"  - {acc['role'].value:18} | Email: {acc['email']}")

    except Exception as exc:
        db.rollback()
        print(f"\n[ERROR] Seeding failed: {exc}")
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
