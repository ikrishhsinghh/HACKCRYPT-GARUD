from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import threading
import time
from typing import Any
import uuid

from app.core.config import BACKEND_DIR
from app.core.firebase import get_firestore_client, is_demo_mode_active, is_firebase_configured
from app.database.demo_seed import build_synthetic_dataset

DEMO_STATE_FILE = BACKEND_DIR / "data" / "demo_state.json"

# Per-collection in-memory TTL cache (seconds) to avoid exhausting Firestore read quotas.
# Every write/update/delete immediately invalidates the affected collection cache.
_COLLECTION_TTLS: dict[str, float] = {
    "admissionsHistory": 600.0,
    "departments": 300.0,
    "beds": 30.0,
    "admissions": 30.0,
    "staff": 45.0,
    "shifts": 30.0,
    "inventory": 30.0,
    "equipment": 30.0,
    "alerts": 20.0,
    "resourcePlans": 30.0,
    "users": 30.0,
    "auditLogs": 20.0,
    "forecasts": 60.0,
    "aiReports": 30.0,
}
_DEFAULT_TTL = 20.0
_SETTINGS_TTL = 60.0


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def generate_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


class DataRepository:
    """Unified repository abstraction backed by Cloud Firestore (primary) or opt-in Local Demo Sandbox."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._demo_cache: dict[str, Any] | None = None
        self._fs_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
        self._settings_cache: tuple[float, dict[str, Any]] | None = None

    def invalidate_cache(self, collection: str | None = None) -> None:
        with self._lock:
            if collection is None:
                self._fs_cache.clear()
                self._settings_cache = None
            elif collection == "systemSettings":
                self._settings_cache = None
            else:
                self._fs_cache.pop(collection, None)

    @property
    def is_demo(self) -> bool:
        return is_demo_mode_active()

    @property
    def mode_label(self) -> str:
        if is_firebase_configured():
            return "live_firestore"
        if is_demo_mode_active():
            return "local_demo_sandbox"
        return "unconfigured"

    def _ensure_ready(self) -> None:
        if not is_firebase_configured() and not is_demo_mode_active():
            raise RuntimeError(
                "Firebase Admin SDK is not configured and ENABLE_LOCAL_DEMO_MODE is false. "
                "Configure FIREBASE_SERVICE_ACCOUNT_PATH in backend/.env."
            )

    def _load_demo(self) -> dict[str, Any]:
        with self._lock:
            if self._demo_cache is not None:
                return self._demo_cache
            if DEMO_STATE_FILE.exists():
                try:
                    self._demo_cache = json.loads(DEMO_STATE_FILE.read_text(encoding="utf-8"))
                    return self._demo_cache
                except Exception:
                    pass
            DEMO_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
            self._demo_cache = build_synthetic_dataset()
            self._save_demo()
            return self._demo_cache

    def _save_demo(self) -> None:
        if self._demo_cache is None:
            return
        DEMO_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        DEMO_STATE_FILE.write_text(json.dumps(self._demo_cache, indent=2), encoding="utf-8")

    def reset_demo_state(self) -> None:
        if not self.is_demo:
            raise RuntimeError("Demo reset is only allowed in local demo sandbox mode.")
        with self._lock:
            self._demo_cache = build_synthetic_dataset()
            self._save_demo()

    def _doc_id_key(self, collection: str) -> str:
        if collection == "users":
            return "uid"
        if collection == "departments":
            return "departmentId"
        return "id"

    def _normalize_doc(self, doc_id: str, data: dict[str, Any], collection: str) -> dict[str, Any]:
        out = dict(data)
        key = self._doc_id_key(collection)
        out.setdefault(key, doc_id)
        for k, v in list(out.items()):
            if hasattr(v, "isoformat"):
                out[k] = v.isoformat()
        return out

    def list_collection(
        self,
        collection: str,
        filters: dict[str, Any] | None = None,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        self._ensure_ready()
        if is_firebase_configured():
            now = time.monotonic()
            ttl = _COLLECTION_TTLS.get(collection, _DEFAULT_TTL)
            cached_docs: list[dict[str, Any]] | None = None
            stale_docs: list[dict[str, Any]] | None = None
            with self._lock:
                entry = self._fs_cache.get(collection)
                if entry:
                    stale_docs = entry[1]
                    if (now - entry[0]) < ttl:
                        cached_docs = entry[1]

            if cached_docs is None:
                try:
                    db = get_firestore_client()
                    cached_docs = [
                        self._normalize_doc(snap.id, snap.to_dict() or {}, collection)
                        for snap in db.collection(collection).stream()
                    ]
                    with self._lock:
                        self._fs_cache[collection] = (now, cached_docs)
                except Exception:
                    if stale_docs is not None:
                        cached_docs = stale_docs
                    else:
                        raise

            results: list[dict[str, Any]] = []
            for item in cached_docs:
                if filters and any(v is not None and item.get(k) != v for k, v in filters.items()):
                    continue
                results.append(deepcopy(item))
                if limit and len(results) >= limit:
                    break
            return results

        # Local demo sandbox
        with self._lock:
            state = self._load_demo()
            items = state.get(collection, [])
            if isinstance(items, dict):
                return [deepcopy(items)]
            results = []
            for item in items:
                if filters:
                    if any(v is not None and item.get(k) != v for k, v in filters.items()):
                        continue
                results.append(deepcopy(item))
                if limit and len(results) >= limit:
                    break
            return results

    def get_document(self, collection: str, doc_id: str) -> dict[str, Any] | None:
        self._ensure_ready()
        if is_firebase_configured():
            db = get_firestore_client()
            snap = db.collection(collection).document(doc_id).get()
            if not snap.exists:
                return None
            return self._normalize_doc(snap.id, snap.to_dict() or {}, collection)

        with self._lock:
            state = self._load_demo()
            items = state.get(collection, [])
            if isinstance(items, dict):
                return deepcopy(items)
            key = self._doc_id_key(collection)
            for item in items:
                if item.get(key) == doc_id:
                    return deepcopy(item)
            return None

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        norm = email.strip().lower()
        users = self.list_collection("users")
        for u in users:
            if (u.get("email") or "").strip().lower() == norm:
                return u
        return None

    def verify_demo_credentials(self, email: str, password: str) -> dict[str, Any] | None:
        if not self.is_demo:
            return None
        from app.core.demo_auth import verify_demo_password

        norm = email.strip().lower()
        with self._lock:
            state = self._load_demo()
            creds = state.get("demoCredentials", {})
            stored_hash = creds.get(norm)
            if not stored_hash or not verify_demo_password(password, stored_hash):
                return None
        return self.get_user_by_email(norm)

    def set_demo_credential(self, email: str, password: str) -> None:
        if not self.is_demo:
            return
        from app.core.demo_auth import hash_demo_password

        with self._lock:
            state = self._load_demo()
            state.setdefault("demoCredentials", {})[email.strip().lower()] = hash_demo_password(password)
            self._save_demo()

    def set_document(self, collection: str, doc_id: str, data: dict[str, Any]) -> dict[str, Any]:
        self._ensure_ready()
        key = self._doc_id_key(collection)
        record = dict(data)
        record[key] = doc_id
        record.setdefault("isDemoData", self.is_demo)

        if is_firebase_configured():
            from firebase_admin import firestore

            db = get_firestore_client()
            payload = dict(record)
            payload["updatedAt"] = firestore.SERVER_TIMESTAMP
            if "createdAt" not in payload:
                payload["createdAt"] = firestore.SERVER_TIMESTAMP
            db.collection(collection).document(doc_id).set(payload)
            snap = db.collection(collection).document(doc_id).get()
            self.invalidate_cache(collection)
            return self._normalize_doc(snap.id, snap.to_dict() or {}, collection)

        with self._lock:
            state = self._load_demo()
            record.setdefault("createdAt", utc_now_iso())
            record["updatedAt"] = utc_now_iso()
            items = state.setdefault(collection, [])
            for idx, existing in enumerate(items):
                if existing.get(key) == doc_id:
                    items[idx] = deepcopy(record)
                    self._save_demo()
                    return deepcopy(record)
            items.append(deepcopy(record))
            self._save_demo()
            return deepcopy(record)

    def update_document(self, collection: str, doc_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
        self._ensure_ready()
        key = self._doc_id_key(collection)
        if is_firebase_configured():
            from firebase_admin import firestore

            db = get_firestore_client()
            ref = db.collection(collection).document(doc_id)
            if not ref.get().exists:
                return None
            payload = dict(patch)
            payload["updatedAt"] = firestore.SERVER_TIMESTAMP
            ref.update(payload)
            snap = ref.get()
            self.invalidate_cache(collection)
            return self._normalize_doc(snap.id, snap.to_dict() or {}, collection)

        with self._lock:
            state = self._load_demo()
            items = state.get(collection, [])
            for idx, existing in enumerate(items):
                if existing.get(key) == doc_id:
                    updated = {**existing, **patch, "updatedAt": utc_now_iso()}
                    items[idx] = deepcopy(updated)
                    self._save_demo()
                    return deepcopy(updated)
            return None

    def delete_document(self, collection: str, doc_id: str) -> bool:
        self._ensure_ready()
        key = self._doc_id_key(collection)
        if is_firebase_configured():
            db = get_firestore_client()
            ref = db.collection(collection).document(doc_id)
            if not ref.get().exists:
                return False
            ref.delete()
            self.invalidate_cache(collection)
            return True

        with self._lock:
            state = self._load_demo()
            items = state.get(collection, [])
            new_items = [i for i in items if i.get(key) != doc_id]
            if len(new_items) == len(items):
                return False
            state[collection] = new_items
            self._save_demo()
            return True

    def get_settings(self) -> dict[str, Any]:
        self._ensure_ready()
        if is_firebase_configured():
            now = time.monotonic()
            with self._lock:
                if self._settings_cache and (now - self._settings_cache[0]) < _SETTINGS_TTL:
                    return deepcopy(self._settings_cache[1])
            db = get_firestore_client()
            snap = db.collection("systemSettings").document("hospital_config").get()
            if snap.exists:
                data = self._normalize_doc(snap.id, snap.to_dict() or {}, "systemSettings")
            else:
                data = {
                    "hospitalName": "Blount Memorial Foundation Hospital",
                    "bedWarningThresholdPct": 80,
                    "bedCriticalThresholdPct": 90,
                    "inventoryWarningMultiplier": 1.0,
                    "forecastDefaultHorizon": "7d",
                }
            with self._lock:
                self._settings_cache = (now, data)
            return deepcopy(data)
        with self._lock:
            return deepcopy(self._load_demo().get("settings", {}))

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        self._ensure_ready()
        if is_firebase_configured():
            from firebase_admin import firestore

            db = get_firestore_client()
            ref = db.collection("systemSettings").document("hospital_config")
            payload = {**patch, "updatedAt": firestore.SERVER_TIMESTAMP}
            ref.set(payload, merge=True)
            self.invalidate_cache("systemSettings")
            return self._normalize_doc("hospital_config", ref.get().to_dict() or {}, "systemSettings")
        with self._lock:
            state = self._load_demo()
            updated = {**state.get("settings", {}), **patch, "updatedAt": utc_now_iso()}
            state["settings"] = updated
            self._save_demo()
            return deepcopy(updated)


repo = DataRepository()
