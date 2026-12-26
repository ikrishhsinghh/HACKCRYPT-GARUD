from __future__ import annotations

from datetime import datetime, timedelta, timezone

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
    CreateAdmissionRequest,
    CreateEquipmentRequest,
    CreateInventoryRequest,
    CreateShiftRequest,
    CreateStaffRequest,
    UpdateAdmissionRequest,
    UpdateBedStatusRequest,
    UpdateEquipmentRequest,
    UpdateInventoryStockRequest,
    UpdateStaffRequest,
)
from app.services.metrics import build_dashboard_payload, compute_department_snapshot

router = APIRouter(tags=["Hospital Operations"])


@router.get("/dashboard")
def get_dashboard(
    department_id: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    return build_dashboard_payload(user, scope_dept)


@router.get("/departments")
def list_departments(
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, None)
    departments = repo.list_collection("departments")
    if scope_dept:
        departments = [d for d in departments if d.get("departmentId") == scope_dept]

    beds = repo.list_collection("beds")
    admissions = repo.list_collection("admissions")
    staff = repo.list_collection("staff")
    equipment = repo.list_collection("equipment")
    inventory = repo.list_collection("inventory")
    alerts = repo.list_collection("alerts")

    items = [
        compute_department_snapshot(d, beds, admissions, staff, equipment, inventory, alerts)
        for d in departments
    ]
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.get("/departments/{department_id}")
def get_department_detail(
    department_id: str,
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    if department_id not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=404, detail="Department not found.")
    assert_record_department_access(user, department_id)

    dept = repo.get_document("departments", department_id)
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found.")

    beds = repo.list_collection("beds", {"departmentId": scope_dept or department_id})
    admissions = repo.list_collection("admissions", {"departmentId": scope_dept or department_id})
    staff = repo.list_collection("staff", {"departmentId": scope_dept or department_id})
    equipment = repo.list_collection("equipment", {"departmentId": scope_dept or department_id})
    inventory = [
        i
        for i in repo.list_collection("inventory")
        if i.get("departmentId") in (department_id, "hospital_wide")
    ]
    alerts = repo.list_collection("alerts", {"departmentId": department_id})
    history = repo.list_collection("admissionsHistory", {"departmentId": department_id})
    history.sort(key=lambda h: h.get("date", ""))

    return {
        "department": compute_department_snapshot(
            dept, beds, admissions, staff, equipment, inventory, alerts
        ),
        "beds": beds,
        "admissions": admissions[:25],
        "staff": staff,
        "equipment": equipment,
        "inventory": inventory if user["role"] != UserRole.MEDICAL_STAFF.value else [],
        "alerts": alerts,
        "history14d": history[-14:],
        "isDemoData": repo.is_demo,
    }


# ---------------- ADMISSIONS ----------------
@router.get("/admissions")
def list_admissions(
    department_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    filters = {}
    if scope_dept:
        filters["departmentId"] = scope_dept
    if status_filter:
        filters["status"] = status_filter
    items = repo.list_collection("admissions", filters or None)
    items.sort(key=lambda a: a.get("admittedAt", ""), reverse=True)
    total = len(items)
    start = (page - 1) * page_size
    return {
        "items": items[start : start + page_size],
        "total": total,
        "page": page,
        "pageSize": page_size,
        "isDemoData": repo.is_demo,
    }


@router.post("/admissions", status_code=status.HTTP_201_CREATED)
def create_admission(
    payload: CreateAdmissionRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    dept_id = scope_dept or payload.departmentId
    if dept_id not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=400, detail="Invalid department ID.")

    bed_number = None
    if payload.bedId:
        bed = repo.get_document("beds", payload.bedId)
        if not bed or bed.get("departmentId") != dept_id:
            raise HTTPException(status_code=400, detail="Selected bed does not belong to this department.")
        if bed.get("status") != "available":
            raise HTTPException(status_code=409, detail="Selected bed is not currently available.")
        bed_number = bed.get("bedNumber")

    adm_id = generate_id("adm")
    now = datetime.now(timezone.utc)
    expected_dis = now + timedelta(days=payload.expectedStayDays)
    case_suffix = adm_id.split("-")[-1].upper()[:6]
    record = {
        "id": adm_id,
        "caseCode": f"BMFH-{case_suffix}",
        "patientDisplayRef": f"De-identified Case {case_suffix}",
        "departmentId": dept_id,
        "bedId": payload.bedId,
        "bedNumber": bed_number,
        "assignedStaffUid": user["uid"],
        "assignedStaffName": user["name"],
        "admittedAt": now.isoformat(),
        "expectedDischargeAt": expected_dis.isoformat(),
        "dischargedAt": None,
        "acuity": payload.acuity,
        "status": "admitted",
        "source": payload.source,
        "notes": payload.notes,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("admissions", adm_id, record)

    if payload.bedId:
        repo.update_document(
            "beds", payload.bedId, {"status": "occupied", "currentAdmissionId": adm_id}
        )

    write_audit_log(
        actor=user,
        action="admission_created",
        target_type="admission",
        target_id=adm_id,
        department_id=dept_id,
        details=f"Created admission {record['caseCode']} in {dept_id} (bed={bed_number}).",
    )
    return {"admission": saved}


@router.patch("/admissions/{admission_id}")
def update_admission(
    admission_id: str,
    payload: UpdateAdmissionRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    existing = repo.get_document("admissions", admission_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Admission record not found.")
    assert_record_department_access(user, existing.get("departmentId"))

    patch: dict = {}
    if payload.acuity is not None:
        patch["acuity"] = payload.acuity
    if payload.notes is not None:
        patch["notes"] = payload.notes
    if payload.status is not None:
        patch["status"] = payload.status
        if payload.status == "discharged":
            patch["dischargedAt"] = utc_now_iso()
            if existing.get("bedId"):
                repo.update_document(
                    "beds", existing["bedId"], {"status": "available", "currentAdmissionId": None}
                )
            patch["bedId"] = None
            patch["bedNumber"] = None

    updated = repo.update_document("admissions", admission_id, patch)
    write_audit_log(
        actor=user,
        action="admission_updated",
        target_type="admission",
        target_id=admission_id,
        department_id=existing.get("departmentId"),
        details=f"Updated admission {existing.get('caseCode')}: {patch}",
    )
    return {"admission": updated}


# ---------------- BEDS ----------------
@router.get("/beds")
def list_beds(
    department_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    filters = {}
    if scope_dept:
        filters["departmentId"] = scope_dept
    if status_filter:
        filters["status"] = status_filter
    items = repo.list_collection("beds", filters or None)
    items.sort(key=lambda b: b.get("bedNumber", ""))
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.patch("/beds/{bed_id}")
def update_bed_status(
    bed_id: str,
    payload: UpdateBedStatusRequest,
    user: dict = Depends(
        require_roles(
            UserRole.MAIN_ADMIN.value,
            UserRole.RESOURCE_MANAGER.value,
            UserRole.DEPARTMENT_MANAGER.value,
        )
    ),
) -> dict:
    bed = repo.get_document("beds", bed_id)
    if not bed:
        raise HTTPException(status_code=404, detail="Bed not found.")
    assert_record_department_access(user, bed.get("departmentId"))

    patch = {"status": payload.status}
    if payload.status != "occupied":
        patch["currentAdmissionId"] = None
    updated = repo.update_document("beds", bed_id, patch)
    write_audit_log(
        actor=user,
        action="bed_status_updated",
        target_type="bed",
        target_id=bed_id,
        department_id=bed.get("departmentId"),
        details=f"Bed {bed.get('bedNumber')} changed from {bed.get('status')} to {payload.status}.",
    )
    return {"bed": updated}


# ---------------- STAFF ----------------
@router.get("/staff")
def list_staff(
    department_id: str | None = Query(default=None),
    availability: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
) -> dict:
    # Medical staff only sees their own record summary in their dept
    scope_dept = resolve_authorized_department(user, department_id)
    filters = {}
    if scope_dept:
        filters["departmentId"] = scope_dept
    if availability:
        filters["availability"] = availability
    items = repo.list_collection("staff", filters or None)
    if user["role"] == UserRole.MEDICAL_STAFF.value:
        items = [s for s in items if s.get("uid") == user["uid"]]
    items.sort(key=lambda s: s.get("name", ""))
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.post("/staff", status_code=status.HTTP_201_CREATED)
def create_staff_member(
    payload: CreateStaffRequest,
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    if payload.departmentId not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=400, detail="Invalid department ID.")
    sid = generate_id("staff")
    record = {
        "id": sid,
        "uid": f"unlinked-{sid}",
        "name": payload.name.strip(),
        "email": payload.email.strip().lower(),
        "role": UserRole.MEDICAL_STAFF.value,
        "designation": payload.designation.strip(),
        "departmentId": payload.departmentId,
        "employmentStatus": payload.employmentStatus,
        "availability": payload.availability,
        "workloadScore": 45,
        "accountStatus": "active",
        "qualifications": payload.qualifications,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("staff", sid, record)
    write_audit_log(
        actor=user,
        action="staff_added",
        target_type="staff",
        target_id=sid,
        department_id=payload.departmentId,
        details=f"Added staff profile {record['name']} ({payload.designation}).",
    )
    return {"staff": saved}


@router.patch("/staff/{staff_id}")
def update_staff_member(
    staff_id: str,
    payload: UpdateStaffRequest,
    user: dict = Depends(
        require_roles(
            UserRole.MAIN_ADMIN.value,
            UserRole.RESOURCE_MANAGER.value,
            UserRole.DEPARTMENT_MANAGER.value,
        )
    ),
) -> dict:
    existing = repo.get_document("staff", staff_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Staff record not found.")
    assert_record_department_access(user, existing.get("departmentId"))

    patch = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    if "departmentId" in patch and user["role"] == UserRole.DEPARTMENT_MANAGER.value:
        raise HTTPException(status_code=403, detail="Department Managers cannot reassign staff to other departments.")
    updated = repo.update_document("staff", staff_id, patch)
    return {"staff": updated}


# ---------------- SHIFTS ----------------
@router.get("/shifts")
def list_shifts(
    department_id: str | None = Query(default=None),
    date_filter: str | None = Query(default=None, alias="date"),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    filters = {}
    if scope_dept:
        filters["departmentId"] = scope_dept
    if date_filter:
        filters["date"] = date_filter
    items = repo.list_collection("shifts", filters or None)
    if user["role"] == UserRole.MEDICAL_STAFF.value:
        items = [s for s in items if s.get("staffUid") == user["uid"]]
    items.sort(key=lambda s: (s.get("date", ""), s.get("startTime", "")))
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.post("/shifts", status_code=status.HTTP_201_CREATED)
def create_shift(
    payload: CreateShiftRequest,
    user: dict = Depends(
        require_roles(
            UserRole.MAIN_ADMIN.value,
            UserRole.RESOURCE_MANAGER.value,
            UserRole.DEPARTMENT_MANAGER.value,
        )
    ),
) -> dict:
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    dept_id = scope_dept or payload.departmentId
    staff_member = repo.get_document("staff", payload.staffId)
    if not staff_member:
        raise HTTPException(status_code=404, detail="Staff member not found.")
    assert_record_department_access(user, staff_member.get("departmentId"))

    # Simple conflict check: same staff member scheduled on same date
    existing_same_day = repo.list_collection(
        "shifts", {"staffId": payload.staffId, "date": payload.date}
    )
    conflict = len(existing_same_day) > 0
    sh_id = generate_id("shift")
    record = {
        "id": sh_id,
        "staffId": payload.staffId,
        "staffUid": staff_member.get("uid"),
        "staffName": staff_member.get("name"),
        "departmentId": dept_id,
        "date": payload.date,
        "shiftType": payload.shiftType,
        "startTime": payload.startTime,
        "endTime": payload.endTime,
        "status": "conflict" if conflict else "scheduled",
        "notes": "Same-day duplicate shift conflict detected." if conflict else payload.notes,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("shifts", sh_id, record)
    return {"shift": saved, "conflictDetected": conflict}


# ---------------- INVENTORY ----------------
@router.get("/inventory")
def list_inventory(
    department_id: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
) -> dict:
    # Medical staff denied full inventory management
    if user["role"] == UserRole.MEDICAL_STAFF.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Medical Staff cannot access inventory management directly. Submit a resource requirement request instead.",
        )
    scope_dept = resolve_authorized_department(user, department_id)
    items = repo.list_collection("inventory")
    if scope_dept:
        items = [i for i in items if i.get("departmentId") in (scope_dept, "hospital_wide")]
    items.sort(key=lambda i: ({"critical": 0, "low": 1, "healthy": 2}.get(i.get("status", "healthy"), 3), i.get("name", "")))
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.post("/inventory", status_code=status.HTTP_201_CREATED)
def create_inventory_item(
    payload: CreateInventoryRequest,
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    if payload.departmentId != "hospital_wide" and payload.departmentId not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=400, detail="Invalid department ID.")
    item_id = generate_id("inv")
    inv_status = (
        "critical"
        if payload.currentStock <= payload.minThreshold * 0.7
        else ("low" if payload.currentStock <= payload.minThreshold else "healthy")
    )
    record = {
        "id": item_id,
        **payload.model_dump(),
        "lastRestockedAt": utc_now_iso(),
        "status": inv_status,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("inventory", item_id, record)
    return {"item": saved}


@router.patch("/inventory/{item_id}")
def update_inventory_stock(
    item_id: str,
    payload: UpdateInventoryStockRequest,
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    existing = repo.get_document("inventory", item_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Inventory item not found.")

    patch = payload.model_dump(exclude_none=True)
    new_stock = patch.get("currentStock", existing.get("currentStock", 0))
    new_min = patch.get("minThreshold", existing.get("minThreshold", 0))
    patch["status"] = (
        "critical"
        if new_stock <= new_min * 0.7
        else ("low" if new_stock <= new_min else "healthy")
    )
    if "currentStock" in patch and patch["currentStock"] > existing.get("currentStock", 0):
        patch["lastRestockedAt"] = utc_now_iso()
    updated = repo.update_document("inventory", item_id, patch)
    write_audit_log(
        actor=user,
        action="inventory_updated",
        target_type="inventory",
        target_id=item_id,
        department_id=existing.get("departmentId"),
        details=f"Updated {existing.get('name')} stock to {new_stock} (status={patch['status']}).",
    )
    return {"item": updated}


# ---------------- EQUIPMENT ----------------
@router.get("/equipment")
def list_equipment(
    department_id: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    filters = {"departmentId": scope_dept} if scope_dept else None
    items = repo.list_collection("equipment", filters)
    items.sort(key=lambda e: e.get("assetTag", ""))
    return {"items": items, "total": len(items), "isDemoData": repo.is_demo}


@router.post("/equipment", status_code=status.HTTP_201_CREATED)
def create_equipment(
    payload: CreateEquipmentRequest,
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    if payload.departmentId not in VALID_DEPARTMENT_IDS:
        raise HTTPException(status_code=400, detail="Invalid department ID.")
    eq_id = generate_id("eq")
    now = datetime.now(timezone.utc)
    record = {
        "id": eq_id,
        **payload.model_dump(),
        "lastMaintenanceAt": now.isoformat(),
        "nextMaintenanceDue": (now + timedelta(days=45)).isoformat(),
        "downtimeHours30d": 0,
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("equipment", eq_id, record)
    return {"equipment": saved}


@router.patch("/equipment/{equipment_id}")
def update_equipment(
    equipment_id: str,
    payload: UpdateEquipmentRequest,
    user: dict = Depends(
        require_roles(
            UserRole.MAIN_ADMIN.value,
            UserRole.RESOURCE_MANAGER.value,
            UserRole.DEPARTMENT_MANAGER.value,
        )
    ),
) -> dict:
    existing = repo.get_document("equipment", equipment_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Equipment asset not found.")
    assert_record_department_access(user, existing.get("departmentId"))
    patch = payload.model_dump(exclude_none=True)
    updated = repo.update_document("equipment", equipment_id, patch)
    write_audit_log(
        actor=user,
        action="equipment_updated",
        target_type="equipment",
        target_id=equipment_id,
        department_id=existing.get("departmentId"),
        details=f"Updated asset {existing.get('assetTag')}: {patch}",
    )
    return {"equipment": updated}
