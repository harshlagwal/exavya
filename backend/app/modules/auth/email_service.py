"""Transactional email delivery via Brevo REST API (never logs OTPs, HTML, or API keys)."""

import html
import ipaddress
import logging
from typing import Literal
from urllib.parse import urlparse

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)

BREVO_SMTP_URL = "https://api.brevo.com/v3/smtp/email"

OtpEmailPurpose = Literal["SIGNUP", "PASSWORD_RESET"]


def _is_public_https_url(raw_url: str) -> bool:
    """Return True only for public https:// URLs (blocks localhost, http, data, private IPs)."""
    candidate = raw_url.strip()
    if not candidate:
        return False
    try:
        parsed = urlparse(candidate)
    except ValueError:
        return False
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower().strip("[]")
    if host in {"localhost", "localhost.localdomain"} or host.endswith((".local", ".internal")):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            return False
    except ValueError:
        if "." not in host:
            return False
    return True


def _build_logo_html(email_logo_url: str) -> str:
    """Return centered Exavya logo image (or plain text fallback if URL is empty/non-public)."""
    cleaned = email_logo_url.strip()
    if _is_public_https_url(cleaned):
        safe_url = html.escape(cleaned, quote=True)
        return (
            f'<img src="{safe_url}" width="180" alt="exavya" '
            'style="display:block;margin:0 auto;width:180px;max-width:60%;height:auto;border:0" />'
        )
    return (
        '<span style="font-family:Arial,Helvetica,sans-serif;font-size:22px;'
        'font-weight:bold;letter-spacing:-0.4px;color:#0A1F4D;">exavya</span>'
    )


def _build_footer_links_html(public_site_url: str) -> str:
    """Return footer links using real frontend routes only when PUBLIC_SITE_URL is public HTTPS."""
    base = public_site_url.strip().rstrip("/")
    if not _is_public_https_url(base):
        return ""
    safe_base = html.escape(base, quote=True)
    link_style = "color:#64748B;text-decoration:none;"
    return (
        '<tr><td align="center" style="padding-bottom:8px;'
        'font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748B;">'
        f'<a href="{safe_base}/privacy" style="{link_style}">Privacy Policy</a>'
        " &middot; "
        f'<a href="{safe_base}/terms" style="{link_style}">Terms of Use</a>'
        " &middot; "
        f'<a href="{safe_base}/support" style="{link_style}">Help</a>'
        "</td></tr>"
    )


def build_otp_email_content(
    *,
    otp_code: str,
    purpose: OtpEmailPurpose,
    email_logo_url: str = "",
    public_site_url: str = "",
) -> tuple[str, str, str]:
    """Build (subject, html_content, text_content) for a 6-digit OTP verification email."""
    raw_code = otp_code.strip()
    safe_code = html.escape(raw_code, quote=True)

    if purpose == "PASSWORD_RESET":
        subject = "Reset your password - Exavya"
        heading = "Reset your password"
        intro = "Enter this code to reset the password for your Exavya candidate account."
    else:
        subject = "Verify your email - Exavya"
        heading = "Verify your email"
        intro = "Enter this code to verify your email address and continue setting up Exavya."

    logo_html = _build_logo_html(email_logo_url)
    footer_links_html = _build_footer_links_html(public_site_url)
    security_line = (
        "This code expires in 10 minutes. Exavya staff will never ask you for this code. "
        "If you didn't request it, ignore this email."
    )

    html_content = (
        "<!DOCTYPE html>"
        '<html lang="en">'
        "<head>"
        '<meta charset="utf-8" />'
        '<meta name="viewport" content="width=device-width,initial-scale=1.0" />'
        f"<title>{html.escape(subject)}</title>"
        "<style>"
        "@media only screen and (max-width:540px){"
        ".ex-card-pad{padding:24px !important;}"
        "}"
        "</style>"
        "</head>"
        '<body style="margin:0;padding:0;background-color:#F4F6FB;'
        'font-family:Arial,Helvetica,sans-serif;color:#0A1F4D;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="width:100%;background-color:#F4F6FB;">'
        "<tr>"
        '<td align="center" style="padding:36px 16px;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="width:100%;max-width:520px;background-color:#FFFFFF;'
        'border:1px solid #E2E8F0;border-top:3px solid #0055F0;border-radius:12px;">'
        "<tr>"
        '<td class="ex-card-pad" style="padding:40px;font-family:Arial,Helvetica,sans-serif;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">'
        # Centered Logo
        "<tr>"
        f'<td align="center" style="padding-bottom:28px;">{logo_html}</td>'
        "</tr>"
        # Centered Heading
        "<tr>"
        '<td align="center" style="padding-bottom:10px;'
        "font-family:Arial,Helvetica,sans-serif;font-size:22px;"
        f'font-weight:bold;line-height:28px;color:#0A1F4D;">{html.escape(heading)}</td>'
        "</tr>"
        # One Short Line
        "<tr>"
        '<td align="center" style="padding-bottom:24px;'
        "font-family:Arial,Helvetica,sans-serif;font-size:15px;"
        f'line-height:22px;color:#334155;">{html.escape(intro)}</td>'
        "</tr>"
        # Large 6-digit code in soft blue box (one copyable string, spaced via letter-spacing)
        "<tr>"
        '<td align="center" style="padding:18px 16px;background-color:#F0F5FF;'
        'border:1px solid #D6E4FF;border-radius:10px;">'
        '<span style="font-family:Arial,Helvetica,sans-serif;font-size:34px;'
        "font-weight:bold;letter-spacing:8px;line-height:40px;"
        f'color:#0055F0;">{safe_code}</span>'
        "</td>"
        "</tr>"
        # Security Notice
        "<tr>"
        '<td align="center" style="padding-top:24px;'
        "font-family:Arial,Helvetica,sans-serif;font-size:13px;"
        f'line-height:20px;color:#475569;">{html.escape(security_line)}</td>'
        "</tr>"
        # Footer
        "<tr>"
        '<td style="padding-top:28px;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="border-top:1px solid #E2E8F0;padding-top:18px;">'
        f"{footer_links_html}"
        '<tr><td align="center" style="padding-bottom:4px;'
        'font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748B;">'
        "&copy; 2026 Exavya. Assess. Verify. Advance."
        "</td></tr>"
        '<tr><td align="center" style="font-family:Arial,Helvetica,sans-serif;'
        'font-size:11px;color:#94A3B8;">'
        "This is an automated message."
        "</td></tr>"
        "</table>"
        "</td>"
        "</tr>"
        "</table>"
        "</td>"
        "</tr>"
        "</table>"
        "</td>"
        "</tr>"
        "</table>"
        "</body>"
        "</html>"
    )

    clean_base = public_site_url.strip().rstrip("/")
    links_text = ""
    if _is_public_https_url(clean_base):
        links_text = (
            f"Privacy Policy: {clean_base}/privacy\n"
            f"Terms of Use: {clean_base}/terms\n"
            f"Help: {clean_base}/support\n\n"
        )

    text_content = (
        f"exavya\n\n"
        f"{heading}\n\n"
        f"{intro}\n\n"
        f"{raw_code}\n\n"
        f"{security_line}\n\n"
        f"{links_text}"
        f"© 2026 Exavya. Assess. Verify. Advance.\n"
        f"This is an automated message."
    )

    return subject, html_content, text_content


async def send_otp_email_via_brevo(
    *,
    to_email: str,
    otp_code: str,
    purpose: OtpEmailPurpose,
    settings: Settings,
) -> bool:
    """Send a 6-digit OTP email through Brevo's transactional API.

    Returns True on success, False on misconfiguration or transient error.
    Never logs the OTP code, HTML content, or API key.
    """
    api_key = settings.brevo_api_key.get_secret_value().strip()
    sender_email = settings.brevo_sender_email.strip()
    sender_name = settings.brevo_sender_name.strip() or "Exavya"

    if not api_key or not sender_email:
        logger.warning(
            "Brevo email skipped (BREVO_API_KEY or BREVO_SENDER_EMAIL not configured) purpose=%s",
            purpose,
        )
        return False

    subject, html_content, text_content = build_otp_email_content(
        otp_code=otp_code,
        purpose=purpose,
        email_logo_url=settings.email_logo_url,
        public_site_url=settings.public_site_url,
    )

    payload = {
        "sender": {"name": sender_name, "email": sender_email},
        "to": [{"email": to_email}],
        "subject": subject,
        "htmlContent": html_content,
        "textContent": text_content,
    }
    headers = {
        "api-key": api_key,
        "accept": "application/json",
        "content-type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(BREVO_SMTP_URL, json=payload, headers=headers)
        if 200 <= resp.status_code < 300:
            logger.info(
                "Brevo OTP email dispatched purpose=%s status=%d", purpose, resp.status_code
            )
            return True
        logger.error(
            "Brevo OTP email failed purpose=%s status=%d",
            purpose,
            resp.status_code,
        )
        return False
    except httpx.HTTPError as exc:
        logger.error(
            "Brevo OTP email network error purpose=%s error=%s", purpose, type(exc).__name__
        )
        return False
