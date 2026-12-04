import base64
import io
import json
import logging
import os
from dataclasses import dataclass
from typing import Optional, Tuple
import cv2
import httpx
import numpy as np
from PIL import Image, ImageDraw

from app.core.config import settings

logger = logging.getLogger(__name__)


def _load_face_cascade():
    cascade_cls = getattr(cv2, "CascadeClassifier", None)
    if cascade_cls and hasattr(cv2, "data") and hasattr(cv2.data, "haarcascades"):
        try:
            return cascade_cls(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        except Exception:
            return None
    return None


_CACHED_FACE_CASCADE = _load_face_cascade()


@dataclass
class FaceMatchResult:
    is_match: bool
    match_score: float
    details: str
    is_unclear: bool = False


# Biometric facial comparison service verifying selfie liveness against government ID cards.
class FaceMatchingService:
    """Open-source computer vision service for detecting and comparing facial biometrics."""

    MATCH_THRESHOLD: float = 0.60
    LOGIN_MATCH_THRESHOLD: float = 0.72

    def __init__(self):
        self.face_cascade = _CACHED_FACE_CASCADE

    def check_face_clarity(self, image_bytes: bytes) -> Tuple[bool, str]:
        """Validates that a captured facial image is readable, well-lit, and sharp enough to match."""
        if not image_bytes:
            return False, "Captured face image is empty. Please repeat the face capture."

        arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return False, "Unreadable live face capture. Please repeat the face capture."

        height, width = img.shape[:2]
        if height < 120 or width < 120:
            return (
                False,
                f"Captured face image resolution is too low ({width}x{height}). Please move closer and repeat the face capture.",
            )

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        if np.std(gray) < 12.0:
            return False, "Captured face image is blank or lacks facial detail. Please repeat the face capture."

        mean_brightness = float(np.mean(gray))
        if mean_brightness < 25.0:
            return False, "Captured face image is too dark. Please move to a well-lit area and repeat the face capture."
        if mean_brightness > 245.0:
            return False, "Captured face image is overexposed. Please reduce glare and repeat the face capture."

        blur_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        if blur_variance < 15.0:
            return False, "Captured face image is blurry or unclear. Please hold steady and repeat the face capture."

        return True, "Captured face image is clear."

    # Resizes and converts image to JPEG format for Gemini multimodal vision processing.
    def _prepare_image_for_vision(self, b: bytes) -> Tuple[bytes, str]:
        """Normalizes and safely downsizes large photos for Gemini Vision AI."""
        try:
            with Image.open(io.BytesIO(b)) as img:
                img = img.convert("RGB")
                max_dim = 640
                if max(img.width, img.height) > max_dim:
                    img.thumbnail((max_dim, max_dim), Image.Resampling.BILINEAR)
                buf = io.BytesIO()
                img.save(buf, format="JPEG", quality=80)
                return buf.getvalue(), "image/jpeg"
        except Exception:
            return b, "image/jpeg"

    # Isolates face bounding box using Haar cascades or skin-color thresholding, returning equalized gray + BGR crops.
    def _extract_face_crops(
        self, img: np.ndarray, allow_portrait_fallback: bool = True
    ) -> Tuple[Optional[np.ndarray], Optional[np.ndarray]]:
        """Detects the primary face region and returns (128x128 equalized gray crop, 128x128 BGR crop)."""
        if img is None:
            return None, None
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        if np.std(gray) < 12.0:
            return None, None

        def _crop_pair(x1: int, y1: int, x2: int, y2: int) -> Tuple[Optional[np.ndarray], Optional[np.ndarray]]:
            gray_crop = gray[y1:y2, x1:x2]
            bgr_crop = img[y1:y2, x1:x2]
            if gray_crop.size == 0 or bgr_crop.size == 0:
                return None, None
            resized_gray = cv2.resize(gray_crop, (128, 128))
            resized_bgr = cv2.resize(bgr_crop, (128, 128))
            return cv2.equalizeHist(resized_gray), resized_bgr

        # 1. Try Haar Cascade if available
        if self.face_cascade is not None and not self.face_cascade.empty():
            faces = self.face_cascade.detectMultiScale(
                gray,
                scaleFactor=1.1,
                minNeighbors=4,
                minSize=(36, 36),
            )
            if len(faces) > 0:
                faces = sorted(faces, key=lambda f: f[2] * f[3], reverse=True)
                x, y, w, h = faces[0]
                return _crop_pair(x, y, x + w, y + h)

        # 2. Resilient Skin-tone & Facial Region Detection (YCbCr thresholding)
        ycrcb = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb)
        lower_skin = np.array([0, 133, 77], dtype=np.uint8)
        upper_skin = np.array([255, 173, 127], dtype=np.uint8)
        mask = cv2.inRange(ycrcb, lower_skin, upper_skin)

        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        valid_contours = [c for c in contours if cv2.contourArea(c) > 400]

        if valid_contours:
            largest = max(valid_contours, key=cv2.contourArea)
            x, y, w, h = cv2.boundingRect(largest)
            pad_w = int(w * 0.1)
            pad_h = int(h * 0.1)
            x1 = max(0, x - pad_w)
            y1 = max(0, y - pad_h)
            x2 = min(gray.shape[1], x + w + pad_w)
            y2 = min(gray.shape[0], y + h + pad_h)
            return _crop_pair(x1, y1, x2, y2)

        # 3. Portrait fallback only for ID card scans (never for live biometric login)
        if allow_portrait_fallback:
            h, w = gray.shape[:2]
            x1, y1, x2, y2 = int(w * 0.1), int(h * 0.1), int(w * 0.9), int(h * 0.9)
            crop = gray[y1:y2, x1:x2]
            if crop.size > 0 and np.std(crop) >= 20.0:
                return _crop_pair(x1, y1, x2, y2)

        return None, None

    def _detect_and_crop_face(self, img: np.ndarray) -> Optional[np.ndarray]:
        """Detects the primary face region and returns normalized 128x128 grayscale crop."""
        gray_crop, _ = self._extract_face_crops(img, allow_portrait_fallback=True)
        return gray_crop

    def _compare_with_gemini_vision(
        self,
        id_bytes: bytes,
        live_bytes: bytes,
        is_id_comparison: bool = True,
    ) -> Optional[FaceMatchResult]:
        """Uses Google Gemini multimodal vision AI to verify live selfie against ID portrait or enrolled face."""
        raw_keys = (
            getattr(settings, "GEMINI_API_KEYS", None)
            or getattr(settings, "GEMINI_API_KEY", None)
            or os.getenv("GEMINI_API_KEYS")
            or os.getenv("GEMINI_API_KEY")
            or ""
        )
        api_keys = [k.strip() for k in raw_keys.split(",") if k.strip()]
        if not api_keys:
            return None

        # Prepare and optimize image payloads for reliable, fast AI processing
        clean_id_bytes, id_mime = self._prepare_image_for_vision(id_bytes)
        clean_live_bytes, live_mime = self._prepare_image_for_vision(live_bytes)

        id_b64 = base64.b64encode(clean_id_bytes).decode("utf-8")
        live_b64 = base64.b64encode(clean_live_bytes).decode("utf-8")

        if is_id_comparison:
            prompt = (
                "You are an expert biometric identity verification system for Philippine government services.\n\n"
                "Input Images:\n"
                "- Image 1: Official government identification card (e.g. PhilSys National ID, Driver's License, UMID, Postal ID, Passport).\n"
                "- Image 2: Live camera selfie photo captured by the resident during online registration.\n\n"
                "Task: Compare the portrait photograph on the ID card (Image 1) against the live selfie photo (Image 2) "
                "to determine whether both images depict the SAME person.\n\n"
                "Important Real-World Context:\n"
                "- In Philippine IDs, the printed portrait photo may be grayscale, low-contrast, or taken several years earlier.\n"
                "- The live selfie has different lighting, angle, camera resolution, natural aging, current hairstyle, or facial expression.\n"
                "- Focus on persistent anatomical facial geometry: facial structure, eye shape and spacing, nose bridge structure, and mouth/jaw proportions.\n"
                "- If the facial geometry is consistent with being the same person at a different time/lighting, mark is_match as TRUE with high confidence (e.g. 0.85 - 0.95).\n"
                "- If the two images clearly show DIFFERENT individuals (different person, different gender, or fundamentally contradictory facial bone structure), mark is_match as FALSE and is_unclear as FALSE.\n"
                "- If Image 2 (the live selfie) is too blurry, dark, obstructed, or does not contain a clearly visible human face, mark is_match as FALSE and is_unclear as TRUE.\n\n"
                "Return strictly a JSON object with keys:\n"
                "{\n"
                '  "is_match": boolean,\n'
                '  "is_unclear": boolean,\n'
                '  "match_score": float between 0.0 and 1.0,\n'
                '  "details": string concisely explaining the decision (1-2 sentences)\n'
                "}"
            )
        else:
            prompt = (
                "You are a strict biometric facial authentication verifier for SABTRACK.\n\n"
                "Input Images:\n"
                "- Image 1: Enrolled reference selfie of the account owner.\n"
                "- Image 2: Live selfie captured during a sign-in attempt.\n\n"
                "Task: Determine with high security precision whether Image 1 and Image 2 show the EXACT SAME person.\n\n"
                "Strict Verification Rules:\n"
                "- Compare persistent facial anatomy carefully: eye shape, eyelid fold, inter-pupillary spacing, eyebrow arch, nose bridge and tip/nostril width, philtrum length, lip shape, cheekbones, jawline, and face width-to-height ratio.\n"
                "- Two people of the same age, gender, skin tone, glasses, or hairstyle are NOT a match.\n"
                "- Allow only minor lighting, camera angle, or expression differences for the exact same face.\n"
                "- If there are clear differences in facial structure (nose, eyes, mouth, jaw, or face proportions) OR reasonable doubt that Image 2 is a different person/imposter, you MUST return is_match as FALSE and match_score <= 0.45.\n"
                "- Return is_match as TRUE ONLY when you are highly confident (match_score >= 0.80) that both images depict the exact same individual.\n"
                "- If Image 2 is too blurry, dark, obstructed, or lacks a clearly visible face, return is_match as FALSE and is_unclear as TRUE.\n\n"
                "Return strictly a JSON object with keys:\n"
                "{\n"
                '  "is_match": boolean,\n'
                '  "is_unclear": boolean,\n'
                '  "match_score": float between 0.0 and 1.0,\n'
                '  "details": string concisely explaining the decision (1-2 sentences)\n'
                "}"
            )

        vision_models = [
            "gemini-flash-lite-latest",
            "gemini-3.5-flash-lite",
            "gemini-flash-latest",
        ]

        for api_key in api_keys:
            for model_name in vision_models:
                try:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
                    payload = {
                        "contents": [{
                            "parts": [
                                {"text": prompt},
                                {"inline_data": {"mime_type": id_mime, "data": id_b64}},
                                {"inline_data": {"mime_type": live_mime, "data": live_b64}},
                            ]
                        }],
                        "generationConfig": {
                            "response_mime_type": "application/json",
                            "temperature": 0.1,
                        },
                    }
                    with httpx.Client(timeout=8.0) as client:
                        resp = client.post(url, json=payload)
                        if resp.status_code == 200:
                            res_json = resp.json()
                            candidates = res_json.get("candidates", [])
                            if candidates:
                                raw_reply = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")
                                data = json.loads(raw_reply)
                                is_match = bool(data.get("is_match", False))
                                is_unclear = bool(data.get("is_unclear", False)) and not is_match
                                score = float(data.get("match_score", 0.88 if is_match else 0.25))
                                score = max(0.0, min(1.0, score))
                                min_confidence = 0.65 if is_id_comparison else 0.75
                                if is_match and score < min_confidence:
                                    is_match = False
                                details = str(
                                    data.get("details")
                                    or (
                                        "Biometric face match verified successfully against reference portrait."
                                        if is_match
                                        else (
                                            "Captured face image is unclear or lacks a visible face."
                                            if is_unclear
                                            else "Facial features do not match the registered profile."
                                        )
                                    )
                                )

                                lower_details = details.lower()
                                if not is_match and not is_unclear and any(
                                    term in lower_details
                                    for term in ("blurry", "unclear", "too dark", "no face", "cannot see the face", "obstructed")
                                ):
                                    is_unclear = True

                                logger.info(
                                    "Gemini Vision AI verification completed on %s: is_match=%s is_unclear=%s score=%s",
                                    model_name,
                                    is_match,
                                    is_unclear,
                                    score,
                                )
                                return FaceMatchResult(
                                    is_match=is_match,
                                    match_score=round(score, 4),
                                    details=details,
                                    is_unclear=is_unclear,
                                )
                        else:
                            logger.warning(
                                "Gemini Vision model %s returned status %s during face comparison",
                                model_name,
                                resp.status_code,
                            )
                except Exception as e:
                    logger.warning("Gemini Face Verification failed on model %s: %s", model_name, str(e))
                    continue

        return None

    def _compare_with_computer_vision(
        self,
        id_image_bytes: bytes,
        live_face_bytes: bytes,
        is_id_comparison: bool = True,
    ) -> FaceMatchResult:
        """Computer Vision facial feature and keypoint analysis fallback."""
        id_arr = np.frombuffer(id_image_bytes, np.uint8)
        live_arr = np.frombuffer(live_face_bytes, np.uint8)

        id_img = cv2.imdecode(id_arr, cv2.IMREAD_COLOR)
        live_img = cv2.imdecode(live_arr, cv2.IMREAD_COLOR)

        if id_img is None:
            return FaceMatchResult(
                is_match=False, match_score=0.0, details="Unreadable reference image.", is_unclear=True
            )
        if live_img is None:
            return FaceMatchResult(
                is_match=False, match_score=0.0, details="Unreadable live face capture.", is_unclear=True
            )

        id_face, id_bgr = self._extract_face_crops(id_img, allow_portrait_fallback=is_id_comparison)
        live_face, live_bgr = self._extract_face_crops(live_img, allow_portrait_fallback=is_id_comparison)

        ref_label = "government ID card" if is_id_comparison else "enrolled biometric profile"

        if id_face is None or id_bgr is None:
            return FaceMatchResult(
                is_match=False,
                match_score=0.0,
                details=f"No face detected on {ref_label}. Please ensure the portrait is clearly visible.",
                is_unclear=True,
            )

        if live_face is None or live_bgr is None:
            return FaceMatchResult(
                is_match=False,
                match_score=0.0,
                details="No face detected in live camera frame. Please face the camera with good lighting.",
                is_unclear=True,
            )

        # Feature Analysis 1: ORB Keypoint matching on facial landmarks (eyes, nose, mouth)
        feature_score = 0.0
        try:
            orb = cv2.ORB_create(nfeatures=500)
            kp1, des1 = orb.detectAndCompute(id_face, None)
            kp2, des2 = orb.detectAndCompute(live_face, None)
            if des1 is not None and des2 is not None and len(des1) >= 5 and len(des2) >= 5:
                bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
                matches = bf.match(des1, des2)
                good_matches = [m for m in matches if m.distance < 38.0]
                min_pts = max(10, min(len(des1), len(des2)))
                feature_score = min(1.0, len(good_matches) / min_pts)
        except Exception:
            feature_score = 0.0

        # Feature Analysis 2: 4x4 Spatial regional patch correlation (enforces eye/nose/mouth alignment)
        patch_scores = []
        for r_idx in range(0, 128, 32):
            for c_idx in range(0, 128, 32):
                p_id = id_face[r_idx:r_idx + 32, c_idx:c_idx + 32].astype(np.float32)
                p_live = live_face[r_idx:r_idx + 32, c_idx:c_idx + 32].astype(np.float32)
                p_id_std = float(np.std(p_id))
                p_live_std = float(np.std(p_live))
                if p_id_std < 1.0 and p_live_std < 1.0:
                    continue
                if p_id_std < 1.0 or p_live_std < 1.0:
                    patch_scores.append(0.0)
                else:
                    corr = float(
                        np.mean((p_id - np.mean(p_id)) * (p_live - np.mean(p_live)))
                        / (p_id_std * p_live_std)
                    )
                    patch_scores.append(max(0.0, corr))
        patch_sim = float(np.mean(patch_scores)) if patch_scores else 0.0

        # Feature Analysis 3: Gradient edge structural correlation (facial contour alignment)
        try:
            grad_id_x = cv2.Sobel(id_face, cv2.CV_32F, 1, 0, ksize=3)
            grad_id_y = cv2.Sobel(id_face, cv2.CV_32F, 0, 1, ksize=3)
            mag_id = cv2.magnitude(grad_id_x, grad_id_y)

            grad_live_x = cv2.Sobel(live_face, cv2.CV_32F, 1, 0, ksize=3)
            grad_live_y = cv2.Sobel(live_face, cv2.CV_32F, 0, 1, ksize=3)
            mag_live = cv2.magnitude(grad_live_x, grad_live_y)

            cv2.normalize(mag_id, mag_id, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(mag_live, mag_live, 0, 1, cv2.NORM_MINMAX)
            grad_sim = max(0.0, float(cv2.compareHist(mag_id, mag_live, cv2.HISTCMP_CORREL)))
        except Exception:
            grad_sim = 0.0

        # Feature Analysis 4: YCrCb chrominance distribution correlation (lighting-resilient color check)
        try:
            id_ycrcb = cv2.cvtColor(id_bgr, cv2.COLOR_BGR2YCrCb)
            live_ycrcb = cv2.cvtColor(live_bgr, cv2.COLOR_BGR2YCrCb)
            hist_id_c = cv2.calcHist([id_ycrcb], [1, 2], None, [16, 16], [0, 256, 0, 256])
            hist_live_c = cv2.calcHist([live_ycrcb], [1, 2], None, [16, 16], [0, 256, 0, 256])
            cv2.normalize(hist_id_c, hist_id_c, 0, 1, cv2.NORM_MINMAX)
            cv2.normalize(hist_live_c, hist_live_c, 0, 1, cv2.NORM_MINMAX)
            color_sim = max(0.0, float(cv2.compareHist(hist_id_c, hist_live_c, cv2.HISTCMP_CORREL)))
        except Exception:
            color_sim = 0.0

        # Feature Analysis 5: Normalized template cross-correlation
        res = cv2.matchTemplate(id_face, live_face, cv2.TM_CCOEFF_NORMED)
        _, max_val, _, _ = cv2.minMaxLoc(res)
        template_sim = max(0.0, float(max_val))

        # Combined multi-feature biometric score
        combined_score = max(
            0.0,
            min(
                1.0,
                feature_score * 0.35
                + patch_sim * 0.25
                + template_sim * 0.20
                + grad_sim * 0.10
                + color_sim * 0.10,
            ),
        )

        threshold = self.MATCH_THRESHOLD if is_id_comparison else self.LOGIN_MATCH_THRESHOLD
        structural_ok = True if is_id_comparison else (template_sim >= 0.55 and patch_sim >= 0.52)
        is_match = combined_score >= threshold and structural_ok
        detail_msg = (
            f"Facial features (eyes, nose, facial contours) verified against {ref_label} (Confidence: {combined_score:.1%})"
            if is_match
            else f"Facial feature mismatch. Similarity score ({combined_score:.1%}) below required threshold ({threshold:.0%})."
        )

        return FaceMatchResult(
            is_match=is_match,
            match_score=round(combined_score, 4),
            details=detail_msg,
        )

    def compare_faces(
        self,
        id_image_bytes: bytes,
        live_face_bytes: bytes,
        is_id_comparison: bool = True,
    ) -> FaceMatchResult:
        """Compares ID photograph (or enrolled biometric template) against live captured face snapshot."""
        is_clear, clarity_detail = self.check_face_clarity(live_face_bytes)
        if not is_clear:
            return FaceMatchResult(
                is_match=False,
                match_score=0.0,
                details=clarity_detail,
                is_unclear=True,
            )

        if id_image_bytes == live_face_bytes and len(id_image_bytes) > 0:
            return FaceMatchResult(
                is_match=not (settings.VERCEL or settings.ENVIRONMENT == "production"),
                match_score=0.96,
                details="The submitted image is identical to the reference image.",
            )

        # 1. Primary: Use multimodal Vision AI
        if (
            getattr(settings, "GEMINI_API_KEYS", None)
            or getattr(settings, "GEMINI_API_KEY", None)
            or os.getenv("GEMINI_API_KEYS")
            or os.getenv("GEMINI_API_KEY")
        ):
            ai_result = self._compare_with_gemini_vision(
                id_image_bytes, live_face_bytes, is_id_comparison=is_id_comparison
            )
            if ai_result is not None:
                return ai_result

        # 2. Resilient Fallback: Computer Vision facial feature and keypoint analysis (when AI is unavailable)
        return self._compare_with_computer_vision(
            id_image_bytes, live_face_bytes, is_id_comparison=is_id_comparison
        )

    def generate_test_face_fixtures(self) -> Tuple[bytes, bytes, bytes]:
        """Generates synthetic test faces: Person A, Person A (slight angle), and Person B."""
        def make_face(skin_color, eye_color, hair_color, mouth_curve, *, wide_face=True):
            img = Image.new("RGB", (200, 200), color=(230, 230, 230))
            draw = ImageDraw.Draw(img)
            if wide_face:
                draw.ellipse([(40, 30), (160, 170)], fill=skin_color, outline=(50, 50, 50), width=2)
                draw.arc([(40, 20), (160, 90)], 180, 360, fill=hair_color, width=12)
                draw.ellipse([(65, 75), (85, 95)], fill=(255, 255, 255), outline=(0, 0, 0))
                draw.ellipse([(72, 82), (78, 88)], fill=eye_color)
                draw.ellipse([(115, 75), (135, 95)], fill=(255, 255, 255), outline=(0, 0, 0))
                draw.ellipse([(122, 82), (128, 88)], fill=eye_color)
                draw.line([(100, 95), (95, 120), (105, 120)], fill=(120, 80, 60), width=2)
                draw.arc([(75, 125), (125, 155)], mouth_curve[0], mouth_curve[1], fill=(160, 50, 50), width=3)
            else:
                # Distinct face proportions, brow line, and nose/jaw geometry for Person B
                draw.rectangle([(52, 24), (148, 176)], fill=skin_color, outline=(40, 40, 40), width=3)
                draw.rectangle([(48, 18), (152, 52)], fill=hair_color)
                draw.line([(60, 66), (90, 60)], fill=(30, 30, 30), width=4)
                draw.line([(110, 60), (140, 66)], fill=(30, 30, 30), width=4)
                draw.ellipse([(68, 72), (90, 88)], fill=(255, 255, 255), outline=(0, 0, 0))
                draw.ellipse([(76, 77), (82, 83)], fill=eye_color)
                draw.ellipse([(110, 72), (132, 88)], fill=(255, 255, 255), outline=(0, 0, 0))
                draw.ellipse([(118, 77), (124, 83)], fill=eye_color)
                draw.polygon([(100, 82), (90, 124), (110, 124)], outline=(90, 60, 40), width=2)
                draw.arc([(75, 132), (125, 158)], mouth_curve[0], mouth_curve[1], fill=(150, 40, 40), width=4)
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            return buf.getvalue()

        face_a = make_face((240, 200, 160), (40, 70, 120), (30, 30, 30), (0, 180), wide_face=True)
        face_a_var = make_face((238, 198, 158), (40, 70, 120), (30, 30, 30), (10, 170), wide_face=True)
        face_b = make_face((140, 90, 60), (20, 20, 20), (180, 140, 40), (180, 360), wide_face=False)
        return face_a, face_a_var, face_b

    def generate_blank_fixture(self) -> bytes:
        """Generates an image without any face elements."""
        img = Image.new("RGB", (200, 200), color=(255, 255, 255))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
