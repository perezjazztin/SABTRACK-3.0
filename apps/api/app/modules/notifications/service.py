import os
import re
import smtplib
import ssl

import httpx
from datetime import datetime, timezone
from email.message import EmailMessage
from html import escape
from pathlib import Path
from typing import Optional

from app.core.config import settings
from app.core.logging import logger
from app.modules.announcements.sanitizer import render_safe_email_html


# Resilient notification service supporting live SMTP delivery and offline dev file simulation.
class EmailService:
    """Free and resilient email dispatch service supporting live SMTP and offline dev simulation.
    Rendered in Official LGU Memorandum (Formal Government Letterhead) layout.
    """

    def __init__(self) -> None:
        pass

    # Constructs standard sender display header string formatted as 'Name <email>'.
    def _get_sender(self) -> str:
        """Computes sender email header string formatted as 'Name <email>'."""
        sender_email = (settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "noreply@sabtrack.local").strip()
        sender_name = settings.SMTP_FROM_NAME or "SABTRACK - Barangay Sabang"
        return f"{sender_name} <{sender_email}>"

    @property
    def delivery_mode(self) -> str:
        if (settings.RESEND_API_KEY or "").strip() and (settings.SMTP_FROM_EMAIL or "").strip():
            return "resend"
        if settings.SMTP_ENABLED and (settings.SMTP_USER or "").strip() and settings.SMTP_PASSWORD:
            return "live_smtp"
        return "unconfigured" if settings.VERCEL or settings.ENVIRONMENT == "production" else "dev_simulator"

    def delivery_mode_for(self, to_email: str) -> str:
        domain = to_email.strip().lower().rpartition("@")[2]
        if domain.endswith((".test", ".local", ".invalid", ".localhost", ".example")) or domain in {
            "example.com", "example.org", "example.net",
        }:
            return "unconfigured" if settings.VERCEL or settings.ENVIRONMENT == "production" else "dev_simulator"
        return self.delivery_mode

    # Injects notification content into an official LGU memorandum HTML template.
    def render_base_email(
        self,
        title: str,
        preheader: str,
        body_html: str,
        memo_ref: str = "SB-2026-SWM-GEN",
        memo_to: str = "Concerned Citizen / Registered Resident",
        memo_subject: str = "Official Solid Waste Management Advisory",
    ) -> str:
        """Wraps body HTML in a formal Republic of the Philippines LGU Memorandum letterhead."""
        now = datetime.now(timezone.utc)
        date_str = now.strftime("%B %d, %Y")
        
        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title}</title>
  <style>
    body {{
      margin: 0;
      padding: 0;
      background-color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      color: #0f172a;
      -webkit-font-smoothing: antialiased;
    }}
    .wrapper {{
      width: 100%;
      background-color: #f1f5f9;
      padding: 32px 12px;
      box-sizing: border-box;
    }}
    .container {{
      max-width: 640px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06);
    }}
    .lgu-header {{
      background: #ffffff;
      padding: 28px 24px 20px 24px;
      text-align: center;
      border-bottom: 3px double #0F5132;
    }}
    .rep-heading {{
      margin: 0;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #64748b;
      font-weight: 600;
    }}
    .prov-heading {{
      margin: 2px 0 0 0;
      font-size: 12px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #334155;
      font-weight: 700;
    }}
    .brgy-title {{
      margin: 6px 0 0 0;
      font-size: 20px;
      font-weight: 900;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0F5132;
    }}
    .office-sub {{
      margin: 4px 0 0 0;
      font-size: 11px;
      color: #475569;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }}
    .memo-bar {{
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      padding: 16px 24px;
      font-size: 12px;
      line-height: 1.6;
    }}
    .content {{
      padding: 28px 24px;
      font-size: 14px;
      line-height: 1.7;
      color: #1e293b;
    }}
    .table-details {{
      width: 100%;
      border-collapse: collapse;
      margin: 18px 0;
      font-size: 13px;
    }}
    .table-details th {{
      background: #f0fdf4;
      color: #0F5132;
      font-weight: 700;
      text-align: left;
      padding: 10px 14px;
      border: 1px solid #bbf7d0;
      text-transform: uppercase;
      font-size: 11px;
      letter-spacing: 0.05em;
    }}
    .table-details td {{
      padding: 10px 14px;
      border: 1px solid #e2e8f0;
      color: #334155;
    }}
    .signoff-box {{
      margin-top: 32px;
      padding-top: 24px;
      border-top: 1px solid #e2e8f0;
    }}
    .footer {{
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 20px 24px;
      text-align: center;
      font-size: 11px;
      color: #64748b;
      line-height: 1.6;
    }}
  </style>
</head>
<body>
  <div style="display:none;font-size:1px;color:#333333;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    {preheader}
  </div>
  <div class="wrapper">
    <div class="container">
      
      <!-- Official LGU Memorandum Letterhead -->
      <div class="lgu-header">
        <p class="rep-heading">Republic of the Philippines</p>
        <p class="prov-heading">Province of Batangas &bull; City of Lipa</p>
        <h1 class="brgy-title">BARANGAY SABANG</h1>
        <p class="office-sub">Office of the Punong Barangay &bull; Barangay Sabang Solid Waste Governance</p>
      </div>

      <!-- Memorandum Routing Bar -->
      <div class="memo-bar">
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <tr>
            <td style="width: 100px; font-weight: bold; color: #0F5132; padding: 2px 0;">MEMORANDUM:</td>
            <td style="font-family: monospace; font-weight: bold; color: #0f172a; padding: 2px 0;">{memo_ref}</td>
            <td style="text-align: right; color: #64748b; padding: 2px 0;"><strong>DATE:</strong> {date_str}</td>
          </tr>
          <tr>
            <td style="font-weight: bold; color: #0F5132; padding: 2px 0;">FOR / TO:</td>
            <td colspan="2" style="font-weight: bold; color: #1e293b; padding: 2px 0;">{memo_to}</td>
          </tr>
          <tr>
            <td style="font-weight: bold; color: #0F5132; padding: 2px 0;">FROM:</td>
            <td colspan="2" style="color: #334155; padding: 2px 0;">Solid Waste Management Operations Committee &bull; SABTRACK System</td>
          </tr>
          <tr>
            <td style="font-weight: bold; color: #0F5132; padding: 2px 0;">SUBJECT:</td>
            <td colspan="2" style="font-weight: bold; color: #0F5132; padding: 2px 0;">{memo_subject}</td>
          </tr>
        </table>
      </div>

      <!-- Formal Body Content -->
      <div class="content">
        {body_html}

        <!-- Official Sign-Off Block -->
        <div class="signoff-box">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <tr>
              <td style="width: 50%; vertical-align: top;">
                <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase;">Dispatched by:</p>
                <p style="margin: 20px 0 2px 0; font-weight: bold; color: #0F5132; border-top: 1px solid #94a3b8; display: inline-block; padding-top: 4px; min-width: 180px;">SABTRACK Operations</p>
                <p style="margin: 0; font-size: 11px; color: #64748b;">Barangay Sabang SWM Unit</p>
              </td>
              <td style="width: 50%; vertical-align: top; text-align: right;">
                <p style="margin: 0; font-size: 11px; color: #64748b; text-transform: uppercase;">Attested by:</p>
                <p style="margin: 20px 0 2px 0; font-weight: bold; color: #0F5132; border-top: 1px solid #94a3b8; display: inline-block; padding-top: 4px; min-width: 180px;">Hon. Punong Barangay</p>
                <p style="margin: 0; font-size: 11px; color: #64748b;">Barangay Sabang, Lipa City</p>
              </td>
            </tr>
          </table>
        </div>
      </div>

      <!-- Academic & Privacy Footer -->
      <div class="footer">
        <p style="margin: 0 0 4px 0; font-weight: bold; color: #0F5132;">SABTRACK 3.0 &bull; Official Digital Governance Platform</p>
        <p style="margin: 0 0 6px 0; font-size: 11px; color: #64748b;">Batangas State University &ndash; The National Engineering University &bull; IT 313 Academic Mandate</p>
        <p style="margin: 0; font-size: 10px; color: #94a3b8;">
          In strict compliance with RA 10173 (Data Privacy Act of 2012). This memorandum is an automated official municipal advisory transmitted to registered stakeholders.
        </p>
      </div>

    </div>
  </div>
</body>
</html>"""

    def send_email(
        self,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: Optional[str] = None,
        reply_to: Optional[str] = None,
    ) -> bool:
        """Sends an email via live SMTP if enabled/configured, or saves offline HTML preview in dev mode."""
        clean_to = to_email.strip().lower()
        if not clean_to or "@" not in clean_to:
            logger.warning("Email dispatch skipped: invalid recipient '%s'", to_email)
            return False

        mode = self.delivery_mode_for(clean_to)
        if mode == "resend":
            payload = {
                "from": self._get_sender(),
                "to": [clean_to],
                "subject": subject,
                "html": html_body,
            }
            if text_body:
                payload["text"] = text_body
            if reply_to and "@" in reply_to:
                payload["reply_to"] = reply_to.strip()
            try:
                response = httpx.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {(settings.RESEND_API_KEY or '').strip()}"},
                    json=payload,
                    timeout=10.0,
                )
                response.raise_for_status()
                return True
            except httpx.HTTPError as exc:
                logger.error("Resend delivery failed: %s", exc)
                if not (settings.SMTP_ENABLED and (settings.SMTP_USER or "").strip() and settings.SMTP_PASSWORD):
                    return False

        # Live SMTP sending branch (strictly for real, routable domains)
        smtp_user = (settings.SMTP_USER or "").strip()
        if mode in {"live_smtp", "resend"} and settings.SMTP_ENABLED and smtp_user and settings.SMTP_PASSWORD:
            try:
                msg = EmailMessage()
                msg["Subject"] = subject
                msg["From"] = self._get_sender()
                msg["To"] = clean_to
                if reply_to and "@" in reply_to:
                    msg["Reply-To"] = reply_to.strip()

                plain_fallback = text_body or re.sub(r"<[^>]+>", " ", html_body)
                plain_fallback = " ".join(plain_fallback.split())
                msg.set_content(plain_fallback)
                msg.add_alternative(html_body, subtype="html")

                if settings.SMTP_PORT == 465:
                    context = ssl.create_default_context()
                    with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=15) as server:
                        server.login(smtp_user, settings.SMTP_PASSWORD)
                        server.send_message(msg)
                else:
                    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                        if settings.SMTP_USE_TLS:
                            context = ssl.create_default_context()
                            server.starttls(context=context)
                        server.login(smtp_user, settings.SMTP_PASSWORD)
                        server.send_message(msg)

                logger.info("Successfully dispatched live SMTP email to %s (Subject: %s)", clean_to, subject)
                return True
            except Exception as exc:
                logger.error("Failed to send email via SMTP to %s: %s", clean_to, exc)
                return False

        if settings.VERCEL or settings.ENVIRONMENT == "production":
            logger.warning("Email delivery unavailable for mode %s or recipient domain", mode)
            return False

        # Offline / Dev Simulation Branch (Zero Cost, No Credentials Needed)
        try:
            settings.STORAGE_EMAIL_DIR.mkdir(parents=True, exist_ok=True)
            timestamp_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
            safe_recipient = re.sub(r"[^a-zA-Z0-9_\-\.]", "_", clean_to)
            file_name = f"{timestamp_str}_{safe_recipient}.html"
            preview_path = settings.STORAGE_EMAIL_DIR / file_name

            # Prepend preview metadata bar
            annotated_html = f"""<!-- 
  [DEV EMAIL PREVIEW - OFFICIAL LGU MEMORANDUM]
  To: {clean_to}
  Subject: {subject}
  Sender: {self._get_sender()}
  Timestamp: {datetime.now(timezone.utc).isoformat()}
-->
{html_body}"""

            preview_path.write_text(annotated_html, encoding="utf-8")
            logger.info(
                "[DEV_EMAIL_SIMULATOR] Stored preview email for %s at %s (Subject: '%s')",
                clean_to,
                preview_path,
                subject,
            )
            return True
        except Exception as exc:
            logger.error("Failed to write offline simulated email preview: %s", exc)
            return False

    def send_schedule_reminder(
        self,
        to_email: str,
        resident_name: Optional[str],
        day_of_week: str,
        waste_type: str,
        collection_time: str,
        area_name: str,
        reminder_stage: str = "CONFIRMED",
        collection_date_str: Optional[str] = None,
    ) -> bool:
        """Dispatches collection schedule confirmation, day-before, or on-day reminder memorandum."""
        greeting_name = resident_name or "Concerned Resident"
        date_display = f"{day_of_week} ({collection_date_str})" if collection_date_str else day_of_week
        stage_key = (reminder_stage or "CONFIRMED").upper()

        stage_meta = {
            "DAY_BEFORE": (
                f"[REMINDER: TOMORROW] Waste Collection Notice: {day_of_week} ({waste_type})",
                f"Advance Reminder: {waste_type} pickup is scheduled TOMORROW ({date_display}) for {area_name}.",
                (
                    f"<strong>Advance Collection Reminder (Tomorrow):</strong> Please be advised that garbage collection "
                    f"for your designated sector in <strong>{area_name}</strong> is scheduled <strong>tomorrow, {date_display}</strong> "
                    f"({collection_time}). Kindly prepare and segregate your waste tonight."
                ),
            ),
            "ON_DAY": (
                f"[REMINDER: TODAY] Waste Collection Notice: {day_of_week} ({waste_type})",
                f"Collection Day Reminder: {waste_type} pickup is TODAY ({date_display}, {collection_time}) for {area_name}.",
                (
                    f"<strong>Collection Day Reminder (Today):</strong> Garbage collection for your designated sector in "
                    f"<strong>{area_name}</strong> is scheduled <strong>today, {date_display}</strong> from "
                    f"<strong>{collection_time}</strong>. Please place properly segregated bags curbside before pickup begins."
                ),
            ),
            "CONFIRMED": (
                f"[MEMORANDUM] Waste Collection Reminder Registered: {day_of_week} ({waste_type})",
                f"Official Memorandum: Scheduled {waste_type} pickup on {date_display} for {area_name}.",
                (
                    f"Please be formally advised that your automated collection reminder for <strong>{area_name}</strong> is active. "
                    f"You will automatically receive reminders <strong>the day before</strong> and <strong>on the day of collection</strong> "
                    f"(next scheduled pickup: <strong>{date_display}</strong>)."
                ),
            ),
        }
        subject, preheader, intro_html = stage_meta.get(stage_key, stage_meta["CONFIRMED"])
        memo_ref = f"SB-SWM-SCHED-{day_of_week[:3].upper()}"

        body_html = f"""
          <p>{intro_html}</p>
          
          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">Official Collection Details &bull; Schedule Specification</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 35%; font-weight: bold; background: #fafafa;">Designated Sector:</td>
                <td><strong>{area_name}</strong></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Collection Day:</td>
                <td><strong>{date_display}</strong></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Pickup Hours:</td>
                <td>{collection_time}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Waste Classification:</td>
                <td><span style="background: #0F5132; color: #ffffff; padding: 2px 8px; border-radius: 4px; font-weight: bold; font-size: 11px;">{waste_type}</span></td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 18px; font-weight: bold; color: #0F5132; font-size: 13px;">
            MUNICIPAL DIRECTIVES FOR COMPLIANCE:
          </p>
          <ol style="font-size: 13px; color: #334155; padding-left: 20px; line-height: 1.7;">
            <li><strong>Proper Segregation at Source:</strong> Mixed or unsegregated solid waste will strictly NOT be loaded by collection personnel pursuant to Republic Act 9003 and Barangay Ecological Solid Waste Ordinance.</li>
            <li><strong>Disposal Window:</strong> Curbside placement of garbage receptacles is permitted strictly within thirty (30) minutes prior to the scheduled pickup time.</li>
            <li><strong>Sanitary Containment:</strong> Waste receptacles and durable plastic sacks must be securely tied to prevent animal tampering, street scattering, and rainwater contamination.</li>
          </ol>

          <p style="margin-top: 20px; font-size: 13px; color: #475569;">
            For route adjustments, change advisories, or uncollected garbage reporting, kindly access the official 
            <strong>SABTRACK Resident Portal</strong>.
          </p>
        """

        full_html = self.render_base_email(
            title="Garbage Collection Schedule Advisory",
            preheader=preheader,
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{greeting_name} ({to_email})",
            memo_subject=f"Garbage Collection Schedule Timetable &bull; {area_name}",
        )
        return self.send_email(to_email, subject, full_html)

    def send_report_status_update(
        self,
        to_email: str,
        resident_name: Optional[str],
        report_id: int,
        new_status: str,
        previous_status: Optional[str] = None,
        remarks: Optional[str] = None,
        category: Optional[str] = None,
    ) -> bool:
        """Dispatches waste violation / uncollected trash report status update memorandum."""
        greeting_name = resident_name or "Reporting Resident"
        subject = f"[MEMORANDUM] Citizen Waste Incident Report #{report_id}: Status Updated to {new_status}"
        preheader = f"Official Memorandum: Status update on Report #{report_id} &mdash; {new_status}."
        memo_ref = f"SB-SWM-REP-{report_id}"

        status_colors = {
            "SUBMITTED": ("#e0f2fe", "#0369a1"),
            "UNDER_REVIEW": ("#fef3c7", "#b45309"),
            "IN_PROGRESS": ("#ede9fe", "#6d28d9"),
            "DISPATCHED": ("#ede9fe", "#6d28d9"),
            "RESOLVED": ("#dcfce7", "#15803d"),
            "REJECTED": ("#ffe4e6", "#be123c"),
        }
        bg_col, text_col = status_colors.get(new_status.upper(), ("#f1f5f9", "#334155"))

        body_html = f"""
          <p>This is an official administrative update regarding the community incident ticket 
          <strong>Report #{report_id}</strong> lodged through the SABTRACK Digital Governance platform.</p>

          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">Official Incident Investigation &amp; Resolution Tracking</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 35%; font-weight: bold; background: #fafafa;">Incident Reference:</td>
                <td><strong>Report #{report_id}</strong></td>
              </tr>
              {f'<tr><td style="font-weight: bold; background: #fafafa;">Incident Category:</td><td>{category}</td></tr>' if category else ''}
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Previous Status:</td>
                <td style="color: #64748b;">{previous_status or 'N/A'}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Official Current Status:</td>
                <td>
                  <span style="background: {bg_col}; color: {text_col}; padding: 3px 10px; border-radius: 4px; font-weight: bold; font-size: 12px; display: inline-block;">
                    {new_status}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Barangay Action / Remarks:</td>
                <td style="color: #1e293b; font-style: italic;">
                  "{remarks or 'Official field inspection completed by Barangay Sabang sanitation operations.'}"
                </td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 18px; font-size: 13px; color: #475569;">
            You may log in to the <strong>SABTRACK Resident Portal</strong> to inspect the immutable chronological action history, 
            view evidence photographs, and monitor awarded community engagement points.
          </p>
        """

        full_html = self.render_base_email(
            title=f"Incident Report #{report_id} Status Notice",
            preheader=preheader,
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{greeting_name} ({to_email})",
            memo_subject=f"Official Action Notice &bull; Incident Report #{report_id}",
        )
        return self.send_email(to_email, subject, full_html)

    def send_welcome_email(
        self,
        to_email: str,
        full_name: str,
    ) -> bool:
        """Dispatches official welcome and account accreditation memorandum to newly registered resident."""
        subject = "[MEMORANDUM] Resident Account Accreditation &bull; SABTRACK 3.0"
        preheader = f"Official Notice: Welcome to SABTRACK, {full_name}. Citizen account accredited."
        now_code = datetime.now(timezone.utc).strftime("%y%m%d")
        memo_ref = f"SB-SWM-REG-{now_code}"

        body_html = f"""
          <p>Greetings in good governance.</p>
          <p><strong>Welcome to SABTRACK 3.0!</strong> Please be officially informed that your citizen user account under the name <strong>{full_name}</strong> 
          has been successfully accredited in the <strong>SABTRACK Digital Solid Waste Governance Platform</strong> 
          of Barangay Sabang, Lipa City.</p>

          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">Accredited Citizen Profile &amp; Governance Privileges</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 35%; font-weight: bold; background: #fafafa;">Accredited Resident:</td>
                <td><strong>{full_name}</strong></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Linked Email:</td>
                <td style="font-family: monospace;">{to_email}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Jurisdiction:</td>
                <td>Barangay Sabang, Lipa City, Batangas</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Citizen Privileges:</td>
                <td>Route Schedules &bull; Violation Reporting &bull; SAB-Points Rewards &bull; EcoGabay AI</td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 18px; font-weight: bold; color: #0F5132; font-size: 13px;">
            PLATFORM CAPABILITIES AVAILABLE TO YOU:
          </p>
          <ul style="font-size: 13px; color: #334155; padding-left: 20px; line-height: 1.8;">
            <li><strong>Garbage Collection Timetables:</strong> Access verified Purok pickup hours and register for automated email route advisories.</li>
            <li><strong>Verified Citizen Reporting:</strong> Submit photographic evidence of uncollected garbage, illegal dumping, or environmental infractions with automated EXIF GPS scrubbing.</li>
            <li><strong>SAB-Points Civic Ledger:</strong> Earn accredited points for participating in community clean-up and segregation drives, redeemable for barangay civic rewards.</li>
            <li><strong>EcoGabay AI Assistant:</strong> Consult our bilingual conversational assistant for proper segregation rules and localized waste upcycling ideas.</li>
          </ul>

          <p style="margin-top: 20px; font-size: 13px; color: #475569;">
            We look forward to your active civic cooperation in preserving the ecological cleanliness and sustainable health of Barangay Sabang.
          </p>
        """

        full_html = self.render_base_email(
            title="Resident Account Accreditation Notice",
            preheader=preheader,
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{full_name} ({to_email})",
            memo_subject="Citizen Account Accreditation &amp; Solid Waste Governance Participation",
        )
        return self.send_email(to_email, subject, full_html)

    def send_announcement_notification(
        self,
        to_email: str,
        recipient_name: Optional[str],
        announcement_id: int,
        title: str,
        content: str,
        category: str,
        author_name: Optional[str] = None,
        is_pinned: bool = False,
    ) -> bool:
        """Dispatches official barangay announcement memorandum to a registered user."""
        greeting_name = escape(recipient_name or "Concerned Resident")
        clean_title = title.strip()
        safe_title = escape(clean_title)
        safe_content = render_safe_email_html(content)
        safe_author = escape(author_name or "Barangay Official")
        cat_upper = category.upper()

        category_styles = {
            "GENERAL": ("#e0f2fe", "#0369a1", "General Advisory"),
            "CLEANUP_DRIVE": ("#dcfce7", "#15803d", "Community Clean-Up Drive"),
            "HOLIDAY_SCHEDULE": ("#fef3c7", "#b45309", "Holiday Collection Shift"),
            "EMERGENCY": ("#ffe4e6", "#be123c", "Urgent Public Emergency"),
            "POLICY_UPDATE": ("#ede9fe", "#6d28d9", "RA 9003 Policy / Ordinance"),
        }
        bg_col, text_col, cat_label = category_styles.get(
            cat_upper, ("#f1f5f9", "#334155", escape(category))
        )

        prefix = "[URGENT ANNOUNCEMENT]" if cat_upper == "EMERGENCY" else "[ANNOUNCEMENT]"
        subject = f"{prefix} {clean_title}"
        preheader = f"Official Barangay Sabang Notice ({cat_label}): {clean_title}"
        memo_ref = f"SB-SWM-ANN-{announcement_id}"
        pinned_badge = (
            ' <span style="background: #fef3c7; color: #92400e; padding: 2px 8px; '
            'border-radius: 4px; font-weight: bold; font-size: 11px;">PINNED</span>'
            if is_pinned
            else ""
        )

        body_html = f"""
          <p>Greetings in good governance.</p>
          <p>Please be officially informed of a newly published announcement from <strong>Barangay Sabang</strong>:</p>

          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">Official Barangay Bulletin &bull; Notice #{announcement_id}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 30%; font-weight: bold; background: #fafafa;">Headline:</td>
                <td><strong>{safe_title}</strong>{pinned_badge}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Category:</td>
                <td>
                  <span style="background: {bg_col}; color: {text_col}; padding: 3px 10px; border-radius: 4px; font-weight: bold; font-size: 12px; display: inline-block;">
                    {cat_label}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Published By:</td>
                <td>{safe_author}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa; vertical-align: top;">Details:</td>
                <td style="color: #1e293b; line-height: 1.7;">{safe_content}</td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 20px; font-size: 13px; color: #475569;">
            You may view this bulletin and related waste collection advisories anytime in the
            <strong>SABTRACK Resident Portal</strong>.
          </p>
        """

        full_html = self.render_base_email(
            title=f"Barangay Announcement: {safe_title}",
            preheader=escape(preheader),
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{greeting_name} ({escape(to_email)})",
            memo_subject=f"{cat_label} &bull; {safe_title}",
        )
        return self.send_email(to_email, subject, full_html)

    def send_announcement_broadcast(
        self,
        recipients: list[tuple[str, Optional[str]]],
        announcement_id: int,
        title: str,
        content: str,
        category: str,
        author_name: Optional[str] = None,
        is_pinned: bool = False,
    ) -> int:
        """Broadcasts an announcement notification email to all active recipients."""
        sent_count = 0
        for to_email, full_name in recipients:
            try:
                if self.send_announcement_notification(
                    to_email=to_email,
                    recipient_name=full_name,
                    announcement_id=announcement_id,
                    title=title,
                    content=content,
                    category=category,
                    author_name=author_name,
                    is_pinned=is_pinned,
                ):
                    sent_count += 1
            except Exception as exc:
                logger.warning(
                    "Failed to dispatch announcement #%s email to %s: %s",
                    announcement_id,
                    to_email,
                    exc,
                )
        return sent_count

    def send_advisory_notification(
        self,
        to_email: str,
        recipient_name: Optional[str],
        advisory_id: int,
        title: str,
        message: str,
        advisory_type: str,
        area_name: Optional[str] = None,
        effective_date: Optional[str] = None,
        author_name: Optional[str] = None,
        is_cancelled: bool = False,
    ) -> bool:
        """Dispatches a route advisory broadcast or cancellation notice to a registered user."""
        greeting_name = escape(recipient_name or "Concerned Resident")
        clean_title = title.strip()
        safe_title = escape(clean_title)
        safe_message = escape(message.strip()).replace("\n", "<br>")
        safe_area = escape(area_name or "All Barangay Areas")
        safe_effective = escape(effective_date or "Effective immediately")
        safe_author = escape(author_name or "Barangay Official")
        type_upper = advisory_type.upper()

        advisory_styles = {
            "DELAY": ("#fef3c7", "#b45309", "Collection Delay"),
            "ROUTE_CHANGE": ("#ffe4e6", "#be123c", "Route Change"),
            "HOLIDAY_SUSPENSION": ("#e0f2fe", "#0369a1", "Holiday Suspension"),
            "SPECIAL_COLLECTION": ("#dcfce7", "#15803d", "Special Collection"),
        }
        bg_col, text_col, type_label = advisory_styles.get(
            type_upper, ("#f1f5f9", "#334155", escape(advisory_type.replace("_", " ")))
        )

        if is_cancelled:
            subject = f"[ADVISORY LIFTED] {clean_title}"
            preheader = f"Barangay Sabang route advisory removed ({type_label}): {clean_title}"
            intro_html = (
                "<p>Please be informed that the following <strong>Barangay Sabang</strong> "
                "route advisory has been <strong>removed / lifted</strong>:</p>"
            )
            closing_html = (
                "Standard waste collection guidance applies unless another active notice is posted "
                "in the <strong>SABTRACK Resident Portal</strong>."
            )
            header_label = f"Route Advisory Cleared &bull; Ref #{advisory_id}"
        else:
            subject = f"[ROUTE ADVISORY] {clean_title}"
            preheader = f"Barangay Sabang Route Advisory ({type_label}): {clean_title}"
            intro_html = (
                "<p>Please be officially informed of an active waste collection route advisory "
                "from <strong>Barangay Sabang</strong>:</p>"
            )
            closing_html = (
                "You may check live route advisories and collection timetables anytime in the "
                "<strong>SABTRACK Resident Portal</strong>."
            )
            header_label = f"Active Route Advisory &bull; Ref #{advisory_id}"

        memo_ref = f"SB-SWM-ADV-{advisory_id}"
        body_html = f"""
          <p>Greetings in good governance.</p>
          {intro_html}

          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">{header_label}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 30%; font-weight: bold; background: #fafafa;">Headline:</td>
                <td><strong>{safe_title}</strong></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Advisory Type:</td>
                <td>
                  <span style="background: {bg_col}; color: {text_col}; padding: 3px 10px; border-radius: 4px; font-weight: bold; font-size: 12px; display: inline-block;">
                    {type_label}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Affected Area:</td>
                <td>{safe_area}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Effective Date:</td>
                <td>{safe_effective}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Issued By:</td>
                <td>{safe_author}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa; vertical-align: top;">Details:</td>
                <td style="color: #1e293b; line-height: 1.7;">{safe_message}</td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 20px; font-size: 13px; color: #475569;">
            {closing_html}
          </p>
        """

        full_html = self.render_base_email(
            title=f"Route Advisory: {safe_title}",
            preheader=escape(preheader),
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{greeting_name} ({escape(to_email)})",
            memo_subject=f"{type_label} &bull; {safe_title}",
        )
        return self.send_email(to_email, subject, full_html)

    def send_advisory_broadcast(
        self,
        recipients: list[tuple[str, Optional[str]]],
        advisory_id: int,
        title: str,
        message: str,
        advisory_type: str,
        area_name: Optional[str] = None,
        effective_date: Optional[str] = None,
        author_name: Optional[str] = None,
        is_cancelled: bool = False,
    ) -> int:
        """Broadcasts a route advisory (or cancellation) email to affected active users."""
        sent_count = 0
        for to_email, full_name in recipients:
            try:
                if self.send_advisory_notification(
                    to_email=to_email,
                    recipient_name=full_name,
                    advisory_id=advisory_id,
                    title=title,
                    message=message,
                    advisory_type=advisory_type,
                    area_name=area_name,
                    effective_date=effective_date,
                    author_name=author_name,
                    is_cancelled=is_cancelled,
                ):
                    sent_count += 1
            except Exception as exc:
                logger.warning(
                    "Failed to dispatch advisory #%s email to %s: %s",
                    advisory_id,
                    to_email,
                    exc,
                )
        return sent_count

    def send_environmental_desk_inquiry(
        self,
        sender_name: str,
        sender_contact: str,
        category: str,
        message: str,
    ) -> tuple[bool, str]:
        """Forwards a citizen inquiry from the public Environmental Desk form to the website email."""
        desk_email = (settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "sabtrack.system@gmail.com").strip().lower()
        clean_name = sender_name.strip()
        clean_contact = sender_contact.strip()
        clean_category = category.strip()
        clean_message = message.strip()

        safe_name = escape(clean_name)
        safe_contact = escape(clean_contact)
        safe_category = escape(clean_category)
        safe_message = escape(clean_message).replace("\n", "<br>")

        subject = f"[ENVIRONMENTAL DESK INQUIRY] {clean_category} — {clean_name}"
        preheader = f"New Environmental Desk inquiry from {clean_name} ({clean_category})."
        now_code = datetime.now(timezone.utc).strftime("%y%m%d%H%M")
        memo_ref = f"SB-SWM-INQ-{now_code}"

        body_html = f"""
          <p>A resident or visitor has submitted an inquiry through the public <strong>SABTRACK Environmental Desk</strong> contact form.</p>

          <table class="table-details">
            <thead>
              <tr>
                <th colspan="2">Citizen Environmental Desk Inquiry Details</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="width: 30%; font-weight: bold; background: #fafafa;">Sender Name:</td>
                <td><strong>{safe_name}</strong></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Contact Info:</td>
                <td>{safe_contact}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Topic Category:</td>
                <td>
                  <span style="background: #dcfce7; color: #15803d; padding: 3px 10px; border-radius: 4px; font-weight: bold; font-size: 12px; display: inline-block;">
                    {safe_category}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa; vertical-align: top;">Inquiry Message:</td>
                <td style="color: #1e293b; line-height: 1.7;">{safe_message}</td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 18px; font-size: 13px; color: #475569;">
            Please respond directly to <strong>{safe_contact}</strong> during Barangay Sabang Environmental Desk office hours.
          </p>
        """

        full_html = self.render_base_email(
            title=f"Environmental Desk Inquiry: {safe_category}",
            preheader=escape(preheader),
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"Barangay Sabang Environmental Desk ({escape(desk_email)})",
            memo_subject=f"Environmental Desk Inquiry &bull; {safe_category}",
        )
        reply_to = clean_contact if ("@" in clean_contact and "." in clean_contact) else None
        sent = self.send_email(desk_email, subject, full_html, reply_to=reply_to)
        return sent, desk_email

    def send_password_reset_email(
        self,
        to_email: str,
        full_name: Optional[str],
        reset_url: str,
        reset_token: str,
        expires_minutes: int = 30,
    ) -> bool:
        """Dispatches a password reset memorandum containing a single-use link and token."""
        safe_name = escape((full_name or "Registered Resident").strip())
        safe_url = escape(reset_url, quote=True)
        safe_token = escape(reset_token)
        subject = "[SECURITY NOTICE] SABTRACK Password Reset Request"
        preheader = f"Reset your SABTRACK password. Link expires in {expires_minutes} minutes."
        memo_ref = f"SB-SEC-PWD-{datetime.now(timezone.utc).strftime('%y%m%d%H%M')}"

        body_html = f"""
          <p>Dear <strong>{safe_name}</strong>,</p>
          <p>We received a request to reset the password for your <strong>SABTRACK 3.0</strong> account.</p>

          <div style="margin: 22px 0; text-align: center;">
            <a href="{safe_url}" style="display: inline-block; background: #047857; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 28px; border-radius: 9999px;">
              Reset Account Password
            </a>
          </div>

          <table class="table-details">
            <tbody>
              <tr>
                <td style="width: 30%; font-weight: bold; background: #fafafa;">Reset Link:</td>
                <td style="word-break: break-all; font-size: 12px;"><a href="{safe_url}">{safe_url}</a></td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Reset Token:</td>
                <td style="font-family: monospace; font-size: 12px; word-break: break-all;">{safe_token}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; background: #fafafa;">Valid For:</td>
                <td>{expires_minutes} minutes (single use)</td>
              </tr>
            </tbody>
          </table>

          <p style="margin-top: 16px; font-size: 13px; color: #475569;">
            If you did not request a password reset, you can safely ignore this notice. Your existing password will remain unchanged.
          </p>
        """

        full_html = self.render_base_email(
            title="SABTRACK Password Reset",
            preheader=escape(preheader),
            body_html=body_html,
            memo_ref=memo_ref,
            memo_to=f"{safe_name} ({escape(to_email)})",
            memo_subject="Account Password Reset Request",
        )
        return self.send_email(to_email, subject, full_html)


email_service = EmailService()
