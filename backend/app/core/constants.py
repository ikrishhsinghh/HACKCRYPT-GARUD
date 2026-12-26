from __future__ import annotations

from enum import Enum


class UserRole(str, Enum):
    MAIN_ADMIN = "main_admin"
    RESOURCE_MANAGER = "resource_manager"
    DEPARTMENT_MANAGER = "department_manager"
    MEDICAL_STAFF = "medical_staff"


class AccountStatus(str, Enum):
    ACTIVE = "active"
    PENDING_APPROVAL = "pending_approval"
    SUSPENDED = "suspended"
    DEACTIVATED = "deactivated"
    REJECTED = "rejected"


ROLE_LABELS: dict[str, str] = {
    UserRole.MAIN_ADMIN.value: "Main Admin",
    UserRole.RESOURCE_MANAGER.value: "Resource Manager",
    UserRole.DEPARTMENT_MANAGER.value: "Department Manager",
    UserRole.MEDICAL_STAFF.value: "Medical Staff",
}

HOSPITAL_WIDE_ROLES = {UserRole.MAIN_ADMIN.value, UserRole.RESOURCE_MANAGER.value}
DEPARTMENT_SCOPED_ROLES = {UserRole.DEPARTMENT_MANAGER.value, UserRole.MEDICAL_STAFF.value}

DEPARTMENTS: list[dict] = [
    {
        "departmentId": "general_medicine",
        "name": "General Medicine",
        "code": "GM",
        "floor": "2nd Floor, East Wing",
        "headName": "Dr. Robert Vance",
        "totalBeds": 48,
        "targetOccupancyPct": 82,
        "minStaffPerShift": 10,
        "baseDailyAdmissions": 11,
        "avgLengthOfStayDays": 4.2,
    },
    {
        "departmentId": "emergency",
        "name": "Emergency",
        "code": "ER",
        "floor": "Ground Floor, West Entrance",
        "headName": "Dr. Elena Brooks",
        "totalBeds": 28,
        "targetOccupancyPct": 80,
        "minStaffPerShift": 12,
        "baseDailyAdmissions": 24,
        "avgLengthOfStayDays": 1.4,
    },
    {
        "departmentId": "icu",
        "name": "ICU",
        "code": "ICU",
        "floor": "3rd Floor, Critical Care Tower",
        "headName": "Dr. Arjun Mehta",
        "totalBeds": 20,
        "targetOccupancyPct": 78,
        "minStaffPerShift": 9,
        "baseDailyAdmissions": 5,
        "avgLengthOfStayDays": 5.5,
    },
    {
        "departmentId": "surgery_ot",
        "name": "Surgery & OT",
        "code": "OT",
        "floor": "4th Floor, Surgical Suite",
        "headName": "Dr. Hannah Lin",
        "totalBeds": 24,
        "targetOccupancyPct": 76,
        "minStaffPerShift": 10,
        "baseDailyAdmissions": 9,
        "avgLengthOfStayDays": 3.1,
    },
    {
        "departmentId": "pediatrics",
        "name": "Pediatrics",
        "code": "PED",
        "floor": "2nd Floor, North Wing",
        "headName": "Dr. Claire Bennett",
        "totalBeds": 30,
        "targetOccupancyPct": 75,
        "minStaffPerShift": 8,
        "baseDailyAdmissions": 7,
        "avgLengthOfStayDays": 2.9,
    },
    {
        "departmentId": "obstetrics_gynecology",
        "name": "Obstetrics & Gynecology",
        "code": "OBG",
        "floor": "3rd Floor, Women's Pavilion",
        "headName": "Dr. Priya Nair",
        "totalBeds": 26,
        "targetOccupancyPct": 78,
        "minStaffPerShift": 8,
        "baseDailyAdmissions": 8,
        "avgLengthOfStayDays": 2.8,
    },
]

DEPARTMENT_MAP: dict[str, dict] = {d["departmentId"]: d for d in DEPARTMENTS}
VALID_DEPARTMENT_IDS = set(DEPARTMENT_MAP.keys())

# Exact user-facing auth error strings per product specification
AUTH_ERRORS = {
    "invalid_credentials": "Invalid login credentials. Please try again.",
    "unregistered": "Account not registered. Please contact your Resource Manager to request access.",
    "pending_approval": "Your account is awaiting approval. Please contact the hospital administrator.",
    "suspended": "Your account is currently inactive. Please contact the hospital administrator.",
    "forbidden": "You do not have permission to access this resource.",
    "cross_department": "Cross-department access is restricted. You can only view your assigned department.",
}
