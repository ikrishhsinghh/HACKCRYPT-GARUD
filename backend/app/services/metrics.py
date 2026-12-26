from __future__ import annotations

from typing import Any

from app.core.constants import HOSPITAL_WIDE_ROLES
from app.database.repository import repo


def compute_department_snapshot(
    dept: dict[str, Any],
    beds: list[dict[str, Any]],
    admissions: list[dict[str, Any]],
    staff: list[dict[str, Any]],
    equipment: list[dict[str, Any]],
    inventory: list[dict[str, Any]],
    alerts: list[dict[str, Any]],
) -> dict[str, Any]:
    did = dept["departmentId"]
    d_beds = [b for b in beds if b.get("departmentId") == did]
    total_beds = len(d_beds) or int(dept.get("totalBeds", 0))
    occupied = sum(1 for b in d_beds if b.get("status") == "occupied")
    available = sum(1 for b in d_beds if b.get("status") == "available")
    maintenance = sum(1 for b in d_beds if b.get("status") == "maintenance")
    reserved = sum(1 for b in d_beds if b.get("status") == "reserved")
    usable = max(1, total_beds - maintenance)
    occupancy_pct = round((occupied / usable) * 100.0, 1)

    d_adm = [a for a in admissions if a.get("departmentId") == did]
    active_adm = sum(1 for a in d_adm if a.get("status") == "admitted")
    discharged = sum(1 for a in d_adm if a.get("status") == "discharged")

    d_staff = [s for s in staff if s.get("departmentId") == did]
    on_duty = sum(1 for s in d_staff if s.get("availability") == "on_duty")
    st_avail = sum(1 for s in d_staff if s.get("availability") == "available")

    d_eq = [e for e in equipment if e.get("departmentId") == did]
    eq_avail = sum(1 for e in d_eq if e.get("status") == "available")
    eq_in_use = sum(1 for e in d_eq if e.get("status") == "in_use")
    eq_down = sum(1 for e in d_eq if e.get("status") in ("maintenance", "offline"))

    d_inv = [i for i in inventory if i.get("departmentId") in (did, "hospital_wide")]
    inv_critical = sum(1 for i in d_inv if i.get("status") in ("critical", "low"))

    d_alerts = [a for a in alerts if a.get("departmentId") == did and a.get("status") == "open"]

    return {
        **dept,
        "totalBeds": total_beds,
        "usableBeds": usable,
        "occupiedBeds": occupied,
        "availableBeds": available,
        "maintenanceBeds": maintenance,
        "reservedBeds": reserved,
        "occupancyPct": occupancy_pct,
        "totalAdmissions": len(d_adm),
        "activeAdmissions": active_adm,
        "discharges": discharged,
        "totalStaff": len(d_staff),
        "staffOnDuty": on_duty,
        "staffAvailable": st_avail,
        "equipmentTotal": len(d_eq),
        "equipmentAvailable": eq_avail,
        "equipmentInUse": eq_in_use,
        "equipmentUnavailable": eq_down,
        "inventoryAlertsCount": inv_critical,
        "openAlertsCount": len(d_alerts),
    }


def filter_alerts_for_user(alerts: list[dict[str, Any]], user: dict[str, Any]) -> list[dict[str, Any]]:
    role = user.get("role")
    dept_id = user.get("departmentId")
    out = []
    for a in alerts:
        aud = a.get("audience", "all_authorized")
        if role == "main_admin":
            out.append(a)
        elif role == "resource_manager":
            if aud != "main_admin_only":
                out.append(a)
        elif role == "department_manager":
            if aud != "main_admin_only" and a.get("departmentId") == dept_id:
                out.append(a)
        else:  # medical_staff
            if aud == "all_authorized" and a.get("departmentId") == dept_id:
                out.append(a)
    out.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    return out


def build_dashboard_payload(user: dict[str, Any], scope_dept: str | None) -> dict[str, Any]:
    departments = repo.list_collection("departments")
    beds = repo.list_collection("beds")
    admissions = repo.list_collection("admissions")
    staff = repo.list_collection("staff")
    inventory = repo.list_collection("inventory")
    equipment = repo.list_collection("equipment")
    alerts = repo.list_collection("alerts")
    history = repo.list_collection("admissionsHistory")
    plans = repo.list_collection("resourcePlans")
    users = repo.list_collection("users") if user.get("role") in HOSPITAL_WIDE_ROLES else []

    if scope_dept:
        departments = [d for d in departments if d.get("departmentId") == scope_dept]
        beds = [b for b in beds if b.get("departmentId") == scope_dept]
        admissions = [a for a in admissions if a.get("departmentId") == scope_dept]
        staff = [s for s in staff if s.get("departmentId") == scope_dept]
        equipment = [e for e in equipment if e.get("departmentId") == scope_dept]
        inventory = [i for i in inventory if i.get("departmentId") in (scope_dept, "hospital_wide")]
        history = [h for h in history if h.get("departmentId") == scope_dept]
        plans = [p for p in plans if p.get("departmentId") == scope_dept]

    dept_snapshots = [
        compute_department_snapshot(d, beds, admissions, staff, equipment, inventory, alerts)
        for d in departments
    ]

    total_beds = sum(d["totalBeds"] for d in dept_snapshots)
    occupied_beds = sum(d["occupiedBeds"] for d in dept_snapshots)
    available_beds = sum(d["availableBeds"] for d in dept_snapshots)
    maintenance_beds = sum(d["maintenanceBeds"] for d in dept_snapshots)
    usable_beds = max(1, total_beds - maintenance_beds)
    occupancy_pct = round((occupied_beds / usable_beds) * 100.0, 1) if total_beds else 0.0

    # Last 14 days trend from history
    by_date: dict[str, dict[str, Any]] = {}
    for row in history:
        dt = row.get("date", "")
        entry = by_date.setdefault(dt, {"date": dt, "admissions": 0, "discharges": 0})
        entry["admissions"] += int(row.get("admissionsCount", 0))
        entry["discharges"] += int(row.get("dischargesCount", 0))
    trend_14d = sorted(by_date.values(), key=lambda x: x["date"])[-14:]

    # Predicted next-day admissions (simple 7-day rolling mean for fast dashboard load)
    if trend_14d:
        recent_7 = [t["admissions"] for t in trend_14d[-7:]]
        predicted_next_24h = round(sum(recent_7) / len(recent_7), 1)
    else:
        predicted_next_24h = 0.0

    visible_alerts = filter_alerts_for_user(alerts, user)
    open_alerts = [a for a in visible_alerts if a.get("status") == "open"]

    pending_approvals = (
        sum(1 for u in users if u.get("role") == "resource_manager" and u.get("accountStatus") == "pending_approval")
        if user.get("role") == "main_admin"
        else 0
    )

    return {
        "isDemoData": repo.is_demo,
        "dataMode": repo.mode_label,
        "scopeDepartmentId": scope_dept or "hospital_wide",
        "kpis": {
            "totalAdmissions": len(admissions),
            "activeAdmissions": sum(1 for a in admissions if a.get("status") == "admitted"),
            "discharges": sum(1 for a in admissions if a.get("status") == "discharged"),
            "totalBeds": total_beds,
            "occupiedBeds": occupied_beds,
            "availableBeds": available_beds,
            "maintenanceBeds": maintenance_beds,
            "occupancyPct": occupancy_pct,
            "staffTotal": len(staff),
            "staffAvailable": sum(1 for s in staff if s.get("availability") == "available"),
            "staffOnDuty": sum(1 for s in staff if s.get("availability") == "on_duty"),
            "criticalInventory": sum(1 for i in inventory if i.get("status") == "critical"),
            "lowInventory": sum(1 for i in inventory if i.get("status") == "low"),
            "equipmentTotal": len(equipment),
            "equipmentAvailable": sum(1 for e in equipment if e.get("status") == "available"),
            "equipmentUnavailable": sum(1 for e in equipment if e.get("status") in ("maintenance", "offline")),
            "predictedAdmissions24h": predicted_next_24h,
            "openAlerts": len(open_alerts),
            "criticalAlerts": sum(1 for a in open_alerts if a.get("severity") == "critical"),
            "pendingResourceManagerApprovals": pending_approvals,
            "pendingOptimizationPlans": sum(1 for p in plans if p.get("approvalStatus") == "pending_review"),
        },
        "departments": dept_snapshots,
        "admissionsTrend": trend_14d,
        "recentAlerts": open_alerts[:6],
    }
