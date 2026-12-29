"""Tests for Brevo OTP email template variants, logo fallback, footer links, and logging."""

import logging
from unittest.mock import AsyncMock, patch

import pytest
from app.core.config import Settings
from app.modules.auth.email_service import build_otp_email_content, send_otp_email_via_brevo

EMAIL_LOGO = "https://i.postimg.cc/wMfZBFft/exavya-logo-email.png"


@pytest.mark.parametrize(
    ("purpose", "expected_heading"),
    [
        ("SIGNUP", "Verify your email"),
        ("PASSWORD_RESET", "Reset your password"),
    ],
)
def test_otp_email_variants_with_email_logo_and_no_public_site_url(
    purpose: str, expected_heading: str
) -> None:
    subject, html_body, text_body = build_otp_email_content(
        otp_code="123456",
        purpose=purpose,  # type: ignore[arg-type]
        email_logo_url=EMAIL_LOGO,
        public_site_url="",
    )

    assert expected_heading in subject
    assert expected_heading in html_body
    assert "123456" in html_body
    assert "letter-spacing:8px" in html_body
    assert "This code expires in 10 minutes. Exavya staff will never ask you for this code." in (
        html_body
    )
    assert "&copy; 2026 Exavya. Assess. Verify. Advance." in html_body
    assert "This is an automated message." in html_body
    assert "max-width:520px" in html_body
    assert "border-top:3px solid #0055F0" in html_body
    assert "padding:40px" in html_body
    assert "padding:24px !important" in html_body
    assert "#F4F6FB" in html_body
    # Exact email logo image style
    assert f'src="{EMAIL_LOGO}"' in html_body
    assert 'width="180"' in html_body
    assert 'alt="exavya"' in html_body
    assert "display:block;margin:0 auto;width:180px;max-width:60%;height:auto;border:0" in (
        html_body
    )
    # Links hidden when PUBLIC_SITE_URL is empty
    assert "<a " not in html_body
    assert "/privacy" not in html_body

    # Plain text parity
    assert expected_heading in text_body
    assert "123456" in text_body
    assert "© 2026 Exavya. Assess. Verify. Advance." in text_body
    assert "This is an automated message." in text_body


def test_otp_email_text_fallback_when_logo_empty_or_non_public() -> None:
    for bad in ("", "http://example.com/logo.png", "https://localhost:5173/logo.png"):
        _, html_body, _ = build_otp_email_content(
            otp_code="123456",
            purpose="SIGNUP",
            email_logo_url=bad,
        )
        assert "<img" not in html_body
        assert "&#10003;" not in html_body  # No recreated logo mark
        assert ">exavya<" in html_body


def test_footer_links_rendered_for_public_https_site_url_and_hidden_for_localhost() -> None:
    _, html_pub, text_pub = build_otp_email_content(
        otp_code="123456",
        purpose="SIGNUP",
        email_logo_url=EMAIL_LOGO,
        public_site_url="https://exavya.example/",
    )
    assert 'href="https://exavya.example/privacy"' in html_pub
    assert 'href="https://exavya.example/terms"' in html_pub
    assert 'href="https://exavya.example/support"' in html_pub
    assert "https://exavya.example/privacy" in text_pub
    assert "https://exavya.example/terms" in text_pub
    assert "https://exavya.example/support" in text_pub

    _, html_local, text_local = build_otp_email_content(
        otp_code="123456",
        purpose="SIGNUP",
        email_logo_url=EMAIL_LOGO,
        public_site_url="http://localhost:5173",
    )
    assert "<a " not in html_local
    assert "localhost" not in text_local


@pytest.mark.asyncio
async def test_send_otp_email_never_logs_otp_or_html(caplog: pytest.LogCaptureFixture) -> None:
    settings = Settings(
        app_env="test",
        brevo_api_key="fake-brevo-key-never-log",
        brevo_sender_email="noreply@exavya.example",
        brevo_sender_name="Exavya",
        email_logo_url=EMAIL_LOGO,
    )
    mock_resp = AsyncMock()
    mock_resp.status_code = 201
    mock_client = AsyncMock()
    mock_client.post.return_value = mock_resp
    mock_client.__aenter__.return_value = mock_client
    mock_client.__aexit__.return_value = None

    with (
        caplog.at_level(logging.DEBUG),
        patch("app.modules.auth.email_service.httpx.AsyncClient", return_value=mock_client),
    ):
        ok = await send_otp_email_via_brevo(
            to_email="candidate@example.edu",
            otp_code="987654",
            purpose="SIGNUP",
            settings=settings,
        )

    assert ok is True
    assert "987654" not in caplog.text
    assert "fake-brevo-key-never-log" not in caplog.text
    assert "<table" not in caplog.text
