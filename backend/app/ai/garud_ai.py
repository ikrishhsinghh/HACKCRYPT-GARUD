from __future__ import annotations

import json
import logging
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("medsync.ai")

SYSTEM_GUARDRAILS = """You are GARUD AI, the intelligent operational assistant for MedSync at Blount Memorial Foundation Hospital.

STRICT RULES:
1. Base EVERY hospital statistic, count, department comparison, forecast, and resource claim STRICTLY on the provided JSON operational snapshot. Quote pre-computed totals in "hospitalSummary" and "forecastHighlights" VERBATIM — do NOT re-add or alter percentages. NEVER fabricate hospital numbers.
2. Clearly distinguish totalBeds, usableBeds (totalBeds minus maintenanceBeds), occupiedBeds, availableBeds, reservedBeds, and maintenanceBeds. Likewise distinguish doctorsTotal from nonDoctorStaffTotal and scheduledShiftsCount.
3. You are an operational administration assistant — NOT a clinician. NEVER diagnose patients, prescribe medications, or recommend clinical treatments.
4. NEVER claim to approve resource plans, modify database records, or access departments outside the provided snapshot.
5. Handle general operational questions, technical questions about hospital resource planning, follow-up questions using prior conversation context, and incomplete/ambiguous inputs gracefully (ask a short clarifying question if needed).
6. Format every response in clean plain text WITHOUT any markdown asterisks (* or **), hash headings (#), or backticks. Use clear short paragraphs, numbered sections, or labeled lines.
7. Always finish every sentence cleanly; keep answers accurate, directly relevant to the user's actual question, and practical for hospital staff and administrators.
8. End operational recommendations with a brief reminder that authorized hospital personnel approve operational changes.
"""

_PII_KEYS = {
    "email",
    "phone",
    "contact",
    "supplierContact",
    "patientName",
    "password",
    "initialPassword",
    "newPassword",
    "passwordResetLink",
    "passwordSetupLink",
    "passwordUpdatedBy",
    "passwordManagedBy",
}


def _scrub_pii(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _scrub_pii(v) for k, v in obj.items() if k not in _PII_KEYS}
    if isinstance(obj, list):
        return [_scrub_pii(x) for x in obj[:30]]
    return obj


def _clean_plain_text(text: str) -> str:
    import re
    cleaned = text.replace("**", "").replace("*", "").replace("`", "")
    cleaned = re.sub(r"(?m)^#{1,6}\s+", "", cleaned)
    cleaned = re.sub(r"(?m)^-{3,}\s*$", "", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def build_deidentified_context(
    role: str,
    scope_department: str | None,
    departments_summary: list[dict[str, Any]],
    inventory_summary: list[dict[str, Any]],
    equipment_summary: list[dict[str, Any]],
    alerts_summary: list[dict[str, Any]],
    forecast_summary: dict[str, Any] | None = None,
    plans_summary: list[dict[str, Any]] | None = None,
    is_demo: bool = False,
) -> dict[str, Any]:
    """Strip ALL personally identifiable patient or staff fields before building AI context."""
    return {
        "hospital": "Blount Memorial Foundation Hospital",
        "dataClassification": "DEMO DATA (synthetic)" if is_demo else "LIVE OPERATIONAL DATA",
        "authorizedScope": scope_department or "all_departments",
        "requesterRole": role,
        "departments": [
            {
                "departmentId": d.get("departmentId"),
                "name": d.get("name"),
                "totalBeds": d.get("totalBeds"),
                "occupiedBeds": d.get("occupiedBeds"),
                "availableBeds": d.get("availableBeds"),
                "maintenanceBeds": d.get("maintenanceBeds"),
                "occupancyPct": d.get("occupancyPct"),
                "activeAdmissions": d.get("activeAdmissions"),
                "staffOnDuty": d.get("staffOnDuty"),
                "staffAvailable": d.get("staffAvailable"),
            }
            for d in departments_summary
        ],
        "inventoryRisks": [
            {
                "name": i.get("name"),
                "departmentId": i.get("departmentId"),
                "currentStock": i.get("currentStock"),
                "minThreshold": i.get("minThreshold"),
                "unit": i.get("unit"),
                "status": i.get("status"),
                "avgDailyConsumption": i.get("avgDailyConsumption"),
                "leadTimeDays": i.get("leadTimeDays"),
            }
            for i in inventory_summary
        ][:15],
        "equipmentStatus": [
            {
                "assetTag": e.get("assetTag"),
                "name": e.get("name"),
                "departmentId": e.get("departmentId"),
                "status": e.get("status"),
                "utilizationPct": e.get("utilizationPct"),
                "downtimeHours30d": e.get("downtimeHours30d"),
            }
            for e in equipment_summary
        ][:20],
        "openAlerts": [
            {
                "title": a.get("title"),
                "severity": a.get("severity"),
                "category": a.get("category"),
                "departmentId": a.get("departmentId"),
                "message": a.get("message"),
            }
            for a in alerts_summary
        ][:12],
        "forecastHighlights": forecast_summary or {},
        "pendingResourcePlans": [
            {
                "departmentName": p.get("departmentName"),
                "category": p.get("category"),
                "severity": p.get("severity"),
                "identifiedIssue": p.get("identifiedIssue"),
                "proposedAction": p.get("proposedAction"),
                "approvalStatus": p.get("approvalStatus"),
            }
            for p in (plans_summary or [])
        ][:10],
    }


def _grounded_fallback_response(prompt: str, context: dict[str, Any], error_note: str | None = None) -> dict[str, Any]:
    depts = context.get("departments", [])
    invs = [i for i in context.get("inventoryRisks", []) if i.get("status") in ("critical", "low")]
    alerts = context.get("openAlerts", [])
    eq_down = [e for e in context.get("equipmentStatus", []) if e.get("status") in ("maintenance", "offline")]

    top_dept = max(depts, key=lambda d: d.get("occupancyPct", 0), default=None)
    lines = []
    if error_note:
        lines.append(f"Note: Live AI response temporarily unavailable. Showing a direct summary from your authorized hospital snapshot.\n")
    lines.append(f"Query: {prompt}\n")
    if top_dept:
        lines.append(
            f"Highest Occupancy: {top_dept['name']} at {top_dept['occupancyPct']}% "
            f"({top_dept['occupiedBeds']}/{top_dept['totalBeds']} beds occupied, {top_dept['availableBeds']} available)."
        )
    if depts:
        total_beds = sum(d.get("totalBeds", 0) for d in depts)
        occ_beds = sum(d.get("occupiedBeds", 0) for d in depts)
        pct = round((occ_beds / max(1, total_beds)) * 100, 1)
        lines.append(f"Authorized Capacity: {occ_beds}/{total_beds} beds occupied ({pct}% overall).")
    if invs:
        items_txt = "; ".join(
            f"{i['name']} ({i['currentStock']} {i['unit']} vs min {i['minThreshold']})" for i in invs[:5]
        )
        lines.append(f"Inventory Watch: {items_txt}.")
    if eq_down:
        eq_txt = ", ".join(f"{e['assetTag']} {e['name']} ({e['status']})" for e in eq_down[:4])
        lines.append(f"Equipment Unavailable: {eq_txt}.")
    if alerts:
        lines.append(f"Open Alerts: {len(alerts)} active alert(s) in your authorized scope.")

    fc = context.get("forecastHighlights", {})
    if fc.get("admissionsSummary"):
        lines.append(
            f"Predicted Admissions: Next 24h {fc['admissionsSummary'].get('next24h')}, "
            f"Next 3d {fc['admissionsSummary'].get('next3d')}, Next 7d {fc['admissionsSummary'].get('next7d')}."
        )

    lines.append("\nReminder: Operational changes require review by authorized hospital personnel.")
    return {
        "answer": _clean_plain_text("\n".join(lines)),
        "modelUsed": "deterministic_grounded_fallback",
        "liveGemini": False,
    }


def query_garud_ai(
    prompt: str,
    context: dict[str, Any],
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        return _grounded_fallback_response(prompt, context, "GEMINI_API_KEY not configured")

    clean_prompt = prompt.strip()
    if not clean_prompt:
        return {
            "answer": "Please enter a question about hospital capacity, admissions, beds, staffing, inventory, or equipment.",
            "modelUsed": "input_guard",
            "liveGemini": False,
        }

    safe_context = _scrub_pii(context)
    history_lines = []
    for turn in (history or [])[-8:]:
        role_label = "User" if turn.get("role") == "user" else "GARUD AI"
        text = str(turn.get("text", "")).strip()
        if text:
            history_lines.append(f"{role_label}: {text[:700]}")

    history_block = (
        "\nRECENT CONVERSATION CONTEXT:\n" + "\n".join(history_lines) + "\n"
        if history_lines
        else ""
    )

    full_prompt = (
        f"AUTHORIZED OPERATIONAL SNAPSHOT (JSON — DE-IDENTIFIED):\n"
        f"{json.dumps(safe_context, indent=2)}\n"
        f"{history_block}\n"
        f"CURRENT USER MESSAGE:\n{clean_prompt}"
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=full_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_GUARDRAILS,
                temperature=0.25,
                max_output_tokens=1200,
            ),
        )
        text = _clean_plain_text(response.text or "")
        if not text:
            return _grounded_fallback_response(clean_prompt, safe_context, "Empty response from Gemini")
        return {
            "answer": text,
            "modelUsed": settings.GEMINI_MODEL,
            "liveGemini": True,
        }
    except Exception as exc:
        logger.warning("Gemini API call failed: %s", exc)
        return _grounded_fallback_response(clean_prompt, safe_context, str(exc)[:180])
