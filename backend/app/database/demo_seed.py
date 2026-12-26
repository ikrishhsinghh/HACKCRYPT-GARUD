from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import random
from typing import Any

from app.core.constants import DEPARTMENTS, AccountStatus, UserRole
from app.core.demo_auth import hash_demo_password

SAMPLE_DATA_DIR = Path(__file__).resolve().parents[3] / "sample-data" / "synthetic-hospital-data"


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def build_synthetic_dataset(seed: int = 2026) -> dict[str, Any]:
    """Generate deterministic, de-identified synthetic hospital data for DEMO / hackathon preview.

    Every operational record is explicitly tagged `isDemoData: True`.
    Zero real patient-identifiable information is used.
    """
    rng = random.Random(seed)
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)

    # 1. Users (4 primary roles + pending Resource Manager for approval demo)
    # Note: password hashes are stored separately in `demoCredentials`, NEVER inside `users`.
    users: list[dict[str, Any]] = [
        {
            "uid": "demo-main-admin",
            "name": "Dr. Vikram Rao",
            "email": "admin@blountmemorial.org",
            "role": UserRole.MAIN_ADMIN.value,
            "departmentId": None,
            "designation": "Chief Medical Administrator",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "system_bootstrap",
            "approvedBy": "system_bootstrap",
            "createdAt": _iso(now - timedelta(days=90)),
            "updatedAt": _iso(now - timedelta(days=1)),
            "isDemoData": True,
        },
        {
            "uid": "demo-resource-mgr",
            "name": "Sarah Mitchell",
            "email": "resources@blountmemorial.org",
            "role": UserRole.RESOURCE_MANAGER.value,
            "departmentId": None,
            "designation": "Director of Hospital Resources",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "demo-main-admin",
            "approvedBy": "demo-main-admin",
            "createdAt": _iso(now - timedelta(days=75)),
            "updatedAt": _iso(now - timedelta(days=2)),
            "isDemoData": True,
        },
        {
            "uid": "demo-rm-pending",
            "name": "Daniel Carter",
            "email": "d.carter@blountmemorial.org",
            "role": UserRole.RESOURCE_MANAGER.value,
            "departmentId": None,
            "designation": "Associate Resource Manager",
            "accountStatus": AccountStatus.PENDING_APPROVAL.value,
            "createdBy": "demo-main-admin",
            "approvedBy": None,
            "createdAt": _iso(now - timedelta(days=1)),
            "updatedAt": _iso(now - timedelta(days=1)),
            "isDemoData": True,
        },
        {
            "uid": "demo-dept-gm",
            "name": "Dr. Robert Vance",
            "email": "gm.manager@blountmemorial.org",
            "role": UserRole.DEPARTMENT_MANAGER.value,
            "departmentId": "general_medicine",
            "designation": "Head of General Medicine",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "demo-resource-mgr",
            "approvedBy": "demo-resource-mgr",
            "createdAt": _iso(now - timedelta(days=60)),
            "updatedAt": _iso(now - timedelta(days=3)),
            "isDemoData": True,
        },
        {
            "uid": "demo-dept-icu",
            "name": "Dr. Arjun Mehta",
            "email": "icu.manager@blountmemorial.org",
            "role": UserRole.DEPARTMENT_MANAGER.value,
            "departmentId": "icu",
            "designation": "ICU Department Manager",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "demo-resource-mgr",
            "approvedBy": "demo-resource-mgr",
            "createdAt": _iso(now - timedelta(days=58)),
            "updatedAt": _iso(now - timedelta(days=3)),
            "isDemoData": True,
        },
        {
            "uid": "demo-staff-er",
            "name": "Maya Patel, RN",
            "email": "er.staff@blountmemorial.org",
            "role": UserRole.MEDICAL_STAFF.value,
            "departmentId": "emergency",
            "designation": "Senior Emergency Nurse",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "demo-resource-mgr",
            "approvedBy": "demo-resource-mgr",
            "createdAt": _iso(now - timedelta(days=45)),
            "updatedAt": _iso(now - timedelta(days=1)),
            "isDemoData": True,
        },
        {
            "uid": "demo-staff-gm",
            "name": "James Holloway, RN",
            "email": "gm.staff@blountmemorial.org",
            "role": UserRole.MEDICAL_STAFF.value,
            "departmentId": "general_medicine",
            "designation": "Ward Charge Nurse",
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "demo-resource-mgr",
            "approvedBy": "demo-resource-mgr",
            "createdAt": _iso(now - timedelta(days=40)),
            "updatedAt": _iso(now - timedelta(days=2)),
            "isDemoData": True,
        },
    ]

    # Demo sandbox credentials map (kept strictly outside `users` collection)
    demo_credentials: dict[str, str] = {
        "admin@blountmemorial.org": hash_demo_password("MedSyncAdmin@2026"),
        "resources@blountmemorial.org": hash_demo_password("MedSyncResource@2026"),
        "d.carter@blountmemorial.org": hash_demo_password("MedSyncPending@2026"),
        "gm.manager@blountmemorial.org": hash_demo_password("MedSyncDeptGM@2026"),
        "icu.manager@blountmemorial.org": hash_demo_password("MedSyncDeptICU@2026"),
        "er.staff@blountmemorial.org": hash_demo_password("MedSyncStaffER@2026"),
        "gm.staff@blountmemorial.org": hash_demo_password("MedSyncStaffGM@2026"),
    }

    # 2. Departments
    departments: list[dict[str, Any]] = []
    for d in DEPARTMENTS:
        departments.append(
            {
                **d,
                "updatedAt": _iso(now - timedelta(hours=2)),
                "isDemoData": True,
            }
        )

    # 3. Beds (all 176 beds across 6 departments)
    bed_type_map = {
        "general_medicine": "general",
        "emergency": "emergency",
        "icu": "icu",
        "surgery_ot": "ot_recovery",
        "pediatrics": "pediatric",
        "obstetrics_gynecology": "maternity",
    }
    target_occupied_ratio = {
        "general_medicine": 0.85,
        "emergency": 0.89,
        "icu": 0.90,
        "surgery_ot": 0.71,
        "pediatrics": 0.67,
        "obstetrics_gynecology": 0.77,
    }
    beds: list[dict[str, Any]] = []
    for d in DEPARTMENTS:
        dept_id = d["departmentId"]
        code = d["code"]
        total = d["totalBeds"]
        occ_count = round(total * target_occupied_ratio[dept_id])
        maint_count = 1 if total >= 24 else 0
        for idx in range(1, total + 1):
            bed_id = f"{dept_id}-bed-{idx:03d}"
            if idx <= occ_count:
                status = "occupied"
            elif idx <= occ_count + maint_count:
                status = "maintenance"
            elif idx == occ_count + maint_count + 1:
                status = "reserved"
            else:
                status = "available"
            beds.append(
                {
                    "id": bed_id,
                    "bedNumber": f"{code}-{idx:03d}",
                    "departmentId": dept_id,
                    "ward": f"{code} Ward {'A' if idx <= total // 2 else 'B'}",
                    "bedType": bed_type_map[dept_id],
                    "status": status,
                    "currentAdmissionId": None,
                    "updatedAt": _iso(now - timedelta(hours=rng.randint(1, 36))),
                    "isDemoData": True,
                }
            )

    # 4. Staff Directory
    role_designations = {
        "general_medicine": [
            ("Dr. Robert Vance", "Senior Attending Physician", "department_manager", ["MD", "Internal Medicine"]),
            ("James Holloway, RN", "Ward Charge Nurse", "medical_staff", ["RN", "ACLS"]),
            ("Dr. Kavya Menon", "Resident Physician", "medical_staff", ["MD"]),
            ("Rachel Foster, RN", "Registered Nurse", "medical_staff", ["RN", "BLS"]),
            ("Thomas Rivera, RN", "Registered Nurse", "medical_staff", ["RN", "BLS"]),
            ("Anita Sharma", "Patient Care Technician", "medical_staff", ["CNA"]),
            ("Liam O'Connor, RN", "Night Shift Nurse", "medical_staff", ["RN", "ACLS"]),
            ("Dr. Nina Kowalski", "Hospitalist", "medical_staff", ["MD", "Internal Medicine"]),
        ],
        "emergency": [
            ("Dr. Elena Brooks", "Emergency Dept Head", "department_manager", ["MD", "Emergency Medicine"]),
            ("Maya Patel, RN", "Senior Emergency Nurse", "medical_staff", ["RN", "CEN", "TNCC"]),
            ("Dr. Marcus Reid", "Trauma Physician", "medical_staff", ["MD", "ATLS"]),
            ("Chloe Kim, RN", "Triage Nurse", "medical_staff", ["RN", "BLS"]),
            ("Devon Price, EMT", "Emergency Paramedic", "medical_staff", ["EMT-P", "ACLS"]),
            ("Dr. Omar Farooq", "ER Attending", "medical_staff", ["MD", "Emergency Medicine"]),
            ("Grace Nguyen, RN", "Critical ER Nurse", "medical_staff", ["RN", "CEN"]),
            ("Samuel Boateng, RN", "Registered Nurse", "medical_staff", ["RN", "ACLS"]),
        ],
        "icu": [
            ("Dr. Arjun Mehta", "ICU Department Manager", "department_manager", ["MD", "Critical Care"]),
            ("Sophia Alvarez, RN", "ICU Charge Nurse", "medical_staff", ["RN", "CCRN"]),
            ("Dr. Peter Walsh", "Intensivist", "medical_staff", ["MD", "Pulmonary CC"]),
            ("Meera Joshi, RN", "Critical Care Nurse", "medical_staff", ["RN", "CCRN"]),
            ("Ethan Cooper, RT", "Respiratory Therapist", "medical_staff", ["RRT"]),
            ("Zoe Harrison, RN", "Critical Care Nurse", "medical_staff", ["RN", "CCRN"]),
            ("Dr. David Park", "Critical Care Fellow", "medical_staff", ["MD"]),
        ],
        "surgery_ot": [
            ("Dr. Hannah Lin", "Chief of Surgery", "department_manager", ["MD", "General Surgery"]),
            ("Lucas Bell, RN", "OT Scrub Nurse", "medical_staff", ["RN", "CNOR"]),
            ("Dr. Amir Hassan", "Anesthesiologist", "medical_staff", ["MD", "Anesthesiology"]),
            ("Olivia Shaw, RN", "PACU Recovery Nurse", "medical_staff", ["RN", "CPAN"]),
            ("Noah Grant", "Surgical Technologist", "medical_staff", ["CST"]),
            ("Dr. Victoria Cruz", "Orthopedic Surgeon", "medical_staff", ["MD", "Orthopedics"]),
            ("Emily Sanders, RN", "Circulating Nurse", "medical_staff", ["RN", "CNOR"]),
        ],
        "pediatrics": [
            ("Dr. Claire Bennett", "Pediatrics Dept Head", "department_manager", ["MD", "Pediatrics"]),
            ("Avery Morales, RN", "Pediatric Nurse", "medical_staff", ["RN", "CPN", "PALS"]),
            ("Dr. Rohan Kulkarni", "Pediatrician", "medical_staff", ["MD", "Pediatrics"]),
            ("Hannah Ross, RN", "NICU/Peds Nurse", "medical_staff", ["RN", "PALS"]),
            ("Benjamin Lee, RN", "Registered Nurse", "medical_staff", ["RN", "PALS"]),
            ("Maya Dawson", "Pediatric Care Tech", "medical_staff", ["CNA"]),
        ],
        "obstetrics_gynecology": [
            ("Dr. Priya Nair", "OB/GYN Dept Head", "department_manager", ["MD", "OB/GYN"]),
            ("Isabella Ward, RN", "Labor & Delivery Nurse", "medical_staff", ["RN", "RNC-OB"]),
            ("Dr. Natalie Green", "Obstetrician", "medical_staff", ["MD", "OB/GYN"]),
            ("Sonia Verma, RN", "Postpartum Nurse", "medical_staff", ["RN", "NRP"]),
            ("Lauren Hayes, CNM", "Nurse Midwife", "medical_staff", ["CNM"]),
            ("Keiko Tanaka, RN", "Maternity Nurse", "medical_staff", ["RN", "RNC-OB"]),
        ],
    }
    staff: list[dict[str, Any]] = []
    avail_cycle = ["on_duty", "on_duty", "available", "on_duty", "off_duty", "available", "on_duty", "on_leave"]
    user_uid_by_name = {u["name"]: u["uid"] for u in users}
    s_counter = 1
    for dept_id, members in role_designations.items():
        for i, (name, designation, role, quals) in enumerate(members):
            sid = f"staff-{s_counter:03d}"
            uid = user_uid_by_name.get(name, f"unlinked-{sid}")
            email_slug = name.lower().replace("dr. ", "").replace(", rn", "").replace(", rt", "").replace(", emt", "").replace(", cnm", "").replace("'", "").replace(" ", ".")
            availability = avail_cycle[(i + s_counter) % len(avail_cycle)]
            if dept_id == "icu" and availability == "off_duty":
                availability = "on_duty"
            staff.append(
                {
                    "id": sid,
                    "uid": uid,
                    "name": name,
                    "email": f"{email_slug}@blountmemorial.org",
                    "role": role,
                    "designation": designation,
                    "departmentId": dept_id,
                    "employmentStatus": "full_time",
                    "availability": availability,
                    "workloadScore": rng.randint(58, 92) if dept_id in ("icu", "emergency") else rng.randint(42, 78),
                    "accountStatus": "active",
                    "qualifications": quals,
                    "isDemoData": True,
                }
            )
            s_counter += 1

    # 5. Active & Recent Admissions (de-identified synthetic references linked to occupied beds)
    sources = ["emergency", "elective", "transfer", "walk_in"]
    acuities_by_dept = {
        "icu": ["critical", "high", "critical"],
        "emergency": ["high", "critical", "moderate"],
        "surgery_ot": ["moderate", "high"],
        "general_medicine": ["low", "moderate", "high"],
        "pediatrics": ["low", "moderate"],
        "obstetrics_gynecology": ["moderate", "low", "high"],
    }
    staff_by_dept: dict[str, list[dict[str, Any]]] = {}
    for st in staff:
        staff_by_dept.setdefault(st["departmentId"], []).append(st)

    admissions: list[dict[str, Any]] = []
    adm_idx = 1
    for bed in beds:
        if bed["status"] != "occupied":
            continue
        dept_id = bed["departmentId"]
        dept_staff = staff_by_dept[dept_id]
        assigned = rng.choice(dept_staff)
        hours_ago = rng.randint(4, 130)
        admitted_at = now - timedelta(hours=hours_ago)
        los_hours = int(next(d["avgLengthOfStayDays"] for d in DEPARTMENTS if d["departmentId"] == dept_id) * 24)
        expected_discharge = admitted_at + timedelta(hours=max(12, los_hours + rng.randint(-12, 24)))
        adm_id = f"adm-{adm_idx:04d}"
        bed["currentAdmissionId"] = adm_id
        admissions.append(
            {
                "id": adm_id,
                "caseCode": f"BMFH-DEMO-{1000 + adm_idx}",
                "patientDisplayRef": f"Synthetic Case #{1000 + adm_idx}",
                "departmentId": dept_id,
                "bedId": bed["id"],
                "bedNumber": bed["bedNumber"],
                "assignedStaffUid": assigned["uid"],
                "assignedStaffName": assigned["name"],
                "admittedAt": _iso(admitted_at),
                "expectedDischargeAt": _iso(expected_discharge),
                "dischargedAt": None,
                "acuity": rng.choice(acuities_by_dept[dept_id]),
                "status": "admitted",
                "source": "emergency" if dept_id == "emergency" else rng.choice(sources),
                "notes": "De-identified demonstration admission record.",
                "isDemoData": True,
            }
        )
        adm_idx += 1

    # Add 24 recent discharged records for reporting & throughput visibility
    for k in range(24):
        d = DEPARTMENTS[k % len(DEPARTMENTS)]
        dept_id = d["departmentId"]
        admitted_at = now - timedelta(days=rng.randint(3, 9), hours=rng.randint(1, 12))
        discharged_at = admitted_at + timedelta(days=rng.randint(1, 4), hours=rng.randint(1, 10))
        assigned = rng.choice(staff_by_dept[dept_id])
        adm_id = f"adm-disc-{k + 1:03d}"
        admissions.append(
            {
                "id": adm_id,
                "caseCode": f"BMFH-DEMO-{5000 + k}",
                "patientDisplayRef": f"Synthetic Case #{5000 + k}",
                "departmentId": dept_id,
                "bedId": None,
                "bedNumber": None,
                "assignedStaffUid": assigned["uid"],
                "assignedStaffName": assigned["name"],
                "admittedAt": _iso(admitted_at),
                "expectedDischargeAt": _iso(discharged_at),
                "dischargedAt": _iso(discharged_at),
                "acuity": rng.choice(acuities_by_dept[dept_id]),
                "status": "discharged",
                "source": rng.choice(sources),
                "notes": "Completed de-identified demo stay.",
                "isDemoData": True,
            }
        )

    # 6. Historical Daily Admissions (90 days x 6 departments) for chronological ML/statistical forecasting
    admissions_history: list[dict[str, Any]] = []
    today = now.date()
    for day_offset in range(90, 0, -1):
        dte = today - timedelta(days=day_offset)
        dow = dte.weekday()  # 0 Mon .. 6 Sun
        seasonal_wave = 1.0 + 0.08 * math.sin(2 * math.pi * day_offset / 30.0)
        for d in DEPARTMENTS:
            dept_id = d["departmentId"]
            base = d["baseDailyAdmissions"]
            # Realistic weekly pattern: Emergency slightly busier Fri-Sun, Surgery quieter Sat-Sun
            if dept_id == "emergency":
                dow_factor = 1.18 if dow in (4, 5, 6) else 0.96
            elif dept_id == "surgery_ot":
                dow_factor = 0.48 if dow in (5, 6) else 1.15
            else:
                dow_factor = 0.86 if dow in (5, 6) else 1.05
            trend = 1.0 + ((90 - day_offset) / 90.0) * (0.09 if dept_id in ("emergency", "icu") else 0.04)
            expected = base * dow_factor * seasonal_wave * trend
            actual_adm = max(1, int(round(rng.gauss(expected, max(1.0, base * 0.16)))))
            actual_dis = max(0, int(round(actual_adm * rng.uniform(0.78, 1.08))))
            admissions_history.append(
                {
                    "date": dte.isoformat(),
                    "departmentId": dept_id,
                    "admissionsCount": actual_adm,
                    "dischargesCount": actual_dis,
                    "isDemoData": True,
                }
            )

    # 7. Shifts (Today + next 3 days)
    shift_defs = [
        ("morning", "07:00", "15:00"),
        ("evening", "15:00", "23:00"),
        ("night", "23:00", "07:00"),
    ]
    shifts: list[dict[str, Any]] = []
    sh_idx = 1
    for day_plus in range(0, 4):
        dte = (today + timedelta(days=day_plus)).isoformat()
        for st_idx, st in enumerate(staff):
            if st["availability"] == "on_leave" and day_plus < 2:
                continue
            s_type, s_start, s_end = shift_defs[(st_idx + day_plus) % 3]
            status = "active" if day_plus == 0 and s_type == "morning" else "scheduled"
            if sh_idx == 19:
                status = "conflict"
            shifts.append(
                {
                    "id": f"shift-{sh_idx:04d}",
                    "staffId": st["id"],
                    "staffUid": st["uid"],
                    "staffName": st["name"],
                    "departmentId": st["departmentId"],
                    "date": dte,
                    "shiftType": s_type,
                    "startTime": s_start,
                    "endTime": s_end,
                    "status": status,
                    "notes": "Overlapping rest window flagged for review" if status == "conflict" else "",
                    "isDemoData": True,
                }
            )
            sh_idx += 1

    # 8. Inventory
    inventory_specs = [
        ("INV-1001", "N95 Respirator Masks (Box/50)", "PPE", "hospital_wide", "boxes", 42, 60, 25, 14.0, 4, "MedLine Supply Co."),
        ("INV-1002", "Sterile Surgical Gloves (Pair)", "PPE", "surgery_ot", "pairs", 640, 500, 200, 95.0, 3, "Cardinal Health"),
        ("INV-1003", "IV Normal Saline 1000mL", "Fluids", "general_medicine", "bags", 190, 220, 80, 48.0, 2, "Baxter Healthcare"),
        ("INV-1004", "Ventilator Breathing Circuits", "Critical Care", "icu", "units", 18, 30, 12, 6.5, 5, "Draeger Medical"),
        ("INV-1005", "Blood Collection Tubes (EDTA)", "Diagnostics", "emergency", "packs", 95, 80, 35, 22.0, 3, "BD Diagnostics"),
        ("INV-1006", "Broad-Spectrum Antibiotic Vial", "Pharmacy", "icu", "vials", 54, 70, 28, 13.0, 3, "McKesson Pharma"),
        ("INV-1007", "Pediatric Oxygen Cannula", "Respiratory", "pediatrics", "units", 110, 65, 25, 12.0, 4, "Teleflex Medical"),
        ("INV-1008", "Sterile Delivery Kits", "Obstetrics", "obstetrics_gynecology", "kits", 26, 30, 12, 6.0, 4, "MedLine Supply Co."),
        ("INV-1009", "Suture Packs (Absorbable 3-0)", "Surgical", "surgery_ot", "packs", 85, 75, 30, 15.0, 3, "Ethicon Supply"),
        ("INV-1010", "Trauma Compression Bandages", "Emergency", "emergency", "units", 38, 60, 25, 18.0, 2, "Stryker Emergency"),
        ("INV-1011", "Disposable ECG Electrode Pads", "Monitoring", "icu", "packs", 130, 90, 40, 16.0, 3, "3M Health Care"),
        ("INV-1012", "Infusion Pump Tubing Sets", "Fluids", "general_medicine", "sets", 260, 180, 75, 34.0, 3, "B. Braun Medical"),
    ]
    inventory: list[dict[str, Any]] = []
    for idx, (sku, name, cat, dept_id, unit, stock, min_th, safety, daily_use, lead_d, supplier) in enumerate(inventory_specs, start=1):
        if stock <= min_th * 0.7:
            inv_status = "critical"
        elif stock <= min_th:
            inv_status = "low"
        else:
            inv_status = "healthy"
        inventory.append(
            {
                "id": f"inv-{idx:03d}",
                "sku": sku,
                "name": name,
                "category": cat,
                "departmentId": dept_id,
                "unit": unit,
                "currentStock": stock,
                "minThreshold": min_th,
                "safetyStock": safety,
                "avgDailyConsumption": daily_use,
                "leadTimeDays": lead_d,
                "supplierName": supplier,
                "supplierContact": "orders@" + supplier.lower().replace(" ", "").replace(".", "") + ".example",
                "lastRestockedAt": _iso(now - timedelta(days=rng.randint(2, 14))),
                "status": inv_status,
                "isDemoData": True,
            }
        )

    # 9. Equipment
    equipment_specs = [
        ("EQ-ICU-01", "Mechanical Ventilator V800", "Life Support", "icu", "in_use", 91, 6),
        ("EQ-ICU-02", "Mechanical Ventilator V800", "Life Support", "icu", "in_use", 88, 12),
        ("EQ-ICU-03", "Mechanical Ventilator V800", "Life Support", "icu", "maintenance", 42, 34),
        ("EQ-ICU-04", "Multiparameter Patient Monitor", "Monitoring", "icu", "available", 64, 2),
        ("EQ-ER-01", "Portable Ultrasound System", "Imaging", "emergency", "in_use", 84, 5),
        ("EQ-ER-02", "Automated Defibrillator X4", "Emergency", "emergency", "available", 45, 0),
        ("EQ-ER-03", "Trauma Transport Ventilator", "Life Support", "emergency", "in_use", 79, 8),
        ("EQ-ER-04", "Rapid Fluid Infuser", "Critical Care", "emergency", "offline", 18, 42),
        ("EQ-GM-01", "Smart IV Infusion Pump Bank", "Infusion", "general_medicine", "in_use", 76, 4),
        ("EQ-GM-02", "Mobile ECG Cart", "Diagnostics", "general_medicine", "available", 52, 2),
        ("EQ-GM-03", "BiPAP Non-Invasive Ventilator", "Respiratory", "general_medicine", "available", 58, 3),
        ("EQ-OT-01", "Anesthesia Workstation A7", "Surgical", "surgery_ot", "in_use", 82, 7),
        ("EQ-OT-02", "C-Arm Fluoroscopy Unit", "Imaging", "surgery_ot", "available", 61, 6),
        ("EQ-OT-03", "Laparoscopic Tower HD", "Surgical", "surgery_ot", "maintenance", 40, 26),
        ("EQ-PED-01", "Pediatric Pulse Oximeter Array", "Monitoring", "pediatrics", "available", 59, 1),
        ("EQ-PED-02", "Infant Radiant Warmer", "Pediatric Care", "pediatrics", "in_use", 72, 2),
        ("EQ-OBG-01", "Fetal Heart Rate Monitor", "Maternity", "obstetrics_gynecology", "in_use", 78, 3),
        ("EQ-OBG-02", "Obstetric Ultrasound Unit", "Imaging", "obstetrics_gynecology", "available", 63, 4),
    ]
    equipment: list[dict[str, Any]] = []
    for idx, (tag, name, cat, dept_id, status, util, downtime) in enumerate(equipment_specs, start=1):
        equipment.append(
            {
                "id": f"eq-{idx:03d}",
                "assetTag": tag,
                "name": name,
                "category": cat,
                "departmentId": dept_id,
                "status": status,
                "utilizationPct": util,
                "lastMaintenanceAt": _iso(now - timedelta(days=rng.randint(10, 75))),
                "nextMaintenanceDue": _iso(now + timedelta(days=rng.randint(5, 60))),
                "downtimeHours30d": downtime,
                "maintenanceNotes": "Scheduled preventive servicing active." if status == "maintenance" else ("Awaiting replacement power module." if status == "offline" else "Operational and inspected."),
                "isDemoData": True,
            }
        )

    # 10. Alerts (initial role- & department-aware operational alerts)
    alerts: list[dict[str, Any]] = [
        {
            "id": "alert-001",
            "title": "ICU Occupancy Approaching Threshold",
            "message": "ICU bed occupancy is at 90% (18 of 20 beds occupied) with 1 ventilator in maintenance.",
            "severity": "critical",
            "category": "bed_occupancy",
            "departmentId": "icu",
            "audience": "all_authorized",
            "status": "open",
            "sourceRef": "icu",
            "createdAt": _iso(now - timedelta(hours=1)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-002",
            "title": "Ventilator Breathing Circuits Critical Stock",
            "message": "Current stock is 18 units against a minimum threshold of 30 units (~2.8 days remaining).",
            "severity": "critical",
            "category": "inventory_shortage",
            "departmentId": "icu",
            "audience": "all_authorized",
            "status": "open",
            "sourceRef": "inv-004",
            "createdAt": _iso(now - timedelta(hours=2)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-003",
            "title": "Emergency Surge Watch",
            "message": "Emergency department occupancy is at 89% with Rapid Fluid Infuser (EQ-ER-04) offline.",
            "severity": "warning",
            "category": "equipment_unavailable",
            "departmentId": "emergency",
            "audience": "all_authorized",
            "status": "open",
            "sourceRef": "eq-008",
            "createdAt": _iso(now - timedelta(hours=3)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-004",
            "title": "Pending Resource Manager Approval",
            "message": "Associate Resource Manager account (Daniel Carter) is awaiting Main Admin approval.",
            "severity": "info",
            "category": "pending_approval",
            "departmentId": "hospital_wide",
            "audience": "main_admin_only",
            "status": "open",
            "sourceRef": "demo-rm-pending",
            "createdAt": _iso(now - timedelta(hours=5)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-005",
            "title": "Trauma Bandages Below Reorder Threshold",
            "message": "Emergency stock is 38 units (minimum 60 units). Immediate replenishment recommended.",
            "severity": "warning",
            "category": "inventory_shortage",
            "departmentId": "emergency",
            "audience": "all_authorized",
            "status": "open",
            "sourceRef": "inv-010",
            "createdAt": _iso(now - timedelta(hours=4)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-006",
            "title": "General Medicine IV Saline Low",
            "message": "IV Normal Saline 1000mL has 190 bags remaining vs minimum threshold of 220 bags.",
            "severity": "warning",
            "category": "inventory_shortage",
            "departmentId": "general_medicine",
            "audience": "all_authorized",
            "status": "open",
            "sourceRef": "inv-003",
            "createdAt": _iso(now - timedelta(hours=6)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
        {
            "id": "alert-007",
            "title": "Shift Rest-Window Conflict Detected",
            "message": "Shift shift-0019 flagged for overlapping turnaround window requiring supervisor review.",
            "severity": "warning",
            "category": "shift_conflict",
            "departmentId": "icu",
            "audience": "managers",
            "status": "open",
            "sourceRef": "shift-0019",
            "createdAt": _iso(now - timedelta(hours=7)),
            "acknowledgedBy": None,
            "isDemoData": True,
        },
    ]

    # 11. Audit Logs
    audit_logs: list[dict[str, Any]] = [
        {
            "id": "audit-001",
            "actorUid": "system_bootstrap",
            "actorEmail": "system@blountmemorial.org",
            "actorRole": "system",
            "action": "main_admin_bootstrapped",
            "targetType": "user",
            "targetId": "demo-main-admin",
            "departmentId": None,
            "details": "Initial Main Admin account provisioned (DEMO DATA).",
            "timestamp": _iso(now - timedelta(days=90)),
        },
        {
            "id": "audit-002",
            "actorUid": "demo-main-admin",
            "actorEmail": "admin@blountmemorial.org",
            "actorRole": "main_admin",
            "action": "resource_manager_approved",
            "targetType": "user",
            "targetId": "demo-resource-mgr",
            "departmentId": None,
            "details": "Approved Resource Manager account for Sarah Mitchell.",
            "timestamp": _iso(now - timedelta(days=74)),
        },
        {
            "id": "audit-003",
            "actorUid": "demo-resource-mgr",
            "actorEmail": "resources@blountmemorial.org",
            "actorRole": "resource_manager",
            "action": "user_created",
            "targetType": "user",
            "targetId": "demo-dept-icu",
            "departmentId": "icu",
            "details": "Provisioned Department Manager account for Dr. Arjun Mehta (ICU).",
            "timestamp": _iso(now - timedelta(days=58)),
        },
        {
            "id": "audit-004",
            "actorUid": "demo-main-admin",
            "actorEmail": "admin@blountmemorial.org",
            "actorRole": "main_admin",
            "action": "user_created",
            "targetType": "user",
            "targetId": "demo-rm-pending",
            "departmentId": None,
            "details": "Created Resource Manager account awaiting final approval.",
            "timestamp": _iso(now - timedelta(days=1)),
        },
    ]

    return {
        "users": users,
        "demoCredentials": demo_credentials,
        "departments": departments,
        "beds": beds,
        "staff": staff,
        "admissions": admissions,
        "admissionsHistory": admissions_history,
        "shifts": shifts,
        "inventory": inventory,
        "equipment": equipment,
        "forecasts": [],
        "resourcePlans": [],
        "alerts": alerts,
        "aiReports": [],
        "auditLogs": audit_logs,
        "settings": {
            "hospitalName": "Blount Memorial Foundation Hospital",
            "bedWarningThresholdPct": 80,
            "bedCriticalThresholdPct": 90,
            "inventoryWarningMultiplier": 1.0,
            "forecastDefaultHorizon": "7d",
            "updatedAt": _iso(now),
        },
    }


def export_sample_data_files() -> None:
    """Write synthetic JSON exports to sample-data/synthetic-hospital-data for transparency."""
    SAMPLE_DATA_DIR.mkdir(parents=True, exist_ok=True)
    data = build_synthetic_dataset()
    for key in (
        "departments",
        "beds",
        "staff",
        "admissions",
        "admissionsHistory",
        "shifts",
        "inventory",
        "equipment",
        "alerts",
    ):
        target = SAMPLE_DATA_DIR / f"{key}.json"
        target.write_text(json.dumps(data[key], indent=2), encoding="utf-8")


if __name__ == "__main__":
    export_sample_data_files()
    print(f"Exported synthetic sample data to {SAMPLE_DATA_DIR}")
