"""Unified, portable CLI for seeding, verifying, and cleaning SABTRACK demonstration data.

Usage:
  python scripts/seed-demo.py
  python scripts/seed-demo.py --seed 20261202 --reference-date 2026-12-02 --trend realistic
  python scripts/seed-demo.py --verify
  python scripts/seed-demo.py --clean
"""

import argparse
import importlib.util
import os
import sys

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.config import settings
from app.modules.gamification.demo_evidence import backfill_demo_claim_photos
from app.modules.reports.demo_evidence import backfill_demo_evidence


def _load_script(name: str, filename: str):
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), filename))
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_seed_users = _load_script("seed_users", "seed-users.py")
_seed_reports = _load_script("seed_synthetic_reports", "seed-synthetic-reports.py")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Unified SABTRACK demonstration data command (seed, verify, or clean)."
    )
    parser.add_argument(
        "--trend",
        choices=["realistic", "upward", "downward", "stable", "irregular", "sparse"],
        default="realistic",
        help="Daily report trajectory regime (default: realistic)",
    )
    parser.add_argument(
        "--days",
        type=int,
        default=_seed_reports.DEFAULT_TARGET_DAYS,
        help=f"Historical day span (default: {_seed_reports.DEFAULT_TARGET_DAYS})",
    )
    parser.add_argument(
        "--reports",
        type=int,
        default=_seed_reports.DEFAULT_TARGET_REPORTS,
        help=f"Target synthetic report count (default: {_seed_reports.DEFAULT_TARGET_REPORTS})",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help=f"Fixed random seed (default: {_seed_reports.DEFAULT_RANDOM_SEED}, or SEED_RANDOM_SEED env)",
    )
    parser.add_argument(
        "--database-url",
        type=str,
        default=None,
        help="Target SQLAlchemy PostgreSQL URL (overrides DATABASE_URL env)",
    )
    parser.add_argument(
        "--reference-date",
        default=None,
        help="Configurable UTC reference date (YYYY-MM-DD or ISO-8601; or SEED_REFERENCE_DATE env)",
    )
    parser.add_argument(
        "--no-force",
        action="store_true",
        help="Skip replacing existing demo reports if already seeded.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Check prerequisites and report planned actions without writing to the database.",
    )
    maintenance = parser.add_mutually_exclusive_group()
    maintenance.add_argument(
        "--clean",
        action="store_true",
        help="Safely remove synthetic demonstration records while preserving real accounts and records.",
    )
    maintenance.add_argument(
        "--backfill-evidence",
        action="store_true",
        help="Attach sample images to existing synthetic reports with missing or legacy photo references.",
    )
    maintenance.add_argument(
        "--backfill-participation-evidence",
        action="store_true",
        help="Repair legacy photos on verified synthetic participation claims in the local development database.",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Run portable analytics & integrity verification checks after seeding.",
    )

    args = parser.parse_args()

    if args.backfill_participation_evidence:
        from ipaddress import ip_address

        from sqlalchemy import text

        engine, sessions = _seed_reports._create_session_factory(args.database_url)
        try:
            with sessions.begin() as db:
                address = db.scalar(text("SELECT host(inet_server_addr())"))
                if settings.ENVIRONMENT.lower() != "development" or settings.VERCEL or not (
                    address and ip_address(address).is_loopback
                ):
                    raise RuntimeError("Participation evidence repair requires a local development PostgreSQL database.")
                counts = backfill_demo_claim_photos(db, dry_run=args.dry_run)
            print(f"{'Would update' if args.dry_run else 'Updated'} {sum(counts.values())} synthetic participation claims.")
            for category, count in sorted(counts.items()):
                print(f"  {category}: {count}")
        finally:
            engine.dispose()
        return

    if args.backfill_evidence:
        engine, sessions = _seed_reports._create_session_factory(args.database_url)
        try:
            with sessions.begin() as db:
                counts = backfill_demo_evidence(db, dry_run=args.dry_run)
            print(f"{'Would update' if args.dry_run else 'Updated'} {sum(counts.values())} synthetic reports.")
            for category, count in counts.items():
                print(f"  {category}: {count}")
        finally:
            engine.dispose()
        return

    if settings.ENVIRONMENT.lower() == "production":
        raise RuntimeError("Refusing demonstration data operation when ENVIRONMENT=production.")

    if args.clean:
        eng, Sess = _seed_reports._create_session_factory(args.database_url)
        session = Sess()
        try:
            _seed_reports.verify_schema_ready(session)
            removed = _seed_reports.cleanup_synthetic_data(
                session, remove_example_users=True, dry_run=args.dry_run
            )
            mode_label = "DRY RUN" if args.dry_run else "SUCCESS"
            print(f"[{mode_label}] Synthetic records targeted for cleanup: {removed}")
        finally:
            session.close()
            eng.dispose()
        return

    _seed_reports.seed_synthetic_reports(
        trend=args.trend,
        force=not args.no_force,
        dry_run=args.dry_run,
        days=args.days,
        reports_target=args.reports,
        seed=args.seed,
        database_url=args.database_url,
        reference_date=args.reference_date,
    )

    if args.verify and not args.dry_run:
        _verify = _load_script("verify_synthetic_data", "verify-synthetic-data.py")
        _verify.verify_database_and_analytics(args.database_url)
        _verify.run_scenario_benchmarks()


if __name__ == "__main__":
    main()
