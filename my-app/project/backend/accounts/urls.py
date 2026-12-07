from django.urls import path

from . import views

urlpatterns = [
    path("register/", views.RegisterView.as_view()),
    path("login/", views.LoginView.as_view()),
    path("password-reset/request/", views.PasswordResetRequestView.as_view()),
    path("password-reset/confirm/", views.PasswordResetConfirmView.as_view()),
    path("me/", views.MeView.as_view()),
    path("logout/", views.LogoutView.as_view()),
    path("telegram/status/", views.TelegramStatusView.as_view()),
    path("telegram/link/", views.TelegramLinkView.as_view()),
    path("telegram/unlink/", views.TelegramUnlinkView.as_view()),
    path("telegram/webhook/", views.TelegramWebhookView.as_view()),
]
