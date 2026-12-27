from __future__ import annotations

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database.repository import repo
from app.main import app


@pytest.fixture(autouse=True)
def reset_sandbox():
    if repo.is_demo:
        repo.reset_demo_state()
    yield


client = TestClient(app)


def login_as(email: str, password: str) -> str:
    res = client.post("/api/auth/demo-login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["accessToken"]


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["firebaseProjectId"] == "medsync-12a3e"


def test_unauthenticated_access_blocked():
    res = client.get("/api/dashboard")
    assert res.status_code == 401


def test_pending_resource_manager_blocked_from_login():
    res = client.post(
        "/api/auth/demo-login",
        json={"email": "d.carter@blountmemorial.org", "password": "MedSyncPending@2026"},
    )
    assert res.status_code == 403
    assert "awaiting approval" in res.json()["detail"].lower()


def test_main_admin_can_view_all_departments_and_audit_logs():
    token = login_as("admin@blountmemorial.org", "MedSyncAdmin@2026")
    depts = client.get("/api/departments", headers=auth_headers(token))
    assert depts.status_code == 200
    assert depts.json()["total"] == 6

    logs = client.get("/api/audit-logs", headers=auth_headers(token))
    assert logs.status_code == 200
    assert logs.json()["total"] >= 1


def test_resource_manager_cannot_create_main_admin_or_resource_manager():
    token = login_as("resources@blountmemorial.org", "MedSyncResource@2026")
    res = client.post(
        "/api/users",
        headers=auth_headers(token),
        json={
            "name": "Unauthorized Escalation",
            "email": "evil.rm@blountmemorial.org",
            "role": "resource_manager",
            "designation": "Resource Manager",
            "initialPassword": "TestPassword@2026",
        },
    )
    assert res.status_code == 403

    # RM cannot view audit logs or approve pending RMs
    assert client.get("/api/audit-logs", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/users/approvals", headers=auth_headers(token)).status_code == 403

    # RM CAN create department manager
    ok_res = client.post(
        "/api/users",
        headers=auth_headers(token),
        json={
            "name": "Dr. Test Manager",
            "email": "test.mgr@blountmemorial.org",
            "role": "department_manager",
            "departmentId": "pediatrics",
            "designation": "Pediatrics Lead",
            "initialPassword": "TestPassword@2026",
        },
    )
    assert ok_res.status_code == 201


def test_department_manager_cross_department_isolation():
    token = login_as("gm.manager@blountmemorial.org", "MedSyncDeptGM@2026")
    # Own department allowed
    own = client.get("/api/departments", headers=auth_headers(token))
    assert own.status_code == 200
    assert own.json()["total"] == 1
    assert own.json()["items"][0]["departmentId"] == "general_medicine"

    # Cross-department requests MUST return 403
    assert client.get("/api/dashboard?department_id=icu", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/admissions?department_id=icu", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/departments/icu", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/forecasts?department_id=emergency", headers=auth_headers(token)).status_code == 403


def test_medical_staff_restrictions():
    token = login_as("er.staff@blountmemorial.org", "MedSyncStaffER@2026")
    assert client.get("/api/users", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/inventory", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/forecasts", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/audit-logs", headers=auth_headers(token)).status_code == 403
    assert client.get("/api/departments/icu", headers=auth_headers(token)).status_code == 403

    # Allowed operational access in assigned department (Emergency)
    assert client.get("/api/dashboard", headers=auth_headers(token)).status_code == 200
    assert client.get("/api/beds", headers=auth_headers(token)).status_code == 200


def test_forecasting_and_optimization_pipeline():
    token = login_as("admin@blountmemorial.org", "MedSyncAdmin@2026")
    fc = client.get("/api/forecasts?horizon=7d", headers=auth_headers(token))
    assert fc.status_code == 200
    body = fc.json()
    assert len(body["admissionsForecasts"]) == 6
    first_fc = body["admissionsForecasts"][0]
    assert len(first_fc["predictions"]) == 7
    assert first_fc["metrics"]["mae"] is not None

    opt = client.post("/api/optimization/run", headers=auth_headers(token), json={"horizon": "7d"})
    assert opt.status_code == 200
    plans = opt.json()["items"]
    assert len(plans) >= 1
    assert all(p["approvalStatus"] == "pending_review" for p in plans)

    # Approve first plan (human-in-the-loop)
    review = client.patch(
        f"/api/optimization/plans/{plans[0]['id']}/review",
        headers=auth_headers(token),
        json={"decision": "approved", "reviewNote": "Verified by administrator"},
    )
    assert review.status_code == 200
    assert review.json()["plan"]["approvalStatus"] == "approved"


def test_garud_ai_assistant_grounded_response():
    token = login_as("icu.manager@blountmemorial.org", "MedSyncDeptICU@2026")
    res = client.post(
        "/api/ai/assistant",
        headers=auth_headers(token),
        json={"question": "Summarize ICU occupancy and inventory risks."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["scopeDepartmentId"] == "icu"
    assert len(data["answer"]) > 20


def test_user_edit_and_password_rbac():
    admin_token = login_as("admin@blountmemorial.org", "MedSyncAdmin@2026")
    rm_token = login_as("resources@blountmemorial.org", "MedSyncResource@2026")

    # Main Admin sees all users with safe encrypted password status (no plaintext passwords, no vendor name)
    admin_users = client.get("/api/users", headers=auth_headers(admin_token))
    assert admin_users.status_code == 200
    items = admin_users.json()["items"]
    assert any(u["role"] == "main_admin" for u in items)
    assert all("password" not in u and "initialPassword" not in u and "newPassword" not in u for u in items)
    assert all(u.get("passwordManagedBy") == "Encrypted (Protected)" for u in items)

    # Reset-link endpoint is removed
    assert client.post(
        "/api/users/demo-staff-er/password-reset-link",
        headers=auth_headers(admin_token),
    ).status_code in (404, 405)

    # Main Admin CAN edit user details & password directly
    admin_upd = client.patch(
        "/api/users/demo-staff-gm",
        headers=auth_headers(admin_token),
        json={"designation": "Senior Ward Nurse", "newPassword": "AdminSetPassword@2026"},
    )
    assert admin_upd.status_code == 200
    assert admin_upd.json()["passwordUpdated"] is True
    assert client.post(
        "/api/auth/demo-login",
        json={"email": "gm.staff@blountmemorial.org", "password": "AdminSetPassword@2026"},
    ).status_code == 200

    # Resource Manager sees all non-admin users, NEVER Main Admin
    rm_users = client.get("/api/users", headers=auth_headers(rm_token))
    assert rm_users.status_code == 200
    assert all(u["role"] != "main_admin" for u in rm_users.json()["items"])
    assert any(u["role"] == "resource_manager" for u in rm_users.json()["items"])

    # Resource Manager CANNOT edit Main Admin or assign Main Admin role
    assert client.patch(
        "/api/users/demo-main-admin",
        headers=auth_headers(rm_token),
        json={"name": "Hacked", "newPassword": "NewPassword@2026"},
    ).status_code == 403
    assert client.patch(
        "/api/users/demo-staff-er",
        headers=auth_headers(rm_token),
        json={"role": "main_admin"},
    ).status_code == 403

    # Resource Manager CAN edit non-admin user details & password (without storing plaintext password)
    upd = client.patch(
        "/api/users/demo-staff-er",
        headers=auth_headers(rm_token),
        json={
            "name": "Maya Patel Updated",
            "designation": "Lead Emergency Nurse",
            "newPassword": "UpdatedStaffPass@2026",
        },
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["passwordUpdated"] is True
    updated_user = upd.json()["user"]
    assert updated_user["name"] == "Maya Patel Updated"
    assert updated_user["designation"] == "Lead Emergency Nurse"
    assert "newPassword" not in updated_user and "password" not in updated_user
    assert updated_user.get("passwordUpdatedAt")

    # Verify new password works immediately and old password no longer works
    assert client.post(
        "/api/auth/demo-login",
        json={"email": "er.staff@blountmemorial.org", "password": "MedSyncStaffER@2026"},
    ).status_code == 401
    assert client.post(
        "/api/auth/demo-login",
        json={"email": "er.staff@blountmemorial.org", "password": "UpdatedStaffPass@2026"},
    ).status_code == 200

    # Verify audit log does NOT contain plaintext password
    logs = client.get("/api/audit-logs", headers=auth_headers(admin_token))
    assert logs.status_code == 200
    assert all("UpdatedStaffPass@2026" not in str(entry) for entry in logs.json()["items"])
    assert all("AdminSetPassword@2026" not in str(entry) for entry in logs.json()["items"])

    # Resource Manager CAN also update own/peer RM details & password (without changing role)
    rm_upd = client.patch(
        "/api/users/demo-resource-mgr",
        headers=auth_headers(rm_token),
        json={"designation": "VP Hospital Resources", "newPassword": "UpdatedRMPass@2026"},
    )
    assert rm_upd.status_code == 200
    assert rm_upd.json()["passwordUpdated"] is True
    assert client.patch(
        "/api/users/demo-resource-mgr",
        headers=auth_headers(rm_token),
        json={"role": "department_manager"},
    ).status_code == 403
