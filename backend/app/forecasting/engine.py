from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import math
from typing import Any

import numpy as np
import pandas as pd

from app.core.constants import DEPARTMENT_MAP, DEPARTMENTS


def _safe_mape(actual: np.ndarray, pred: np.ndarray) -> float | None:
    mask = actual > 0
    if not np.any(mask):
        return None
    return round(float(np.mean(np.abs((actual[mask] - pred[mask]) / actual[mask])) * 100.0), 1)


def _compute_metrics(actual: np.ndarray, pred: np.ndarray) -> dict[str, Any]:
    if len(actual) == 0:
        return {"mae": None, "rmse": None, "mape": None, "holdoutDays": 0}
    err = actual - pred
    mae = round(float(np.mean(np.abs(err))), 2)
    rmse = round(float(np.sqrt(np.mean(err ** 2))), 2)
    mape = _safe_mape(actual, pred)
    return {"mae": mae, "rmse": rmse, "mape": mape, "holdoutDays": int(len(actual))}


def _exp_smoothing_forecast(series: np.ndarray, horizon: int, alpha: float = 0.32) -> np.ndarray:
    if len(series) == 0:
        return np.zeros(horizon)
    level = float(series[0])
    for val in series[1:]:
        level = alpha * float(val) + (1 - alpha) * level
    return np.full(horizon, max(0.0, level))


def _moving_average_forecast(series: np.ndarray, horizon: int, window: int = 7) -> np.ndarray:
    if len(series) == 0:
        return np.zeros(horizon)
    tail = series[-min(window, len(series)) :]
    return np.full(horizon, max(0.0, float(np.mean(tail))))


def _seasonal_dow_forecast(df: pd.DataFrame, start_date: date, horizon: int) -> np.ndarray:
    """Day-of-week aware exponential baseline blending recent 14-day level with DOW multiplier."""
    vals = df["admissionsCount"].to_numpy(dtype=float)
    overall_mean = max(0.1, float(np.mean(vals)))
    recent_level = float(np.mean(vals[-min(14, len(vals)) :]))
    dow_means = df.groupby("dow")["admissionsCount"].mean().to_dict()
    preds = []
    for step in range(horizon):
        target_dow = (start_date + timedelta(days=step)).weekday()
        factor = float(dow_means.get(target_dow, overall_mean)) / overall_mean
        preds.append(max(0.5, recent_level * factor))
    return np.array(preds)


def _try_random_forest_forecast(
    df: pd.DataFrame,
    start_date: date,
    horizon: int,
    test_days: int = 14,
) -> tuple[np.ndarray, dict[str, Any]] | None:
    """Train RandomForestRegressor ONLY when >= 45 historical days exist, using strict chronological split."""
    if len(df) < 45:
        return None
    try:
        from sklearn.ensemble import RandomForestRegressor
    except ImportError:
        return None

    work = df.sort_values("date").reset_index(drop=True).copy()
    work["lag1"] = work["admissionsCount"].shift(1)
    work["lag7"] = work["admissionsCount"].shift(7)
    work["roll7"] = work["admissionsCount"].shift(1).rolling(7).mean()
    work["roll14"] = work["admissionsCount"].shift(1).rolling(14).mean()
    work = work.dropna().reset_index(drop=True)
    if len(work) < 28:
        return None

    features = ["dow", "isWeekend", "lag1", "lag7", "roll7", "roll14"]
    split_idx = max(14, len(work) - test_days)
    train_df = work.iloc[:split_idx]
    test_df = work.iloc[split_idx:]

    model = RandomForestRegressor(n_estimators=120, max_depth=6, min_samples_leaf=2, random_state=42)
    model.fit(train_df[features], train_df["admissionsCount"])
    test_pred = np.maximum(0.0, model.predict(test_df[features]))
    metrics = _compute_metrics(test_df["admissionsCount"].to_numpy(dtype=float), test_pred)

    # Retrain on full cleaned history for forward forecast
    full_model = RandomForestRegressor(n_estimators=120, max_depth=6, min_samples_leaf=2, random_state=42)
    full_model.fit(work[features], work["admissionsCount"])

    hist_vals = list(df.sort_values("date")["admissionsCount"].to_numpy(dtype=float))
    future_preds = []
    for step in range(horizon):
        target_d = start_date + timedelta(days=step)
        dow = target_d.weekday()
        is_wk = 1 if dow in (5, 6) else 0
        lag1 = hist_vals[-1]
        lag7 = hist_vals[-7] if len(hist_vals) >= 7 else hist_vals[-1]
        roll7 = float(np.mean(hist_vals[-7:]))
        roll14 = float(np.mean(hist_vals[-14:]))
        row = pd.DataFrame(
            [{"dow": dow, "isWeekend": is_wk, "lag1": lag1, "lag7": lag7, "roll7": roll7, "roll14": roll14}]
        )
        pred = max(0.5, float(full_model.predict(row)[0]))
        future_preds.append(pred)
        hist_vals.append(pred)

    return np.array(future_preds), metrics


def forecast_department_admissions(
    department_id: str,
    history_records: list[dict[str, Any]],
    horizon_days: int = 7,
) -> dict[str, Any]:
    dept_info = DEPARTMENT_MAP.get(department_id, {"name": department_id, "avgLengthOfStayDays": 3.0})
    dept_rows = [r for r in history_records if r.get("departmentId") == department_id]

    if not dept_rows:
        return {
            "departmentId": department_id,
            "departmentName": dept_info["name"],
            "modelType": "Insufficient Data Baseline",
            "isMlModel": False,
            "historyDays": 0,
            "metrics": {"mae": None, "rmse": None, "mape": None, "holdoutDays": 0},
            "modelComparisons": [],
            "historical": [],
            "predictions": [],
            "horizonPredictions": [],
            "summary": {
                "next24hAdmissions": 0.0,
                "next3dAdmissions": 0.0,
                "next7dAdmissions": 0.0,
            },
            "limitations": "No historical admissions records are available for this department yet.",
        }

    df = pd.DataFrame(dept_rows)
    df["date"] = pd.to_datetime(df["date"]).dt.date
    df = df.groupby("date", as_index=False)[["admissionsCount", "dischargesCount"]].sum().sort_values("date")
    df["dow"] = df["date"].apply(lambda d: d.weekday())
    df["isWeekend"] = df["dow"].isin([5, 6]).astype(int)

    vals = df["admissionsCount"].to_numpy(dtype=float)
    last_date = df["date"].max()
    start_date = last_date + timedelta(days=1)

    if len(df) < 4:
        avg_val = round(float(np.mean(vals)), 1)
        avg_dis_ratio = float(
            np.clip(df["dischargesCount"].sum() / max(1.0, df["admissionsCount"].sum()), 0.70, 1.15)
        )
        spread = max(1.0, round(avg_val * 0.2, 1))
        predictions = []
        for i in range(horizon_days):
            target_d = start_date + timedelta(days=i)
            predictions.append(
                {
                    "date": target_d.isoformat(),
                    "dayLabel": target_d.strftime("%a %b %d"),
                    "predictedAdmissions": avg_val,
                    "predictedDischarges": round(max(0.0, avg_val * avg_dis_ratio), 1),
                    "lowerBound": round(max(0.0, avg_val - spread), 1),
                    "upperBound": round(avg_val + spread, 1),
                }
            )
        historical = [
            {
                "date": row["date"].isoformat(),
                "dayLabel": row["date"].strftime("%a %b %d"),
                "admissions": int(row["admissionsCount"]),
                "discharges": int(row["dischargesCount"]),
            }
            for _, row in df.iterrows()
        ]
        return {
            "departmentId": department_id,
            "departmentName": dept_info["name"],
            "modelType": "Short-History Average Baseline",
            "isMlModel": False,
            "historyDays": int(len(df)),
            "metrics": {"mae": None, "rmse": None, "mape": None, "holdoutDays": 0},
            "modelComparisons": [],
            "historical": historical,
            "predictions": predictions,
            "horizonPredictions": predictions,
            "summary": {
                "next24hAdmissions": round(predictions[0]["predictedAdmissions"], 1),
                "next3dAdmissions": round(sum(p["predictedAdmissions"] for p in predictions[:3]), 1),
                "next7dAdmissions": round(sum(p["predictedAdmissions"] for p in predictions[:7]), 1),
            },
            "limitations": "Fewer than 4 days of historical admissions data exist; seed or accumulate more history for holdout evaluation and ML forecasting.",
        }

    # Chronological holdout evaluation (last 14 days when enough data)
    test_days = 14 if len(df) >= 35 else max(3, len(df) // 4)
    train_vals = vals[:-test_days]
    test_vals = vals[-test_days:]
    train_df = df.iloc[:-test_days]
    eval_start = train_df["date"].max() + timedelta(days=1)

    candidates: list[tuple[str, bool, np.ndarray, dict[str, Any]]] = []

    # 1. Moving average (7-day)
    ma_test = _moving_average_forecast(train_vals, len(test_vals), window=7)
    ma_metrics = _compute_metrics(test_vals, ma_test)
    ma_future = _moving_average_forecast(vals, horizon_days, window=7)
    candidates.append(("7-Day Moving Average (Statistical)", False, ma_future, ma_metrics))

    # 2. Exponential smoothing
    es_test = _exp_smoothing_forecast(train_vals, len(test_vals), alpha=0.32)
    es_metrics = _compute_metrics(test_vals, es_test)
    es_future = _exp_smoothing_forecast(vals, horizon_days, alpha=0.32)
    candidates.append(("Exponential Smoothing (Statistical)", False, es_future, es_metrics))

    # 3. Day-of-week seasonal baseline
    if len(train_df) >= 14:
        dow_test = _seasonal_dow_forecast(train_df, eval_start, len(test_vals))
        dow_metrics = _compute_metrics(test_vals, dow_test)
        dow_future = _seasonal_dow_forecast(df, start_date, horizon_days)
        candidates.append(("Weekly Seasonal Baseline (Statistical)", False, dow_future, dow_metrics))

    # 4. Random Forest Regressor (strictly gated on >= 45 historical days)
    rf_res = _try_random_forest_forecast(df, start_date, horizon_days, test_days=test_days)
    if rf_res is not None:
        rf_future, rf_metrics = rf_res
        candidates.append(("Random Forest Regressor (ML)", True, rf_future, rf_metrics))

    # Select lowest chronological holdout MAE
    best_name, is_ml, best_future, best_metrics = min(
        candidates,
        key=lambda c: c[3]["mae"] if c[3]["mae"] is not None else float("inf"),
    )

    # Avg discharge ratio for occupancy projection
    avg_dis_ratio = float(
        np.clip(
            df["dischargesCount"].tail(21).sum() / max(1.0, df["admissionsCount"].tail(21).sum()),
            0.70,
            1.15,
        )
    )
    spread = float(best_metrics["mae"] or max(1.0, np.std(vals[-14:]) * 0.5))

    predictions = []
    for i in range(horizon_days):
        target_d = start_date + timedelta(days=i)
        pred_adm = round(float(best_future[i]), 1)
        pred_dis = round(max(0.0, pred_adm * avg_dis_ratio), 1)
        predictions.append(
            {
                "date": target_d.isoformat(),
                "dayLabel": target_d.strftime("%a %b %d"),
                "predictedAdmissions": pred_adm,
                "predictedDischarges": pred_dis,
                "lowerBound": round(max(0.0, pred_adm - spread), 1),
                "upperBound": round(pred_adm + spread, 1),
            }
        )

    recent_hist = df.tail(14)
    historical = [
        {
            "date": row["date"].isoformat(),
            "dayLabel": row["date"].strftime("%a %b %d"),
            "admissions": int(row["admissionsCount"]),
            "discharges": int(row["dischargesCount"]),
        }
        for _, row in recent_hist.iterrows()
    ]

    model_comparisons = [
        {"modelType": c[0], "isMlModel": c[1], **c[3]} for c in candidates
    ]

    limitations = (
        f"Evaluated on a {test_days}-day chronological holdout window using {len(df)} days of historical data. "
        "Forecasts do not automatically reflect unscheduled external surges (e.g., mass-casualty events, weather advisories)."
    )
    if any(r.get("isDemoData") for r in dept_rows):
        limitations = "DEMO DATA: Trained on synthetic 90-day demonstration series. " + limitations

    return {
        "departmentId": department_id,
        "departmentName": dept_info["name"],
        "modelType": best_name,
        "isMlModel": is_ml,
        "historyDays": int(len(df)),
        "metrics": best_metrics,
        "modelComparisons": model_comparisons,
        "historical": historical,
        "predictions": predictions,
        "summary": {
            "next24hAdmissions": round(predictions[0]["predictedAdmissions"], 1),
            "next3dAdmissions": round(sum(p["predictedAdmissions"] for p in predictions[:3]), 1),
            "next7dAdmissions": round(sum(p["predictedAdmissions"] for p in predictions[:7]), 1),
        },
        "limitations": limitations,
    }


def generate_comprehensive_forecasts(
    departments: list[dict[str, Any]],
    beds: list[dict[str, Any]],
    staff: list[dict[str, Any]],
    inventory: list[dict[str, Any]],
    equipment: list[dict[str, Any]],
    history_records: list[dict[str, Any]],
    target_department_id: str | None = None,
    horizon: str = "7d",
) -> dict[str, Any]:
    horizon_days = {"24h": 1, "3d": 3, "7d": 7}.get(horizon, 7)
    dept_list = [d for d in departments if not target_department_id or d["departmentId"] == target_department_id]

    admissions_forecasts = []
    occupancy_forecasts = []
    staff_demand = []
    equipment_demand = []

    for d in dept_list:
        did = d["departmentId"]
        fc = forecast_department_admissions(did, history_records, horizon_days=7)
        # Filter returned prediction slice to requested horizon while preserving 7d summary
        fc["activeHorizon"] = horizon
        fc["horizonPredictions"] = fc["predictions"][:horizon_days]
        admissions_forecasts.append(fc)

        # Bed occupancy projection: Current + Expected Admissions - Expected Discharges
        dept_beds = [b for b in beds if b.get("departmentId") == did]
        total_beds = len(dept_beds) or d.get("totalBeds", 0)
        current_occ = sum(1 for b in dept_beds if b.get("status") == "occupied")
        maint_beds = sum(1 for b in dept_beds if b.get("status") == "maintenance")
        usable_beds = max(1, total_beds - maint_beds)

        running_occ = float(current_occ)
        occ_points = []
        peak_occ_pct = 0.0
        for p in fc["predictions"][:horizon_days]:
            running_occ = max(0.0, min(float(total_beds), running_occ + p["predictedAdmissions"] - p["predictedDischarges"]))
            pct = round((running_occ / usable_beds) * 100.0, 1)
            peak_occ_pct = max(peak_occ_pct, pct)
            occ_points.append(
                {
                    "date": p["date"],
                    "dayLabel": p["dayLabel"],
                    "projectedOccupied": round(running_occ, 1),
                    "totalBeds": total_beds,
                    "usableBeds": usable_beds,
                    "projectedOccupancyPct": pct,
                    "projectedAvailable": round(max(0.0, usable_beds - running_occ), 1),
                }
            )

        occupancy_forecasts.append(
            {
                "departmentId": did,
                "departmentName": d["name"],
                "currentOccupied": current_occ,
                "totalBeds": total_beds,
                "usableBeds": usable_beds,
                "currentOccupancyPct": round((current_occ / usable_beds) * 100.0, 1),
                "peakProjectedOccupancyPct": peak_occ_pct,
                "riskLevel": "critical" if peak_occ_pct >= 90 else ("warning" if peak_occ_pct >= 80 else "normal"),
                "points": occ_points,
                "formula": "Projected Occupancy = Current Occupancy + Expected Admissions - Expected Discharges",
            }
        )

        # Staff demand (strictly using hospital-configured minStaffPerShift)
        dept_staff = [s for s in staff if s.get("departmentId") == did]
        active_staff = sum(1 for s in dept_staff if s.get("availability") in ("on_duty", "available"))
        configured_min = int(d.get("minStaffPerShift", 6))
        avg_pred_adm = float(np.mean([p["predictedAdmissions"] for p in fc["predictions"][:horizon_days]])) if fc["predictions"] else 0.0
        base_adm = max(1.0, float(d.get("baseDailyAdmissions", 8)))
        workload_factor = max(0.9, avg_pred_adm / base_adm)
        estimated_needed = int(math.ceil(configured_min * workload_factor))
        gap = max(0, estimated_needed - active_staff)
        staff_demand.append(
            {
                "departmentId": did,
                "departmentName": d["name"],
                "configuredMinPerShift": configured_min,
                "currentActiveAndAvailable": active_staff,
                "totalAssignedStaff": len(dept_staff),
                "estimatedRequired": estimated_needed,
                "projectedGap": gap,
                "avgPredictedDailyAdmissions": round(avg_pred_adm, 1),
                "status": "shortage" if gap > 0 else "adequate",
                "note": "Based on hospital-configured minStaffPerShift scaled by predicted admissions demand.",
            }
        )

        # Equipment demand
        dept_eq = [e for e in equipment if e.get("departmentId") == did]
        eq_avail = sum(1 for e in dept_eq if e.get("status") == "available")
        eq_in_use = sum(1 for e in dept_eq if e.get("status") == "in_use")
        eq_down = sum(1 for e in dept_eq if e.get("status") in ("maintenance", "offline"))
        avg_util = round(float(np.mean([e.get("utilizationPct", 0) for e in dept_eq])), 1) if dept_eq else 0.0
        eq_risk = "critical" if eq_down > 0 and avg_util >= 70 else ("warning" if avg_util >= 75 or eq_down > 0 else "normal")
        equipment_demand.append(
            {
                "departmentId": did,
                "departmentName": d["name"],
                "totalEquipment": len(dept_eq),
                "available": eq_avail,
                "inUse": eq_in_use,
                "maintenanceOrOffline": eq_down,
                "avgUtilizationPct": avg_util,
                "riskLevel": eq_risk,
                "recommendation": (
                    "Expedite preventive repair / arrange backup loaner unit."
                    if eq_risk == "critical"
                    else ("Monitor peak utilization window." if eq_risk == "warning" else "Equipment capacity healthy.")
                ),
            }
        )

    # Inventory depletion forecast
    inv_scope = [
        item for item in inventory
        if not target_department_id or item.get("departmentId") in (target_department_id, "hospital_wide")
    ]
    inventory_forecasts = []
    for item in inv_scope:
        stock = float(item.get("currentStock", 0))
        daily = max(0.1, float(item.get("avgDailyConsumption", 1.0)))
        lead = int(item.get("leadTimeDays", 3))
        safety = float(item.get("safetyStock", 0))
        days_left = round(stock / daily, 1)
        reorder_point = round((daily * lead) + safety, 1)
        suggested_order = int(max(0, math.ceil((daily * (lead + 7)) + safety - stock)))
        if days_left <= lead:
            urgency = "critical"
        elif stock <= reorder_point:
            urgency = "warning"
        else:
            urgency = "healthy"
        inventory_forecasts.append(
            {
                "itemId": item["id"],
                "sku": item["sku"],
                "name": item["name"],
                "departmentId": item.get("departmentId"),
                "currentStock": int(stock),
                "unit": item.get("unit", "units"),
                "avgDailyConsumption": daily,
                "leadTimeDays": lead,
                "daysUntilDepletion": days_left,
                "projectedDepletionDate": (date.today() + timedelta(days=int(max(0, math.floor(days_left))))).isoformat(),
                "reorderPoint": reorder_point,
                "recommendedOrderQty": suggested_order,
                "supplierName": item.get("supplierName", ""),
                "urgency": urgency,
            }
        )
    inventory_forecasts.sort(key=lambda x: x["daysUntilDepletion"])

    # Emergency Demand Forecast highlight
    ed_fc = next((f for f in admissions_forecasts if f["departmentId"] == "emergency"), None)
    emergency_forecast = None
    if ed_fc and ed_fc.get("predictions"):
        ed_peak = max(ed_fc["predictions"][:horizon_days], key=lambda p: p["predictedAdmissions"], default=None)
        emergency_forecast = {
            "departmentId": "emergency",
            "modelType": ed_fc["modelType"],
            "isMlModel": ed_fc["isMlModel"],
            "next24h": ed_fc["summary"]["next24hAdmissions"],
            "next3d": ed_fc["summary"]["next3dAdmissions"],
            "next7d": ed_fc["summary"]["next7dAdmissions"],
            "peakDay": ed_peak,
            "surgeRisk": "high" if ed_peak and ed_peak["predictedAdmissions"] >= 28 else "moderate",
            "operationalNote": (
                "Emergency demand forecast accounts for weekend surge patterns. "
                "Verify triage staffing and trauma bay readiness ahead of peak day."
            ),
        }

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "horizon": horizon,
        "scopeDepartmentId": target_department_id or "hospital_wide",
        "isDemoData": any(r.get("isDemoData") for r in history_records),
        "admissionsForecasts": admissions_forecasts,
        "occupancyForecasts": occupancy_forecasts,
        "staffDemandForecasts": staff_demand,
        "inventoryForecasts": inventory_forecasts,
        "equipmentDemandForecasts": equipment_demand,
        "emergencyForecast": emergency_forecast,
    }
