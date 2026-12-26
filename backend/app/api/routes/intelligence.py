from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.ai.garud_ai import build_deidentified_context, query_garud_ai
from app.core.config import get_settings
from app.core.constants import UserRole
from app.core.firebase import is_firebase_configured
from app.core.security import (
    require_roles,
    resolve_authorized_department,
    write_audit_log,
)
from app.database.repository import generate_id, repo, utc_now_iso
from app.forecasting.engine import generate_comprehensive_forecasts
from app.optimization.engine import (
    generate_optimization_recommendations,
    simulate_what_if_scenario,
)
from app.schemas.requests import (
    AiGroundedQueryRequest,
    AiQueryRequest,
    AiReportRequest,
    GenerateForecastRequest,
    ReviewPlanRequest,
    RunOptimizationRequest,
    ScenarioSimulateRequest,
)
from app.services.metrics import compute_department_snapshot, filter_alerts_for_user

router = APIRouter(tags=["Predictive Analytics, Optimization & GARUD AI"])
_bearer = HTTPBearer(auto_error=False)

FORECAST_ALLOWED_ROLES = (
    UserRole.MAIN_ADMIN.value,
    UserRole.RESOURCE_MANAGER.value,
    UserRole.DEPARTMENT_MANAGER.value,
)


def _compute_forecasts(scope_dept: str | None, horizon: str) -> dict:
    return generate_comprehensive_forecasts(
        departments=repo.list_collection("departments"),
        beds=repo.list_collection("beds"),
        staff=repo.list_collection("staff"),
        inventory=repo.list_collection("inventory"),
        equipment=repo.list_collection("equipment"),
        history_records=repo.list_collection("admissionsHistory"),
        target_department_id=scope_dept,
        horizon=horizon,
    )


@router.get("/forecasts")
def get_forecasts(
    department_id: str | None = Query(default=None),
    horizon: str = Query(default="7d"),
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    if horizon not in ("24h", "3d", "7d"):
        horizon = "7d"
    return _compute_forecasts(scope_dept, horizon)


@router.post("/forecasts/generate")
def generate_and_store_forecast(
    payload: GenerateForecastRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    bundle = _compute_forecasts(scope_dept, payload.horizon)

    fc_id = generate_id("fc")
    record = {
        "id": fc_id,
        "departmentId": scope_dept or "hospital_wide",
        "forecastType": "comprehensive",
        "horizon": payload.horizon,
        "modelSummary": [
            {
                "departmentId": f["departmentId"],
                "modelType": f["modelType"],
                "isMlModel": f["isMlModel"],
                "metrics": f["metrics"],
                "summary": f["summary"],
            }
            for f in bundle["admissionsForecasts"]
        ],
        "generatedAt": bundle["generatedAt"],
        "generatedBy": user["uid"],
        "isDemoData": repo.is_demo,
    }
    repo.set_document("forecasts", fc_id, record)
    return {**bundle, "forecastRunId": fc_id}


@router.get("/optimization/plans")
def list_optimization_plans(
    department_id: str | None = Query(default=None),
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept = resolve_authorized_department(user, department_id)
    plans = repo.list_collection("resourcePlans")
    if scope_dept:
        plans = [p for p in plans if p.get("departmentId") == scope_dept]
    plans.sort(key=lambda p: p.get("createdAt", ""), reverse=True)
    return {"items": plans, "total": len(plans), "isDemoData": repo.is_demo}


@router.post("/optimization/run")
def run_optimization(
    payload: RunOptimizationRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    bundle = _compute_forecasts(scope_dept, payload.horizon)
    beds = repo.list_collection("beds")
    equipment = repo.list_collection("equipment")
    if scope_dept:
        beds = [b for b in beds if b.get("departmentId") == scope_dept]
        equipment = [e for e in equipment if e.get("departmentId") == scope_dept]

    recs = generate_optimization_recommendations(bundle, beds, equipment, is_demo=repo.is_demo)
    saved = [repo.set_document("resourcePlans", r["id"], r) for r in recs]

    write_audit_log(
        actor=user,
        action="optimization_run",
        target_type="resourcePlans",
        target_id=scope_dept or "hospital_wide",
        department_id=scope_dept,
        details=f"Generated {len(saved)} optimization recommendation(s) requiring human approval.",
    )
    return {"items": saved, "total": len(saved), "isDemoData": repo.is_demo}


@router.patch("/optimization/plans/{plan_id}/review")
def review_optimization_plan(
    plan_id: str,
    payload: ReviewPlanRequest,
    user: dict = Depends(
        require_roles(UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value)
    ),
) -> dict:
    plan = repo.get_document("resourcePlans", plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Optimization recommendation not found.")

    updated = repo.update_document(
        "resourcePlans",
        plan_id,
        {
            "approvalStatus": payload.decision,
            "reviewedBy": user["name"],
            "reviewedByUid": user["uid"],
            "reviewedAt": utc_now_iso(),
            "reviewNote": payload.reviewNote,
        },
    )
    write_audit_log(
        actor=user,
        action=f"resource_plan_{payload.decision}",
        target_type="resourcePlan",
        target_id=plan_id,
        department_id=plan.get("departmentId"),
        details=f"Marked plan '{plan.get('identifiedIssue')}' as {payload.decision}. Note: {payload.reviewNote}",
    )
    return {"plan": updated}


@router.post("/scenarios/simulate")
def simulate_scenario(
    payload: ScenarioSimulateRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept = resolve_authorized_department(user, payload.departmentId)
    return simulate_what_if_scenario(
        departments=repo.list_collection("departments"),
        beds=repo.list_collection("beds"),
        staff=repo.list_collection("staff"),
        inventory=repo.list_collection("inventory"),
        target_department_id=scope_dept,
        admission_surge_pct=payload.admissionSurgePct,
        extra_beds=payload.extraBeds,
        extra_staff=payload.extraStaff,
        discharge_boost_pct=payload.dischargeBoostPct,
    )


def _build_ai_context_for_user(user: dict, requested_dept: str | None) -> tuple[str | None, dict]:
    scope_dept = resolve_authorized_department(user, requested_dept)
    departments = repo.list_collection("departments")
    beds = repo.list_collection("beds")
    admissions = repo.list_collection("admissions")
    staff = repo.list_collection("staff")
    inventory = repo.list_collection("inventory")
    equipment = repo.list_collection("equipment")
    alerts = repo.list_collection("alerts")
    plans = repo.list_collection("resourcePlans")

    if scope_dept:
        departments = [d for d in departments if d.get("departmentId") == scope_dept]
        beds = [b for b in beds if b.get("departmentId") == scope_dept]
        admissions = [a for a in admissions if a.get("departmentId") == scope_dept]
        staff = [s for s in staff if s.get("departmentId") == scope_dept]
        equipment = [e for e in equipment if e.get("departmentId") == scope_dept]
        inventory = [i for i in inventory if i.get("departmentId") in (scope_dept, "hospital_wide")]
        plans = [p for p in plans if p.get("departmentId") == scope_dept]

    dept_snaps = [
        compute_department_snapshot(d, beds, admissions, staff, equipment, inventory, alerts)
        for d in departments
    ]
    visible_alerts = [a for a in filter_alerts_for_user(alerts, user) if a.get("status") == "open"]

    fc_bundle = _compute_forecasts(scope_dept, "3d")
    tot_24 = round(sum(f["summary"]["next24hAdmissions"] for f in fc_bundle["admissionsForecasts"]), 1)
    tot_3d = round(sum(f["summary"]["next3dAdmissions"] for f in fc_bundle["admissionsForecasts"]), 1)
    tot_7d = round(sum(f["summary"]["next7dAdmissions"] for f in fc_bundle["admissionsForecasts"]), 1)

    fc_highlights = {
        "admissionsSummary": {"next24h": tot_24, "next3d": tot_3d, "next7d": tot_7d},
        "peakOccupancyDepartments": [
            {
                "departmentName": o["departmentName"],
                "currentPct": o["currentOccupancyPct"],
                "peakProjectedPct": o["peakProjectedOccupancyPct"],
                "riskLevel": o["riskLevel"],
            }
            for o in fc_bundle["occupancyForecasts"]
        ],
    }

    ctx = build_deidentified_context(
        role=user["role"],
        scope_department=scope_dept,
        departments_summary=dept_snaps,
        inventory_summary=inventory,
        equipment_summary=equipment,
        alerts_summary=visible_alerts,
        forecast_summary=fc_highlights,
        plans_summary=plans,
        is_demo=repo.is_demo,
    )
    return scope_dept, ctx


@router.post("/ai/assistant")
def garud_ai_assistant(
    payload: AiQueryRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept, ctx = _build_ai_context_for_user(user, payload.departmentId)
    hist = [h.model_dump() for h in payload.history]
    result = query_garud_ai(payload.question, ctx, history=hist)
    return {
        **result,
        "scopeDepartmentId": scope_dept or "hospital_wide",
        "isDemoData": repo.is_demo,
        "generatedAt": utc_now_iso(),
    }


@router.post("/ai/grounded-query")
def garud_ai_grounded_query(
    payload: AiGroundedQueryRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Cryptographically verifies a Firebase ID token using Google's public certs so live Gemini
    responses work securely backend-only without exposing GEMINI_API_KEY to the frontend."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token required.",
        )

    settings = get_settings()
    try:
        if is_firebase_configured():
            from app.core.firebase import verify_id_token

            decoded = verify_id_token(credentials.credentials)
        else:
            from google.auth.transport import requests as google_requests
            from google.oauth2 import id_token

            decoded = id_token.verify_firebase_token(
                credentials.credentials,
                google_requests.Request(),
                audience=settings.FIREBASE_PROJECT_ID,
            )
        if not decoded or not decoded.get("uid") and not decoded.get("user_id"):
            raise ValueError("Missing subject UID")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Firebase authentication token.",
        ) from exc

    hist = [h.model_dump() for h in payload.history]
    result = query_garud_ai(payload.question, payload.context, history=hist)
    return {
        **result,
        "generatedAt": utc_now_iso(),
    }


@router.post("/ai/insights")
def garud_ai_insights(
    payload: GenerateForecastRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept, ctx = _build_ai_context_for_user(user, payload.departmentId)
    prompt = (
        "Provide 4 concise executive operational insights highlighting: "
        "(1) highest occupancy risk department, (2) critical inventory shortages, "
        "(3) equipment downtime concerns, and (4) 3-day admissions outlook."
    )
    result = query_garud_ai(prompt, ctx)
    return {
        **result,
        "scopeDepartmentId": scope_dept or "hospital_wide",
        "isDemoData": repo.is_demo,
        "generatedAt": utc_now_iso(),
    }


@router.post("/ai/reports")
def garud_ai_generate_report(
    payload: AiReportRequest,
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    scope_dept, ctx = _build_ai_context_for_user(user, payload.departmentId)
    prompt_map = {
        "executive_summary": "Generate a concise Executive Hospital Operations Summary suitable for the Chief Medical Administrator.",
        "department_performance": "Summarize department-by-department bed utilization, active admissions, and staffing readiness.",
        "resource_risk": "List critical inventory, equipment downtime, and occupancy risks prioritized by urgency.",
        "weekly_utilization": "Generate a weekly resource utilization summary with next 3-day and 7-day forecast highlights.",
    }
    result = query_garud_ai(prompt_map[payload.reportType], ctx)
    rep_id = generate_id("airep")
    record = {
        "id": rep_id,
        "reportType": payload.reportType,
        "departmentId": scope_dept or "hospital_wide",
        "promptSummary": prompt_map[payload.reportType],
        "content": result["answer"],
        "modelUsed": result["modelUsed"],
        "liveGemini": result["liveGemini"],
        "createdBy": user["name"],
        "createdByUid": user["uid"],
        "createdAt": utc_now_iso(),
        "isDemoData": repo.is_demo,
    }
    saved = repo.set_document("aiReports", rep_id, record)
    return {"report": saved}


@router.get("/ai/reports")
def list_ai_reports(
    user: dict = Depends(require_roles(*FORECAST_ALLOWED_ROLES)),
) -> dict:
    reports = repo.list_collection("aiReports")
    # Strict per-user privacy: show only briefings generated by the signed-in user
    reports = [r for r in reports if r.get("createdByUid") == user["uid"]]
    reports.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"items": reports, "total": len(reports), "isDemoData": repo.is_demo}
