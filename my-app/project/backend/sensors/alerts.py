import json
import logging
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.cache import cache
from django.db import transaction

from .models import AlertState, Reading

logger = logging.getLogger(__name__)

CACHE_RELAY_4 = "hydroverde_relay_4"


def send_telegram_alert(message):
    token = settings.TELEGRAM_BOT_TOKEN
    chat_id = settings.TELEGRAM_CHAT_ID
    if not token or not chat_id:
        logger.error(
            "Telegram alert not sent: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured."
        )
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    request = Request(
        url,
        data=urlencode({"chat_id": chat_id, "text": message}).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=5) as response:
            result = json.loads(response.read())
    except HTTPError as error:
        logger.error("Telegram alert delivery failed with HTTP status %s.", error.code)
        return False
    except (URLError, TimeoutError) as error:
        logger.error("Telegram alert delivery failed (%s).", type(error).__name__)
        return False
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        logger.error("Telegram returned an invalid response (%s).", type(error).__name__)
        return False

    if not isinstance(result, dict) or result.get("ok") is not True:
        logger.error("Telegram rejected the alert request.")
        return False
    return True


def _update_state(alert_type, should_be_active):
    state, _ = AlertState.objects.select_for_update().get_or_create(alert_type=alert_type)
    if state.active == should_be_active:
        return False

    state.active = should_be_active
    state.save(update_fields=("active", "updated_at"))
    return should_be_active


def _update_exhaust_fan():
    water_temperature = Reading.objects.filter(
        water_temperature__isnull=False,
    ).first()
    if water_temperature is None:
        water_temperature = Reading.objects.filter(
            device_id__in=settings.WATER_TEMPERATURE_DEVICE_IDS,
            temperature__isnull=False,
        ).first()
    humidity = Reading.objects.filter(humidity__isnull=False).first()
    if water_temperature is None and humidity is None:
        return

    water_temp_value = None
    if water_temperature is not None:
        water_temp_value = water_temperature.water_temperature
        if water_temp_value is None:
            water_temp_value = water_temperature.temperature
    fan_should_be_on = (
        water_temp_value is not None
        and water_temp_value >= settings.ALERT_HIGH_WATER_TEMP_C
    ) or (
        humidity is not None
        and humidity.humidity >= settings.ALERT_HIGH_HUMIDITY_PERCENT
    )
    cache.set(CACHE_RELAY_4, fan_should_be_on, timeout=None)


def process_reading(reading):
    alerts = []
    with transaction.atomic():
        if reading.water_level is not None:
            state = AlertState.objects.select_for_update().filter(pk="low_water").first()
            threshold = (
                settings.ALERT_LOW_WATER_RECOVERY
                if state and state.active
                else settings.ALERT_LOW_WATER_THRESHOLD
            )
            active = (
                reading.water_level < threshold
                if state and state.active
                else reading.water_level <= threshold
            )
            if _update_state("low_water", active):
                alerts.append(
                    f"Water level is low: {reading.water_level:.1f}% "
                    f"(alert at or below {settings.ALERT_LOW_WATER_THRESHOLD:.1f}%)."
                )

        water_temp_value = reading.water_temperature
        if (
            water_temp_value is None
            and reading.device_id in settings.WATER_TEMPERATURE_DEVICE_IDS
        ):
            water_temp_value = reading.temperature
        if water_temp_value is not None:
            active = water_temp_value >= settings.ALERT_HIGH_WATER_TEMP_C
            if _update_state("hot_water", active):
                alerts.append(
                    f"Water temperature is hot: {water_temp_value:.1f}°C "
                    f"(alert at {settings.ALERT_HIGH_WATER_TEMP_C:.1f}°C)."
                )

        if reading.humidity is not None:
            active = reading.humidity >= settings.ALERT_HIGH_HUMIDITY_PERCENT
            if _update_state("high_humidity", active):
                alerts.append(
                    f"Humidity is too high: {reading.humidity:.1f}% "
                    f"(alert at {settings.ALERT_HIGH_HUMIDITY_PERCENT:.1f}%)."
                )

    if alerts:
        send_telegram_alert("HydroVerde sensor alert:\n" + "\n".join(alerts))
    _update_exhaust_fan()
