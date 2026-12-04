import secrets
from hashlib import sha256
from hmac import compare_digest
from datetime import datetime, timezone, timedelta, date
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session
from sqlalchemy import delete, select

from app.core.database import get_db
from app.core.config import settings
from app.modules.storage.models import StoredImage
from app.core.security import hash_token
from app.modules.identity_verification.models import (
    IdentityVerification,
    SupportedIdType,
    VerificationStatus,
)
from app.modules.identity_verification.schemas import (
    ExtractedFields,
    ScanIdResponse,
    VerifyFaceResponse,
)
from app.modules.identity_verification.services.ocr_service import IdOcrService
from app.modules.identity_verification.services.face_matching_service import FaceMatchingService

router = APIRouter()

def _calculate_age(dob_str: str | None) -> int | None:
    if not dob_str:
        return None
    try:
        born = datetime.strptime(dob_str, "%Y-%m-%d").date()
        today = date.today()
        return today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    except Exception:
        return None


# POST endpoint scanning government ID, stripping telemetry metadata, and extracting citizen name and DOB.
@router.post(
    "/identity-verification/scan-id",
    response_model=ScanIdResponse,
    status_code=status.HTTP_200_OK,
    summary="Scan government ID and extract personal details (Step 1 & 2)",
)
async def scan_government_id(
    id_type: SupportedIdType = Form(...),
    file: UploadFile = File(...),
    back_file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
) -> ScanIdResponse:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    back_content = None
    if back_file:
        back_content = await back_file.read()

    ocr_service = IdOcrService()
    extracted = ocr_service.extract_id_data(content, id_type, back_bytes=back_content)

    if not extracted.is_readable or (settings.VERCEL and extracted.id_number == "PHIL-DEMO-0001"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Uploaded ID is unreadable or blurry: {extracted.details} Please upload a clear photo with even lighting.",
        )

    if not extracted.is_type_match:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=extracted.details,
        )

    # Check for existing record by this ID's unique hash
    existing_record = db.execute(
        select(IdentityVerification).where(
            IdentityVerification.id_number_hash == extracted.id_number_hash
        ).with_for_update()
    ).scalar_one_or_none()

    if existing_record and existing_record.user_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This government ID number is already registered to an existing resident account.",
        )

    # Generate temporary session ID
    temp_verification_id = f"temp_{secrets.token_urlsafe(32)}.{sha256(content).hexdigest()}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    dob_val = None
    if extracted.dob:
        try:
            dob_val = datetime.strptime(extracted.dob, "%Y-%m-%d").date()
        except Exception:
            pass

    if existing_record:
        verification = existing_record
        previous_hash = verification.verification_token_hash
        if previous_hash:
            db.execute(delete(StoredImage).where(StoredImage.key.in_([
                f"id/{previous_hash}", f"pending-face/{previous_hash}", f"pending-pose/{previous_hash}"
            ])))
        verification.id_type = id_type
        verification.id_number_masked = extracted.id_number_masked
        verification.ocr_full_name = extracted.full_name
        verification.submitted_full_name = extracted.full_name
        verification.dob_extracted = dob_val
        verification.address_extracted = extracted.address
        verification.status = VerificationStatus.PENDING
        verification.verification_token_hash = hash_token(temp_verification_id)
        verification.token_expires_at = expires_at
        verification.match_score = None
    else:
        # Record pending verification entry
        verification = IdentityVerification(
            id_type=id_type,
            id_number_hash=extracted.id_number_hash,
            id_number_masked=extracted.id_number_masked,
            ocr_full_name=extracted.full_name,
            submitted_full_name=extracted.full_name,
            dob_extracted=dob_val,
            address_extracted=extracted.address,
            status=VerificationStatus.PENDING,
            verification_token_hash=hash_token(temp_verification_id),
            token_expires_at=expires_at,
            is_demo_data=False,
        )
        db.add(verification)
    db.execute(delete(StoredImage).where(StoredImage.expires_at <= datetime.now(timezone.utc)))
    db.add(StoredImage(
        key=f"id/{hash_token(temp_verification_id)}",
        content=ocr_service.strip_exif_metadata(content),
        expires_at=expires_at,
    ))
    db.commit()

    age = _calculate_age(extracted.dob)

    return ScanIdResponse(
        temp_verification_id=temp_verification_id,
        extracted_data=ExtractedFields(
            full_name=extracted.full_name,
            dob=extracted.dob,
            age=age,
            address=extracted.address,
            id_number_masked=extracted.id_number_masked,
            id_type=id_type,
            detected_id_type=extracted.detected_id_type,
            detected_id_label=extracted.detected_id_label,
        ),
        message="Government ID scanned successfully. Please proceed to face registration.",
    )


# POST endpoint comparing live camera selfie portrait against the ID photo to issue a signed registration token.
@router.post(
    "/identity-verification/verify-face",
    response_model=VerifyFaceResponse,
    status_code=status.HTTP_200_OK,
    summary="Verify captured live face against ID portrait (Step 3 & 4)",
)
async def verify_face_biometrics(
    temp_verification_id: str = Form(...),
    live_face: UploadFile = File(...),
    original_id: Optional[UploadFile] = File(None),
    additional_faces: List[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
) -> VerifyFaceResponse:
    live_bytes = await live_face.read()
    if not live_bytes:
        raise HTTPException(status_code=400, detail="Captured face image is empty.")

    additional_bytes_list: List[bytes] = []
    for extra_file in additional_faces[:6]:
        extra_bytes = await extra_file.read()
        if extra_bytes:
            additional_bytes_list.append(extra_bytes)

    # Retrieve pending or active verification record
    temp_hash = hash_token(temp_verification_id)
    verification = db.execute(
        select(IdentityVerification).where(
            IdentityVerification.verification_token_hash == temp_hash,
            IdentityVerification.status.in_([VerificationStatus.PENDING, VerificationStatus.REJECTED]),
        ).with_for_update()
    ).scalar_one_or_none()

    if not verification:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification session expired or not found. Please rescan your government ID.",
        )

    now = datetime.now(timezone.utc)
    expires = verification.token_expires_at
    if expires and expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires and now > expires:
        if expired_image := db.get(StoredImage, f"id/{temp_hash}"):
            db.delete(expired_image)
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Verification session has timed out (15 minute limit). Please rescan your ID.",
        )

    id_image = db.get(StoredImage, f"id/{temp_hash}")
    id_bytes = id_image.content if id_image else None

    if not id_bytes and original_id:
        candidate = await original_id.read()
        _, separator, expected = temp_verification_id.rpartition(".")
        if not candidate or not separator or not compare_digest(sha256(candidate).hexdigest(), expected):
            raise HTTPException(400, "The ID image differs from the original scan. Please rescan your ID.")
        id_bytes = IdOcrService.strip_exif_metadata(candidate)

    if not id_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Original government ID image not found for this verification session. Please rescan your ID card.",
        )

    matcher = FaceMatchingService()
    result = matcher.compare_faces(id_bytes, live_bytes, is_id_comparison=True)

    if not result.is_match:
        verification.match_score = result.match_score
        db.commit()
        if result.is_unclear:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Captured facial image is unclear: {result.details}",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Face does not match the person shown on the uploaded ID. {result.details}",
        )

    if id_image:
        db.delete(id_image)
    raw_token = f"sab_ver_{secrets.token_urlsafe(32)}"
    token_hash = hash_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    db.add(StoredImage(key=f"pending-face/{token_hash}", content=live_bytes, expires_at=expires_at))
    if additional_bytes_list:
        db.add(StoredImage(key=f"pending-pose/{token_hash}", content=additional_bytes_list[0], expires_at=expires_at))

    verification.status = VerificationStatus.VERIFIED
    verification.match_score = result.match_score
    verification.verification_token_hash = token_hash
    verification.token_expires_at = expires_at
    db.commit()

    return VerifyFaceResponse(
        verification_token=raw_token,
        match_score=result.match_score,
        status="VERIFIED",
        message="Face match confirmed: Your captured facial image matches the person shown on your uploaded ID.",
        details=result.details,
        captured_images_count=1 + len(additional_bytes_list),
    )
