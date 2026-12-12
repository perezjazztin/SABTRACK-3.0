from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
from pathlib import Path
import re
from typing import Dict, Tuple
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from app.modules.notifications.service import email_service
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.config import settings
from app.modules.storage.models import StoredImage
from app.core.database import get_db
from app.core.security import (
    ROLE_PERMISSIONS,
    generate_csrf_token,
    generate_session_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.core.logging import logger
from app.core.websocket import ws_manager
from app.core.deps import (
    disable_cache,
    get_client_ip,
    get_current_session,
    get_current_user,
    require_role,
    verify_csrf,
)
from app.modules.identity.models import (
    Session as SessionModel,
    User,
    SecurityAuditLog,
    LoginThrottling,
    PasswordResetToken,
)
from app.modules.identity_verification.models import (
    IdentityVerification,
    SupportedIdType,
    VerificationStatus,
)
from app.modules.identity_verification.services.face_matching_service import FaceMatchingService
from app.modules.identity_verification.services.ocr_service import IdOcrService
from app.core.security import UserRole
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
)
from app.modules.identity.schemas import (
    DisplayNameUpdate,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    ResetPasswordRequest,
    ResidentialLocationUpdate,
    SessionUserResponse,
    SessionUserRead,
    UserRead,
    UserCreate,
    display_name_comparison_key,
)
from app.modules.reports.locations import resolve_residential_location

from app.modules.identity_verification.services.biometric_storage import read_template, remote_biometric_storage_configured, template_key

router = APIRouter()


def _raise_rate_limit_error(remaining_secs: int) -> None:
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Too many failed login attempts. Please wait {remaining_secs} seconds before retrying.",
        headers={"Retry-After": str(remaining_secs)},
    )


# Checks database for consecutive failed logins and raises HTTP 429 Too Many Requests if locked.
def _check_rate_limit(db: Session, ip: str, email: str) -> None:
    """Enforces login throttling to defend against brute-force attacks via persistent database records."""
    key_email = email.lower().strip()
    now = datetime.now(timezone.utc)
    stmt = select(LoginThrottling).where(
        LoginThrottling.ip_address == ip,
        LoginThrottling.email == key_email,
    )
    record = db.scalar(stmt)
    if record and record.locked_until:
        locked_until = record.locked_until
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if now < locked_until:
            remaining_secs = max(1, int((locked_until - now).total_seconds()))
            logger.warning("Throttled login attempt for %s from IP %s", email, ip)
            _raise_rate_limit_error(remaining_secs)
        else:
            # Lockout window passed, reset attempts
            record.attempt_count = 0
            record.locked_until = None
            db.commit()


# Increments failed login count and triggers lockout immediately once max attempts are reached.
def _record_login_failure(db: Session, ip: str, email: str) -> int | None:
    """Increments failed attempt count and returns lockout seconds if max attempts reached."""
    key_email = email.lower().strip()
    now = datetime.now(timezone.utc)
    stmt = select(LoginThrottling).where(
        LoginThrottling.ip_address == ip,
        LoginThrottling.email == key_email,
    )
    record = db.scalar(stmt)
    if not record:
        record = LoginThrottling(
            ip_address=ip,
            email=key_email,
            attempt_count=1,
            last_attempt_at=now,
        )
        db.add(record)
    else:
        record.attempt_count += 1
        record.last_attempt_at = now

    lockout_secs: int | None = None
    if record.attempt_count >= settings.LOGIN_MAX_ATTEMPTS:
        record.locked_until = now + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
        lockout_secs = settings.LOGIN_LOCKOUT_MINUTES * 60
    db.commit()
    return lockout_secs


# Clears throttle tracking record after successful credential verification.
def _reset_login_attempts(db: Session, ip: str, email: str) -> None:
    """Cleans up throttle records upon successful authentication."""
    key_email = email.lower().strip()
    stmt = select(LoginThrottling).where(
        LoginThrottling.ip_address == ip,
        LoginThrottling.email == key_email,
    )
    record = db.scalar(stmt)
    if record:
        db.delete(record)
        db.commit()


# Registers a new resident account, verifying required biometric token before provisioning.
@router.post(
    "/auth/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new resident user account",
)
def register(
    payload: UserCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> UserRead:
    clean_email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    # Validate identity verification token if provided
    verification_record = None
    enrollment_image = None
    if payload.verification_token is not None:
        if not payload.verification_token.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired identity verification token.",
            )
        token_hash = hash_token(payload.verification_token)
        verification_record = db.execute(
            select(IdentityVerification).where(IdentityVerification.verification_token_hash == token_hash).with_for_update()
        ).scalar_one_or_none()

        if not verification_record:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired identity verification token.",
            )

        if verification_record.status != VerificationStatus.VERIFIED or verification_record.user_id is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Identity verification token has already been consumed or is not verified.",
            )

        now = datetime.now(timezone.utc)
        expires = verification_record.token_expires_at
        if expires and expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires and now > expires:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Identity verification token has expired. Please verify your ID again.",
            )

        # Enforce name similarity guardrail with token-matching (handles middle name omissions & reordering)
        ocr_clean = (verification_record.ocr_full_name or "").strip().upper()
        sub_clean = payload.full_name.strip().upper()
        if ocr_clean:
            similarity = SequenceMatcher(None, sub_clean, ocr_clean).ratio()
            sub_tokens = set(re.findall(r"\w+", sub_clean))
            ocr_tokens = set(re.findall(r"\w+", ocr_clean))
            tokens_match = bool(sub_tokens and (sub_tokens.issubset(ocr_tokens) or ocr_tokens.issubset(sub_tokens)))
            token_overlap = len(sub_tokens & ocr_tokens) / max(len(sub_tokens), 1)

            if similarity < 0.70 and not tokens_match and token_overlap < 0.65:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Submitted full name differs significantly ({similarity:.0%}) from verified "
                        f"government ID ({verification_record.ocr_full_name}). Please ensure your entered name matches your ID."
                    ),
                )

        enrollment_image = db.get(StoredImage, f"pending-face/{token_hash}")
        if not enrollment_image or not enrollment_image.content:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The identity verification token has no saved face image. Please scan your ID and verify your face again.",
            )

    resolved_area_id, canonical_residential_location = resolve_residential_location(
        db,
        payload.area_id,
        payload.residential_location,
        sector_code=payload.sector_code,
    )

    new_user = User(
        email=clean_email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=UserRole.RESIDENT,
        area_id=resolved_area_id,
        residential_location=canonical_residential_location,
        is_active=True,
    )
    db.add(new_user)
    db.flush()
    if verification_record:
        verification_record.user_id = new_user.id
        verification_record.submitted_full_name = new_user.full_name
        verification_record.is_user_corrected = (
            new_user.full_name.upper() != verification_record.ocr_full_name.strip().upper()
        )
        db.add(StoredImage(key=f"face/{new_user.id}", content=enrollment_image.content))
        db.delete(enrollment_image)
        if pending_pose := db.get(StoredImage, f"pending-pose/{token_hash}"):
            db.delete(pending_pose)
    db.commit()
    db.refresh(new_user)

    admin_ids = get_active_user_ids_by_roles(db, [UserRole.BARANGAY_ADMIN])
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=UserRole.RESIDENT.value,
        event_type="USER_REGISTERED",
        entity_type="user",
        entity_id=new_user.id,
        dedup_key=f"user_registered:{new_user.id}",
        title=f"New Resident Registered: {new_user.full_name}",
        message=new_user.email,
    )
    staff_ids = get_active_user_ids_by_roles(db, [UserRole.BARANGAY_STAFF])
    create_notifications_for_users(
        db,
        staff_ids,
        module="users",
        sub_key=None,
        event_type="USER_REGISTERED",
        entity_type="user",
        entity_id=new_user.id,
        dedup_key=f"user_registered:{new_user.id}",
        title=f"New Resident Registered: {new_user.full_name}",
        message=new_user.email,
    )

    audit_entry = SecurityAuditLog(
        actor_id=new_user.id,
        event_type="RESIDENT_REGISTERED",
        ip_address=get_client_ip(request),
        details=f"Self-registered resident: {clean_email} (Resident ID: {payload.resident_id_num or 'N/A'})",
    )
    db.add(audit_entry)
    db.commit()

    send_welcome = email_service.send_welcome_email
    if settings.VERCEL:
        send_welcome(to_email=clean_email, full_name=new_user.full_name)
    else:
        background_tasks.add_task(send_welcome, to_email=clean_email, full_name=new_user.full_name)

    return new_user


@router.post(
    "/auth/login",
    response_model=SessionUserResponse,
    summary="User authentication and session establishment",
)
def login(
    credentials: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> SessionUserResponse:
    client_ip = get_client_ip(request)
    user_agent = request.headers.get("user-agent", "")[:255]
    clean_email = credentials.email.lower().strip()

    # Rate limiting check
    _check_rate_limit(db, client_ip, clean_email)

    stmt = select(User).where(User.email == clean_email)
    user = db.scalar(stmt)

    # Generic authentication failure message prevents account enumeration
    if not user or not verify_password(credentials.password, user.hashed_password):
        lockout_secs = _record_login_failure(db, client_ip, clean_email)

        audit_entry = SecurityAuditLog(
            actor_id=user.id if user else None,
            event_type="LOGIN_FAILED",
            ip_address=client_ip,
            details=f"Failed login attempt for email {clean_email}",
        )
        db.add(audit_entry)
        db.commit()

        if lockout_secs is not None:
            _raise_rate_limit_error(lockout_secs)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is archived and no longer has access. Contact barangay administration.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is currently inactive. Contact barangay administration.",
        )

    # Reset failed attempts upon successful authentication
    _reset_login_attempts(db, client_ip, clean_email)

    # Generate session tokens
    raw_session_token = generate_session_token()
    session_hash = hash_token(raw_session_token)
    csrf_token = generate_csrf_token()
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=settings.SESSION_EXPIRE_SECONDS)

    # Persist session to database
    new_session = SessionModel(
        session_id_hash=session_hash,
        user_id=user.id,
        csrf_token=csrf_token,
        ip_address=client_ip,
        user_agent=user_agent,
        expires_at=expires_at,
    )
    db.add(new_session)

    # Log successful login
    audit_entry = SecurityAuditLog(
        actor_id=user.id,
        event_type="LOGIN_SUCCESS",
        ip_address=client_ip,
        details=f"Session established via {user_agent}",
    )
    db.add(audit_entry)
    db.commit()

    # Set secure HttpOnly session cookie
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_session_token,
        max_age=settings.SESSION_EXPIRE_SECONDS,
        httponly=True,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        path="/",
    )

    # Set accessible CSRF cookie for client-side X-CSRF-Token header inclusion
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=settings.SESSION_EXPIRE_SECONDS,
        httponly=False,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        path="/",
    )

    permissions = ROLE_PERMISSIONS.get(user.role.value, [])

    return SessionUserResponse(
        user=SessionUserRead.model_validate(user),
        permissions=permissions,
        csrf_token=csrf_token,
    )


@router.post(
    "/auth/face-enrollment",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
    summary="Enroll a face for an existing verified resident",
)
async def enroll_face(
    request: Request,
    password: str = Form(..., max_length=128),
    id_type: SupportedIdType = Form(...),
    id_front: UploadFile = File(...),
    live_face: UploadFile = File(...),
    id_back: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if user.role != UserRole.RESIDENT:
        raise HTTPException(403, "Only residents can set up face login.")

    client_ip = get_client_ip(request)
    _check_rate_limit(db, client_ip, user.email)
    if not verify_password(password, user.hashed_password):
        if lockout := _record_login_failure(db, client_ip, user.email):
            _raise_rate_limit_error(lockout)
        raise HTTPException(400, "Your current password is incorrect.")
    _reset_login_attempts(db, client_ip, user.email)

    max_bytes = settings.MAX_UPLOAD_SIZE_BYTES
    front_bytes = await id_front.read(max_bytes + 1)
    face_bytes = await live_face.read(max_bytes + 1)
    back_bytes = await id_back.read(max_bytes + 1) if id_back else b""
    if not front_bytes or not face_bytes:
        raise HTTPException(400, "An ID photo and a live face capture are required.")
    if len(front_bytes) + len(back_bytes) + len(face_bytes) > max_bytes:
        raise HTTPException(413, "The images are too large. Please choose smaller ID photos.")

    ocr = IdOcrService()
    extracted = ocr.extract_id_data(front_bytes, id_type, back_bytes=back_bytes or None)
    if not extracted.is_readable or not extracted.is_type_match or extracted.id_number == "PHIL-DEMO-0001":
        raise HTTPException(422, "Use clear photos of the same type of ID you registered with.")

    verification = db.scalar(
        select(IdentityVerification).where(
            IdentityVerification.user_id == user.id,
            IdentityVerification.id_type == id_type,
            IdentityVerification.id_number_hash == extracted.id_number_hash,
            IdentityVerification.status == VerificationStatus.VERIFIED,
        ).with_for_update()
    )
    if not verification:
        raise HTTPException(403, "Use the same government ID you verified when you registered.")

    matcher = FaceMatchingService()
    face_bytes = ocr.strip_exif_metadata(face_bytes)
    result = matcher.compare_faces(ocr.strip_exif_metadata(front_bytes), face_bytes, is_id_comparison=True)
    if not result.is_match:
        raise HTTPException(422, f"Face enrollment failed. {result.details}")

    db.merge(StoredImage(key=f"face/{user.id}", content=face_bytes))
    if old_pose := db.get(StoredImage, f"pose/{user.id}"):
        db.delete(old_pose)
    db.add(SecurityAuditLog(
        actor_id=user.id,
        event_type="FACE_ENROLLED",
        ip_address=client_ip,
        details="Resident confirmed their password and verified their registered ID.",
    ))
    db.commit()
    return MessageResponse(message="Face login is set up. Use a fresh capture the next time you sign in.")


@router.post(
    "/auth/login-face",
    response_model=SessionUserResponse,
    summary="User biometric authentication via live facial verification",
)
async def login_with_face(
    request: Request,
    response: Response,
    email: str = Form(...),
    live_face: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> SessionUserResponse:
    client_ip = get_client_ip(request)
    user_agent = request.headers.get("user-agent", "")[:255]
    clean_email = email.lower().strip()

    # Rate limiting check
    _check_rate_limit(db, client_ip, clean_email)

    stmt = select(User).where(User.email == clean_email)
    user = db.scalar(stmt)

    if not user:
        lockout_secs = _record_login_failure(db, client_ip, clean_email)
        if lockout_secs is not None:
            _raise_rate_limit_error(lockout_secs)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No registered resident account found with this email address.",
        )

    if user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is archived and no longer has access. Contact barangay administration.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is currently inactive. Contact barangay administration.",
        )

    live_bytes = await live_face.read()
    if not live_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Captured live face image is empty.",
        )

    template_dir = settings.STORAGE_UPLOAD_DIR / "biometric_templates"
    template = db.get(StoredImage, f"face/{user.id}")
    legacy_template = template_dir / f"user_{user.id}.jpg"
    ref_bytes = template.content if template else None
    if ref_bytes is None and legacy_template.is_file():
        ref_bytes = legacy_template.read_bytes()
    remote_key = None
    if ref_bytes is None and remote_biometric_storage_configured():
        verification = db.scalars(
            select(IdentityVerification)
            .where(
                IdentityVerification.user_id == user.id,
                IdentityVerification.status == VerificationStatus.VERIFIED,
                IdentityVerification.verification_token_hash.is_not(None),
            )
            .order_by(IdentityVerification.id.desc())
        ).first()
        if verification:
            remote_key = (verification.id, verification.verification_token_hash)
            ref_bytes = read_template(template_key(*remote_key))
    if not ref_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No face is enrolled for this account. Sign in with your password, then open Profile and choose Set up face login.",
        )

    matcher = FaceMatchingService()
    result = matcher.compare_faces(ref_bytes, live_bytes, is_id_comparison=False)
    if not result.is_match and result.is_unclear:
        pose = db.get(StoredImage, f"pose/{user.id}")
        legacy_pose = template_dir / f"user_{user.id}_pose_1.jpg"
        pose_bytes = pose.content if pose else None
        if pose_bytes is None and template is None and remote_key is None and legacy_pose.is_file():
            pose_bytes = legacy_pose.read_bytes()
        if pose_bytes is None and remote_key:
            pose_bytes = read_template(template_key(*remote_key, 1))
        if pose_bytes:
            result = matcher.compare_faces(pose_bytes, live_bytes, is_id_comparison=False)

    if not result.is_match:
        lockout_secs = _record_login_failure(db, client_ip, clean_email)
        audit_entry = SecurityAuditLog(
            actor_id=user.id,
            event_type="LOGIN_FAILED_FACE",
            ip_address=client_ip,
            details=f"Facial biometric mismatch for {clean_email}: {result.details}",
        )
        db.add(audit_entry)
        db.commit()
        if lockout_secs is not None:
            _raise_rate_limit_error(lockout_secs)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Facial verification did not match your registered profile ({result.details}). Please retry with good lighting or sign in with your password.",
        )

    # Reset failed attempts upon successful authentication
    _reset_login_attempts(db, client_ip, clean_email)

    # Generate session tokens
    raw_session_token = generate_session_token()
    session_hash = hash_token(raw_session_token)
    csrf_token = generate_csrf_token()
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=settings.SESSION_EXPIRE_SECONDS)

    new_session = SessionModel(
        session_id_hash=session_hash,
        user_id=user.id,
        csrf_token=csrf_token,
        ip_address=client_ip,
        user_agent=user_agent,
        expires_at=expires_at,
    )
    db.add(new_session)

    audit_entry = SecurityAuditLog(
        actor_id=user.id,
        event_type="LOGIN_SUCCESS_FACE",
        ip_address=client_ip,
        details=f"Facial biometric session established via {user_agent}",
    )
    db.add(audit_entry)
    db.commit()

    # Set secure HttpOnly session cookie
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_session_token,
        max_age=settings.SESSION_EXPIRE_SECONDS,
        httponly=True,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        path="/",
    )

    # Set accessible CSRF cookie for client-side X-CSRF-Token header inclusion
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=settings.SESSION_EXPIRE_SECONDS,
        httponly=False,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        path="/",
    )

    permissions = ROLE_PERMISSIONS.get(user.role.value, [])

    return SessionUserResponse(
        user=SessionUserRead.model_validate(user),
        permissions=permissions,
        csrf_token=csrf_token,
    )


@router.post(
    "/auth/logout",
    response_model=MessageResponse,
    summary="Terminates active session and clears auth cookies",
)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    session: SessionModel = Depends(get_current_session),
    _csrf: None = Depends(verify_csrf),
) -> MessageResponse:
    # Log logout event
    audit_entry = SecurityAuditLog(
        actor_id=session.user_id,
        event_type="LOGOUT",
        ip_address=get_client_ip(request),
        details="User initiated logout",
    )
    db.add(audit_entry)

    # Delete session record from database
    revoked_session_id = session.id
    db.delete(session)
    db.commit()
    ws_manager.close_sessions_sync([revoked_session_id])

    # Clear both cookies
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(key=settings.CSRF_COOKIE_NAME, path="/")

    return MessageResponse(message="Successfully logged out.")


def _resolve_frontend_base_url(request: Request) -> str:
    origin = (request.headers.get("origin") or "").rstrip("/")
    allowed = {o.rstrip("/") for o in settings.CORS_ORIGINS}
    if origin and origin in allowed:
        return origin
    return settings.FRONTEND_URL.rstrip("/")


PASSWORD_RESET_EXPIRE_MINUTES = 30


@router.post(
    "/auth/forgot-password",
    response_model=MessageResponse,
    summary="Request a single-use password reset link via email",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> MessageResponse:
    clean_email = payload.email.lower().strip()
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please enter a valid email address.",
        )

    user = db.scalar(select(User).where(User.email == clean_email))
    if user and user.is_active and not user.is_archived:
        now = datetime.now(timezone.utc)
        # Invalidate prior unused reset tokens for this user
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        ).update({"used_at": now})

        raw_token = generate_session_token()
        reset_record = PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=PASSWORD_RESET_EXPIRE_MINUTES),
        )
        db.add(reset_record)
        db.add(
            SecurityAuditLog(
                actor_id=user.id,
                event_type="PASSWORD_RESET_REQUESTED",
                ip_address=get_client_ip(request),
                details=f"Password reset link issued for {clean_email}",
            )
        )
        db.commit()

        reset_url = f"{_resolve_frontend_base_url(request)}/forgot-password?token={raw_token}"
        send_reset = email_service.send_password_reset_email
        email_details = dict(
            to_email=user.email,
            full_name=user.full_name,
            reset_url=reset_url,
            reset_token=raw_token,
            expires_minutes=PASSWORD_RESET_EXPIRE_MINUTES,
        )
        if settings.VERCEL:
            send_reset(**email_details)
        else:
            background_tasks.add_task(send_reset, **email_details)

    # Generic response prevents user enumeration
    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post(
    "/auth/reset-password",
    response_model=MessageResponse,
    summary="Complete password reset with a valid single-use reset token",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    raw_token = payload.token.strip()
    token_record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(raw_token))
    )
    if not token_record or token_record.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or already used password reset token.",
        )

    now = datetime.now(timezone.utc)
    expires = token_record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has expired. Please request a new reset link.",
        )

    user = db.scalar(select(User).where(User.id == token_record.user_id))
    if not user or not user.is_active or user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account is unavailable for password reset.",
        )

    user.hashed_password = hash_password(payload.new_password)
    token_record.used_at = now

    # Revoke active sessions and clear login lockouts for this account
    db.query(SessionModel).filter(SessionModel.user_id == user.id).delete()
    db.query(LoginThrottling).filter(LoginThrottling.email == user.email).delete()
    db.add(
        SecurityAuditLog(
            actor_id=user.id,
            event_type="PASSWORD_RESET_COMPLETED",
            ip_address=get_client_ip(request),
            details=f"Password reset completed for {user.email}",
        )
    )
    db.commit()

    return MessageResponse(
        message="Password has been reset successfully. You can now sign in with your new password."
    )


@router.get(
    "/auth/me",
    response_model=SessionUserResponse,
    summary="Retrieve current authenticated user context",
    dependencies=[Depends(disable_cache)],
)
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
    session: SessionModel = Depends(get_current_session),
) -> SessionUserResponse:
    permissions = ROLE_PERMISSIONS.get(current_user.role.value, [])
    return SessionUserResponse(
        user=SessionUserRead.model_validate(current_user),
        permissions=permissions,
        csrf_token=session.csrf_token,
    )


@router.patch(
    "/auth/me/display-name",
    response_model=DisplayNameUpdate,
    summary="Update the authenticated resident's leaderboard display name",
    dependencies=[Depends(verify_csrf)],
)
def update_display_name(
    payload: DisplayNameUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
    expected_account_id: int | None = None,
) -> DisplayNameUpdate:
    # A browser tab may still be editing a profile after another tab switches accounts.
    if expected_account_id is not None and expected_account_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your signed-in account changed. Reopen your profile and try again.",
        )
    if payload.display_name is not None and (
        display_name_comparison_key(payload.display_name) == display_name_comparison_key(current_user.full_name)
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Choose a display name different from your full legal name.",
        )
    current_user.display_name = payload.display_name
    db.commit()
    return payload


@router.patch(
    "/auth/me/residential-location",
    response_model=SessionUserRead,
    summary="Update the authenticated resident's standardized residential area",
    dependencies=[Depends(verify_csrf)],
)
def update_residential_location(
    payload: ResidentialLocationUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
    expected_account_id: int | None = None,
) -> SessionUserRead:
    if expected_account_id is not None and expected_account_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your signed-in account changed. Reopen your profile and try again.",
        )

    resolved_area_id, canonical_residential_location = resolve_residential_location(
        db,
        payload.area_id,
        payload.residential_location,
        sector_code=payload.sector_code,
    )
    current_user.area_id = resolved_area_id
    current_user.residential_location = canonical_residential_location
    db.expire(current_user, ["area"])
    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="RESIDENTIAL_LOCATION_UPDATED",
            ip_address=get_client_ip(request),
            details=f"Updated residential location to {canonical_residential_location} (area_id={resolved_area_id})",
        )
    )
    db.commit()
    db.refresh(current_user)
    return SessionUserRead.model_validate(current_user)
