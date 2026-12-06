from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import TelegramLinkToken, User


@override_settings(
    TELEGRAM_BOT_TOKEN="test-token",
    TELEGRAM_BOT_USERNAME="HydroVerdeBot",
    TELEGRAM_WEBHOOK_SECRET="webhook-secret",
    TELEGRAM_WEBHOOK_URL="https://hydroverde.example/api/auth/telegram/webhook/",
)
class TelegramLinkTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="grower@example.com",
            password="secure-password",
            name="Greenhouse Grower",
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_user_links_telegram_with_one_time_start_token(self):
        response = self.client.post("/api/auth/telegram/link/")
        self.assertEqual(response.status_code, 201)
        link_token = parse_qs(urlsplit(response.data["url"]).query)["start"][0]
        self.assertTrue(TelegramLinkToken.objects.filter(user=self.user).exists())

        self.client.force_authenticate(user=None)
        with patch("accounts.views.send_telegram_message", return_value=True) as send_message:
            response = self.client.post(
                "/api/auth/telegram/webhook/",
                {
                    "message": {
                        "text": f"/start {link_token}",
                        "chat": {"id": 123456789, "type": "private"},
                    }
                },
                format="json",
                HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN="webhook-secret",
            )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.telegram_chat_id, "123456789")
        self.assertFalse(TelegramLinkToken.objects.filter(user=self.user).exists())
        send_message.assert_called_once()

        self.client.force_authenticate(user=self.user)
        self.assertEqual(self.client.get("/api/auth/telegram/status/").data, {"connected": True})

    def test_webhook_rejects_requests_without_the_configured_secret(self):
        self.client.force_authenticate(user=None)
        response = self.client.post(
            "/api/auth/telegram/webhook/",
            {"message": {"text": "/start invalid", "chat": {"id": 123, "type": "private"}}},
            format="json",
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN="wrong-secret",
        )
        self.assertEqual(response.status_code, 403)
