from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, EmailStr, Field


class DemoLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class CreateUserRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    role: Literal["resource_manager", "department_manager", "medical_staff"]
    departmentId: str | None = None
    designation: str = Field(min_length=2, max_length=120)
    initialPassword: str = Field(min_length=8, max_length=128)
    requireApproval: bool = False


class UpdateUserRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Literal["main_admin", "resource_manager", "department_manager", "medical_staff"] | None = None
    departmentId: str | None = None
    designation: str | None = Field(default=None, min_length=2, max_length=120)
    accountStatus: Literal["active", "suspended", "deactivated", "pending_approval", "rejected"] | None = None
    newPassword: str | None = Field(default=None, min_length=8, max_length=128)


class ApprovalActionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)


class CreateAdmissionRequest(BaseModel):
    departmentId: str
    bedId: str | None = None
    acuity: Literal["low", "moderate", "high", "critical"] = "moderate"
    source: Literal["emergency", "elective", "transfer", "walk_in"] = "walk_in"
    expectedStayDays: int = Field(default=3, ge=1, le=60)
    notes: str = Field(default="", max_length=500)


class UpdateAdmissionRequest(BaseModel):
    status: Literal["admitted", "discharged", "transferred"] | None = None
    bedId: str | None = None
    acuity: Literal["low", "moderate", "high", "critical"] | None = None
    notes: str | None = None


class UpdateBedStatusRequest(BaseModel):
    status: Literal["available", "occupied", "maintenance", "reserved"]


class CreateStaffRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    designation: str = Field(min_length=2, max_length=120)
    departmentId: str
    employmentStatus: Literal["full_time", "part_time", "contract"] = "full_time"
    availability: Literal["available", "on_duty", "off_duty", "on_leave"] = "available"
    qualifications: list[str] = Field(default_factory=list)


class UpdateStaffRequest(BaseModel):
    availability: Literal["available", "on_duty", "off_duty", "on_leave"] | None = None
    designation: str | None = None
    departmentId: str | None = None
    employmentStatus: Literal["full_time", "part_time", "contract"] | None = None
    workloadScore: int | None = Field(default=None, ge=0, le=100)


class CreateShiftRequest(BaseModel):
    staffId: str
    departmentId: str
    date: str
    shiftType: Literal["morning", "evening", "night"]
    startTime: str
    endTime: str
    notes: str = ""


class CreateInventoryRequest(BaseModel):
    sku: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=2, max_length=60)
    departmentId: str
    unit: str = Field(min_length=1, max_length=30)
    currentStock: int = Field(ge=0)
    minThreshold: int = Field(ge=0)
    safetyStock: int = Field(ge=0, default=10)
    avgDailyConsumption: float = Field(gt=0)
    leadTimeDays: int = Field(ge=1, le=90, default=3)
    supplierName: str = Field(min_length=2, max_length=120)
    supplierContact: str = ""


class UpdateInventoryStockRequest(BaseModel):
    currentStock: int | None = Field(default=None, ge=0)
    minThreshold: int | None = Field(default=None, ge=0)
    avgDailyConsumption: float | None = Field(default=None, gt=0)


class CreateEquipmentRequest(BaseModel):
    assetTag: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=2, max_length=60)
    departmentId: str
    status: Literal["available", "in_use", "maintenance", "offline"] = "available"
    utilizationPct: int = Field(ge=0, le=100, default=50)
    maintenanceNotes: str = ""


class UpdateEquipmentRequest(BaseModel):
    status: Literal["available", "in_use", "maintenance", "offline"] | None = None
    utilizationPct: int | None = Field(default=None, ge=0, le=100)
    downtimeHours30d: int | None = Field(default=None, ge=0)
    maintenanceNotes: str | None = None


class GenerateForecastRequest(BaseModel):
    departmentId: str | None = None
    horizon: Literal["24h", "3d", "7d"] = "7d"


class RunOptimizationRequest(BaseModel):
    departmentId: str | None = None
    horizon: Literal["24h", "3d", "7d"] = "7d"


class ReviewPlanRequest(BaseModel):
    decision: Literal["approved", "rejected", "implemented"]
    reviewNote: str = Field(default="", max_length=500)


class ScenarioSimulateRequest(BaseModel):
    departmentId: str | None = None
    admissionSurgePct: float = Field(default=15.0, ge=-50.0, le=150.0)
    extraBeds: int = Field(default=0, ge=-20, le=50)
    extraStaff: int = Field(default=0, ge=-10, le=30)
    dischargeBoostPct: float = Field(default=0.0, ge=-30.0, le=80.0)


class CreateAlertRequest(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    message: str = Field(min_length=5, max_length=600)
    severity: Literal["info", "warning", "critical"] = "warning"
    category: str = "resource_request"
    departmentId: str | None = None


class UpdateAlertStatusRequest(BaseModel):
    status: Literal["open", "acknowledged", "resolved"]


class AiHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=8000)


class AiQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=3000)
    departmentId: str | None = None
    history: list[AiHistoryMessage] = Field(default_factory=list)


class AiGroundedQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=3000)
    context: dict = Field(default_factory=dict)
    history: list[AiHistoryMessage] = Field(default_factory=list)


class AiReportRequest(BaseModel):
    reportType: Literal["executive_summary", "department_performance", "resource_risk", "weekly_utilization"] = "executive_summary"
    departmentId: str | None = None


class SystemSettingsUpdateRequest(BaseModel):
    bedWarningThresholdPct: int | None = Field(default=None, ge=50, le=95)
    bedCriticalThresholdPct: int | None = Field(default=None, ge=60, le=100)
    inventoryWarningMultiplier: float | None = Field(default=None, ge=0.5, le=3.0)
    forecastDefaultHorizon: Literal["24h", "3d", "7d"] | None = None
