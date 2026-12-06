import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Register the HydroVerde Telegram webhook URL and secret with Telegram."

    def handle(self, *args, **options):
        token = settings.TELEGRAM_BOT_TOKEN
        webhook_url = settings.TELEGRAM_WEBHOOK_URL
        secret = settings.TELEGRAM_WEBHOOK_SECRET
        if not token or not webhook_url or not secret:
            raise CommandError(
                "Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, and a public HTTPS webhook URL."
            )
        if not webhook_url.startswith("https://"):
            raise CommandError("TELEGRAM_WEBHOOK_URL must use HTTPS.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", secret):
            raise CommandError("TELEGRAM_WEBHOOK_SECRET must use only letters, numbers, _ or -.")

        request = Request(
            f"https://api.telegram.org/bot{token}/setWebhook",
            data=urlencode(
                {
                    "url": webhook_url,
                    "secret_token": secret,
                    "allowed_updates": json.dumps(["message"]),
                }
            ).encode(),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=10) as response:
                result = json.loads(response.read())
        except HTTPError as error:
            raise CommandError(
                f"Telegram rejected webhook registration (HTTP {error.code})."
            ) from None
        except (URLError, TimeoutError) as error:
            raise CommandError(
                f"Could not reach Telegram ({type(error).__name__})."
            ) from None
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise CommandError("Telegram returned an invalid webhook response.") from None

        if not isinstance(result, dict) or result.get("ok") is not True:
            raise CommandError("Telegram rejected webhook registration.")
        self.stdout.write(self.style.SUCCESS("Telegram webhook registered."))
