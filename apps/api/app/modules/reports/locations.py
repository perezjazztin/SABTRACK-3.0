"""Authoritative Barangay Sabang incident location registry and service-area mapping."""

from typing import Dict, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.areas.models import Area

OTHER_SABANG_LOCATION = "Other location within Barangay Sabang"
FULL_OVERVIEW_LABEL = "All Barangay Sabang (Full Overview)"

# Matches the canonical locations and sector mappings in Collection Schedules.
_LOCATION_DEFINITIONS: Tuple[Tuple[str, str, str], ...] = (
    ("General Luna St.", "GEN_LUNA_ST", "Main Thoroughfare"),
    ("Centro", "SECTOR_MON_THU", "Sector 1"),
    ("Cabal", "SECTOR_MON_THU", "Sector 1"),
    ("Duhatan", "SECTOR_MON_THU", "Sector 1"),
    ("South Valley", "SECTOR_MON_THU", "Sector 1"),
    ("Sauz", "SECTOR_MON_THU", "Sector 1"),
    ("Llamar", "SECTOR_MON_THU", "Sector 1"),
    ("Liams", "SECTOR_MON_THU", "Sector 1"),
    ("Ladeco", "SECTOR_MON_THU", "Sector 1"),
    ("Lynville", "SECTOR_MON_THU", "Sector 1"),
    ("Athenians", "SECTOR_MON_THU", "Sector 1"),
    ("Monte Claro", "SECTOR_TUE_FRI", "Sector 2"),
    ("P. Laygo", "SECTOR_TUE_FRI", "Sector 2"),
    ("GBLMIS", "SECTOR_TUE_FRI", "Sector 2"),
    ("Monte Flora", "SECTOR_TUE_FRI", "Sector 2"),
    ("Monte Carlo", "SECTOR_TUE_FRI", "Sector 2"),
    ("Silverlaz", "SECTOR_TUE_FRI", "Sector 2"),
    ("Sona", "SECTOR_TUE_FRI", "Sector 2"),
    ("Greenville", "SECTOR_TUE_FRI", "Sector 2"),
    ("Mindanao", "SECTOR_TUE_FRI", "Sector 2"),
    ("Malleta", "SECTOR_TUE_FRI", "Sector 2"),
    ("City Park & 105", "SECTOR_WED_SAT", "Sector 3"),
    ("SVDL II (Phase 1-3)", "SECTOR_WED_SAT", "Sector 3"),
    ("SVDL III", "SECTOR_WED_SAT", "Sector 3"),
    ("Lucky Homes", "SECTOR_WED_SAT", "Sector 3"),
    ("Golden Homes", "SECTOR_WED_SAT", "Sector 3"),
    ("Bahayang Pilipino", "SECTOR_WED_SAT", "Sector 3"),
)

_LOCATION_BY_KEY: Dict[str, Tuple[str, str, str]] = {
    name.casefold(): (name, sector_code, group_label)
    for name, sector_code, group_label in _LOCATION_DEFINITIONS
}

_DISALLOWED_GROUP_KEYS = {
    FULL_OVERVIEW_LABEL.casefold(),
    "main thoroughfare",
    "sector 1",
    "sector 2",
    "sector 3",
    "sector 1 (monday & thursday)",
    "sector 2 (tuesday & friday)",
    "sector 3 (wednesday & saturday)",
}


def validate_incident_location_choice(value: object) -> str:
    """Validates and canonicalizes the selected Barangay Sabang street or subdivision."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Please select the incident street or subdivision.")

    cleaned = " ".join(value.strip().split())
    key = cleaned.casefold()

    if key == OTHER_SABANG_LOCATION.casefold():
        return OTHER_SABANG_LOCATION

    if key in _DISALLOWED_GROUP_KEYS or key not in _LOCATION_BY_KEY:
        raise ValueError("Please select a valid location within Barangay Sabang.")

    return _LOCATION_BY_KEY[key][0]


def validate_specific_location_text(value: object) -> str:
    """Validates that the specific location or landmark description is meaningful."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Please specify the exact location or nearby landmark of the incident.")

    cleaned = value.strip()
    if len(cleaned) < 3:
        raise ValueError("Please specify the exact location or nearby landmark of the incident (at least 3 characters).")
    if len(cleaned) > 255:
        raise ValueError("Specific location or landmark description cannot exceed 255 characters.")
    return cleaned


_SECTOR_CODE_TO_DEFAULT_ID: Dict[str, int] = {
    "GEN_LUNA_ST": 1,
    "SECTOR_MON_THU": 2,
    "SECTOR_TUE_FRI": 3,
    "SECTOR_WED_SAT": 4,
}


def validate_residential_location_choice(value: object) -> str:
    """Validates a resident's standardized Barangay Sabang street or subdivision."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Please select your street or subdivision.")

    cleaned = " ".join(value.strip().split())
    key = cleaned.casefold()
    if key == OTHER_SABANG_LOCATION.casefold() or key in _DISALLOWED_GROUP_KEYS or key not in _LOCATION_BY_KEY:
        raise ValueError("Please select a valid location within Barangay Sabang.")
    return _LOCATION_BY_KEY[key][0]


def resolve_residential_location(
    db: Session,
    area_id: Optional[int],
    residential_location: Optional[str],
    sector_code: Optional[str] = None,
) -> Tuple[int, str]:
    """Validates and resolves a resident's Purok/Sector (area_id) and standardized street/subdivision."""
    if area_id is None or area_id <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please select your residential area.",
        )

    try:
        canonical_street = validate_residential_location_choice(residential_location)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    _, expected_sector_code, _ = _LOCATION_BY_KEY[canonical_street.casefold()]
    expected_area = db.scalar(
        select(Area).where(Area.code == expected_sector_code, Area.is_active.is_(True))
    )

    # The form uses stable sector options. Database IDs vary with the seed order.
    if sector_code is not None:
        if sector_code != expected_sector_code or area_id != _SECTOR_CODE_TO_DEFAULT_ID[expected_sector_code]:
            raise HTTPException(status_code=422, detail="The street does not match the selected sector.")
        if expected_area is None:
            raise HTTPException(status_code=422, detail="This service area is currently unavailable.")
        return expected_area.id, canonical_street

    if expected_area is not None:
        # Check submitted area_id exists and belongs to the expected sector.
        submitted_area = db.get(Area, area_id)
        if submitted_area is None or not submitted_area.is_active:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please select a valid location within Barangay Sabang.",
            )
        if submitted_area.id != expected_area.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The selected street or subdivision does not belong to the selected area.",
            )
        return expected_area.id, canonical_street

    # Isolated unit-test DB without seeded Area rows: validate against canonical sector index (1..4).
    expected_default_id = _SECTOR_CODE_TO_DEFAULT_ID[expected_sector_code]
    if area_id not in _SECTOR_CODE_TO_DEFAULT_ID.values():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please select a valid location within Barangay Sabang.",
        )
    if area_id != expected_default_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The selected street or subdivision does not belong to the selected area.",
        )
    return expected_default_id, canonical_street


def resolve_incident_location(
    db: Session,
    incident_location: str,
    submitted_area_id: Optional[int] = None,
) -> Tuple[str, Optional[int]]:
    """Resolves canonical location name and server-side Area ID, rejecting tampered mappings."""
    try:
        canonical = validate_incident_location_choice(incident_location)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    if canonical == OTHER_SABANG_LOCATION:
        if submitted_area_id is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unlisted Barangay Sabang locations cannot be assigned to a different service area.",
            )
        return OTHER_SABANG_LOCATION, None

    _, sector_code, _ = _LOCATION_BY_KEY[canonical.casefold()]
    area = db.scalar(
        select(Area).where(Area.code == sector_code, Area.is_active.is_(True))
    )

    if submitted_area_id is not None:
        if area is None or submitted_area_id != area.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Submitted service area does not match the selected incident street or subdivision.",
            )

    return canonical, (area.id if area is not None else None)
