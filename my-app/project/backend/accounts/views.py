import hashlib
import hmac
import logging
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.authtoken.models import Token
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PasswordResetCode, TelegramLinkToken
from .email_service import send_password_reset_email
from .serializers import (
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    UserSerializer,
)
from .telegram import send_telegram_message

User = get_user_model()
logger = logging.getLogger(__name__)
PASSWORD_RESET_RESPONSE = {
    "detail": "If an account exists for that email, a password reset code has been sent."
}
PASSWORD_RESET_CODE_TTL = timedelta(minutes=10)
PASSWORD_RESET_REQUEST_COOLDOWN = timedelta(minutes=1)
PASSWORD_RESET_MAX_ATTEMPTS = 5


def _password_reset_code_hash(user_id, code):
    value = f"password-reset:{user_id}:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), value, hashlib.sha256).hexdigest()


def auth_payload(user):
    token, _ = Token.objects.get_or_create(user=user)
    return {"token": token.key, "user": UserSerializer(user).data}


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        s = RegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        return Response(auth_payload(user), status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        s = LoginSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        return Response(auth_payload(s.validated_data["user"]))


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        if not settings.DEBUG and not (
            settings.BREVO_API_KEY and settings.BREVO_SENDER_EMAIL
        ):
            return Response(
                {"detail": "Password reset email is not configured on the server."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        now = timezone.now()
        code = None
        user_id = None
        reset_id = None

        with transaction.atomic():
            user = User.objects.select_for_update().filter(email__iexact=email).first()
            if user is None:
                return Response(PASSWORD_RESET_RESPONSE)

            reset = PasswordResetCode.objects.select_for_update().filter(user=user).first()
            if reset and reset.requested_at > now - PASSWORD_RESET_REQUEST_COOLDOWN:
                return Response(PASSWORD_RESET_RESPONSE)

            code = f"{secrets.randbelow(1_000_000):06d}"
            code_hash = _password_reset_code_hash(user.pk, code)
            if reset is None:
                reset = PasswordResetCode.objects.create(
                    user=user,
                    code_hash=code_hash,
                    requested_at=now,
                    expires_at=now + PASSWORD_RESET_CODE_TTL,
                    failed_attempts=0,
                )
            else:
                reset.code_hash = code_hash
                reset.requested_at = now
                reset.expires_at = now + PASSWORD_RESET_CODE_TTL
                reset.failed_attempts = 0
                reset.save(
                    update_fields=("code_hash", "requested_at", "expires_at", "failed_attempts")
                )
            user_id = user.pk
            reset_id = reset.pk

        if not send_password_reset_email(email, code):
            logger.error("Password reset email was not accepted for delivery to user %s.", user_id)
            PasswordResetCode.objects.filter(pk=reset_id, code_hash=code_hash).delete()

        return Response(PASSWORD_RESET_RESPONSE)


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        now = timezone.now()

        with transaction.atomic():
            user = User.objects.select_for_update().filter(email__iexact=data["email"]).first()
            reset = (
                PasswordResetCode.objects.select_for_update().filter(user=user).first()
                if user is not None
                else None
            )
            if (
                reset is None
                or reset.expires_at <= now
                or reset.failed_attempts >= PASSWORD_RESET_MAX_ATTEMPTS
            ):
                if reset is not None and reset.expires_at <= now:
                    reset.delete()
                return Response(
                    {"detail": "The reset code is invalid or expired."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            expected_hash = _password_reset_code_hash(user.pk, data["code"])
            if not hmac.compare_digest(reset.code_hash, expected_hash):
                reset.failed_attempts += 1
                reset.save(update_fields=("failed_attempts",))
                return Response(
                    {"detail": "The reset code is invalid or expired."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                validate_password(data["new_password"], user=user)
            except ValidationError as error:
                return Response(
                    {"new_password": error.messages},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            user.set_password(data["new_password"])
            user.save(update_fields=("password",))
            reset.delete()
            Token.objects.filter(user=user).delete()

        return Response({"detail": "Your password has been reset. Please log in."})


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        name = request.data.get("name")
        email = request.data.get("email")

        if name is not None:
            name = str(name).strip()
            if not name:
                return Response({"name": ["Name cannot be empty."]}, status=status.HTTP_400_BAD_REQUEST)
            request.user.name = name

        if email is not None:
            email = str(email).strip().lower()
            if not email:
                return Response({"email": ["Email cannot be empty."]}, status=status.HTTP_400_BAD_REQUEST)
            if User.objects.filter(email__iexact=email).exclude(pk=request.user.pk).exists():
                return Response(
                    {"email": ["An account with this email already exists."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            request.user.email = email

        if name is not None or email is not None:
            request.user.save(update_fields=[field for field in ("name", "email") if request.data.get(field) is not None])
        return Response(UserSerializer(request.user).data)


class LogoutView(APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TelegramStatusView(APIView):
    def get(self, request):
        return Response({"connected": bool(request.user.telegram_chat_id)})


class TelegramLinkView(APIView):
    def post(self, request):
        if not (
            settings.TELEGRAM_BOT_TOKEN
            and settings.TELEGRAM_BOT_USERNAME
            and settings.TELEGRAM_WEBHOOK_SECRET
            and settings.TELEGRAM_WEBHOOK_URL
        ):
            return Response(
                {"detail": "Telegram account linking is not configured."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        token = secrets.token_urlsafe(24)
        TelegramLinkToken.objects.update_or_create(
            user=request.user,
            defaults={
                "token_hash": hashlib.sha256(token.encode()).hexdigest(),
                "expires_at": timezone.now() + timedelta(minutes=10),
            },
        )
        return Response(
            {
                "url": f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}?start={token}",
                "expires_in": 600,
            },
            status=status.HTTP_201_CREATED,
        )


class TelegramUnlinkView(APIView):
    def post(self, request):
        if request.user.telegram_chat_id:
            request.user.telegram_chat_id = None
            request.user.save(update_fields=("telegram_chat_id",))
        TelegramLinkToken.objects.filter(user=request.user).delete()
        return Response({"connected": False})


class TelegramWebhookView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        secret = settings.TELEGRAM_WEBHOOK_SECRET
        provided_secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not secret:
            return Response(
                {"detail": "Telegram webhook is not configured."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if not hmac.compare_digest(provided_secret, secret):
            return Response(status=status.HTTP_403_FORBIDDEN)

        message = request.data.get("message")
        if not isinstance(message, dict):
            return Response({"ok": True})

        chat = message.get("chat", {})
        chat_id = chat.get("id")
        if chat_id is None:
            return Response({"ok": True})
        if chat.get("type") != "private":
            send_telegram_message(chat_id, "Please link HydroVerde from a private chat with this bot.")
            return Response({"ok": True})

        match = re.fullmatch(
            r"/start(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]{1,64}))?",
            str(message.get("text", "")).strip(),
        )
        if not match or not match.group(1):
            send_telegram_message(
                chat_id,
                "To connect Telegram, sign in to HydroVerde and tap Connect Telegram.",
            )
            return Response({"ok": True})

        token_hash = hashlib.sha256(match.group(1).encode()).hexdigest()
        linked_user = None
        conflict = False
        try:
            with transaction.atomic():
                link = (
                    TelegramLinkToken.objects.select_for_update()
                    .select_related("user")
                    .filter(token_hash=token_hash, expires_at__gt=timezone.now())
                    .first()
                )
                if link is not None:
                    if User.objects.filter(telegram_chat_id=str(chat_id)).exclude(pk=link.user_id).exists():
                        conflict = True
                    else:
                        linked_user = link.user
                        linked_user.telegram_chat_id = str(chat_id)
                        linked_user.save(update_fields=("telegram_chat_id",))
                        link.delete()
        except IntegrityError:
            conflict = True

        if linked_user is not None:
            send_telegram_message(
                chat_id,
                "Your Telegram account is connected to HydroVerde. You will receive future sensor alerts here.",
            )
        elif conflict:
            send_telegram_message(
                chat_id,
                "This Telegram account is already connected to another HydroVerde account.",
            )
        else:
            send_telegram_message(
                chat_id,
                "That link has expired or was already used. Request a new Connect Telegram link in HydroVerde.",
            )
        return Response({"ok": True})
