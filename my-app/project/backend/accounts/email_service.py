import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def send_password_reset_email(recipient, code):
    subject = "Your HydroVerde password reset code"
    message = (
        f"Your HydroVerde password reset code is {code}.\n\n"
        "The code expires in 10 minutes and can only be used once. "
        "If you did not request this, you can ignore this email."
    )

    if settings.DEBUG:
        return (
            send_mail(
                subject=subject,
                message=message,
                from_email=settings.BREVO_SENDER_EMAIL or settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient],
                fail_silently=False,
            )
            == 1
        )

    payload = json.dumps(
        {
            "sender": {
                "name": settings.BREVO_SENDER_NAME,
                "email": settings.BREVO_SENDER_EMAIL,
            },
            "to": [{"email": recipient}],
            "subject": subject,
            "textContent": message,
        }
    ).encode()
    request = Request(
        "https://api.brevo.com/v3/smtp/email",
        data=payload,
        headers={
            "api-key": settings.BREVO_API_KEY,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=10) as response:
            if 200 <= response.status < 300:
                return True
            logger.error("Brevo rejected the password reset email with HTTP status %s.", response.status)
    except HTTPError as error:
        logger.error("Brevo rejected the password reset email with HTTP status %s.", error.code)
    except (OSError, URLError, TimeoutError) as error:
        logger.error("Brevo email delivery failed (%s).", type(error).__name__)

    return False
