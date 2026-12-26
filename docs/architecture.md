# MedSync by GARUD — System Architecture

**Institution:** Blount Memorial Foundation Hospital  
**Platform:** Intelligent Hospital Management and Predictive Resource Optimization Platform  
**Tagline:** *Smarter Resources. Better Hospital Operations.*

## High-Level Architecture

```
React + TypeScript + Vite (Vercel)
        │  Firebase Auth SDK (Identity only)
        │  HTTPS + Bearer Firebase ID Token
        ▼
FastAPI Modular Backend (Render / Cloud Run)
  ├── core/          Config, Firebase Admin SDK init, Security/RBAC deps, Logging
  ├── api/routes/    Auth/Users, Dashboard, Departments, Admissions, Beds,
  │                  Staff, Shifts, Inventory, Equipment, Forecasts,
  │                  Optimization, Alerts, Reports, Audit, AI
  ├── database/      Firestore Repository (primary) + Opt-in Local Demo Sandbox
  ├── forecasting/   Pandas / NumPy / Scikit-learn chronological forecasting engine
  ├── optimization/  Rule-based + Google OR-Tools constrained resource allocation
  └── ai/            Google Gemini backend-only grounded assistant (GARUD AI)
        │
        ▼
Firebase (Project: medsync-12a3e)
  ├── Firebase Authentication (Closed provisioning, zero public registration)
  ├── Cloud Firestore (13 structured collections, strict Security Rules)
  └── Firebase Storage (Report exports)
```

## Security & Authorization Boundaries

1. **Identity vs Authorization**: Firebase Authentication verifies credentials only. Every protected FastAPI endpoint independently verifies the Firebase ID token via Firebase Admin SDK, fetches the trusted Firestore `users/{uid}` profile, verifies `accountStatus == "active"`, and enforces role + `departmentId` scope.
2. **Closed Provisioning**: No public signup exists anywhere in the frontend or backend.
   - Initial `main_admin`: created solely via `backend/scripts/bootstrap_main_admin.py` using Firebase Admin SDK.
   - `resource_manager`: created/approved/rejected solely by `main_admin`.
   - `department_manager` & `medical_staff`: created by `resource_manager` (or `main_admin`).
3. **Cross-Department Isolation**: `department_manager` and `medical_staff` requests are server-side constrained to their trusted `departmentId` from Firestore. Frontend-supplied department filters are validated/ignored if unauthorized.
4. **AI Privacy Guard**: Identifiable patient or staff details (names, emails, UIDs, contact numbers) are stripped before constructing operational context summaries sent to Gemini.
5. **Deactivation Enforcement**: Deactivating an account disables the Firebase Auth user, revokes refresh tokens, sets `accountStatus = "deactivated"` in Firestore, and writes an immutable `auditLogs` entry.

## Data Separation: Live vs Demo Mode

- **Production / Live Mode (`ENABLE_LOCAL_DEMO_MODE=false`)**: Strictly requires Firebase Admin SDK credentials (`FIREBASE_SERVICE_ACCOUNT_PATH` or `FIREBASE_SERVICE_ACCOUNT_JSON`). All reads/writes hit live Cloud Firestore.
- **Local Demo Sandbox (`ENABLE_LOCAL_DEMO_MODE=true`)**: Only activated when Firebase Admin SDK credentials are not yet configured locally. Uses clearly separated synthetic demonstration data marked `DEMO DATA` across every API payload and UI view so evaluators can test all four roles before dropping in a service account key.
