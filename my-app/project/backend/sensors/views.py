from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
import hmac

from django.conf import settings
from django.core.cache import cache
from rest_framework import generics, status
from rest_framework.authentication import TokenAuthentication
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .alerts import CACHE_RELAY_2, CACHE_RELAY_4, process_reading
from .lorawan import parse_uplink
from .models import Reading
from .permissions import HasDeviceKey
from .serializers import ReadingSerializer


def save_and_broadcast(data, source, device_id=""):
    incoming = dict(data)
    if device_id:
        previous = Reading.objects.filter(device_id=device_id).first()
        if previous:
            for field in (
                "ph", "temperature", "water_temperature", "humidity", "water_level", "shade_net_active"
            ):
                if incoming.get(field) is None:
                    incoming[field] = getattr(previous, field)
    s = ReadingSerializer(data=incoming)
    s.is_valid(raise_exception=True)
    reading = s.save(source=source, device_id=device_id)
    process_reading(reading)
    out = ReadingSerializer(reading).data
    async_to_sync(get_channel_layer().group_send)(
        "sensors", {"type": "push", "data": {"type": "reading", "reading": out}}
    )
    return out


class ReadingIngestView(APIView):
    """Device -> server over WiFi/HTTP. Saves the reading and pushes it live to every connected app."""

    authentication_classes = []
    permission_classes = [HasDeviceKey]

    def post(self, request):
        device_id = request.headers.get("X-Device-ID", "")
        return Response(save_and_broadcast(request.data, "direct", device_id), status=status.HTTP_201_CREATED)


class LoRaWANUplinkView(APIView):
    """Webhook target for The Things Network / ChirpStack uplinks."""

    authentication_classes = []
    permission_classes = [HasDeviceKey]

    def post(self, request):
        parsed = parse_uplink(request.data)
        if parsed is None:  # join/ack/etc: acknowledge so the network server doesn't retry
            return Response({"ignored": True})
        device_id, data = parsed
        return Response(save_and_broadcast(data, "lorawan", device_id), status=status.HTTP_201_CREATED)


class LatestReadingView(APIView):
    def get(self, request):
        r = Reading.objects.first()
        return Response(ReadingSerializer(r).data if r else None)


class ReadingHistoryView(generics.ListAPIView):
    """GET /api/readings/?limit=100  (newest first, max 1000)"""

    serializer_class = ReadingSerializer
    pagination_class = None

    def get_queryset(self):
        try:
            limit = min(int(self.request.query_params.get("limit", 100)), 1000)
        except ValueError:
            limit = 100
        return Reading.objects.all()[:limit]


CACHE_RELAY_1 = "hydroverde_relay_1"
CACHE_RELAY_3 = "hydroverde_relay_3"
CACHE_CONTROL_MODE = "hydroverde_control_mode"
CACHE_CONTROL_SCHEDULES = "hydroverde_control_schedules"


class ControlConfigView(APIView):
    """Shared control mode and device schedules for the app and ESP32."""

    authentication_classes = [TokenAuthentication]

    def get_permissions(self):
        key = self.request.headers.get("X-Device-Key", "")
        if key and hasattr(settings, "DEVICE_API_KEY"):
            if hmac.compare_digest(key, settings.DEVICE_API_KEY):
                return []
        if getattr(self.request, "auth", None) is not None:
            return []
        return [IsAuthenticated()]

    def get(self, request):
        mode = cache.get(CACHE_CONTROL_MODE, "Manual")
        schedules = cache.get(CACHE_CONTROL_SCHEDULES)
        if not isinstance(schedules, dict):
            schedules = {
                "light": {"onTime": "18:00", "offTime": "05:00"},
                "waterPump": {"onTime": "06:30", "offTime": "07:00"},
                "reservoirPump": {"onTime": "08:00", "offTime": "08:15"},
            }
        if mode not in ("Automatic", "Schedule", "Manual"):
            mode = "Manual"
        light_schedule = schedules.get("light")
        if (
            isinstance(light_schedule, dict)
            and light_schedule.get("onTime") == "06:00"
            and light_schedule.get("offTime") == "18:00"
        ):
            schedules["light"] = {"onTime": "18:00", "offTime": "05:00"}
            cache.set(CACHE_CONTROL_SCHEDULES, schedules, timeout=None)
        return Response({"mode": mode, "schedules": schedules})

    def post(self, request):
        key = request.headers.get("X-Device-Key", "")
        is_device = bool(
            key
            and hasattr(settings, "DEVICE_API_KEY")
            and hmac.compare_digest(key, settings.DEVICE_API_KEY)
        )
        if not is_device and (not request.user or not request.user.is_authenticated):
            return Response(
                {"detail": "Authentication required."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        mode = request.data.get("mode")
        schedules = request.data.get("schedules")
        if mode is not None:
            if mode not in ("Automatic", "Schedule", "Manual"):
                return Response(
                    {"detail": "Mode must be Automatic, Schedule, or Manual."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cache.set(CACHE_CONTROL_MODE, mode, timeout=None)
        if schedules is not None:
            if not isinstance(schedules, dict):
                return Response(
                    {"detail": "Schedules must be an object."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cache.set(CACHE_CONTROL_SCHEDULES, schedules, timeout=None)
        return self.get(request)


class RelayControlView(APIView):
    """GET returns relay state to devices, POST changes state from the app."""

    authentication_classes = [TokenAuthentication]

    def get_permissions(self):
        key = self.request.headers.get("X-Device-Key", "")
        if key and hasattr(settings, "DEVICE_API_KEY"):
            if hmac.compare_digest(key, settings.DEVICE_API_KEY):
                return []
        if getattr(self.request, "auth", None) is not None:
            return []
        return [IsAuthenticated()]

    def get(self, request):
        return Response(
            {
                "relay_1": bool(cache.get(CACHE_RELAY_1, False)),
                "relay_2": bool(cache.get(CACHE_RELAY_2, False)),
                "relay_3": bool(cache.get(CACHE_RELAY_3, False)),
                "relay_4": bool(cache.get(CACHE_RELAY_4, False)),
            }
        )

    def post(self, request):
        key = request.headers.get("X-Device-Key", "")
        is_device = bool(
            key
            and hasattr(settings, "DEVICE_API_KEY")
            and hmac.compare_digest(key, settings.DEVICE_API_KEY)
        )
        if not is_device:
            if not request.user or not request.user.is_authenticated:
                return Response(
                    {"detail": "Authentication required."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

        for channel in range(1, 5):
            field = f"relay_{channel}"
            value = request.data.get(field)
            if value is not None:
                cache.set(globals()[f"CACHE_RELAY_{channel}"], bool(value), timeout=None)
        return self.get(request)
