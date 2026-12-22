"""HMAC request signing with replay protection.

Scheme: ``X-Signature: sha256=<hex>`` where ``hex = HMAC_SHA256(secret, f"{timestamp}.{raw_body}")``
and ``X-Signature-Timestamp`` is Unix seconds. Requests older (or newer) than the tolerance are
rejected, so a captured request cannot be replayed later.
"""

from __future__ import annotations

import hashlib
import hmac
import time


def compute_signature(secret: str, timestamp: str, body: bytes) -> str:
    mac = hmac.new(secret.encode(), timestamp.encode() + b"." + body, hashlib.sha256)
    return "sha256=" + mac.hexdigest()


class SignatureError(Exception):
    pass


def verify_signature(
    secret: str,
    body: bytes,
    signature: str | None,
    timestamp: str | None,
    tolerance_seconds: int = 300,
    now: float | None = None,
) -> None:
    """Raise ``SignatureError`` unless the request is correctly signed and fresh. Fails closed."""
    if not secret:
        raise SignatureError("webhook secret is not configured")
    if not signature or not timestamp:
        raise SignatureError("missing signature headers")
    try:
        ts = int(timestamp)
    except ValueError as exc:
        raise SignatureError("malformed timestamp") from exc
    current = time.time() if now is None else now
    if abs(current - ts) > tolerance_seconds:
        raise SignatureError("timestamp outside tolerance window")
    expected = compute_signature(secret, timestamp, body)
    provided = signature if signature.startswith("sha256=") else "sha256=" + signature
    if not hmac.compare_digest(expected, provided.strip()):
        raise SignatureError("signature mismatch")


def check_bearer(expected: str, authorization: str | None) -> bool:
    if not expected or not authorization or not authorization.startswith("Bearer "):
        return False
    return hmac.compare_digest(expected, authorization.removeprefix("Bearer ").strip())
