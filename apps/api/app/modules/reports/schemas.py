from datetime import datetime
from typing import Annotated, Optional, List
from urllib.parse import unquote, urlsplit
from pydantic import BaseModel, Field, ConfigDict, StringConstraints, field_validator, model_validator

from app.core.pagination import PageInfo
from app.modules.reports.locations import (
    validate_incident_location_choice,
    validate_specific_location_text,
)
from app.modules.reports.models import ArchiveReason, ReportCategory, ReportDisposition, ReportStatus, WithdrawalReason
from app.modules.reports.demo_evidence import DEMO_EVIDENCE_PREFIX


# Request schema validating client submission payload for a new waste report.
class ReportCreate(BaseModel):
    category: ReportCategory = Field(..., description="Category of waste report")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=200)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
    incident_location: str = Field(..., max_length=120, description="Standardized Barangay Sabang street or subdivision")
    location_text: str = Field(..., max_length=255, description="Required specific location, street, block, or landmark description")
    area_id: Optional[int] = Field(None, description="Optional associated barangay area/purok ID")
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0, description="GPS Latitude")
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0, description="GPS Longitude")
    photo_url: str = Field(..., min_length=1, max_length=512, description="Mandatory evidence photo URL or path")

    @field_validator("incident_location", mode="before")
    @classmethod
    def validate_incident_location(cls, v: object) -> str:
        return validate_incident_location_choice(v)

    @field_validator("location_text", mode="before")
    @classmethod
    def validate_location_text(cls, v: object) -> str:
        return validate_specific_location_text(v)

    # Custom validator ensuring photo URL is not empty or whitespace.
    @field_validator("photo_url")
    @classmethod
    def validate_photo_url(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("Evidence photo is required for report submission")
        if unquote(urlsplit(v.strip()).path).rsplit("/", 1)[-1].startswith(DEMO_EVIDENCE_PREFIX):
            raise ValueError("Sample evidence is reserved for demonstration reports")
        return v.strip()


# Request payload for barangay staff updating report workflow status and remarks.
class ReportStatusUpdate(BaseModel):
    status: ReportStatus = Field(..., description="New report status")
    remarks: Optional[str] = Field(None, max_length=1000, description="Staff explanation or action taken")
    admin_notes: Optional[str] = Field(None, max_length=1000, description="Internal notes visible to staff/admin")


class ReportEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ReportCategory
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=200)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
    incident_location: str | None = Field(None, max_length=120)
    location_text: str = Field(..., max_length=255)
    area_id: int | None = None
    photo_url: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=512)] | None = None

    @field_validator("incident_location", mode="before")
    @classmethod
    def validate_edit_incident_location(cls, v: object) -> str | None:
        if v is None:
            return None
        return validate_incident_location_choice(v)

    @field_validator("location_text", mode="before")
    @classmethod
    def validate_edit_location_text(cls, v: object) -> str:
        return validate_specific_location_text(v)


class ReportWithdraw(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: WithdrawalReason
    details: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)] | None = None

    @model_validator(mode="after")
    def require_other_reason(self):
        if self.reason == WithdrawalReason.OTHER and not self.details:
            raise ValueError("Describe why you are withdrawing this report.")
        return self


class ReportArchive(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: ArchiveReason
    details: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)] | None = None
    duplicate_of_id: int | None = Field(None, gt=0)

    @model_validator(mode="after")
    def validate_duplicate_link(self):
        if self.duplicate_of_id is not None and self.reason != ArchiveReason.DUPLICATE:
            raise ValueError("Only duplicate reports can link to an original report.")
        return self


class ReportRestore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


# Historical entry schema showing previous and new status transitions.
class StatusHistoryRead(BaseModel):
    id: int
    previous_status: Optional[str] = None
    new_status: str
    changed_by_name: str
    changed_by_role: str
    remarks: Optional[str] = None
    action: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# Detailed report response schema including creator information, location, and full history.
class ReportRead(BaseModel):
    id: int
    resident_id: int
    resident_name: str
    category: ReportCategory
    title: str
    description: str
    location_text: str
    incident_location: Optional[str] = None
    area_id: Optional[int] = None
    area_name: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_url: Optional[str] = None
    status: ReportStatus
    disposition: ReportDisposition | None = None
    disposition_at: datetime | None = None
    disposition_reason: str | None = None
    duplicate_of_id: int | None = None
    can_edit: bool = False
    admin_notes: Optional[str] = None
    is_demo_data: bool
    created_at: datetime
    updated_at: datetime
    status_history: List[StatusHistoryRead] = []

    model_config = ConfigDict(from_attributes=True)


# Envelope response schema returning paginated list of reports and total record count.
class ReportListResponse(BaseModel):
    items: List[ReportRead]
    total: int
    pagination: PageInfo | None = None
    status_counts: dict[str, int] | None = None
    valid_total: int | None = None
    valid_resolved: int | None = None
