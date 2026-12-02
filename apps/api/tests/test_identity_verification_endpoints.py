import pytest
from app.modules.identity_verification.services.ocr_service import IdOcrService
from app.modules.identity_verification.models import SupportedIdType

def test_scan_id_and_verify_face_endpoints(client):
    ocr_service = IdOcrService()
    sample_id = ocr_service.generate_synthetic_id_image(
        full_name="JUAN DELA CRUZ",
        dob="1995-08-15",
        id_number="1234-5678-9012-3456",
        address="PUROK 2, SABANG",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )
    
    # 1. Scan ID
    scan_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("test_id.png", sample_id, "image/png")},
    )
    assert scan_res.status_code == 200
    scan_data = scan_res.json()
    temp_id = scan_data["temp_verification_id"]
    assert scan_data["extracted_data"]["full_name"] == "JUAN DELA CRUZ"
    assert scan_data["extracted_data"]["dob"] == "1995-08-15"
    
    # 2. Verify Face with matching snapshot
    verify_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files={"live_face": ("live.png", sample_id, "image/png")},
    )
    assert verify_res.status_code == 200
    verify_data = verify_res.json()
    assert "verification_token" in verify_data
    assert len(verify_data["verification_token"]) >= 32
    assert verify_data["status"] == "VERIFIED"

def test_scan_id_rescan_unconsumed_succeeds_without_unique_violation(client):
    """Verifies that re-scanning the same unconsumed ID updates the session cleanly without DB unique violation."""
    ocr_service = IdOcrService()
    sample_id = ocr_service.generate_synthetic_id_image(
        full_name="MARIA SANTOS",
        dob="1998-04-20",
        id_number="9876-5432-1098-7654",
        address="PUROK 3, SABANG",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )
    
    # First scan
    res1 = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("test_id.png", sample_id, "image/png")},
    )
    assert res1.status_code == 200

    # Second scan of same ID before registration
    res2 = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("test_id.png", sample_id, "image/png")},
    )
    assert res2.status_code == 200
    assert res2.json()["extracted_data"]["full_name"] == "MARIA SANTOS"

def test_scan_id_rejects_unreadable_image(client):
    ocr_service = IdOcrService()
    blank_image = ocr_service.generate_blank_image()

    res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("blank.png", blank_image, "image/png")},
    )
    assert res.status_code == 422
    data = res.json()
    err_msg = data.get("error", {}).get("message") or data.get("detail", "")
    assert "unreadable" in err_msg.lower()


def test_normalize_name_and_multiline_id_parsing():
    """Tests name cleanup and multi-line Philippine ID name field joining."""
    ocr_service = IdOcrService()
    assert ocr_service.normalize_name("VALENCIA, FAITH ATIENZA") == "FAITH ATIENZA VALENCIA"
    assert ocr_service.normalize_name("NAME: JUAN DELA CRUZ") == "JUAN DELA CRUZ"
    assert ocr_service.normalize_name("PANGALAN: MARIA CLARA") == "MARIA CLARA"

    multiline_text = (
        "REPUBLIC OF THE PHILIPPINES\n"
        "Apelyido / Last Name\n"
        "VALENCIA\n"
        "Mga Pangalan / Given Names\n"
        "FAITH\n"
        "Gitnang Apelyido / Middle Name\n"
        "ATIENZA\n"
        "ID NO: 1234-5678-9012\n"
    )
    extracted = ocr_service._parse_fields_from_text(multiline_text, SupportedIdType.PHILIPPINE_NATIONAL_ID)
    assert extracted.full_name == "FAITH ATIENZA VALENCIA"
    assert "1234-5678-9012" in extracted.id_number


def test_scan_id_rejects_mismatched_id_type_and_identifies_actual_type(client):
    """Uploading a Driver's License when PhilSys is selected must return HTTP 422 identifying the mismatch."""
    ocr_service = IdOcrService()
    dl_image = ocr_service.generate_synthetic_id_image(
        full_name="CARLOS MENDOZA",
        dob="1992-03-10",
        id_number="D02-19-887766",
        address="SABANG, LIPA CITY",
        id_type=SupportedIdType.DRIVERS_LICENSE,
    )

    # 1. Wrong selection: PhilSys selected, Driver's License uploaded
    mismatch_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("dl.png", dl_image, "image/png")},
    )
    assert mismatch_res.status_code == 422
    err_data = mismatch_res.json()
    err_msg = err_data.get("error", {}).get("message") or err_data.get("detail", "")
    assert "mismatch" in err_msg.lower()
    assert "driver's license" in err_msg.lower()

    # 2. Matching selection: Driver's License selected
    match_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "DRIVERS_LICENSE"},
        files={"file": ("dl.png", dl_image, "image/png")},
    )
    assert match_res.status_code == 200
    body = match_res.json()
    assert body["extracted_data"]["detected_id_type"] == "DRIVERS_LICENSE"
    assert "Driver's License" in body["extracted_data"]["detected_id_label"]


def test_verify_face_distinguishes_unclear_mismatch_and_allows_repeat_capture(client, monkeypatch):
    """Unclear captures return 422, mismatched faces return 400, and repeating with a matching face succeeds."""
    from app.core.config import settings
    from app.modules.identity_verification.services.face_matching_service import FaceMatchingService

    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)

    ocr_service = IdOcrService()
    sample_id = ocr_service.generate_synthetic_id_image(
        full_name="ELENA REYES",
        dob="1994-11-05",
        id_number="5555-6666-7777-8888",
        address="PUROK 1, SABANG",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )

    scan_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("id.png", sample_id, "image/png")},
    )
    assert scan_res.status_code == 200
    temp_id = scan_res.json()["temp_verification_id"]

    matcher = FaceMatchingService()
    blank_face = matcher.generate_blank_fixture()
    _, _, other_face = matcher.generate_test_face_fixtures()

    # 1. Unclear / blank capture -> 422
    unclear_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files={"live_face": ("blank.png", blank_face, "image/png")},
    )
    assert unclear_res.status_code == 422
    unclear_body = unclear_res.json()
    unclear_msg = unclear_body.get("error", {}).get("message") or unclear_body.get("detail", "")
    assert "unclear" in unclear_msg.lower()

    # 2. Mismatched face -> 400
    mismatch_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files={"live_face": ("other.png", other_face, "image/png")},
    )
    assert mismatch_res.status_code == 400
    mismatch_body = mismatch_res.json()
    mismatch_msg = mismatch_body.get("error", {}).get("message") or mismatch_body.get("detail", "")
    assert "does not match" in mismatch_msg.lower()

    # 3. Repeat face capture with matching face on the same session -> 200
    retry_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files={"live_face": ("match.png", sample_id, "image/png")},
    )
    assert retry_res.status_code == 200
    retry_body = retry_res.json()
    assert retry_body["status"] == "VERIFIED"
    assert "matches" in retry_body["message"].lower()


def test_verify_face_accepts_multiple_captured_facial_images(client):
    """Verify-face should accept primary live face plus additional pose images for registration."""
    ocr_service = IdOcrService()
    sample_id = ocr_service.generate_synthetic_id_image(
        full_name="ANA REYES",
        dob="1997-02-14",
        id_number="5555-6666-7777-8888",
        address="PUROK 4, SABANG",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )

    scan_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("test_id.png", sample_id, "image/png")},
    )
    assert scan_res.status_code == 200
    temp_id = scan_res.json()["temp_verification_id"]

    verify_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files=[
            ("live_face", ("live.png", sample_id, "image/png")),
            ("additional_faces", ("pose_1.png", sample_id, "image/png")),
            ("additional_faces", ("pose_2.png", sample_id, "image/png")),
        ],
    )
    assert verify_res.status_code == 200
    verify_data = verify_res.json()
    assert verify_data["status"] == "VERIFIED"
    assert verify_data["captured_images_count"] == 3
    assert "do not automatically guarantee" in verify_data["limitations_notice"].lower()


def test_verify_face_purges_expired_temp_id_artifacts(client, db_session):
    """Expired verification sessions must return 410 and purge ephemeral temp ID image bytes."""
    from datetime import datetime, timedelta, timezone
    from app.api.v1.endpoints import identity_verification as iv_ep
    from app.core.security import hash_token
    from app.modules.identity_verification.models import IdentityVerification

    ocr_service = IdOcrService()
    sample_id = ocr_service.generate_synthetic_id_image(
        full_name="EXPIRED USER",
        dob="1991-01-10",
        id_number="7777-8888-9999-0000",
        address="PUROK 2, SABANG",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )
    scan_res = client.post(
        "/api/v1/identity-verification/scan-id",
        data={"id_type": "PHILIPPINE_NATIONAL_ID"},
        files={"file": ("expired.png", sample_id, "image/png")},
    )
    assert scan_res.status_code == 200
    temp_id = scan_res.json()["temp_verification_id"]
    assert temp_id in iv_ep._TEMP_ID_IMAGES

    rec = db_session.query(IdentityVerification).filter(
        IdentityVerification.verification_token_hash == hash_token(temp_id)
    ).one()
    rec.token_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()

    verify_res = client.post(
        "/api/v1/identity-verification/verify-face",
        data={"temp_verification_id": temp_id},
        files={"live_face": ("live.png", sample_id, "image/png")},
    )
    assert verify_res.status_code == 410
    assert temp_id not in iv_ep._TEMP_ID_IMAGES
    assert not (iv_ep.TEMP_VERIFICATION_DIR / f"{temp_id}.bin").exists()
