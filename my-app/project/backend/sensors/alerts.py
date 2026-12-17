import logging

from django.contrib.auth import get_user_model
from django.conf import settings
from django.core.cache import cache
from django.db import transaction

from accounts.telegram import send_telegram_message
from .models import AlertState, Reading

logger = logging.getLogger(__name__)

CACHE_RELAY_2 = "hydroverde_relay_2"
CACHE_RELAY_4 = "hydroverde_relay_4"
CACHE_CONTROL_MODE = "hydroverde_control_mode"


def send_telegram_alert(message):
    if not settings.TELEGRAM_BOT_TOKEN:
        logger.error("Telegram alert not sent: TELEGRAM_BOT_TOKEN is not configured.")
        return False

    recipients = set(
        get_user_model()
        .objects.filter(telegram_chat_id__isnull=False)
        .exclude(telegram_chat_id="")
        .values_list("telegram_chat_id", flat=True)
    )
    if settings.TELEGRAM_CHAT_ID.strip():
        recipients.add(settings.TELEGRAM_CHAT_ID.strip())
    if not recipients:
        logger.error("Telegram alert not sent: no Telegram recipients are linked or configured.")
        return False

    delivered = False
    for chat_id in recipients:
        if send_telegram_message(chat_id, message):
            delivered = True
    return delivered


def _update_state(alert_type, should_be_active):
    state, _ = AlertState.objects.select_for_update().get_or_create(alert_type=alert_type)
    if state.active == should_be_active:
        return False

    state.active = should_be_active
    state.save(update_fields=("active", "updated_at"))
    return should_be_active


def _update_automatic_fans():
    if cache.get(CACHE_CONTROL_MODE, "Manual") != "Automatic":
        return

    water_temperature = Reading.objects.filter(
        water_temperature__isnull=False,
    ).first()
    if water_temperature is None:
        water_temperature = Reading.objects.filter(
            device_id__in=settings.WATER_TEMPERATURE_DEVICE_IDS,
            temperature__isnull=False,
        ).first()
    if water_temperature is not None:
        water_temp_value = water_temperature.water_temperature
        if water_temp_value is None:
            water_temp_value = water_temperature.temperature
        cache.set(
            CACHE_RELAY_2,
            water_temp_value >= settings.RESERVOIR_FAN_WATER_TEMP_C,
            timeout=None,
        )

    air_temperature = (
        Reading.objects.filter(temperature__isnull=False)
        .exclude(device_id__in=settings.WATER_TEMPERATURE_DEVICE_IDS)
        .first()
    )
    humidity = Reading.objects.filter(humidity__isnull=False).first()
    if air_temperature is None and humidity is None:
        return

    fan_should_be_on = bool(cache.get(CACHE_RELAY_4, False))
    if air_temperature is not None:
        if air_temperature.temperature >= settings.EXHAUST_FAN_AIR_TEMP_C:
            fan_should_be_on = True
        elif (
            air_temperature.temperature <= settings.EXHAUST_FAN_AIR_TEMP_OFF_C
            and (
                humidity is None
                or humidity.humidity < settings.ALERT_HIGH_HUMIDITY_PERCENT
            )
        ):
            fan_should_be_on = False
    if (
        humidity is not None
        and humidity.humidity >= settings.ALERT_HIGH_HUMIDITY_PERCENT
    ):
        fan_should_be_on = True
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

        if (
            reading.temperature is not None
            and reading.device_id not in settings.WATER_TEMPERATURE_DEVICE_IDS
        ):
            active = reading.temperature >= settings.ALERT_HIGH_AIR_TEMP_C
            if _update_state("hot_air", active):
                alerts.append(
                    f"Air temperature is high: {reading.temperature:.1f}°C "
                    f"(alert at {settings.ALERT_HIGH_AIR_TEMP_C:.1f}°C)."
                )

    if alerts:
        send_telegram_alert("HydroVerde sensor alert:\n" + "\n".join(alerts))
    _update_automatic_fans()
