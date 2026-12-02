import io
import pytest
from PIL import Image, ImageFilter
from app.core.config import settings
from app.modules.identity_verification.services.face_matching_service import FaceMatchingService

def test_face_matching_detects_similarity_and_rejects_dissimilar(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)
    service = FaceMatchingService()
    face_a_bytes, face_a_variant_bytes, face_b_bytes = service.generate_test_face_fixtures()
    
    match_result = service.compare_faces(face_a_bytes, face_a_variant_bytes)
    assert match_result.is_match is True
    assert match_result.is_unclear is False
    assert match_result.match_score >= 0.60
    
    mismatch_result = service.compare_faces(face_a_bytes, face_b_bytes)
    assert mismatch_result.is_match is False
    assert mismatch_result.is_unclear is False
    assert mismatch_result.match_score < 0.60

def test_face_matching_handles_image_without_faces(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)
    service = FaceMatchingService()
    blank_bytes = service.generate_blank_fixture()
    face_bytes, _, _ = service.generate_test_face_fixtures()
    
    result = service.compare_faces(face_bytes, blank_bytes)
    assert result.is_match is False
    assert result.is_unclear is True
    assert (
        "no face detected" in result.details.lower()
        or "face detection failed" in result.details.lower()
        or "blank" in result.details.lower()
        or "lacks any discernible human face" in result.details.lower()
    )

def test_face_matching_flags_blurry_capture_as_unclear(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)
    service = FaceMatchingService()
    face_bytes, _, _ = service.generate_test_face_fixtures()

    with Image.open(io.BytesIO(face_bytes)) as img:
        blurred = img.filter(ImageFilter.GaussianBlur(radius=12))
        buf = io.BytesIO()
        blurred.save(buf, format="PNG")
        blurry_bytes = buf.getvalue()

    result = service.compare_faces(face_bytes, blurry_bytes)
    assert result.is_match is False
    assert result.is_unclear is True
    assert "blurry" in result.details.lower() or "unclear" in result.details.lower()


def test_gemini_vision_never_flips_negative_or_low_confidence_login(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)
    service = FaceMatchingService()
    face_a, _, face_b = service.generate_test_face_fixtures()

    class _FakeResponse:
        def __init__(self, payload: dict):
            self.status_code = 200
            self._payload = payload

        def json(self):
            import json
            return {
                "candidates": [
                    {"content": {"parts": [{"text": json.dumps(self._payload)}]}}
                ]
            }

    # Case 1: AI says is_match=False with phrase containing "same person" -> must remain False
    monkeypatch.setattr(
        "httpx.Client.post",
        lambda self, *args, **kwargs: _FakeResponse(
            {
                "is_match": False,
                "is_unclear": False,
                "match_score": 0.30,
                "details": "Cannot confirm they are the same person due to nose and jaw differences.",
            }
        ),
    )
    res_neg = service.compare_faces(face_a, face_b, is_id_comparison=False)
    assert res_neg.is_match is False

    # Case 2: AI returns is_match=True but low confidence (< 0.75) for login -> rejected
    monkeypatch.setattr(
        "httpx.Client.post",
        lambda self, *args, **kwargs: _FakeResponse(
            {
                "is_match": True,
                "is_unclear": False,
                "match_score": 0.55,
                "details": "Uncertain match.",
            }
        ),
    )
    res_low = service.compare_faces(face_a, face_b, is_id_comparison=False)
    assert res_low.is_match is False
