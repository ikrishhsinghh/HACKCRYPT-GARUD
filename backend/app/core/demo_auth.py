from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

# Ephemeral signing key per process for opt-in local demo sandbox ONLY.
# Never used when Firebase Admin SDK is configured.
_DEMO_SIGNING_SECRET = os.environ.get("DEMO_TOKEN_SECRET") or secrets.token_hex(32)
_DEMO_TOKEN_PREFIX = "medsync_demo."
_DEMO_TTL_SECONDS = 60 * 60 * 12  # 12 hours

# Password hashes generated with PBKDF2-HMAC-SHA256 for local sandbox evaluation ONLY.
# Plaintext passwords are NEVER stored in user profile documents or Firestore.
_DEMO_SALT = b"medsync-garud-bmfh-demo-salt-v1"


def hash_demo_password(password: str) -> str:
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), _DEMO_SALT, 120_000)
    return digest.hex()


def verify_demo_password(password: str, stored_hash: str) -> bool:
    candidate = hash_demo_password(password)
    return hmac.compare_digest(candidate, stored_hash)


def issue_demo_token(uid: str, email: str) -> str:
    payload = {
        "uid": uid,
        "email": email,
        "iat": int(time.time()),
        "exp": int(time.time()) + _DEMO_TTL_SECONDS,
        "sandbox": True,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
    sig = hmac.new(_DEMO_SIGNING_SECRET.encode("utf-8"), raw.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{_DEMO_TOKEN_PREFIX}{raw}.{sig}"


def verify_demo_token(token: str) -> dict[str, Any]:
    if not token.startswith(_DEMO_TOKEN_PREFIX):
        raise ValueError("Invalid token format")
    body = token[len(_DEMO_TOKEN_PREFIX) :]
    parts = body.split(".")
    if len(parts) != 2:
        raise ValueError("Malformed demo token")
    raw, sig = parts
    expected = hmac.new(_DEMO_SIGNING_SECRET.encode("utf-8"), raw.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise ValueError("Invalid token signature")
    payload = json.loads(base64.urlsafe_b64decode(raw.encode("ascii")).decode("utf-8"))
    if int(payload.get("exp", 0)) < int(time.time()):
        raise ValueError("Token expired")
    return payload
