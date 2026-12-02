from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_db
from app.core.deps import get_current_user, verify_csrf
from app.modules.identity.models import User, UserRole
from app.modules.notifications.schemas import (
    MarkAllReadRequest,
    MarkReadRequest,
    MarkReadResponse,
    NotificationListResponse,
    NotificationSummaryResponse,
)
from app.modules.notifications.service import email_service
from app.modules.notifications.user_notifications import (
    get_notification_summary,
    list_user_notifications,
    mark_all_notifications_read,
    mark_notification_read_by_id,
    mark_notifications_read,
)

router = APIRouter()


class TestEmailRequest(BaseModel):
    recipient_email: Optional[str] = None


class TestEmailResponse(BaseModel):
    success: bool
    message: str
    recipient: str
    mode: str
    smtp_host: Optional[str] = None


class EnvironmentalInquiryRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    contact: str = Field(..., min_length=3, max_length=255)
    category: str = Field(default="Schedule Inquiry", min_length=1, max_length=100)
    message: str = Field(..., min_length=3, max_length=3000)


class EnvironmentalInquiryResponse(BaseModel):
    success: bool
    message: str
    recipient: str


def require_staff_or_admin(user: User = Depends(get_current_user)) -> User:
    """Dependency verifying caller is either Barangay Staff or Barangay Admin."""
    if user.role not in [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden: Staff or Admin role required.",
        )
    return user


@router.get(
    "",
    response_model=NotificationListResponse,
    summary="List notifications for the authenticated user",
)
def list_my_notifications_endpoint(
    module: Optional[str] = Query(None, description="Filter by sidebar module"),
    sub_key: Optional[str] = Query(None, description="Filter by submenu bucket key"),
    unread_only: bool = Query(False, description="Only return unread notifications"),
    limit: int = Query(100, ge=1, le=250),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return list_user_notifications(
        db,
        current_user.id,
        module=module,
        sub_key=sub_key,
        unread_only=unread_only,
        limit=limit,
    )


@router.get(
    "/summary",
    response_model=NotificationSummaryResponse,
    summary="Get unread notification counts by module, submenu, and entity",
)
def get_notification_summary_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_notification_summary(db, current_user.id)


@router.post(
    "/{notification_id}/read",
    response_model=MarkReadResponse,
    summary="Mark a specific notification as read",
    dependencies=[Depends(verify_csrf)],
)
def mark_single_notification_read_endpoint(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = mark_notification_read_by_id(db, current_user.id, notification_id)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    return result


@router.post(
    "/mark-read",
    response_model=MarkReadResponse,
    summary="Mark matching notifications for the current user as read",
    dependencies=[Depends(verify_csrf)],
)
def mark_notifications_read_endpoint(
    payload: MarkReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return mark_notifications_read(db, current_user.id, payload)


@router.post(
    "/mark-all-read",
    response_model=MarkReadResponse,
    summary="Mark all unread notifications (optionally per module) as read",
    dependencies=[Depends(verify_csrf)],
)
def mark_all_notifications_read_endpoint(
    payload: Optional[MarkAllReadRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return mark_all_notifications_read(
        db,
        current_user.id,
        module=payload.module if payload else None,
        sub_key=payload.sub_key if payload else None,
    )


# POST endpoint testing email dispatch diagnostics across live SMTP or offline preview simulator.
@router.post(
    "/test-email",
    response_model=TestEmailResponse,
    summary="Send test diagnostic email (Staff/Admin only)",
)
def send_test_email_endpoint(
    payload: TestEmailRequest,
    current_user: User = Depends(require_staff_or_admin),
):
    """Sends a formatted diagnostic test email to verify SMTP configuration or offline preview simulator."""
    target_email = payload.recipient_email.strip().lower() if payload.recipient_email else current_user.email
    if not target_email or "@" not in target_email or "." not in target_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid recipient email address is required.",
        )

    subject = "[SABTRACK Test] Email Notification System Diagnostic"
    preheader = "Testing SABTRACK 3.0 notification dispatch system."
    body_html = f"""
      <h2 style="color: #0F5132; margin-top: 0; font-size: 18px;">Email System Diagnostic</h2>
      <p>This is a successful test email dispatched by <strong>{current_user.full_name}</strong> ({current_user.role.value}).</p>
      <div class="card-box">
        <p style="margin: 0 0 6px 0; font-weight: bold; color: #0F5132;">SYSTEM STATUS</p>
        <p style="margin: 4px 0;"><strong>Active Mode:</strong> {'Live SMTP (' + settings.SMTP_HOST + ')' if settings.SMTP_ENABLED and settings.SMTP_USER else 'Offline Local Preview Simulator'}</p>
        <p style="margin: 4px 0;"><strong>Recipient:</strong> {target_email}</p>
        <p style="margin: 4px 0;"><strong>Platform:</strong> SABTRACK 3.0 • Barangay Sabang</p>
      </div>
    """
    full_html = email_service.render_base_email("Diagnostic Test Email", preheader, body_html)
    sent = email_service.send_email(target_email, subject, full_html)

    mode = "live_smtp" if settings.SMTP_ENABLED and settings.SMTP_USER else "dev_simulator"
    msg = (
        f"Test email successfully dispatched via live SMTP to {target_email}."
        if mode == "live_smtp"
        else f"Test email generated in offline simulator and saved to {settings.STORAGE_EMAIL_DIR}."
    )

    return TestEmailResponse(
        success=sent,
        message=msg,
        recipient=target_email,
        mode=mode,
        smtp_host=settings.SMTP_HOST if mode == "live_smtp" else None,
    )


@router.post(
    "/inquiry",
    response_model=EnvironmentalInquiryResponse,
    summary="Submit public Environmental Desk inquiry to the website email",
)
def submit_environmental_inquiry_endpoint(payload: EnvironmentalInquiryRequest):
    """Forwards a citizen Environmental Desk inquiry directly to the website email address."""
    clean_name = payload.name.strip()
    clean_contact = payload.contact.strip()
    clean_category = payload.category.strip() or "General Feedback"
    clean_message = payload.message.strip()

    if not clean_name or not clean_contact or not clean_message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide your name, contact details, and inquiry message.",
        )

    sent, recipient = email_service.send_environmental_desk_inquiry(
        sender_name=clean_name,
        sender_contact=clean_contact,
        category=clean_category,
        message=clean_message,
    )
    if not sent:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to send your inquiry right now. Please try again later.",
        )

    return EnvironmentalInquiryResponse(
        success=True,
        message="Inquiry sent successfully to the Barangay Sabang Environmental Desk.",
        recipient=recipient,
    )
