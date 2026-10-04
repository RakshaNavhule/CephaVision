"""Local account sessions and Google Identity token verification."""
from __future__ import annotations

import os

from fastapi import HTTPException, Request

from backend.services import store

SESSION_COOKIE = "cephavision_session"
SESSION_MAX_AGE = 7 * 24 * 60 * 60


def private_mode() -> bool:
    return os.getenv("CEPHAVISION_PRIVATE_MODE", "false").lower() == "true"


def allowed_emails() -> set[str]:
    return {item.strip().lower() for item in os.getenv("CEPHAVISION_ALLOWED_EMAILS", "").split(",") if item.strip()}


def email_allowed(email: str) -> bool:
    return not private_mode() or email.strip().lower() in allowed_emails()


def google_client_id() -> str | None:
    value = os.getenv("CEPHAVISION_GOOGLE_CLIENT_ID", "").strip()
    return value or None


def issue_session(user: dict, response) -> dict:
    token = store.create_session(user["id"])
    response.set_cookie(
        SESSION_COOKIE, token, max_age=SESSION_MAX_AGE, httponly=True,
        secure=os.getenv("CEPHAVISION_COOKIE_SECURE", "false").lower() == "true",
        samesite="lax", path="/",
    )
    return {"user": user}


def require_user(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    user = store.get_session_user(token) if token else None
    if not user or not email_allowed(user["email"]):
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    return user


def optional_user(request: Request) -> dict | None:
    token = request.cookies.get(SESSION_COOKIE)
    user = store.get_session_user(token) if token else None
    return user if user and email_allowed(user["email"]) else None


def verify_google_credential(credential: str) -> dict:
    client_id = google_client_id()
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in has not been configured for this workspace.")
    try:
        from google.auth.exceptions import GoogleAuthError
        from google.auth.transport.requests import Request as GoogleRequest
        from google.oauth2 import id_token
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="Google sign-in dependencies are missing. Install backend requirements.") from exc
    try:
        claims = id_token.verify_oauth2_token(credential, GoogleRequest(), audience=client_id)
    except (ValueError, GoogleAuthError) as exc:
        raise HTTPException(status_code=401, detail="Google could not verify this sign-in. Please try again.") from exc
    if not claims.get("sub") or not claims.get("email") or claims.get("email_verified") not in (True, "true"):
        raise HTTPException(status_code=401, detail="Google did not return a verified email for this account.")
    return claims
