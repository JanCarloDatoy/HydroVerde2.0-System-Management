import re
from datetime import timedelta
from unittest.mock import MagicMock, patch

from channels.testing import WebsocketCommunicator
from django.core import mail
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from accounts.email_service import send_password_reset_email
from accounts.models import PasswordResetCode, User
from config.asgi import application


@override_settings(
    DEBUG=True,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_HOST="smtp.example.com",
    DEFAULT_FROM_EMAIL="noreply@example.com",
)
class PasswordResetTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            email="grower@example.com",
            password="OriginalPassword123!",
            name="Greenhouse Grower",
        )

    def test_request_sends_code_without_disclosing_unknown_emails(self):
        response = self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        unknown_response = self.client.post(
            "/api/auth/password-reset/request/",
            {"email": "unknown@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), unknown_response.json())
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.user.email])
        self.assertRegex(mail.outbox[0].body, r"\b\d{6}\b")

        code = re.search(r"\b(\d{6})\b", mail.outbox[0].body).group(1)
        reset = self.user.password_reset_code
        self.assertNotEqual(reset.code_hash, code)

        self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        self.assertEqual(len(mail.outbox), 1)

    def test_valid_code_changes_password_once_and_revokes_auth_token(self):
        self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        code = re.search(r"\b(\d{6})\b", mail.outbox[0].body).group(1)
        token = Token.objects.create(user=self.user)
        payload = {
            "email": self.user.email,
            "code": code,
            "new_password": "NewSecurePassword456!",
        }

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            payload,
            format="json",
        )
        self.user.refresh_from_db()

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(self.user.check_password(payload["new_password"]))
        self.assertFalse(Token.objects.filter(pk=token.pk).exists())
        self.assertFalse(PasswordResetCode.objects.filter(user=self.user).exists())
        self.assertEqual(
            self.client.post(
                "/api/auth/password-reset/confirm/",
                payload,
                format="json",
            ).status_code,
            400,
        )

    def test_wrong_codes_are_limited(self):
        self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        valid_code = re.search(r"\b(\d{6})\b", mail.outbox[0].body).group(1)
        payload = {
            "email": self.user.email,
            "code": "000000" if valid_code != "000000" else "000001",
            "new_password": "NewSecurePassword456!",
        }

        for _ in range(5):
            response = self.client.post(
                "/api/auth/password-reset/confirm/",
                payload,
                format="json",
            )
            self.assertEqual(response.status_code, 400)

        payload["code"] = valid_code
        self.assertEqual(
            self.client.post(
                "/api/auth/password-reset/confirm/",
                payload,
                format="json",
            ).status_code,
            400,
        )

    def test_expired_code_cannot_reset_password(self):
        self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        code = re.search(r"\b(\d{6})\b", mail.outbox[0].body).group(1)
        reset = self.user.password_reset_code
        reset.expires_at = timezone.now() - timedelta(seconds=1)
        reset.save(update_fields=("expires_at",))

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": self.user.email,
                "code": code,
                "new_password": "NewSecurePassword456!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertTrue(self.user.check_password("OriginalPassword123!"))
        self.assertFalse(PasswordResetCode.objects.filter(user=self.user).exists())

    @override_settings(
        DEBUG=False,
        BREVO_API_KEY="test-api-key",
        BREVO_SENDER_EMAIL="sender@example.com",
        BREVO_SENDER_NAME="HydroVerde",
    )
    @patch("accounts.email_service.urlopen")
    def test_production_email_uses_brevo_over_https(self, mock_urlopen):
        response = MagicMock()
        response.status = 201
        response.__enter__.return_value = response
        mock_urlopen.return_value = response

        self.assertTrue(send_password_reset_email("grower@example.com", "123456"))

        request = mock_urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.brevo.com/v3/smtp/email")
        self.assertEqual(request.headers["Api-key"], "test-api-key")
        self.assertEqual(mock_urlopen.call_args.kwargs["timeout"], 10)


class WebSocketTests(TransactionTestCase):
    async def test_auth_and_ping(self):
        from asgiref.sync import sync_to_async

        user = await sync_to_async(User.objects.create_user)(email="a@b.com", password="pw123456", name="A")
        tok = await sync_to_async(Token.objects.create)(user=user)
        c = WebsocketCommunicator(application, f"/ws/?token={tok.key}")
        ok, _ = await c.connect()
        assert ok
        assert (await c.receive_json_from())["type"] == "connected"
        await c.send_json_to({"type": "ping"})
        assert (await c.receive_json_from())["type"] == "pong"
        await c.disconnect()

    async def test_rejects_bad_token(self):
        c = WebsocketCommunicator(application, "/ws/?token=nope")
        ok, _ = await c.connect()
        assert not ok
