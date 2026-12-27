from __future__ import annotations

import json
import logging
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("medsync.firebase")

_firebase_app: Any = None
_firestore_client: Any = None
_init_attempted: bool = False
_init_error: str | None = None


def init_firebase() -> bool:
    """Initialize Firebase Admin SDK once using service account file or JSON env var."""
    global _firebase_app, _firestore_client, _init_attempted, _init_error
    if _init_attempted:
        return _firebase_app is not None
    _init_attempted = True

    settings = get_settings()
    sa_path = settings.resolved_service_account_path
    sa_json = settings.FIREBASE_SERVICE_ACCOUNT_JSON.strip()

    if not sa_path and not sa_json:
        _init_error = (
            "Firebase Admin SDK service account credentials are not configured. "
            "Set FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_SERVICE_ACCOUNT_JSON in backend/.env."
        )
        logger.warning(_init_error)
        return False

    try:
        import firebase_admin
        from firebase_admin import credentials, firestore

        if firebase_admin._apps:
            _firebase_app = firebase_admin.get_app()
        else:
            if sa_json:
                cred_dict = json.loads(sa_json, strict=False)
                cred = credentials.Certificate(cred_dict)
            else:
                cred = credentials.Certificate(str(sa_path))
            _firebase_app = firebase_admin.initialize_app(
                cred, {"projectId": settings.FIREBASE_PROJECT_ID}
            )
        _firestore_client = firestore.client(app=_firebase_app)
        _init_error = None
        logger.info("Firebase Admin SDK initialized for project %s", settings.FIREBASE_PROJECT_ID)
        return True
    except Exception as exc:
        _init_error = f"Firebase Admin SDK initialization failed: {exc}"
        logger.exception(_init_error)
        _firebase_app = None
        _firestore_client = None
        return False


def is_firebase_configured() -> bool:
    if not _init_attempted:
        init_firebase()
    return _firebase_app is not None and _firestore_client is not None


def get_firebase_init_error() -> str | None:
    if not _init_attempted:
        init_firebase()
    return _init_error


def get_firestore_client() -> Any:
    if not is_firebase_configured():
        raise RuntimeError(get_firebase_init_error() or "Firebase Admin SDK is not initialized.")
    return _firestore_client


def verify_id_token(id_token: str) -> dict[str, Any]:
    from firebase_admin import auth

    if not is_firebase_configured():
        raise RuntimeError("Firebase Admin SDK is not configured.")
    return auth.verify_id_token(id_token, app=_firebase_app, check_revoked=True)


def create_auth_user(email: str, display_name: str, password: str | None = None) -> Any:
    from firebase_admin import auth

    kwargs: dict[str, Any] = {
        "email": email,
        "display_name": display_name,
        "email_verified": False,
        "disabled": False,
    }
    if password:
        kwargs["password"] = password
    return auth.create_user(app=_firebase_app, **kwargs)


def generate_setup_link(email: str) -> str | None:
    from firebase_admin import auth

    try:
        return auth.generate_password_reset_link(email, app=_firebase_app)
    except Exception as exc:
        logger.warning("Could not generate password setup link for %s: %s", email, exc)
        return None


def set_user_claims(uid: str, claims: dict[str, Any]) -> None:
    from firebase_admin import auth

    auth.set_custom_user_claims(uid, claims, app=_firebase_app)


def set_auth_user_disabled(uid: str, disabled: bool) -> None:
    from firebase_admin import auth

    auth.update_user(uid, disabled=disabled, app=_firebase_app)
    if disabled:
        auth.revoke_refresh_tokens(uid, app=_firebase_app)


def update_auth_user_password(uid: str, new_password: str) -> None:
    """Update a user's password directly in Firebase Auth and revoke old refresh tokens."""
    from firebase_admin import auth

    auth.update_user(uid, password=new_password, app=_firebase_app)
    auth.revoke_refresh_tokens(uid, app=_firebase_app)


def update_auth_user_display_name(uid: str, display_name: str) -> None:
    from firebase_admin import auth

    auth.update_user(uid, display_name=display_name, app=_firebase_app)


def is_demo_mode_active() -> bool:
    """Local demo sandbox is ONLY active when Firebase Admin SDK is absent AND explicitly opted in."""
    settings = get_settings()
    return (not is_firebase_configured()) and settings.ENABLE_LOCAL_DEMO_MODE
