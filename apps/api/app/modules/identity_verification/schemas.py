from typing import Optional
from pydantic import BaseModel, ConfigDict
from app.modules.identity_verification.models import SupportedIdType, VerificationStatus


# Data parsed and extracted from government ID scan via OCR.
class ExtractedFields(BaseModel):
    full_name: str
    dob: Optional[str] = None
    age: Optional[int] = None
    address: Optional[str] = None
    id_number_masked: str
    id_type: SupportedIdType
    detected_id_type: Optional[str] = None
    detected_id_label: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


DEFAULT_LIMITATIONS_NOTICE = (
    "Limitations: Automated OCR extraction and facial biometric matching verify image readability, "
    "text consistency, and visual facial similarity only. They do not verify physical security features "
    "(such as holograms, microprint, or cryptographic signatures) or query official government databases, "
    "and therefore do not automatically guarantee that an uploaded government-issued ID is authentic."
)


# Response schema returned after scanning an ID card image.
class ScanIdResponse(BaseModel):
    temp_verification_id: str
    extracted_data: ExtractedFields
    message: str
    limitations_notice: str = DEFAULT_LIMITATIONS_NOTICE


# Response schema returned after facial biometric liveness and matching comparison.
class VerifyFaceResponse(BaseModel):
    verification_token: str
    match_score: float
    status: str
    message: str
    details: Optional[str] = None
    captured_images_count: int = 1
    limitations_notice: str = DEFAULT_LIMITATIONS_NOTICE
