import json
import logging
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings

logger = logging.getLogger(__name__)


def send_telegram_message(chat_id, message):
    token = settings.TELEGRAM_BOT_TOKEN
    if not token:
        logger.error("Telegram message not sent: TELEGRAM_BOT_TOKEN is not configured.")
        return False

    request = Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=urlencode({"chat_id": str(chat_id), "text": message}).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=5) as response:
            result = json.loads(response.read())
    except HTTPError as error:
        logger.error("Telegram message delivery failed with HTTP status %s.", error.code)
        return False
    except (URLError, TimeoutError) as error:
        logger.error("Telegram message delivery failed (%s).", type(error).__name__)
        return False
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        logger.error("Telegram returned an invalid response (%s).", type(error).__name__)
        return False

    if not isinstance(result, dict) or result.get("ok") is not True:
        logger.error("Telegram rejected the message request.")
        return False
    return True
