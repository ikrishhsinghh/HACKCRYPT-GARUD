"""Secure one-time Main Admin bootstrap script for live Firebase Auth + Cloud Firestore.

Usage:
    cd backend
    python scripts/bootstrap_main_admin.py --email admin@blountmemorial.org --name "Dr. Vikram Rao"

Requires FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_SERVICE_ACCOUNT_JSON in backend/.env.
Never hardcode credentials or commit service account files.
"""
from __future__ import annotations

import argparse
import getpass
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.constants import AccountStatus, UserRole
from app.core.firebase import (
    create_auth_user,
    get_firestore_client,
    init_firebase,
    is_firebase_configured,
    set_user_claims,
)
from app.database.repository import generate_id


def main() -> None:
    parser = argparse.ArgumentParser(description="Bootstrap initial MedSync Main Admin account.")
    parser.add_argument("--email", required=True, help="Official administrator email")
    parser.add_argument("--name", required=True, help="Full name")
    parser.add_argument("--designation", default="Chief Medical Administrator")
    args = parser.parse_args()

    if not init_firebase() or not is_firebase_configured():
        print("ERROR: Firebase Admin SDK is not configured. Check backend/.env.", file=sys.stderr)
        sys.exit(1)

    password = getpass.getpass("Enter strong password for Main Admin (min 12 chars): ")
    if len(password) < 12:
        print("ERROR: Password must be at least 12 characters.", file=sys.stderr)
        sys.exit(1)

    from firebase_admin import firestore

    fb_user = create_auth_user(email=args.email.strip().lower(), display_name=args.name.strip(), password=password)
    set_user_claims(fb_user.uid, {"role": UserRole.MAIN_ADMIN.value, "departmentId": None})

    db = get_firestore_client()
    db.collection("users").document(fb_user.uid).set(
        {
            "uid": fb_user.uid,
            "name": args.name.strip(),
            "email": args.email.strip().lower(),
            "role": UserRole.MAIN_ADMIN.value,
            "departmentId": None,
            "designation": args.designation,
            "accountStatus": AccountStatus.ACTIVE.value,
            "createdBy": "system_bootstrap",
            "approvedBy": "system_bootstrap",
            "createdAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
            "isDemoData": False,
        }
    )

    audit_id = generate_id("audit")
    db.collection("auditLogs").document(audit_id).set(
        {
            "id": audit_id,
            "actorUid": "system_bootstrap",
            "actorEmail": "system@blountmemorial.org",
            "actorRole": "system",
            "action": "main_admin_bootstrapped",
            "targetType": "user",
            "targetId": fb_user.uid,
            "departmentId": None,
            "details": f"Bootstrapped initial Main Admin account for {args.email.strip().lower()}.",
            "timestamp": firestore.SERVER_TIMESTAMP,
            "isDemoData": False,
        }
    )
    print(f"SUCCESS: Main Admin created with UID {fb_user.uid}")


if __name__ == "__main__":
    main()
