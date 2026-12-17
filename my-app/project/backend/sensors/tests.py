from unittest.mock import patch

from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.core.cache import cache
from django.test import TransactionTestCase, override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from accounts.models import User
from config.asgi import application
from sensors.alerts import send_telegram_alert
from sensors.models import AlertState

GOOD = {"ph": 6.2, "temperature": 24.5, "humidity": 70, "water_level": 80, "shade_net_active": True}


class SensorTests(TransactionTestCase):
    @override_settings(
        ALERT_LOW_WATER_THRESHOLD=30,
        ALERT_LOW_WATER_RECOVERY=80,
        ALERT_HIGH_AIR_TEMP_C=35,
        ALERT_HIGH_WATER_TEMP_C=29,
        ALERT_HIGH_HUMIDITY_PERCENT=90,
        WATER_TEMPERATURE_DEVICE_IDS=("water-sensor-1",),
        TELEGRAM_BOT_TOKEN="test-token",
        TELEGRAM_CHAT_ID="test-chat",
    )
    def test_low_water_alert_rearms_at_recovery_level(self):
        cache.set("hydroverde_control_mode", "Manual")
        cache.delete("hydroverde_relay_4")
        client = APIClient()
        headers = {"HTTP_X_DEVICE_KEY": "dev-device-key", "HTTP_X_DEVICE_ID": "water-sensor-1"}
        with patch("sensors.alerts.send_telegram_alert") as send_alert:
            for level in (30, 65, 79):
                response = client.post(
                    "/api/readings/ingest/",
                    {"temperature": 25, "water_level": level},
                    format="json",
                    **headers,
                )
                assert response.status_code == 201, response.content

            assert AlertState.objects.get(pk="low_water").active is True
            assert send_alert.call_count == 1

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 25, "water_level": 80},
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            assert AlertState.objects.get(pk="low_water").active is False

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 25, "water_level": 30},
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            assert send_alert.call_count == 2

    @override_settings(
        ALERT_LOW_WATER_THRESHOLD=50,
        ALERT_LOW_WATER_RECOVERY=80,
        ALERT_HIGH_WATER_TEMP_C=36,
        ALERT_HIGH_AIR_TEMP_C=35,
        ALERT_HIGH_HUMIDITY_PERCENT=90,
        RESERVOIR_FAN_WATER_TEMP_C=28,
        EXHAUST_FAN_AIR_TEMP_C=35,
        EXHAUST_FAN_AIR_TEMP_OFF_C=30,
        WATER_TEMPERATURE_DEVICE_IDS=("water-sensor-1",),
        TELEGRAM_BOT_TOKEN="test-token",
        TELEGRAM_CHAT_ID="test-chat",
    )
    def test_air_temperature_and_humidity_control_exhaust_relay_4(self):
        cache.set("hydroverde_control_mode", "Automatic")
        cache.delete("hydroverde_relay_2")
        cache.delete("hydroverde_relay_4")
        client = APIClient()
        with patch("sensors.alerts.send_telegram_alert") as send_alert:
            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 34.9, "water_temperature": 27.9, "humidity": 70},
                format="json",
                HTTP_X_DEVICE_KEY="dev-device-key",
                HTTP_X_DEVICE_ID="hydroverde-main-esp32",
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_2") is False
            assert cache.get("hydroverde_relay_4") is False
            assert cache.get("hydroverde_relay_3") is None

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 35, "water_temperature": 28, "humidity": 70},
                format="json",
                HTTP_X_DEVICE_KEY="dev-device-key",
                HTTP_X_DEVICE_ID="hydroverde-main-esp32",
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_2") is True
            assert cache.get("hydroverde_relay_4") is True

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 32, "water_temperature": 27, "humidity": 70},
                format="json",
                HTTP_X_DEVICE_KEY="dev-device-key",
                HTTP_X_DEVICE_ID="hydroverde-main-esp32",
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_2") is False
            assert cache.get("hydroverde_relay_4") is True

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 29, "water_temperature": 27, "humidity": 90},
                format="json",
                HTTP_X_DEVICE_KEY="dev-device-key",
                HTTP_X_DEVICE_ID="hydroverde-main-esp32",
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_4") is True

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 29, "water_temperature": 27, "humidity": 89},
                format="json",
                HTTP_X_DEVICE_KEY="dev-device-key",
                HTTP_X_DEVICE_ID="hydroverde-main-esp32",
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_4") is False
            assert send_alert.call_count == 1

    @override_settings(
        ALERT_LOW_WATER_THRESHOLD=30,
        ALERT_LOW_WATER_RECOVERY=80,
        ALERT_HIGH_AIR_TEMP_C=35,
        ALERT_HIGH_WATER_TEMP_C=29,
        ALERT_HIGH_HUMIDITY_PERCENT=90,
        RESERVOIR_FAN_WATER_TEMP_C=28,
        WATER_TEMPERATURE_DEVICE_IDS=("water-sensor-1",),
        TELEGRAM_BOT_TOKEN="test-token",
        TELEGRAM_CHAT_ID="test-chat",
    )
    def test_sensor_alerts_use_configured_temperature_and_water_thresholds(self):
        cache.set("hydroverde_control_mode", "Manual")
        for alert_type in ("low_water", "hot_air", "hot_water"):
            AlertState.objects.filter(pk=alert_type).delete()

        client = APIClient()
        headers = {
            "HTTP_X_DEVICE_KEY": "dev-device-key",
            "HTTP_X_DEVICE_ID": "hydroverde-main-esp32",
        }
        with patch("sensors.alerts.send_telegram_alert") as send_alert:
            response = client.post(
                "/api/readings/ingest/",
                {
                    "temperature": 34.9,
                    "water_temperature": 28.9,
                    "water_level": 30.1,
                    "humidity": 100,
                },
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            send_alert.assert_not_called()

            response = client.post(
                "/api/readings/ingest/",
                {
                    "temperature": 35,
                    "water_temperature": 29,
                    "water_level": 30,
                    "humidity": 70,
                },
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            send_alert.assert_called_once()
            message = send_alert.call_args.args[0]
            assert "Air temperature is high: 35.0°C" in message
            assert "Water temperature is hot: 29.0°C" in message
            assert "Water level is low: 30.0%" in message
            assert "Humidity" not in message

    @override_settings(
        RESERVOIR_FAN_WATER_TEMP_C=28,
        WATER_TEMPERATURE_DEVICE_IDS=("water-sensor-1",),
    )
    def test_manual_reservoir_relay_is_not_overridden_by_sensor_readings(self):
        cache.set("hydroverde_control_mode", "Manual")
        cache.set("hydroverde_relay_2", True, timeout=None)

        response = APIClient().post(
            "/api/readings/ingest/",
            {"temperature": 24, "water_temperature": 20, "humidity": 70},
            format="json",
            HTTP_X_DEVICE_KEY="dev-device-key",
            HTTP_X_DEVICE_ID="hydroverde-main-esp32",
        )

        assert response.status_code == 201, response.content
        assert cache.get("hydroverde_relay_2") is True

    @override_settings(
        ALERT_HIGH_AIR_TEMP_C=35,
        ALERT_HIGH_WATER_TEMP_C=29,
        ALERT_HIGH_HUMIDITY_PERCENT=90,
        RESERVOIR_FAN_WATER_TEMP_C=28,
        EXHAUST_FAN_AIR_TEMP_C=35,
        EXHAUST_FAN_AIR_TEMP_OFF_C=30,
        WATER_TEMPERATURE_DEVICE_IDS=("water-sensor-1",),
        TELEGRAM_BOT_TOKEN="test-token",
        TELEGRAM_CHAT_ID="test-chat",
    )
    def test_integrated_device_reports_and_alerts_on_water_temperature(self):
        cache.set("hydroverde_control_mode", "Automatic")
        cache.delete("hydroverde_relay_2")
        cache.delete("hydroverde_relay_4")
        client = APIClient()
        headers = {
            "HTTP_X_DEVICE_KEY": "dev-device-key",
            "HTTP_X_DEVICE_ID": "hydroverde-main-esp32",
        }
        with patch("sensors.alerts.send_telegram_alert") as send_alert:
            response = client.post(
                "/api/readings/ingest/",
                {
                    "temperature": 24,
                    "water_temperature": 29,
                    "humidity": 70,
                    "water_level": 90,
                },
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            assert response.json()["water_temperature"] == 29
            assert cache.get("hydroverde_relay_2") is True
            assert cache.get("hydroverde_relay_4") is False
            send_alert.assert_called_once()
            assert "Water temperature is hot: 29.0°C" in send_alert.call_args.args[0]

            response = client.post(
                "/api/readings/ingest/",
                {"temperature": 24, "water_temperature": 28.9, "humidity": 70, "water_level": 90},
                format="json",
                **headers,
            )
            assert response.status_code == 201, response.content
            assert cache.get("hydroverde_relay_2") is True
            assert send_alert.call_count == 1

    def test_ingest_requires_key(self):
        c = APIClient()
        assert c.post("/api/readings/ingest/", GOOD, format="json").status_code == 403
        assert c.post("/api/readings/ingest/", GOOD, format="json", HTTP_X_DEVICE_KEY="bad").status_code == 403

    def test_validation_and_latest(self):
        c = APIClient()
        bad = dict(GOOD, ph=20)
        assert c.post("/api/readings/ingest/", bad, format="json", HTTP_X_DEVICE_KEY="dev-device-key").status_code == 400
        assert c.post("/api/readings/ingest/", GOOD, format="json", HTTP_X_DEVICE_KEY="dev-device-key").status_code == 201
        u = User.objects.create_user(email="a@b.com", password="pw123456", name="A")
        c.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=u).key}")
        r = c.get("/api/readings/latest/").json()
        assert r["ph"] == 6.2 and r["shade_net_active"] is True

    def test_temperature_humidity_only(self):
        c = APIClient()
        r = c.post("/api/readings/ingest/", {"temperature": 25.3, "humidity": 61}, format="json", HTTP_X_DEVICE_KEY="dev-device-key")
        assert r.status_code == 201, r.content
        d = r.json()
        assert d["ph"] is None and d["water_level"] is None and d["shade_net_active"] is None
        assert c.post("/api/readings/ingest/", {"humidity": 61}, format="json", HTTP_X_DEVICE_KEY="dev-device-key").status_code == 400

    def test_alerts_are_sent_to_all_linked_accounts_and_the_legacy_recipient(self):
        User.objects.create_user(
            email="first@example.com",
            password="secure-password",
            name="First Grower",
            telegram_chat_id="1001",
        )
        User.objects.create_user(
            email="second@example.com",
            password="secure-password",
            name="Second Grower",
            telegram_chat_id="1002",
        )
        with override_settings(TELEGRAM_BOT_TOKEN="test-token", TELEGRAM_CHAT_ID="1001"):
            with patch("sensors.alerts.send_telegram_message", return_value=True) as send_message:
                self.assertTrue(send_telegram_alert("HydroVerde sensor alert"))

        self.assertCountEqual(
            [call.args[0] for call in send_message.call_args_list],
            ["1001", "1002"],
        )

    async def test_live_push(self):
        u = await sync_to_async(User.objects.create_user)(email="a@b.com", password="pw123456", name="A")
        tok = await sync_to_async(Token.objects.create)(user=u)
        ws = WebsocketCommunicator(application, f"/ws/?token={tok.key}")
        await ws.connect()
        await ws.receive_json_from()  # connected
        def post():
            return APIClient().post("/api/readings/ingest/", GOOD, format="json", HTTP_X_DEVICE_KEY="dev-device-key")
        assert (await sync_to_async(post)()).status_code == 201
        msg = await ws.receive_json_from()
        assert msg["type"] == "reading" and msg["reading"]["water_level"] == 80
        await ws.disconnect()


class LoRaWANTests(TransactionTestCase):
    KEY = {"HTTP_X_DEVICE_KEY": "dev-device-key"}
    # pH 6.20, 24.50 C, 70 %, 80 %, shade on
    B64 = "AmwJkkZQAQ=="

    def test_ttn_uplink_raw_bytes(self):
        body = {"end_device_ids": {"device_id": "hydro-node-1"}, "uplink_message": {"frm_payload": self.B64}}
        r = APIClient().post("/api/readings/lorawan/uplink/", body, format="json", **self.KEY)
        assert r.status_code == 201, r.content
        d = r.json()
        assert d["ph"] == 6.2 and d["temperature"] == 24.5 and d["shade_net_active"] is True
        assert d["source"] == "lorawan" and d["device_id"] == "hydro-node-1"

    def test_ttn_uplink_decoded_payload(self):
        dec = {"ph": 7.0, "temperature": 22, "humidity": 60, "water_level": 50, "shade_net_active": False}
        body = {"end_device_ids": {"device_id": "n2"}, "uplink_message": {"decoded_payload": dec}}
        assert APIClient().post("/api/readings/lorawan/uplink/", body, format="json", **self.KEY).status_code == 201

    def test_chirpstack_uplink(self):
        body = {"deviceInfo": {"deviceName": "cs-node"}, "data": self.B64}
        r = APIClient().post("/api/readings/lorawan/uplink/", body, format="json", **self.KEY)
        assert r.status_code == 201 and r.json()["device_id"] == "cs-node"

    def test_requires_key_and_ignores_non_uplink(self):
        c = APIClient()
        assert c.post("/api/readings/lorawan/uplink/", {}, format="json").status_code == 403
        assert c.post("/api/readings/lorawan/uplink/", {"join_accept": {}}, format="json", **self.KEY).json() == {"ignored": True}
