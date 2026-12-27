from __future__ import annotations

from datetime import datetime, timezone
import hashlib
from typing import Any

from app.core.constants import DEPARTMENT_MAP


def _stable_plan_id(department_id: str, category: str, key: str) -> str:
    digest = hashlib.sha1(f"{department_id}|{category}|{key}".encode("utf-8")).hexdigest()[:12]
    return f"plan-{digest}"


def _try_ortools_bed_staff_allocation(
    occupancy_forecasts: list[dict[str, Any]],
    staff_demand: list[dict[str, Any]],
) -> dict[str, Any] | None:
    """Optional constrained optimization using Google OR-Tools linear solver when available."""
    try:
        from ortools.linear_solver import pywraplp
    except ImportError:
        return None

    solver = pywraplp.Solver.CreateSolver("SCIP")
    if not solver:
        return None

    shortage_depts = [s for s in staff_demand if s["projectedGap"] > 0]
    surplus_depts = [
        s for s in staff_demand if s["currentActiveAndAvailable"] > s["estimatedRequired"]
    ]
    if not shortage_depts or not surplus_depts:
        return {"method": "ortools_milp", "transfers": []}

    x = {}
    for sup in surplus_depts:
        for sh in shortage_depts:
            x[(sup["departmentId"], sh["departmentId"])] = solver.IntVar(0, 5, f"t_{sup['departmentId']}_{sh['departmentId']}")

    # Surplus capacity constraint
    for sup in surplus_depts:
        avail_surplus = sup["currentActiveAndAvailable"] - sup["estimatedRequired"]
        solver.Add(
            sum(x[(sup["departmentId"], sh["departmentId"])] for sh in shortage_depts) <= avail_surplus
        )

    # Shortage demand cap
    for sh in shortage_depts:
        solver.Add(
            sum(x[(sup["departmentId"], sh["departmentId"])] for sup in surplus_depts) <= sh["projectedGap"]
        )

    # Objective: maximize covered gap, prioritizing critical occupancy departments
    occ_map = {o["departmentId"]: o["peakProjectedOccupancyPct"] for o in occupancy_forecasts}
    obj = solver.Objective()
    for sup in surplus_depts:
        for sh in shortage_depts:
            weight = 10 + (5 if occ_map.get(sh["departmentId"], 0) >= 85 else 0)
            obj.SetCoefficient(x[(sup["departmentId"], sh["departmentId"])], weight)
    obj.SetMaximization()

    status = solver.Solve()
    if status not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        return {"method": "ortools_milp", "transfers": []}

    transfers = []
    for (from_d, to_d), var in x.items():
        qty = int(round(var.solution_value()))
        if qty > 0:
            transfers.append({"fromDepartmentId": from_d, "toDepartmentId": to_d, "staffCount": qty})

    return {"method": "ortools_milp", "transfers": transfers}


def generate_optimization_recommendations(
    forecast_bundle: dict[str, Any],
    beds: list[dict[str, Any]],
    equipment: list[dict[str, Any]],
    is_demo: bool = False,
) -> list[dict[str, Any]]:
    """Generate explainable, human-approved operational optimization recommendations.

    NEVER modifies live hospital state or makes autonomous clinical decisions.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    recs: list[dict[str, Any]] = []

    occ_list = forecast_bundle.get("occupancyForecasts", [])
    staff_list = forecast_bundle.get("staffDemandForecasts", [])
    inv_list = forecast_bundle.get("inventoryForecasts", [])
    eq_list = forecast_bundle.get("equipmentDemandForecasts", [])

    # Check OR-Tools availability for cross-department float staffing
    ortools_res = _try_ortools_bed_staff_allocation(occ_list, staff_list)
    solver_used = ortools_res["method"] if ortools_res else "rule_based"

    # 1. Bed Capacity Balancing
    surplus_beds_by_dept = []
    for o in occ_list:
        available_now = max(0, o["usableBeds"] - o["currentOccupied"])
        if o["peakProjectedOccupancyPct"] < 76 and available_now >= 4:
            surplus_beds_by_dept.append((o["departmentId"], o["departmentName"], available_now))

    for o in occ_list:
        if o["peakProjectedOccupancyPct"] >= 85:
            did = o["departmentId"]
            dname = o["departmentName"]
            severity = "critical" if o["peakProjectedOccupancyPct"] >= 90 else "warning"
            overflow_hint = ""
            if surplus_beds_by_dept:
                s_id, s_name, s_avail = max(surplus_beds_by_dept, key=lambda t: t[2])
                if s_id != did:
                    overflow_hint = f" Consider staging non-critical step-down transfers to {s_name} ({s_avail} usable beds currently open)."
            recs.append(
                {
                    "id": _stable_plan_id(did, "bed_capacity", did),
                    "departmentId": did,
                    "departmentName": dname,
                    "category": "bed_capacity",
                    "severity": severity,
                    "identifiedIssue": f"Projected peak bed occupancy reaches {o['peakProjectedOccupancyPct']}% in {dname}.",
                    "supportingEvidence": (
                        f"Current occupancy: {o['currentOccupied']}/{o['usableBeds']} usable beds "
                        f"({o['currentOccupancyPct']}%). Forecasted admissions outpace expected discharges."
                    ),
                    "proposedAction": (
                        f"Initiate discharge readiness review for stable cases in {dname} and hold 2 buffer beds "
                        f"for incoming high-acuity arrivals.{overflow_hint}"
                    ),
                    "expectedBenefit": "Reduces boarding delays and helps keep occupancy below the 85% safety threshold.",
                    "uncertainty": "Depends on actual discharge timing and unscheduled emergency arrival surges.",
                    "solverMethod": solver_used,
                    "approvalStatus": "pending_review",
                    "reviewedBy": None,
                    "reviewedAt": None,
                    "reviewNote": "",
                    "createdAt": now_iso,
                    "isDemoData": is_demo,
                }
            )

    # 2. Staffing Rebalancing (OR-Tools MILP if installed, rule-based otherwise)
    if ortools_res and ortools_res["transfers"]:
        for tr in ortools_res["transfers"]:
            src = DEPARTMENT_MAP.get(tr["fromDepartmentId"], {}).get("name", tr["fromDepartmentId"])
            dst = DEPARTMENT_MAP.get(tr["toDepartmentId"], {}).get("name", tr["toDepartmentId"])
            recs.append(
                {
                    "id": _stable_plan_id(tr["toDepartmentId"], "staff_allocation", tr["fromDepartmentId"]),
                    "departmentId": tr["toDepartmentId"],
                    "departmentName": dst,
                    "category": "staff_allocation",
                    "severity": "warning",
                    "identifiedIssue": f"Projected staffing shortfall in {dst} relative to configured shift minimum.",
                    "supportingEvidence": f"Constrained solver identified transferable capacity in {src} above its projected requirement.",
                    "proposedAction": f"Temporarily reassign {tr['staffCount']} qualified float staff from {src} to {dst} for the next peak shift (subject to credential check).",
                    "expectedBenefit": "Closes staffing gap without immediate external agency overtime cost.",
                    "uncertainty": "Requires supervisor verification of specialty qualifications and rest-window compliance.",
                    "solverMethod": "ortools_milp",
                    "approvalStatus": "pending_review",
                    "reviewedBy": None,
                    "reviewedAt": None,
                    "reviewNote": "",
                    "createdAt": now_iso,
                    "isDemoData": is_demo,
                }
            )
    else:
        for s in staff_list:
            if s["projectedGap"] > 0:
                recs.append(
                    {
                        "id": _stable_plan_id(s["departmentId"], "staff_allocation", s["departmentId"]),
                        "departmentId": s["departmentId"],
                        "departmentName": s["departmentName"],
                        "category": "staff_allocation",
                        "severity": "warning" if s["projectedGap"] <= 2 else "critical",
                        "identifiedIssue": f"Estimated gap of {s['projectedGap']} staff member(s) in {s['departmentName']}.",
                        "supportingEvidence": (
                            f"Active/available pool: {s['currentActiveAndAvailable']} vs workload-adjusted "
                            f"estimate of {s['estimatedRequired']} (configured baseline: {s['configuredMinPerShift']})."
                        ),
                        "proposedAction": f"Request {s['projectedGap']} cross-trained float nurse(s) or authorize voluntary overtime coverage for peak shift.",
                        "expectedBenefit": "Maintains safe workload distribution and reduces nurse fatigue.",
                        "uncertainty": "Uses hospital-configured shift minimums; clinical acuity may require manual adjustment.",
                        "solverMethod": "rule_based",
                        "approvalStatus": "pending_review",
                        "reviewedBy": None,
                        "reviewedAt": None,
                        "reviewNote": "",
                        "createdAt": now_iso,
                        "isDemoData": is_demo,
                    }
                )

    # 3. Inventory Replenishment
    for inv in inv_list:
        if inv["urgency"] in ("critical", "warning") and inv["recommendedOrderQty"] > 0:
            did = inv["departmentId"] if inv["departmentId"] != "hospital_wide" else "general_medicine"
            dname = DEPARTMENT_MAP.get(inv["departmentId"], {}).get("name", "Hospital-Wide")
            recs.append(
                {
                    "id": _stable_plan_id(did, "inventory_reorder", str(inv.get("itemId") or inv["name"])),
                    "departmentId": did,
                    "departmentName": dname,
                    "category": "inventory_reorder",
                    "severity": "critical" if inv["urgency"] == "critical" else "warning",
                    "identifiedIssue": f"{inv['name']} projected to deplete in {inv['daysUntilDepletion']} day(s).",
                    "supportingEvidence": (
                        f"Current stock: {inv['currentStock']} {inv['unit']} | Avg daily use: {inv['avgDailyConsumption']} | "
                        f"Supplier lead time: {inv['leadTimeDays']} days | Reorder point: {inv['reorderPoint']}."
                    ),
                    "proposedAction": f"Issue replenishment PO for {inv['recommendedOrderQty']} {inv['unit']} from {inv['supplierName']}.",
                    "expectedBenefit": "Covers supplier lead time plus 7 days of operational demand and safety stock.",
                    "uncertainty": "Assumes steady daily consumption rate and on-time supplier delivery.",
                    "solverMethod": "rule_based",
                    "approvalStatus": "pending_review",
                    "reviewedBy": None,
                    "reviewedAt": None,
                    "reviewNote": "",
                    "createdAt": now_iso,
                    "isDemoData": is_demo,
                }
            )

    # 4. Equipment Downtime & Utilization Mitigation
    for eq_sum in eq_list:
        if eq_sum["riskLevel"] in ("critical", "warning") and eq_sum["maintenanceOrOffline"] > 0:
            down_assets = [
                e for e in equipment
                if e.get("departmentId") == eq_sum["departmentId"] and e.get("status") in ("maintenance", "offline")
            ]
            tags = ", ".join(e.get("assetTag", e["id"]) for e in down_assets)
            recs.append(
                {
                    "id": _stable_plan_id(eq_sum["departmentId"], "equipment_maintenance", eq_sum["departmentId"]),
                    "departmentId": eq_sum["departmentId"],
                    "departmentName": eq_sum["departmentName"],
                    "category": "equipment_maintenance",
                    "severity": eq_sum["riskLevel"],
                    "identifiedIssue": f"{eq_sum['maintenanceOrOffline']} unit(s) unavailable in {eq_sum['departmentName']} ({tags}).",
                    "supportingEvidence": f"Average department equipment utilization is {eq_sum['avgUtilizationPct']}% with {eq_sum['available']} unit(s) currently idle.",
                    "proposedAction": f"Prioritize biomedical engineering repair ticket for {tags} and verify backup loaner unit readiness.",
                    "expectedBenefit": "Restores redundancy for high-acuity procedures and lowers unplanned downtime risk.",
                    "uncertainty": "Repair turnaround depends on replacement parts availability.",
                    "solverMethod": "rule_based",
                    "approvalStatus": "pending_review",
                    "reviewedBy": None,
                    "reviewedAt": None,
                    "reviewNote": "",
                    "createdAt": now_iso,
                    "isDemoData": is_demo,
                }
            )

    # Also ensure we report bed maintenance count if any department has zero issues
    if not recs:
        maint_total = sum(1 for b in beds if b.get("status") == "maintenance")
        recs.append(
            {
                "id": _stable_plan_id("hospital_wide", "routine_monitoring", "baseline"),
                "departmentId": "hospital_wide",
                "departmentName": "Hospital-Wide",
                "category": "routine_monitoring",
                "severity": "info",
                "identifiedIssue": "No immediate resource shortages detected in the forecast window.",
                "supportingEvidence": f"All monitored departments are within target thresholds ({maint_total} bed(s) currently in routine maintenance).",
                "proposedAction": "Continue standard shift handoff reviews and scheduled preventive equipment checks.",
                "expectedBenefit": "Preserves buffer capacity for unexpected arrivals.",
                "uncertainty": "Subject to real-time changes in emergency volume.",
                "solverMethod": solver_used,
                "approvalStatus": "pending_review",
                "reviewedBy": None,
                "reviewedAt": None,
                "reviewNote": "",
                "createdAt": now_iso,
                "isDemoData": is_demo,
            }
        )

    severity_rank = {"critical": 0, "warning": 1, "info": 2}
    recs.sort(key=lambda r: severity_rank.get(r["severity"], 3))
    return recs


def simulate_what_if_scenario(
    departments: list[dict[str, Any]],
    beds: list[dict[str, Any]],
    staff: list[dict[str, Any]],
    inventory: list[dict[str, Any]],
    target_department_id: str | None,
    admission_surge_pct: float,
    extra_beds: int,
    extra_staff: int,
    discharge_boost_pct: float,
) -> dict[str, Any]:
    """Deterministic what-if scenario simulation for capacity planning."""
    dept_list = [d for d in departments if not target_department_id or d["departmentId"] == target_department_id]
    results = []

    for d in dept_list:
        did = d["departmentId"]
        dept_beds = [b for b in beds if b.get("departmentId") == did]
        usable_beds = max(1, sum(1 for b in dept_beds if b.get("status") != "maintenance"))
        current_occ = sum(1 for b in dept_beds if b.get("status") == "occupied")

        base_adm = float(d.get("baseDailyAdmissions", 8))
        sim_adm = base_adm * (1.0 + admission_surge_pct / 100.0)
        sim_dis = base_adm * 0.92 * (1.0 + discharge_boost_pct / 100.0)
        sim_usable = usable_beds + extra_beds

        # 72-hour net change
        projected_occ_72h = max(0.0, min(float(sim_usable), current_occ + (sim_adm - sim_dis) * 3.0))
        baseline_occ_72h = max(0.0, min(float(usable_beds), current_occ + (base_adm - base_adm * 0.92) * 3.0))

        base_pct = round((baseline_occ_72h / usable_beds) * 100.0, 1)
        sim_pct = round((projected_occ_72h / max(1, sim_usable)) * 100.0, 1)

        dept_staff = [s for s in staff if s.get("departmentId") == did and s.get("availability") in ("on_duty", "available")]
        sim_staff = len(dept_staff) + extra_staff
        required_staff = int(round(d.get("minStaffPerShift", 6) * (1.0 + max(0.0, admission_surge_pct) / 140.0)))

        results.append(
            {
                "departmentId": did,
                "departmentName": d["name"],
                "baselineOccupancyPct72h": base_pct,
                "simulatedOccupancyPct72h": sim_pct,
                "deltaOccupancyPct": round(sim_pct - base_pct, 1),
                "projectedAvailableBeds": round(max(0.0, sim_usable - projected_occ_72h), 1),
                "simulatedActiveStaff": sim_staff,
                "estimatedStaffRequired": required_staff,
                "staffGap": max(0, required_staff - sim_staff),
                "riskStatus": "critical" if sim_pct >= 90 else ("warning" if sim_pct >= 80 else "normal"),
            }
        )

    critical_inv = sum(1 for i in inventory if i.get("status") == "critical")
    return {
        "parameters": {
            "departmentId": target_department_id or "hospital_wide",
            "admissionSurgePct": admission_surge_pct,
            "extraBeds": extra_beds,
            "extraStaff": extra_staff,
            "dischargeBoostPct": discharge_boost_pct,
        },
        "departments": results,
        "inventoryWatchCount": critical_inv,
        "disclaimer": "Deterministic planning estimate for operational review only; not a clinical guarantee.",
    }
