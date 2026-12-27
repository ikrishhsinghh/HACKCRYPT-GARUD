from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.constants import (
    AUTH_ERRORS,
    DEPARTMENT_SCOPED_ROLES,
    VALID_DEPARTMENT_IDS,
    AccountStatus,
    UserRole,
)
from app.core.demo_auth import issue_demo_token
from app.core.firebase import (
    create_auth_user,
    generate_setup_link,
    is_demo_mode_active,
    is_firebase_configured,
    set_auth_user_disabled,
    set_user_claims,
    update_auth_user_display_name,
    update_auth_user_password,
)
from app.core.security import get_current_user, require_roles, write_audit_log
from app.database.repository import generate_id, repo, utc_now_iso
from app.schemas.requests import (
    ApprovalActionRequest,
    CreateUserRequest,
    DemoLoginRequest,
    UpdateUserRequest,
)

router = APIRouter(tags=["Authentication & User Management"])


@router.get("/auth/me")
def get_authenticated_profile(user: dict = Depends(get_current_user)) -> dict:
    return {
        "user": user,
        "dataMode": repo.mode_label,
        "isDemoData": repo.is_demo,
    }


@router.post("/auth/demo-login")
def demo_sandbox_login(payload: DemoLoginRequest) -> dict:
    """Opt-in local demo login ONLY when Firebase Admin SDK is NOT configured.

    Automatically disabled (404) whenever live Firebase Admin SDK credentials are active.
    """
    if not is_demo_mode_active():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demo login is disabled when live Firebase authentication is configured.",
        )

    user = repo.verify_demo_credentials(payload.email, payload.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=AUTH_ERRORS["invalid_credentials"],
        )

    acct_status = user.get("accountStatus")
    if acct_status == AccountStatus.PENDING_APPROVAL.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["pending_approval"],
        )
    if acct_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=AUTH_ERRORS["suspended"],
        )

    token = issue_demo_token(user["uid"], user["email"])
    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": user,
        "dataMode": "local_demo_sandbox",
        "isDemoData": True,
    }


@router.get("/users")
def list_users(
    role: str | None = Query(default=None),
    department_id: str | None = Query(default=None),
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    all_users = repo.list_collection("users")
    # Strict visibility:
    # - Main Admin sees all accounts + password oversight metadata (never plaintext passwords).
    # - Resource Manager sees all non-admin accounts so they can edit details/passwords except Main Admin.
    if user["role"] == UserRole.RESOURCE_MANAGER.value:
        all_users = [u for u in all_users if u.get("role") != UserRole.MAIN_ADMIN.value]
    if role:
        all_users = [u for u in all_users if u.get("role") == role]
    if department_id:
        all_users = [u for u in all_users if u.get("departmentId") == department_id]

    sanitized: list[dict] = []
    for u in all_users:
        clean = {
            k: v
            for k, v in u.items()
            if k not in ("password", "initialPassword", "newPassword")
        }
        if user["role"] == UserRole.MAIN_ADMIN.value:
            clean["passwordManagedBy"] = "Firebase Auth (encrypted)"
        sanitized.append(clean)

    sanitized.sort(key=lambda u: u.get("createdAt", ""), reverse=True)
    return {"items": sanitized, "total": len(sanitized), "isDemoData": repo.is_demo}


@router.get("/users/approvals")
def list_pending_rm_approvals(
    user: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    _ = user
    all_users = repo.list_collection("users")
    pending = [
        u
        for u in all_users
        if u.get("role") == UserRole.RESOURCE_MANAGER.value
        and u.get("accountStatus") == AccountStatus.PENDING_APPROVAL.value
    ]
    return {"items": pending, "total": len(pending), "isDemoData": repo.is_demo}


@router.post("/users", status_code=status.HTTP_201_CREATED)
def provision_user(
    payload: CreateUserRequest,
    actor: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    actor_role = actor["role"]

    # Strict privilege hierarchy:
    # Resource Manager CANNOT create Main Admin or another Resource Manager
    if actor_role == UserRole.RESOURCE_MANAGER.value and payload.role in (
        UserRole.MAIN_ADMIN.value,
        UserRole.RESOURCE_MANAGER.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resource Managers may only create Department Manager and Medical Staff accounts.",
        )

    # Department validation
    dept_id = payload.departmentId
    if payload.role in DEPARTMENT_SCOPED_ROLES:
        if not dept_id or dept_id not in VALID_DEPARTMENT_IDS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid hospital department is required for Department Manager and Medical Staff accounts.",
            )
    else:
        dept_id = None

    email_norm = payload.email.strip().lower()
    if repo.get_user_by_email(email_norm):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this official email already exists.",
        )

    # When Main Admin directly sets a password for a Resource Manager, activate immediately
    # unless approval workflow is explicitly requested.
    acct_status = (
        AccountStatus.PENDING_APPROVAL.value
        if payload.role == UserRole.RESOURCE_MANAGER.value and payload.requireApproval
        else AccountStatus.ACTIVE.value
    )

    setup_link: str | None = None
    if is_firebase_configured():
        try:
            fb_user = create_auth_user(
                email=email_norm,
                display_name=payload.name.strip(),
                password=payload.initialPassword,
            )
            uid = fb_user.uid
            set_user_claims(uid, {"role": payload.role, "departmentId": dept_id})
            setup_link = generate_setup_link(email_norm)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Firebase account provisioning failed: {exc}",
            ) from exc
    else:
        uid = generate_id("demo-usr")
        if payload.initialPassword:
            repo.set_demo_credential(email_norm, payload.initialPassword)
        else:
            repo.set_demo_credential(email_norm, "MedSyncTemp@2026")

    profile = {
        "uid": uid,
        "name": payload.name.strip(),
        "email": email_norm,
        "role": payload.role,
        "departmentId": dept_id,
        "designation": payload.designation.strip(),
        "accountStatus": acct_status,
        "createdBy": actor["uid"],
        "approvedBy": actor["uid"] if acct_status == AccountStatus.ACTIVE.value else None,
        "createdAt": utc_now_iso(),
        "updatedAt": utc_now_iso(),
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("users", uid, profile)

    # Mirror into staff directory for department-scoped roles
    if payload.role in DEPARTMENT_SCOPED_ROLES:
        staff_id = generate_id("staff")
        repo.set_document(
            "staff",
            staff_id,
            {
                "id": staff_id,
                "uid": uid,
                "name": profile["name"],
                "email": email_norm,
                "role": payload.role,
                "designation": profile["designation"],
                "departmentId": dept_id,
                "employmentStatus": "full_time",
                "availability": "available",
                "workloadScore": 45,
                "accountStatus": acct_status,
                "qualifications": [],
                "isDemoData": repo.is_demo,
            },
        )

    write_audit_log(
        actor=actor,
        action="user_created",
        target_type="user",
        target_id=uid,
        department_id=dept_id,
        details=f"Provisioned {payload.role} account for {email_norm} (status={acct_status}).",
    )

    return {
        "user": saved,
        "setupLinkGenerated": setup_link is not None,
        "passwordSetupLink": setup_link,
        "message": (
            "Account created and awaiting Main Admin approval."
            if acct_status == AccountStatus.PENDING_APPROVAL.value
            else "Account created directly in Firebase Auth & Cloud Firestore. The user can now sign in with the assigned email and password."
        ),
    }


@router.post("/users/{uid}/approval")
def review_resource_manager(
    uid: str,
    payload: ApprovalActionRequest,
    actor: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    target = repo.get_document("users", uid)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if target.get("role") != UserRole.RESOURCE_MANAGER.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only Resource Manager accounts use the approval workflow.",
        )

    new_status = (
        AccountStatus.ACTIVE.value if payload.decision == "approve" else AccountStatus.REJECTED.value
    )
    updated = repo.update_document(
        "users",
        uid,
        {
            "accountStatus": new_status,
            "approvedBy": actor["uid"],
            "approvalNote": payload.note,
        },
    )

    if is_firebase_configured():
        set_auth_user_disabled(uid, disabled=(new_status != AccountStatus.ACTIVE.value))

    write_audit_log(
        actor=actor,
        action=f"resource_manager_{payload.decision}d",
        target_type="user",
        target_id=uid,
        details=f"{payload.decision.capitalize()}d Resource Manager {target.get('email')}. Note: {payload.note}",
    )
    return {"user": updated}


@router.post("/users/{uid}/password-reset-link")
def create_password_reset_link(
    uid: str,
    actor: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    """Main Admin only: generate a secure Firebase password-reset link (never exposes plaintext passwords)."""
    target = repo.get_document("users", uid)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    email_norm = (target.get("email") or "").strip().lower()
    if not email_norm:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target account has no email address.")

    reset_link: str | None = None
    if is_firebase_configured():
        reset_link = generate_setup_link(email_norm)
        if not reset_link:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not generate password reset link from Firebase Auth.",
            )
    else:
        reset_link = f"demo-reset://password-reset/{uid}"

    write_audit_log(
        actor=actor,
        action="password_reset_link_generated",
        target_type="user",
        target_id=uid,
        department_id=target.get("departmentId"),
        details=f"Main Admin generated password reset link for {email_norm}.",
    )
    return {
        "uid": uid,
        "email": email_norm,
        "resetLink": reset_link,
        "note": "Firebase Authentication stores encrypted password hashes only; plaintext passwords cannot be viewed.",
    }


@router.patch("/users/{uid}")
def update_user_account(
    uid: str,
    payload: UpdateUserRequest,
    actor: dict = Depends(require_roles(UserRole.RESOURCE_MANAGER.value)),
) -> dict:
    """Strictly Resource Manager only: edit non-admin user details and optionally update password in Firebase Auth."""
    target = repo.get_document("users", uid)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.get("role") == UserRole.MAIN_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resource Managers cannot modify Main Admin accounts.",
        )

    if payload.role == UserRole.MAIN_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resource Managers cannot assign the Main Admin role.",
        )

    if payload.role is not None and payload.role != target.get("role"):
        # Prevent escalating non-RM users to Resource Manager or demoting an existing RM
        if (
            target.get("role") == UserRole.RESOURCE_MANAGER.value
            or payload.role == UserRole.RESOURCE_MANAGER.value
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Resource Managers may only switch roles between Department Manager and Medical Staff.",
            )

    if uid == actor["uid"] and payload.accountStatus in (
        AccountStatus.SUSPENDED.value,
        AccountStatus.DEACTIVATED.value,
        AccountStatus.REJECTED.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot suspend or deactivate your own active account.",
        )

    patch: dict = {}
    if payload.name is not None:
        patch["name"] = payload.name.strip()
    if payload.role is not None:
        patch["role"] = payload.role
    if payload.designation is not None:
        patch["designation"] = payload.designation.strip()

    effective_role = payload.role or target.get("role")
    if payload.departmentId is not None:
        if effective_role in DEPARTMENT_SCOPED_ROLES and payload.departmentId not in VALID_DEPARTMENT_IDS:
            raise HTTPException(status_code=400, detail="Invalid department assignment.")
        patch["departmentId"] = None if effective_role not in DEPARTMENT_SCOPED_ROLES else payload.departmentId
    elif effective_role not in DEPARTMENT_SCOPED_ROLES:
        patch["departmentId"] = None

    if payload.accountStatus is not None:
        patch["accountStatus"] = payload.accountStatus

    password_changed = False
    if payload.newPassword is not None:
        if is_firebase_configured():
            try:
                update_auth_user_password(uid, payload.newPassword)
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Failed to update password in Firebase Auth: {exc}",
                ) from exc
        else:
            repo.set_demo_credential((target.get("email") or "").strip().lower(), payload.newPassword)
        # Never persist the password itself; store only update metadata.
        patch["passwordUpdatedAt"] = utc_now_iso()
        patch["passwordUpdatedBy"] = actor["email"]
        password_changed = True

    if not patch:
        return {"user": target, "passwordUpdated": False}

    updated = repo.update_document("users", uid, patch)

    if is_firebase_configured():
        if "name" in patch:
            try:
                update_auth_user_display_name(uid, patch["name"])
            except Exception:
                pass
        if "role" in patch or "departmentId" in patch:
            set_user_claims(
                uid,
                {
                    "role": updated.get("role"),
                    "departmentId": updated.get("departmentId"),
                },
            )
        if "accountStatus" in patch:
            disable = patch["accountStatus"] in (
                AccountStatus.SUSPENDED.value,
                AccountStatus.DEACTIVATED.value,
                AccountStatus.REJECTED.value,
            )
            set_auth_user_disabled(uid, disabled=disable)

    # Keep linked staff directory entry synced when department-scoped details change
    staff_patch = {
        k: updated.get(k)
        for k in ("name", "role", "designation", "departmentId", "accountStatus")
        if k in patch
    }
    if staff_patch and updated.get("role") in DEPARTMENT_SCOPED_ROLES:
        for s_doc in repo.list_collection("staff", {"uid": uid}):
            if s_doc.get("id"):
                repo.update_document("staff", s_doc["id"], staff_patch)

    safe_audit_fields = [k for k in patch.keys() if k not in ("passwordUpdatedAt", "passwordUpdatedBy")]
    if password_changed:
        safe_audit_fields.append("password (updated in Firebase Auth)")
    write_audit_log(
        actor=actor,
        action="user_updated",
        target_type="user",
        target_id=uid,
        department_id=updated.get("departmentId"),
        details=f"Resource Manager updated {target.get('email')}: {', '.join(safe_audit_fields)}",
    )
    return {"user": updated, "passwordUpdated": password_changed}
