from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.constants import VALID_DEPARTMENT_IDS, UserRole
from app.core.security import (
    assert_record_department_access,
    get_current_user,
    require_roles,
    resolve_authorized_department,
    write_audit_log,
)
from app.database.repository import generate_id, repo, utc_now_iso
from app.schemas.requests import (
    CreateAlertRequest,
    SystemSettingsUpdateRequest,
    UpdateAlertStatusRequest,
)
from app.services.metrics import compute_department_snapshot, filter_alerts_for_user

router = APIRouter(tags=["Alerts, Reports, Audit Logs & Settings"])


@router.get("/alerts")
def list_alerts(
    department_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    all_alerts = repo.list_collection("alerts")
    visible = filter_alerts_for_user(all_alerts, user)
    if scope_dept:
        visible = [a for a in visible if a.get("departmentId") == scope_dept]
    if status_filter:
        visible = [a for a in visible if a.get("status") == status_filter]
    return {"items": visible, "total": len(visible), "isDemoData": repo.is_demo}


@router.post("/alerts", status_code=status.HTTP_201_CREATED)
def create_alert_or_resource_request(
    payload: CreateAlertRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    """Allows authorized staff to report resource requirements or escalate operational alerts."""
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    dept_id = scope_dept or payload.departmentId or "hospital_wide"
    if dept_id != "hospital_wide" and dept_id not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=400, detail="Invalid department ID.")

    alert_id = generate_id("alert")
    record = {
        "id": alert_id,
        "title": payload.title.strip(),
        "message": payload.message.strip(),
        "severity": payload.severity,
        "category": payload.category,
        "departmentId": dept_id,
        "audience": "all_authorized",
        "status": "open",
        "sourceRef": f"submitted_by:{user['uid']}",
        "createdAt": utc_now_iso(),
        "acknowledgedBy": None,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("alerts", alert_id, record)
    write_audit_log(
        actor=user,
        action="alert_created",
        target_type="alert",
        target_id=alert_id,
        department_id=dept_id,
        details=f"Reported {payload.severity} alert: {record['title']}",
    )
    return {"alert": saved}


@router.patch("/alerts/{alert_id}")
def update_alert_status(
    alert_id: str,
    payload: UpdateAlertStatusRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    existing = repo.get_document("alerts", alert_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Alert not found.")
    if existing.get("departmentId") not in (None, "hospital_wide"):
        assert_record_department_access(user, existing.get("departmentId"))

    updated = repo.update_document(
        "alerts",
        alert_id,
        {
            "status": payload.status,
            "acknowledgedBy": user["name"],
            "acknowledgedAt": utc_now_iso(),
        },
    )
    return {"alert": updated}


@router.get("/reports")
def get_operational_reports(
    report_type: str = Query(default="overview"),
    department_id: str | None = Query(default=None),
    user: dict = Depends(
        require_roles(
            UserRole.MAIN_ADMIN.value,
            UserRole.RESOURCE_MANAGER.value,
            UserRole.DEPARTMENT_MANAGER.value,
        )
    ),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    departments = repo.list_collection("departments")
    beds = repo.list_collection("beds")
    admissions = repo.list_collection("admissions")
    staff = repo.list_collection("staff")
    shifts = repo.list_collection("shifts")
    inventory = repo.list_collection("inventory")
    equipment = repo.list_collection("equipment")
    alerts = repo.list_collection("alerts")
    plans = repo.list_collection("resourcePlans")

    if scope_dept:
        departments = [d for d in departments if d.get("departmentId") == scope_dept]
        beds = [b for b in beds if b.get("departmentId") == scope_dept]
        admissions = [a for a in admissions if a.get("departmentId") == scope_dept]
        staff = [s for s in staff if s.get("departmentId") == scope_dept]
        shifts = [s for s in shifts if s.get("departmentId") == scope_dept]
        inventory = [i for i in inventory if i.get("departmentId") in (scope_dept, "hospital_wide")]
        equipment = [e for e in equipment if e.get("departmentId") == scope_dept]
        plans = [p for p in plans if p.get("departmentId") == scope_dept]

    dept_rows = [
        compute_department_snapshot(d, beds, admissions, staff, equipment, inventory, alerts)
        for d in departments
    ]

    return {
        "generatedAt": utc_now_iso(),
        "reportType": report_type,
        "scopeDepartmentId": scope_dept or "hospital_wide",
        "isDemoData": repo.is_demo,
        "departmentPerformance": dept_rows,
        "summary": {
            "totalAdmissions": len(admissions),
            "activeAdmissions": sum(1 for a in admissions if a.get("status") == "admitted"),
            "discharges": sum(1 for a in admissions if a.get("status") == "discharged"),
            "totalBeds": len(beds),
            "occupiedBeds": sum(1 for b in beds if b.get("status") == "occupied"),
            "availableBeds": sum(1 for b in beds if b.get("status") == "available"),
            "staffTotal": len(staff),
            "staffOnDuty": sum(1 for s in staff if s.get("availability") == "on_duty"),
            "shiftConflicts": sum(1 for s in shifts if s.get("status") == "conflict"),
            "criticalInventory": sum(1 for i in inventory if i.get("status") == "critical"),
            "equipmentUnavailable": sum(1 for e in equipment if e.get("status") in ("maintenance", "offline")),
            "optimizationPlansPending": sum(1 for p in plans if p.get("approvalStatus") == "pending_review"),
        },
        "inventoryWatch": [i for i in inventory if i.get("status") in ("critical", "low")],
        "equipmentIssues": [e for e in equipment if e.get("status") in ("maintenance", "offline")],
        "optimizationPlans": plans[:20],
    }


@router.get("/audit-logs")
def list_audit_logs(
    action: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    _ = user
    logs = repo.list_collection("auditLogs")
    if action:
        logs = [l for l in logs if l.get("action") == action]
    logs.sort(key=lambda l: l.get("timestamp", ""), reverse=True)
    return {"items": logs[:limit], "total": len(logs), "isDemoData": repo.is_demo}


@router.get("/settings")
def get_system_settings(
    user: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    _ = user
    return {"settings": repo.get_settings(), "isDemoData": repo.is_demo}


@router.patch("/settings")
def update_system_settings(
    payload: SystemSettingsUpdateRequest,
    user: dict = Depends(require_roles(UserRole.MAIN_ADMIN.value)),
) -> dict:
    patch = payload.model_dump(exclude_none=True)
    updated = repo.update_settings(patch)
    write_audit_log(
        actor=user,
        action="settings_updated",
        target_type="systemSettings",
        target_id="hospital_config",
        details=f"Updated operational thresholds: {patch}",
    )
    return {"settings": updated}
