# =========================
# PENGIRIM EMAIL (Gmail SMTP, TLS port 587)
# =========================
import logging
import smtplib
from email.message import EmailMessage

from core.settings import get_settings

vLog = logging.getLogger("myffafin")


class MailError(Exception):
    pass


def send_mail(sTo: str, sSubject: str, sText: str, sHtml: str | None = None) -> None:
    vCfg = get_settings()
    if not vCfg.GMAIL_SENDER_EMAIL or not vCfg.GMAIL_APP_PASSWORD:
        raise MailError("Email sender is not configured")

    vMsg = EmailMessage()
    vMsg["From"] = f"MY FINANCE <{vCfg.GMAIL_SENDER_EMAIL}>"
    vMsg["To"] = sTo
    vMsg["Subject"] = sSubject
    vMsg.set_content(sText)
    if sHtml:
        vMsg.add_alternative(sHtml, subtype="html")

    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=10) as vSmtp:
            vSmtp.starttls()
            vSmtp.login(vCfg.GMAIL_SENDER_EMAIL, vCfg.GMAIL_APP_PASSWORD.replace(" ", ""))
            vSmtp.send_message(vMsg)
    except (smtplib.SMTPException, OSError) as vError:
        vLog.error(f"Mail | send failed to {sTo} | {vError!r}")
        raise MailError("Failed to send email") from vError
