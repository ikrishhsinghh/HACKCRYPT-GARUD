from __future__ import annotations

import logging
from typing import Any, Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.constants import (
    AUTH_ERRORS,
    DEPARTMENT_SCOPED_ROLES,
    HOSPITAL_WIDE_ROLES,
    VALID_DEPARTMENT_IDS,
    AccountStatus,
)
from app.core.demo_auth import verify_demo_token
from app.core.firebase import is_demo_mode_active, is_firebase_configured, verify_id_token
from app.database.repository import generate_id, repo, utc_now_iso

logger = logging.getLogger("medsync.security")
bearer_scheme = HTTPBearer(auto_error=False)


def write_audit_log(
    actor: dict[str, Any],
    action: str,
    target_type: str,
    target_id: str,
    details: str,
    department_id: str | None = None,
) -> dict[str, Any]:
    log_id = generate_id("audit")
    entry = {
        "id": log_id,
        "actorUid": actor.get("uid", "unknown"),
        "actorEmail": actor.get("email", "unknown"),
        "actorRole": actor.get("role", "unknown"),
        "action": action,
        "targetType": target_type,
        "targetId": target_id,
        "departmentId": department_id,
        "details": details,
        "timestamp": utc_now_iso(),
        "isDemoData": repo.is_demo,
    }
    return repo.set_document("auditLogs", log_id, entry)


def _validate_user_profile(profile: dict[str, Any] | None) -> dict[str, Any]:
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["unregistered"],
        )

    acct_status = profile.get("accountStatus")
    if acct_status == AccountStatus.PENDING_APPROVAL.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["pending_approval"],
        )
    if acct_status in (
        AccountStatus.SUSPENDED.value,
        AccountStatus.DEACTIVATED.value,
        AccountStatus.REJECTED.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["suspended"],
        )
    if acct_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["suspended"],
        )

    role = profile.get("role")
    if role not in (HOSPITAL_WIDE_ROLES | DEPARTMENT_SCOPED_ROLES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["forbidden"],
        )

    if role in DEPARTMENT_SCOPED_ROLES:
        dept = profile.get("departmentId")
        if not dept or dept not in VALID_DEPARTMENT_IDS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is missing a valid department assignment. Contact your Resource Manager.",
            )
    return profile


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token required.",
        )

    token = credentials.credentials
    uid: str | None = None

    if is_firebase_configured():
        try:
            decoded = verify_id_token(token)
            uid = decoded.get("uid")
        except Exception as exc:
            logger.warning("Firebase ID token verification failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=AUTH_ERRORS["invalid_credentials"],
            ) from exc
    elif is_demo_mode_active():
        try:
            decoded = verify_demo_token(token)
            uid = decoded.get("uid")
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session token is invalid or expired. Please sign in again.",
            ) from exc
    else:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Backend authentication is not configured. Add Firebase Admin SDK service account "
                "credentials (FIREBASE_SERVICE_ACCOUNT_PATH) in backend/.env."
            ),
        )

    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=AUTH_ERRORS["invalid_credentials"],
        )

    profile = repo.get_document("users", uid)
    return _validate_user_profile(profile)


def require_roles(*allowed_roles: str) -> Callable[..., dict[str, Any]]:
    allowed = set(allowed_roles)

    def dependency(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user.get("role") not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=AUTH_ERRORS["forbidden"],
            )
        return user

    return dependency


def resolve_authorized_department(
    user: dict[str, Any],
    requested_department_id: str | None = None,
) -> str | None:
    """Enforce strict department isolation server-side.

    - Main Admin & Resource Manager: may view all (`None`) or any valid department.
    - Department Manager & Medical Staff: strictly locked to their trusted `departmentId`.
      Requesting any other department returns 403 Forbidden.
    """
    role = user.get("role")
    if role in HOSPITAL_WIDE_ROLES:
        if requested_department_id in (None, "", "all"):
            return None
        if requested_department_id not in VALID_DEPARTMENT_IDS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid department ID: {requested_department_id}",
            )
        return requested_department_id

    user_dept = user.get("departmentId")
    if requested_department_id and requested_department_id not in ("all", user_dept):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["cross_department"],
        )
    return user_dept


def assert_record_department_access(user: dict[str, Any], record_department_id: str | None) -> None:
    role = user.get("role")
    if role in HOSPITAL_WIDE_ROLES:
        return
    if record_department_id != user.get("departmentId"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["cross_department"],
        )
