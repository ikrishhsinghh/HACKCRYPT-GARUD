# MedSync by GARUD

**Intelligent Hospital Management and Predictive Resource Optimization Platform**  
**Institution:** Blount Memorial Foundation Hospital  
**Developed by:** GARUD  
**Tagline:** *Smarter Resources. Better Hospital Operations.*

## Overview

MedSync is a private, role-based hospital operations and predictive analytics platform built with **React + TypeScript + Vite + Tailwind CSS**, **FastAPI**, **Firebase Authentication & Cloud Firestore**, **Pandas / NumPy / Scikit-learn**, **Google OR-Tools**, and **Google Gemini (backend-only)**.

### Four Strict Roles
1. **Main Admin** — Complete hospital-wide administration, Resource Manager approvals, audit logs, and system settings.
2. **Resource Manager** — Workforce, shifts, inventory, equipment, forecasting, optimization, and provisioning of Department Managers & Medical Staff.
3. **Department Manager** — Strictly isolated to their single assigned department (no department switcher, cross-department API calls blocked with `403`).
4. **Medical Staff** — Essential operational workspace for assigned department admissions, beds, equipment, shifts, and resource requirement escalation.

### Six Departments
- General Medicine (`general_medicine`)
- Emergency (`emergency`)
- ICU (`icu`)
- Surgery & OT (`surgery_ot`)
- Pediatrics (`pediatrics`)
- Obstetrics & Gynecology (`obstetrics_gynecology`)

## Local Development

### 1. Start the FastAPI Backend
```powershell
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`  
Health check: `http://localhost:8000/api/health`

### 2. Start the React Frontend
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
App URL: `http://localhost:5173`

## Switching from Local Sandbox to Live Firebase (`medsync-12a3e`)

1. In Firebase Console → Project Settings → Service Accounts → **Generate new private key**.
2. Save the JSON to `backend/secrets/firebase-service-account.json` (this path is gitignored).
3. Update `backend/.env`:
   ```env
   FIREBASE_SERVICE_ACCOUNT_PATH=./secrets/firebase-service-account.json
   ENABLE_LOCAL_DEMO_MODE=false
   ```
4. Bootstrap the initial Main Admin account:
   ```powershell
   cd backend
   python scripts/bootstrap_main_admin.py --email admin@blountmemorial.org --name "Dr. Vikram Rao"
   ```
5. (Optional) Seed synthetic demo operational records into Cloud Firestore (tagged `isDemoData: true`):
   ```powershell
   python scripts/seed_demo_data.py
   ```
6. Deploy Firestore rules & indexes from `firebase/firestore.rules` and `firebase/firestore.indexes.json`.

## Running Tests & Build Checks

```powershell
# Backend RBAC, cross-department isolation, forecasting & optimization tests
python -m pytest backend/tests -v

# Frontend TypeScript check & production build
cd frontend
npm.cmd run build
```

## Security Notes
- **Never commit** `.env`, `firebase-service-account.json`, or any private keys.
- Gemini API keys remain strictly backend-only (`backend/.env`).
- Identifiable patient or staff data is stripped before constructing GARUD AI prompts.
- Public registration is intentionally disabled across both frontend and backend.
