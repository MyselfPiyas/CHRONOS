from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from app.storage import now_iso, store

SESSION_TTL_DAYS = 7
REMEMBER_TTL_DAYS = 30


def _user_key(email: str) -> str:
    return f"chronos:user:{email.strip().lower()}"


def _session_key(token: str) -> str:
    return f"chronos:session:{token}"


def hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return derived.hex(), salt.hex()


def verify_password(password: str, password_hash: str, salt_hex: str) -> bool:
    computed, _ = hash_password(password, salt_hex)
    return hmac.compare_digest(computed, password_hash)


def _public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "created_at": user["created_at"],
    }


def _create_session(user: dict[str, Any], remember: bool = False) -> tuple[str, dict[str, Any]]:
    token = secrets.token_urlsafe(32)
    days = REMEMBER_TTL_DAYS if remember else SESSION_TTL_DAYS
    ttl_seconds = days * 86400
    expires_at = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
    payload = {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "created_at": now_iso(),
        "expires_at": expires_at,
    }
    store.set_json(_session_key(token), payload, ttl=ttl_seconds)
    return token, _public_user(user)


def register_user(name: str, email: str, password: str, remember: bool = True) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    if "@" not in normalized_email or "." not in normalized_email.split("@")[-1]:
        raise ValueError("Please enter a valid email address.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if store.get_json(_user_key(normalized_email)):
        raise ValueError("An account with this email already exists.")

    pw_hash, salt_hex = hash_password(password)
    user = {
        "user_id": uuid.uuid4().hex,
        "name": name.strip(),
        "email": normalized_email,
        "password_hash": pw_hash,
        "salt": salt_hex,
        "created_at": now_iso(),
    }
    # Persist user account (10-year TTL on Redis)
    store.set_json(_user_key(normalized_email), user, ttl=315360000)
    token, public_user = _create_session(user, remember=remember)
    return {"token": token, "user": public_user}


def login_user(email: str, password: str, remember: bool = False) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    user = store.get_json(_user_key(normalized_email))
    if not user or not user.get("password_hash") or not user.get("salt"):
        raise ValueError("Invalid email or password.")
    if not verify_password(password, user["password_hash"], user["salt"]):
        raise ValueError("Invalid email or password.")
    token, public_user = _create_session(user, remember=remember)
    return {"token": token, "user": public_user}


def _oauth_state_key(state: str) -> str:
    return f"chronos:oauth_state:{state}"


def create_oauth_state(provider: str, redirect_to: str = "/dashboard") -> str:
    state = secrets.token_urlsafe(24)
    safe_redirect = redirect_to if redirect_to.startswith("/") and not redirect_to.startswith("//") else "/dashboard"
    store.set_json(
        _oauth_state_key(state),
        {"provider": provider, "redirect_to": safe_redirect, "created_at": now_iso()},
        ttl=600,
    )
    return state


def consume_oauth_state(state: str, provider: str) -> str | None:
    if not state:
        return None
    record = store.get_json(_oauth_state_key(state))
    store.delete(_oauth_state_key(state))
    if not record or record.get("provider") != provider:
        return None
    return str(record.get("redirect_to") or "/dashboard")


def oauth_upsert_user(provider: str, email: str, name: str, remember: bool = True) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    if "@" not in normalized_email or "." not in normalized_email.split("@")[-1]:
        raise ValueError("OAuth provider did not return a valid email address.")

    existing = store.get_json(_user_key(normalized_email))
    if existing:
        providers = list(existing.get("oauth_providers") or [])
        if provider not in providers:
            providers.append(provider)
            existing["oauth_providers"] = providers
            store.set_json(_user_key(normalized_email), existing, ttl=315360000)
        user = existing
    else:
        user = {
            "user_id": uuid.uuid4().hex,
            "name": (name or normalized_email.split("@")[0]).strip()[:120],
            "email": normalized_email,
            "password_hash": None,
            "salt": None,
            "oauth_providers": [provider],
            "created_at": now_iso(),
        }
        store.set_json(_user_key(normalized_email), user, ttl=315360000)

    token, public_user = _create_session(user, remember=remember)
    return {"token": token, "user": public_user}


def get_session_user(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    session = store.get_json(_session_key(token))
    if not session:
        return None
    expires_at = session.get("expires_at")
    if expires_at:
        try:
            if datetime.fromisoformat(expires_at) < datetime.now(timezone.utc):
                store.delete(_session_key(token))
                return None
        except ValueError:
            pass
    return {
        "user_id": session["user_id"],
        "name": session["name"],
        "email": session["email"],
        "created_at": session["created_at"],
    }


def logout_session(token: str | None) -> None:
    if token:
        store.delete(_session_key(token))
