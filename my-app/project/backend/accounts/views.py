import hashlib
import hmac
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.authtoken.models import Token
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import TelegramLinkToken
from .serializers import LoginSerializer, RegisterSerializer, UserSerializer
from .telegram import send_telegram_message

User = get_user_model()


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


class MeView(APIView):
    def get(self, request):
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
