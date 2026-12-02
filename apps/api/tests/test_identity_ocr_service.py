import pytest
from app.modules.identity_verification.services.ocr_service import IdOcrService
from app.modules.identity_verification.models import SupportedIdType

def test_ocr_service_strips_exif_and_parses_sample_id():
    service = IdOcrService()
    synthetic_id_bytes = service.generate_synthetic_id_image(
        full_name="JUAN DELA CRUZ",
        dob="1995-08-15",
        id_number="1234-5678-9012-3456",
        address="PUROK 2, BARANGAY SABANG, LIPA CITY",
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
    )
    result = service.extract_id_data(synthetic_id_bytes, SupportedIdType.PHILIPPINE_NATIONAL_ID)
    
    assert result.is_readable is True
    assert "JUAN DELA CRUZ" in result.full_name
    assert result.dob == "1995-08-15"
    assert result.id_number_masked.endswith("3456")
    assert len(result.id_number_hash) == 64

def test_ocr_service_rejects_unreadable_blank_image():
    service = IdOcrService()
    blank_image_bytes = service.generate_blank_image()
    result = service.extract_id_data(blank_image_bytes, SupportedIdType.PHILIPPINE_NATIONAL_ID)
    
    assert result.is_readable is False


def test_ocr_service_identifies_id_types_and_detects_mismatches():
    service = IdOcrService()

    # PhilSys vs Driver's License text heuristics
    dl_text = (
        "REPUBLIC OF THE PHILIPPINES\n"
        "LAND TRANSPORTATION OFFICE\n"
        "DRIVER'S LICENSE\n"
        "NAME: DELA CRUZ, JUAN\n"
        "LICENSE NO: D01-23-456789\n"
    )
    det_type, det_label = service.detect_id_type_from_text(dl_text)
    assert det_type == SupportedIdType.DRIVERS_LICENSE.value
    assert "Driver's License" in (det_label or "")

    mismatch = service._parse_fields_from_text(dl_text, SupportedIdType.PHILIPPINE_NATIONAL_ID)
    assert mismatch.is_readable is True
    assert mismatch.is_type_match is False
    assert mismatch.detected_id_type == SupportedIdType.DRIVERS_LICENSE.value
    assert "mismatch" in mismatch.details.lower()

    matched = service._parse_fields_from_text(dl_text, SupportedIdType.DRIVERS_LICENSE)
    assert matched.is_type_match is True
    assert matched.detected_id_type == SupportedIdType.DRIVERS_LICENSE.value

    # PhilSys / Passport / UMID / Other ID classification
    assert service.detect_id_type_from_text("PAMBANSANG PAGKAKAKILANLAN PHILSYS PSA PSN: 1234-5678-9012-3456")[0] == SupportedIdType.PHILIPPINE_NATIONAL_ID.value
    assert service.detect_id_type_from_text("DEPARTMENT OF FOREIGN AFFAIRS PASSPORT P<PHLDELA<CRUZ")[0] == SupportedIdType.PASSPORT.value
    assert service.detect_id_type_from_text("UNIFIED MULTI-PURPOSE ID CRN-0111-1234567-8 SSS")[0] == SupportedIdType.UMID.value
    assert service.detect_id_type_from_text("PHLPOST PHILIPPINE POSTAL ID CARD")[0] == "OTHER_ID"

    # Synthetic image carrying DRIVERS_LICENSE scanned as PASSPORT triggers mismatch
    dl_img = service.generate_synthetic_id_image(
        full_name="JUAN DELA CRUZ",
        dob="1995-08-15",
        id_number="D01-23-456789",
        address="LIPA CITY",
        id_type=SupportedIdType.DRIVERS_LICENSE,
    )
    img_mismatch = service.extract_id_data(dl_img, SupportedIdType.PASSPORT)
    assert img_mismatch.is_type_match is False
    assert img_mismatch.detected_id_type == SupportedIdType.DRIVERS_LICENSE.value


def test_ocr_extracts_all_four_fields_across_philippine_id_formats():
    service = IdOcrService()

    # Date normalization across formats
    assert service.normalize_dob("1995-08-15") == "1995-08-15"
    assert service.normalize_dob("08/15/1995") == "1995-08-15"
    assert service.normalize_dob("AUGUST 15, 1995") == "1995-08-15"
    assert service.normalize_dob("15 AUG 1995") == "1995-08-15"

    # Multi-line PhilSys text with bilingual labels & space-separated PCN
    philsys_text = (
        "REPUBLIC OF THE PHILIPPINES\n"
        "PAMBANSANG PAGKAKAKILANLAN\n"
        "PCN\n"
        "1234 5678 9012 3456\n"
        "Apelyido / Last Name\n"
        "DELA CRUZ\n"
        "Mga Pangalan / Given Names\n"
        "JUAN\n"
        "Gitnang Apelyido / Middle Name\n"
        "SANTOS\n"
        "Petsa ng Kapanganakan / Date of Birth\n"
        "AUGUST 15, 1995\n"
        "Tirahan / Address\n"
        "PUROK 3, BARANGAY SABANG\n"
        "LIPA CITY, BATANGAS\n"
    )
    parsed = service._parse_fields_from_text(philsys_text, SupportedIdType.PHILIPPINE_NATIONAL_ID)
    assert parsed.is_readable is True
    assert parsed.full_name == "JUAN SANTOS DELA CRUZ"
    assert parsed.dob == "1995-08-15"
    assert parsed.address == "PUROK 3, BARANGAY SABANG LIPA CITY, BATANGAS"
    assert parsed.id_number_masked == "****-****-3456"

    # Driver's License with License No. (period) and MM/DD/YYYY DOB
    dl_text = (
        "LAND TRANSPORTATION OFFICE\n"
        "DRIVER'S LICENSE\n"
        "NAME: REYES, MARIA CLARA\n"
        "DATE OF BIRTH: 05/20/1998\n"
        "ADDRESS: PUROK 1, SABANG, LIPA CITY\n"
        "LICENSE NO.: D02-19-887766\n"
    )
    parsed_dl = service._parse_fields_from_text(dl_text, SupportedIdType.DRIVERS_LICENSE)
    assert parsed_dl.is_readable is True
    assert parsed_dl.full_name == "MARIA CLARA REYES"
    assert parsed_dl.dob == "1998-05-20"
    assert parsed_dl.address == "PUROK 1, SABANG, LIPA CITY"
    assert parsed_dl.id_number_masked == "****-****-7766"


def test_ocr_enriches_missing_address_and_dob_from_back_of_id():
    import io
    from PIL import Image, ImageDraw
    from PIL.PngImagePlugin import PngInfo

    service = IdOcrService()
    # Front has name + ID number only (no DOB or Address)
    front_bytes = service.generate_synthetic_id_image(
        full_name="ELENA GARCIA",
        dob="",
        id_number="0111-2233445-6",
        address="",
        id_type=SupportedIdType.UMID,
    )
    # Build back image carrying DOB & Address
    back_img = Image.new("RGB", (600, 380), color=(240, 245, 240))
    draw = ImageDraw.Draw(back_img)
    draw.rectangle([(10, 10), (590, 370)], outline=(34, 139, 34), width=4)
    draw.text((30, 50), "ADDRESS: PUROK 4, SABANG, LIPA CITY", fill=(20, 20, 20))
    png_info = PngInfo()
    png_info.add_text(
        "comment",
        "DATE OF BIRTH: 1990-11-02\nADDRESS: PUROK 4, BARANGAY SABANG, LIPA CITY\n",
    )
    back_buf = io.BytesIO()
    back_img.save(back_buf, format="PNG", pnginfo=png_info)

    result = service.extract_id_data(
        front_bytes,
        SupportedIdType.UMID,
        back_bytes=back_buf.getvalue(),
    )
    assert result.is_readable is True
    assert result.full_name == "ELENA GARCIA"
    assert result.dob == "1990-11-02"
    assert result.address == "PUROK 4, BARANGAY SABANG, LIPA CITY"
    assert result.id_number_masked == "****-****-4456"
