"""Seed the 6 hospital departments + clearly tagged DEMO DATA into Cloud Firestore.

Usage:
    cd backend
    python scripts/seed_demo_data.py
"""
from __future__ import annotations

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.firebase import get_firestore_client, init_firebase, is_firebase_configured
from app.database.demo_seed import build_synthetic_dataset, export_sample_data_files


def main() -> None:
    export_sample_data_files()
    print("Exported synthetic JSON files to sample-data/synthetic-hospital-data/")

    if not init_firebase() or not is_firebase_configured():
        print("NOTE: Firebase Admin SDK not configured yet. Skipped live Firestore upload.")
        return

    db = get_firestore_client()
    data = build_synthetic_dataset()
    collections = [
        ("departments", "departmentId"),
        ("beds", "id"),
        ("staff", "id"),
        ("admissions", "id"),
        ("admissionsHistory", None),
        ("shifts", "id"),
        ("inventory", "id"),
        ("equipment", "id"),
        ("alerts", "id"),
    ]
    for coll_name, id_field in collections:
        batch = db.batch()
        count = 0
        for row in data[coll_name]:
            doc_id = row[id_field] if id_field else f"{row['departmentId']}_{row['date']}"
            ref = db.collection(coll_name).document(doc_id)
            batch.set(ref, row, merge=True)
            count += 1
            if count % 400 == 0:
                batch.commit()
                batch = db.batch()
        if count % 400 != 0:
            batch.commit()
        print(f"Seeded {count} docs into Firestore collection '{coll_name}' (isDemoData=true)")


if __name__ == "__main__":
    main()
