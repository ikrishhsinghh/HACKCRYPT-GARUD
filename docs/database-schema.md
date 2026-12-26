# MedSync by GARUD — Firestore Database Schema

Primary database: **Cloud Firestore** (project `medsync-12a3e`).  
All sensitive writes occur exclusively through the FastAPI backend using Firebase Admin SDK.

## Collections (13 Required Collections)

| Collection | Document ID | Key Fields | Access Scope |
|---|---|---|---|
| `users` | `firebase-auth-uid` | `uid`, `name`, `email`, `role` (`main_admin` \| `resource_manager` \| `department_manager` \| `medical_staff`), `departmentId` (string \| null), `designation`, `accountStatus` (`active` \| `pending_approval` \| `suspended` \| `deactivated` \| `rejected`), `createdBy`, `approvedBy`, `createdAt`, `updatedAt` | Self (read), Main Admin (all), RM (dept mgr & staff) |
| `departments` | `departmentId` | `departmentId` (`general_medicine`, `emergency`, `icu`, `surgery_ot`, `pediatrics`, `obstetrics_gynecology`), `name`, `code`, `headName`, `floor`, `totalBeds`, `targetOccupancyPct`, `minStaffPerShift`, `isDemoData`, `updatedAt` | Admin/RM (all), Dept Mgr/Staff (assigned only) |
| `staff` | auto / `staffId` | `id`, `uid`, `name`, `email`, `role`, `designation`, `departmentId`, `employmentStatus`, `availability` (`available` \| `on_duty` \| `off_duty` \| `on_leave`), `workloadScore`, `accountStatus`, `qualifications[]`, `isDemoData` | Admin/RM (all), Dept Mgr (dept), Staff (self) |
| `admissions` | auto / `admId` | `id`, `caseCode` (de-identified synthetic code), `patientDisplayRef`, `departmentId`, `bedId`, `assignedStaffUid`, `admittedAt`, `expectedDischargeAt`, `dischargedAt`, `acuity` (`low` \| `moderate` \| `high` \| `critical`), `status` (`admitted` \| `discharged` \| `transferred`), `source` (`emergency` \| `elective` \| `transfer` \| `walk_in`), `notes`, `isDemoData` | Admin/RM (all), Dept Mgr/Staff (dept) |
| `beds` | auto / `bedId` | `id`, `bedNumber`, `departmentId`, `ward`, `bedType` (`general` \| `icu` \| `emergency` \| `ot_recovery` \| `pediatric` \| `maternity`), `status` (`available` \| `occupied` \| `maintenance` \| `reserved`), `currentAdmissionId`, `updatedAt`, `isDemoData` | Admin/RM (all), Dept Mgr/Staff (dept) |
| `shifts` | auto / `shiftId` | `id`, `staffId`, `staffUid`, `staffName`, `departmentId`, `date` (YYYY-MM-DD), `shiftType` (`morning` \| `evening` \| `night`), `startTime`, `endTime`, `status` (`scheduled` \| `active` \| `completed` \| `conflict` \| `cancelled`), `notes`, `isDemoData` | Admin/RM (all), Dept Mgr (dept), Staff (self) |
| `inventory` | auto / `itemId` | `id`, `sku`, `name`, `category`, `departmentId` (or `hospital_wide`), `unit`, `currentStock`, `minThreshold`, `safetyStock`, `avgDailyConsumption`, `leadTimeDays`, `supplierName`, `supplierContact`, `lastRestockedAt`, `status` (`healthy` \| `low` \| `critical`), `isDemoData` | Admin/RM (all), Dept Mgr (dept/hospital_wide) |
| `equipment` | auto / `eqId` | `id`, `assetTag`, `name`, `category`, `departmentId`, `status` (`available` \| `in_use` \| `maintenance` \| `offline`), `utilizationPct`, `lastMaintenanceAt`, `nextMaintenanceDue`, `downtimeHours30d`, `maintenanceNotes`, `isDemoData` | Admin/RM (all), Dept Mgr/Staff (dept) |
| `forecasts` | auto / `fcId` | `id`, `departmentId`, `forecastType` (`admissions` \| `occupancy` \| `staff_demand` \| `inventory` \| `equipment` \| `emergency`), `horizon` (`24h` \| `3d` \| `7d`), `modelType`, `isMlModel`, `metrics` (`mae`, `rmse`, `mape`), `predictions[]`, `limitations`, `generatedAt`, `generatedBy`, `isDemoData` | Admin/RM (all), Dept Mgr (dept) |
| `resourcePlans` | auto / `planId` | `id`, `departmentId`, `category`, `severity`, `identifiedIssue`, `supportingEvidence`, `proposedAction`, `expectedBenefit`, `uncertainty`, `solverMethod` (`rule_based` \| `ortools_milp`), `approvalStatus` (`pending_review` \| `approved` \| `rejected` \| `implemented`), `reviewedBy`, `reviewedAt`, `reviewNote`, `createdAt`, `isDemoData` | Admin/RM (all), Dept Mgr (dept) |
| `alerts` | auto / `alertId` | `id`, `title`, `message`, `severity` (`info` \| `warning` \| `critical`), `category`, `departmentId`, `audience`, `status` (`open` \| `acknowledged` \| `resolved`), `sourceRef`, `createdAt`, `acknowledgedBy`, `isDemoData` | Role & dept filtered |
| `aiReports` | auto / `repId` | `id`, `reportType`, `departmentId`, `promptSummary`, `content`, `modelUsed`, `createdBy`, `createdAt`, `isDemoData` | Admin/RM (all), Dept Mgr (dept) |
| `auditLogs` | auto / `logId` | `id`, `actorUid`, `actorEmail`, `actorRole`, `action`, `targetType`, `targetId`, `departmentId`, `details`, `timestamp` | Main Admin (read-only), immutable |

## Historical Admissions Time Series

For forecasting accuracy and chronological train/test evaluation, historical daily admissions records are stored in `admissionsHistory` (or derived from `admissions` documents plus seeded synthetic 90-day hospital history clearly marked `isDemoData: true`).
