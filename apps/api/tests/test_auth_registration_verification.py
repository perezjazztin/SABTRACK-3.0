import pytest
from datetime import datetime, timezone, timedelta
from app.modules.identity_verification.models import IdentityVerification, VerificationStatus, SupportedIdType
from app.core.security import hash_token
from app.modules.storage.models import StoredImage

def test_registration_with_valid_verification_token_succeeds(client, db_session):
    raw_token = "valid_test_token_1234567890abcdef1234567890"
    verification = IdentityVerification(
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
        id_number_hash="hash_unique_123",
        id_number_masked="****-****-1234",
        ocr_full_name="JUAN DELA CRUZ",
        submitted_full_name="JUAN DELA CRUZ",
        status=VerificationStatus.VERIFIED,
        verification_token_hash=hash_token(raw_token),
        token_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        is_demo_data=True,
    )
    db_session.add(verification)
    db_session.add(StoredImage(key=f"pending-face/{hash_token(raw_token)}", content=b"verified-face"))
    db_session.commit()

    payload = {
        "email": "verified.juan@sabtrack.test",
        "password": "ValidResidentPass2026!",
        "full_name": "JUAN DELA CRUZ",
        "area_id": 1,
        "residential_location": "General Luna St.",
        "resident_id_num": "SAB-2026-0001",
        "verification_token": raw_token,
    }
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201
    
    db_session.refresh(verification)
    assert verification.user_id is not None
    assert verification.is_user_corrected is False
    assert db_session.get(StoredImage, f"face/{verification.user_id}").content == b"verified-face"
    assert db_session.get(StoredImage, f"pending-face/{hash_token(raw_token)}") is None

def test_registration_with_divergent_name_rejected(client, db_session):
    raw_token = "valid_test_token_divergent_9876543210abcdef"
    verification = IdentityVerification(
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
        id_number_hash="hash_unique_divergent_456",
        id_number_masked="****-****-5678",
        ocr_full_name="JUAN DELA CRUZ",
        submitted_full_name="JUAN DELA CRUZ",
        status=VerificationStatus.VERIFIED,
        verification_token_hash=hash_token(raw_token),
        token_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        is_demo_data=True,
    )
    db_session.add(verification)
    db_session.commit()

    payload = {
        "email": "impostor@sabtrack.test",
        "password": "ValidResidentPass2026!",
        "full_name": "MARIA CLARA SANTOS",
        "area_id": 1,
        "residential_location": "General Luna St.",
        "verification_token": raw_token,
    }
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 400
    err_msg = res.json().get("error", {}).get("message") or res.json().get("detail", "")
    assert "differs significantly" in err_msg.lower()

@pytest.mark.parametrize("has_enrollment", [True, False])
def test_registration_with_minor_typo_requires_enrolled_face(client, db_session, has_enrollment):
    raw_token = "valid_test_token_typo_1122334455aabbcc"
    verification = IdentityVerification(
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
        id_number_hash="hash_unique_typo_789",
        id_number_masked="****-****-9012",
        ocr_full_name="JUAN DELA CRU2",  # OCR typo
        submitted_full_name="JUAN DELA CRU2",
        status=VerificationStatus.VERIFIED,
        verification_token_hash=hash_token(raw_token),
        token_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        is_demo_data=True,
    )
    db_session.add(verification)
    if has_enrollment:
        db_session.add(StoredImage(key=f"pending-face/{hash_token(raw_token)}", content=b"verified-face"))
    db_session.commit()

    payload = {
        "email": "typo.juan@sabtrack.test",
        "password": "ValidResidentPass2026!",
        "full_name": "JUAN DELA CRUZ",  # corrected '2' to 'Z'
        "area_id": 1,
        "residential_location": "General Luna St.",
        "verification_token": raw_token,
    }
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == (201 if has_enrollment else 409)

    db_session.refresh(verification)
    if not has_enrollment:
        assert verification.user_id is None
        return
    assert verification.user_id is not None
    assert verification.is_user_corrected is True
    assert verification.submitted_full_name == "JUAN DELA CRUZ"


def test_registration_rejects_empty_verification_token(client):
    payload = {
        "email": "empty.token@sabtrack.test",
        "password": "ValidResidentPass2026!",
        "full_name": "JUAN DELA CRUZ",
        "area_id": 1,
        "residential_location": "General Luna St.",
        "verification_token": "",
    }
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 400


def test_verified_resident_can_recover_missing_face_and_sign_in(client, db_session, monkeypatch, tmp_path):
    from sqlalchemy import select

    from app.core.config import settings
    from app.modules.identity.models import User
    from app.modules.identity_verification.services.face_matching_service import FaceMatchResult, FaceMatchingService
    from app.modules.identity_verification.services.ocr_service import IdOcrService

    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)
    email = "resident@sabtrack.test"
    password = "TestSecretPassword123!"
    resident_id = db_session.scalar(select(User.id).where(User.email == email))
    id_type = SupportedIdType.PHILIPPINE_NATIONAL_ID
    ocr = IdOcrService()

    def make_id(number):
        return ocr.generate_synthetic_id_image(
            full_name="Test Resident", dob="1990-01-01", id_number=number,
            address="PUROK 2, SABANG", id_type=id_type,
        )

    correct_id = make_id("1234-5678-9012-3456")
    wrong_id = make_id("9876-5432-1098-7654")
    extracted = ocr.extract_id_data(correct_id, id_type)
    db_session.add(IdentityVerification(
        user_id=resident_id,
        id_type=id_type,
        id_number_hash=extracted.id_number_hash,
        id_number_masked=extracted.id_number_masked,
        ocr_full_name="TEST RESIDENT",
        submitted_full_name="TEST RESIDENT",
        status=VerificationStatus.VERIFIED,
    ))
    db_session.commit()

    enrollment_face, fresh_face, _ = FaceMatchingService().generate_test_face_fixtures()
    captured = ocr.strip_exif_metadata(enrollment_face)
    attempts = []

    def compare_faces(self, reference, live, *, is_id_comparison):
        expected = (ocr.strip_exif_metadata(correct_id), captured) if is_id_comparison else (captured, fresh_face)
        assert (reference, live) == expected
        attempts.append(is_id_comparison)
        return FaceMatchResult(is_match=True, match_score=0.91, details="Matched")

    monkeypatch.setattr(FaceMatchingService, "compare_faces", compare_faces)
    login_data = {"email": email}
    login_files = {"live_face": ("fresh.png", fresh_face, "image/png")}
    assert client.post("/api/v1/auth/login-face", data=login_data, files=login_files).status_code == 400

    auth = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert auth.status_code == 200
    headers = {"x-csrf-token": auth.json()["csrf_token"]}
    enrollment_url = "/api/v1/auth/face-enrollment"

    def enroll(document, secret, request_headers):
        return client.post(
            enrollment_url,
            data={"password": secret, "id_type": id_type.value},
            files={
                "id_front": ("id.png", document, "image/png"),
                "live_face": ("selfie.png", enrollment_face, "image/png"),
            },
            headers=request_headers,
        )

    assert enroll(correct_id, password, {}).status_code == 403
    assert enroll(correct_id, "incorrect", headers).status_code == 400
    assert enroll(wrong_id, password, headers).status_code == 403
    assert db_session.get(StoredImage, f"face/{resident_id}") is None

    assert enroll(correct_id, password, headers).status_code == 200
    assert db_session.get(StoredImage, f"face/{resident_id}").content == captured
    client.cookies.clear()
    signed_in = client.post("/api/v1/auth/login-face", data=login_data, files=login_files)
    assert signed_in.status_code == 200
    assert signed_in.json()["user"]["id"] == resident_id
    assert attempts == [True, False]
