MedSync by GARUD

Intelligent Hospital Management & Predictive Resource Optimization Platform

GARUD developed MedSync, a smart hospital platform, to combine hospital operations, resource management, predictive analytics, resource optimization and AI-powered operational intelligence.

MedSync will assist Blount Memorial Foundation Hospital administrators and department managers in evaluating and predicting operational and resource shortages and surpluses using historical data.

Presently, hospital departments, admissions, beds, staff, inventory and equipment are managed using different, separate computer programs. MedSync combines these.

MedSync uses GARUD AI to analyse authorized hospital data in order to generate summaries, contextual insights and recommendations.

Project Information

Project Name: MedSync by GARUD

Institution: Blount Memorial Foundation Hospital

Platform: Intelligent Hospital Management & Predictive Resource Optimization Platform

Cloud Infrastructure: Vercel, Render and Firebase

Firebase Project ID: medsync-12a3e

Repository: https://github.com/ikrishhsinghh/HACKCRYPT-GARUD

Production Application: https://hackcrypt-garud.vercel.app/login

Backend Framework: FastAPI

Frontend Framework: React 19

Programming Languages: TypeScript and Python 3.12

Live Application Access

The application is deployed and can be accessed through the following link:

https://hackcrypt-garud.vercel.app/login

Only those with accounts can access the platform. There is no public registration.

Demo Login Credentials

The following accounts are provided to demonstrate the varying degrees of access to MedSync.

1. Main Administrator

Email: krishna25cs@student.mes.ac.in

Password: admin@123

Role: Main Admin

Full administrative access to MedSync is granted, which includes administration of the hospital, users, and departments, resource management, and various analyses and models.

2. Resource Manager

Email: som25cs@student.mes.ac.in

Password: manager@123

Role: Resource Manager

Full access is granted to manage hospital resources, equipment, staff, and authorized user accounts, and view analysis models and the GARUD AI dashboard.

3. Department Manager – Emergency

Email: neelam25cs@student.mes.ac.in

Password: neelam@123

Role: Department Manager

Department: Emergency

Full access is granted to manage departments, admissions, beds, staff, shifts and equipment, and view forecasting, optimization, What-If simulation and GARUD AI dashboards.

4. Medical Staff – Nurse (ICU)

Email: amruta25cs25cs@student.mes.ac.in

Password: amruta@123

Role: Medical Staff

Department: ICU

Access is granted to view assigned departments and resources, admissions, equipment, and alerts, and staff shifts.

These credentials are for demonstration purposes only. Do not use these accounts to enter real patient data.

Why MedSync?

Many times hospital staff have no idea how many patients will come in on any given day, how many staff they will have, or if they have the proper equipment.

These challenges become more difficult when information is maintained across separate systems and hospital administrators do not have a unified view of current and future resource requirements.

MedSync addresses these challenges by connecting essential hospital operations with predictive analytics and resource optimization.

The platform focuses on five important objectives:

MedSync combines many of the different computer systems used by hospitals, such as bed control, into one system.
This system will predict hospital volume, what resources the hospital will need, and when they will need them.
This system can also predict staffing needs and the resource changes that should be made.
Users can simulate what resource changes would do to their hospital’s performance, should they make those changes.
This system can make predictions for the hospital and protect privacy.

Key Features

1. Hospital Dashboard

The dashboard can be modified to provide specific statistics for a hospital.

It includes:

Hospital-wide operational KPIs.
Department-level performance snapshots.
Fourteen-day admission and discharge trends.
Bed occupancy distribution.
Recent operational alerts.
Resource and capacity indicators.

Each user will have access to statistics depending on their credentials.

2. Hospital Operations Management

MedSync has several features to assist in the management of daily hospital functions.

Admissions Management:

To maintain patient privacy, a record will be created for each admission.
This record will contain information such as the severity of the patient’s condition, and the status of their admission.
Associate admissions with available beds.
Once the patient is discharged, the system will update the hospital’s record of empty beds.

Bed Management:

Monitor bed availability across departments.
MedSync will keep track of available beds.
Update bed status.
Maintain admission-to-bed associations.

Staff Management:

Maintain hospital staff records.
Manage department assignments.
Monitor staff availability and workload.
Update authorized staff information.

Doctors and Shifts:

Maintain the doctor directory.
Manage shift assignments.
The user will also be able to search the system for shifts on specific days for specific departments.
Detect same-day scheduling conflicts.

3. Resource Management

This system also has inventory tracking capabilities.

Inventory Management:

Monitor current stock levels.
Maintain minimum and safety stock thresholds.
Track average daily consumption.
Consider supplier lead times.
Identify critical, low and healthy stock conditions.

Equipment Management:

Maintain hospital equipment records.
Track equipment utilization.
Monitor equipment downtime.
MedSync can track the status of equipment, including what needs to be repaired.

4. Predictive Analytics

MedSync uses past activity of the hospital to determine the future needs of the hospital.

The forecasting system automatically tests several models and selects the best model.

Supported forecasting models include:

Seven-Day Moving Average.
Exponential Smoothing.
Weekly Seasonal Baseline.
Random Forest Regression.

The system will use the Mean Absolute Error to measure the forecasting models.

Forecasting capabilities include:

Expected patient admissions.
Future bed occupancy.
Staff demand.
Medical inventory consumption.
Equipment demand.
Emergency operational forecasting.

The system can forecast for 24-hour, 3-day and 7-day intervals.

5. Resource Optimization

To support resource optimization, MedSync utilizes Google OR-Tools.

The optimization engine evaluates resource distribution and generates recommendations across four categories:

Bed Capacity.
Staff Allocation.
Inventory Reordering.
Equipment Maintenance.

For staffing optimization, Mixed Integer Linear Programming (MILP) with the SCIP solver is utilized.

In order to identify staff transfer opportunities between different departments, staffing levels, surplus staff and current hospital department census are assessed.

In instances where resource optimization models are unable to run, rule-based recommendations are suggested.

All resource optimization suggestions must be reviewed by hospital staff prior to implementation.

6. What-If Simulation

The What-If Simulator allows authorized users to explore possible operational changes without directly modifying hospital records.

Users can evaluate scenarios involving:

Admission surge percentage.
Additional bed capacity.
Additional staff availability.
Discharge improvement percentage.

The simulator estimates the possible impact on bed occupancy, staffing gaps and operational risk.

7. GARUD AI

This model will not make actual changes to the hospital system. GARUD AI is the operational intelligence module of MedSync.

GARUD AI processes authorized hospital operational information to generate responses using Google Gemini.

Its capabilities include:

Grounded operational question answering.
Executive operational insights.
Hospital performance summaries.
Resource-related recommendations.
AI-generated operational reports.

The AI system follows important restrictions:

Processes only authorized operational information.
Applies department-level access restrictions.
To ensure patient privacy, prior to prompt construction, GARUD AI will scrub the operational data of any preconfigured patient/employee personal information.
Does not provide clinical diagnoses.
The model is unable to write prescriptions or create patient care plans.
The model is unable to make any changes to records in the hospital system.
Any recommendations suggested by GARUD AI must be reviewed by hospital staff.

In the event that Google Gemini is unavailable or has not been configured, a deterministic model is used to generate responses.

User Roles and Access Control

MedSync has 4 main roles within the system.

Main Admin

The Main Admin has full access to the system.

Responsibilities include:

Hospital-wide user management.
Administrative account provisioning.
Password management.
Department and resource administration.
Hospital-wide operational visibility.
Optimization plan approval.
Audit log access.
System configuration.

Resource Manager

The Resource Manager is responsible for managing resource optimization models, staffing models and schedules for the hospital.

Responsibilities include:

Inventory and equipment management.
Staff administration.
Authorized user provisioning.
Password management for non-admin accounts.
Hospital-wide forecasting.
Resource optimization.
Optimization plan approval.

Resource Managers cannot edit or delete Main Admin accounts.

Department Manager

Department Managers have access to system features for their department.

Responsibilities include:

Department-level operational management.
Admission and bed updates.
They are able to make some changes to system features for staff members in their department.
Shift management.
Equipment status updates.
Department-level forecasting.
Department-level optimization.
They are able to access some features in GARUD AI.

Department Managers cannot approve optimization recommendations, nor can they view system settings or logs.

Medical Staff

Medical Staff have limited access to the system.

Their permissions include:

Viewing authorized department information.
Accessing their own staff records.
Viewing their own shifts.
They are only allowed to admit patients to their specific department.
Viewing permitted equipment information.
Accessing authorized operational alerts.

They are not allowed to view the inventory management, optimization, or GARUD AI pages.

Technical Architecture

MedSync is a distributed cloud application consisting of three main layers.

Frontend Layer

The frontend of MedSync handles UI, authentication, routing, application state, and real-time syncing.

Technologies:

React 19
TypeScript 5.7.3
Vite 6.4.6
Tailwind CSS 4.0.9
React Router DOM 7.2.0
Recharts 2.15.1
Lucide React 0.475.0
Firebase Web SDK 11.4.0

Build pipeline:

tsc -b && vite build

The production build is generated inside frontend/dist and deployed through Vercel.

Backend Layer

The backend of MedSync handles processing, authenticating, and authorizing client requests, and also integrates with the database, prediction, optimization and AI engines.

Technologies:

Python 3.12
FastAPI
Uvicorn
Pydantic v2
Firebase Admin SDK
Pandas
NumPy
Scikit-learn
Google OR-Tools
Google Gemini

The backend is hosted on Render.

Cloud Infrastructure

The platform uses:

Vercel for frontend hosting.
Render for backend hosting.
Firebase Authentication for identity management.
MedSync uses Cloud Firestore for persistence of data.
Github is used to host code, as well as deploy the application.

Administrative Firebase credentials, as well as the Gemini API Key are stored on the backend, and not sent to the client. These credentials are not exposed to the frontend.

Application Architecture and Directory Structure

Frontend

frontend/
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── index.css
    │
    ├── context/
    │   └── AuthContext.tsx
    │
    ├── lib/
    │   └── firebase.ts
    │
    ├── services/
    │   ├── api.ts
    │   ├── firestoreOps.ts
    │   ├── firestoreUsers.ts
    │   ├── personnel.ts
    │   └── clientIntelligence.ts
    │
    ├── components/
    │   ├── OpeningSplash.tsx
    │   └── ui/
    │
    ├── layouts/
    │   └── AppShell.tsx
    │
    ├── hooks/
    │   └── useScrollReveal.ts
    │
    ├── utils/
    │   ├── department.ts
    │   └── navigation.ts
    │
    ├── types/
    │   └── index.ts
    │
    └── pages/
        ├── LoginPage.tsx
        ├── DashboardPage.tsx
        ├── ProfilePage.tsx
        ├── hubs/
        ├── operations/
        ├── intelligence/
        └── admin/

Backend

backend/
├── requirements.txt
│
├── scripts/
│   ├── bootstrap_main_admin.py
│   └── seed_demo_data.py
│
├── tests/
│   └── test_medsync_api.py
│
└── app/
    ├── main.py
    │
    ├── core/
    │   ├── config.py
    │   ├── constants.py
    │   ├── firebase.py
    │   ├── security.py
    │   └── demo_auth.py
    │
    ├── database/
    │   ├── repository.py
    │   └── demo_seed.py
    │
    ├── schemas/
    │   └── requests.py
    │
    ├── services/
    │   └── metrics.py
    │
    ├── forecasting/
    │   └── engine.py
    │
    ├── optimization/
    │   └── engine.py
    │
    ├── ai/
    │   └── garud_ai.py
    │
    └── api/
        └── routes/
            ├── auth_users.py
            ├── operations.py
            ├── intelligence.py
            └── governance.py

Backend API Reference

The FastAPI backend provides endpoints for authentication, hospital operations, intelligence and governance.

Clients must send a valid Firebase ID token in the authorization header of each request, to access protected endpoints.

Authorization: Bearer <Firebase_ID_Token>

Health and System

GET /
GET /api/health

Clients can also use the health endpoint to check status of the backend, Firebase configuration, what mode the application is in, status of Gemini configuration, and whether the application is running in a demo sandbox.

Authentication and User Management

GET    /api/auth/me
POST   /api/auth/demo-login

GET    /api/users
GET    /api/users/approvals
POST   /api/users
POST   /api/users/{uid}/approval
PATCH  /api/users/{uid}

The backend exposes endpoints used to verify client authentication, provision user accounts, handle approval flows, update user profiles, and update user passwords.

Hospital Operations and Resources

GET    /api/dashboard

GET    /api/departments
GET    /api/departments/{department_id}

GET    /api/admissions
POST   /api/admissions
PATCH  /api/admissions/{admission_id}

GET    /api/beds
PATCH  /api/beds/{bed_id}

GET    /api/staff
POST   /api/staff
PATCH  /api/staff/{staff_id}

GET    /api/shifts
POST   /api/shifts

GET    /api/inventory
POST   /api/inventory
PATCH  /api/inventory/{item_id}

GET    /api/equipment
POST   /api/equipment
PATCH  /api/equipment/{equipment_id}

Intelligence and Optimization

GET    /api/forecasts
POST   /api/forecasts/generate

GET    /api/optimization/plans
POST   /api/optimization/run
PATCH  /api/optimization/plans/{plan_id}/review

POST   /api/scenarios/simulate

POST   /api/ai/assistant
POST   /api/ai/grounded-query
POST   /api/ai/insights

POST   /api/ai/reports
GET    /api/ai/reports

Governance

GET    /api/alerts
POST   /api/alerts
PATCH  /api/alerts/{alert_id}

GET    /api/reports

GET    /api/audit-logs

GET    /api/settings
PATCH  /api/settings

Database Architecture

MedSync uses Cloud Firestore as its primary persistent database.

Firebase Project ID:

medsync-12a3e

This database is structured with several collections.

Identity and Organization

users

This collection stores all users of the system, their role, department, and account status.

departments

This collection stores hospital departments, their capacity, and current staffing levels.

staff

This collection stores hospital employees, their role, schedule, and shift availability.

Hospital Operations

beds

This collection stores hospital beds, and what patient is currently occupying each bed.

admissions

This collection stores deidentified records of previous and current hospital admissions.

admissionsHistory

This collection stores previous and current hospital admissions and discharges per department.

shifts

This collection stores hospital employees’ schedules.

Resource Management

inventory

This collection stores current inventory levels, what is being used, safe minimum inventory levels, and target inventory levels.

equipment

This collection stores medical equipment of the hospital, status of the equipment, and previous maintenance of the equipment.

Intelligence

forecasts

Stores generated forecasting snapshots.

resourcePlans

This collection stores recommendations created by resource optimization.

aiChats

Stores AI conversation records.

aiReports

Stores generated operational reports.

Governance and Configuration

alerts

This collection stores system generated operational alerts.

auditLogs

Contains administrative and audit logs.

systemSettings

Configured to store hospital wide metrics used to predict capacity and demand.

Historical Dataset

The sample database provided contains 540 admissions spanning a 90 day period for 6 hospital departments.

These historical records provide the basis for the capacity forecasts.

Hospital Departments

The platform is configured with six departments:

General Medicine
Emergency
ICU
Surgery & OT
Pediatrics
Obstetrics & Gynecology

Each department of the hospital is configured to store details of beds, admissions, staff, shifts, inventory, equipment and alerts specific to that department.

Security and Data Protection

The system is designed with multiple security layers across the frontend, backend and database.

Authentication

User authentication is performed using Firebase Authentication.

Requests sent to the API must have valid Firebase Authentication details.

Role-Based Authorization

Access control to resources is also handled by the API on a per department basis.

Access to routes and menus of the frontend application are restricted by role as well.

Closed Registration

Public account registration is disabled.

To gain access to the system users must be manually created by an administrator.

Password Protection

Passwords for users are created using the Firebase Admin SDK.

Passwords are not saved to the Firestore database or audit logs.

Password changes update administrative metadata and revoke existing refresh tokens.

Firestore Security

Firestore follows a default-deny security approach.

Access to Firebase collections is restricted to users who have been granted access.

This includes restricting access to admin accounts, AI and audit logs.

GARUD AI Protection

The AI processing pipeline scrubs personal details and system credentials from any operational data before using it in a prompt.

The system is configured so users can only query details of the operational data they have access to.

Caching and Real-Time Synchronization

MedSync is a hybrid database application. The MedSync database is kept synchronized across its data stores using the DataRepository class.

Backend Caching

The DataRepository implements a thread-safe, in-memory TTL cache.

Different collections use different cache durations based on their operational update frequency.

When a database record is modified, the record in the DataRepository cache is invalidated. This ensures data that is updated in the database is shown to the user on subsequent database queries.

If there is a temporary connection issue, data is displayed from the cache to the user.

Real-Time Updates

In Direct Client Fallback Mode, supported frontend pages use Firestore onSnapshot listeners.

Real-time synchronization is implemented for:

Dashboard
Admissions
Beds
Shifts

Thus data shown to the user may be incorrect, but will automatically update once the issue is resolved.

Operating Modes

MedSync supports three operating modes.

Primary Mode – live_firestore

This mode is used if the Firebase Admin credentials are set.

The backend uses Firebase Admin SDK to perform updates to the Firestore database.

Direct Client Fallback Mode

In cases where the Firebase Admin credentials are not set, and the demo mode is disabled, the frontend makes calls to Firestore using the Firebase Web SDK.

In order for the client to read and write to the database, Firestore rules must be configured.

Garud AI can still be accessed via the backend in this mode.

Local Demo Sandbox – local_demo_sandbox

Activated only when Firebase Admin credentials are unavailable and ENABLE_LOCAL_DEMO_MODE=true.

The sandbox uses local authentication and stores demonstration data in:

backend/data/demo_state.json

Use this mode for testing and to preview the application offline. This is not intended to replace Firebase.

Installation and Local Development

Prerequisites

Make sure the following are installed:

Node.js and npm
Python 3.12
Git
Firebase project access
Required backend credentials for live Firebase operation

1. Clone the Repository

git clone https://github.com/ikrishhsinghh/HACKCRYPT-GARUD.git

cd HACKCRYPT-GARUD

2. Frontend Setup

Navigate to the frontend directory:

cd frontend

Install dependencies:

npm install

Create a .env file in the frontend directory and configure:

VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=medsync-12a3e
VITE_FIREBASE_STORAGE_BUCKET=your_storage_bucket
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

VITE_API_BASE_URL=http://localhost:8000/api

Start the frontend development server:

npm run dev

3. Backend Setup

Open another terminal and navigate to the backend directory:

cd backend

Create a virtual environment:

python -m venv venv

Activate the environment.

Windows:

venv\Scripts\activate

Linux or macOS:

source venv/bin/activate

Install dependencies:

pip install -r requirements.txt

Configure the backend environment variables:

APP_ENV=development
PYTHON_VERSION=3.12.7

FIREBASE_PROJECT_ID=medsync-12a3e
FIREBASE_SERVICE_ACCOUNT_JSON=your_service_account_json

ENABLE_LOCAL_DEMO_MODE=false

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite

CORS_ORIGINS=http://localhost:5173

Start the FastAPI server:

uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

Backend URL:

http://localhost:8000

API Documentation:

http://localhost:8000/docs

Health Check:

http://localhost:8000/api/health

Deployment

MedSync uses separate hosting environments for the frontend and backend.

Frontend – Vercel

The frontend is deployed through Vercel.

Configuration:

Root Directory: frontend
Build Command: npm run build
Output Directory: dist

The frontend uses environment variables for Firebase Web SDK configuration and the backend API URL.

Backend – Render

The backend is deployed through Render.

Configuration:

Root Directory: backend
Runtime: Python 3.12
Build Command: pip install --upgrade pip && pip install -r requirements.txt
Start Command:

uvicorn app.main:app --host 0.0.0.0 --port $PORT

The backend secrets are saved on Render.

Database and Authentication – Firebase

The Firebase project provides:

Firebase Authentication.
Cloud Firestore.
Firebase Admin SDK integration.
Firestore Security Rules.
Composite database indexes.

For the application to work, the Vercel URL must be whitelisted on Firebase.

Firebase rules and indexes must also be configured to allow MedSync to read and write to Firestore. The MedSync project is hosted on GitHub.

GitHub Deployment Workflow

GitHub acts as the central source repository.

Changes pushed to the main branch trigger the configured deployment workflows in Vercel and Render.

Infrastructure and Performance Considerations

MedSync has been configured to use the free tiers of Vercel and Render.

Firebase Spark Plan

The supplied infrastructure configuration identifies the following daily Firestore limits:

50,000 document reads.
20,000 document writes.
20,000 document deletes.
1 GiB storage.

The TTL cache on the backend is there to help decrease the load on the database.

How much the database load is decreased is based on user load and behavior.

Render Free Tier

Since MedSync is on a free tier of Render, it may go to sleep after periods of inactivity.

MedSync accommodates this through:

Non-blocking backend health checks.
Background service warm-up.
An 8-second health request timeout.
A 30-second standard API timeout.
A 75-second AI request timeout.

The login page loads without needing the backend.

Testing

The backend project contains a suite of automated tests.

Test file:

backend/tests/test_medsync_api.py

The supplied project reference identifies ten automated tests covering:

Role-based access control.
Department-level isolation.
Machine-learning forecasting.
Resource optimization.
AI processing.

Run the test suite from the backend directory:

pytest -v

Important Configuration Files

The following files control important parts of the application:

frontend/vercel.json

Controls frontend security headers, caching behavior and SPA routing.

firebase/firestore.rules

Defines Firestore access restrictions.

firebase/firestore.indexes.json

Holds the database indexes for composite values.

firebase/storage.rules

Defines Firebase Storage access permissions.

backend/app/core/config.py

Configures backend settings, environment variables and service accounts.

backend/app/core/security.py

Responsible for authorization of actions by authenticating the user, identifying their roles, filtering by department and writing audit records of actions.

backend/app/database/repository.py

Allows backend code to query database with cache TTL and cache invalidation.

Future Scope

MedSync is the base application of more advanced features to come for hospital optimization.

Potential areas of further development include:

More complex forecasting models with historical data.
Improved emergency demand prediction.
More detailed resource allocation strategies.
Expanded operational reporting.
Better integration between hospital departments.
Improved equipment maintenance prediction.
Additional real-time operational monitoring.
More advanced analysis of forecasting models to find ways to make hospital operations run more smoothly.

Project Repository

GitHub: https://github.com/ikrishhsinghh/HACKCRYPT-GARUD

Live Application: https://hackcrypt-garud.vercel.app/login

Firebase Project: medsync-12a3e

Acknowledgement

GARUD created MedSync to optimize resources, predict patient flow and manage operations of the hospital.

The ultimate goal of this tool is to use current and past information to assist hospital management in more effectively predicting and preparing for future patient demand.

Hospital operations staff and managers would use this tool to assist with planning of staff, and management of patients and equipment.

Any recommendations suggested by this system would be up to the discretion of staff to implement.

MedSync by GARUD

Intelligent Hospital Management & Predictive Resource Optimization Platform

Created for Blount Memorial Foundation Hospital.

Repository: HACKCRYPT-GARUD

