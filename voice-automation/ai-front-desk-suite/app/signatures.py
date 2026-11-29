"""Webhook signature checks for Twilio and Retell, implemented from their published algorithms."""
import base64
import hashlib
import hmac
import time


def twilio_signature(auth_token: str, url: str, params: dict[str, str]) -> str:
    """Twilio: HMAC-SHA1 over the full URL followed by each POST param name+value, sorted by name; base64."""
    payload = url + "".join(f"{k}{params[k]}" for k in sorted(params))
    digest = hmac.new(auth_token.encode(), payload.encode(), hashlib.sha1).digest()
    return base64.b64encode(digest).decode()


def valid_twilio(auth_token: str, url: str, params: dict[str, str], signature: str | None) -> bool:
    return bool(signature) and hmac.compare_digest(twilio_signature(auth_token, url, params), signature)


def retell_signature(api_key: str, raw_body: str, ts_ms: int) -> str:
    """Retell: header 'v=<unix ms>,d=<hex HMAC-SHA256(api_key, raw_body + timestamp)>'."""
    digest = hmac.new(api_key.encode(), f"{raw_body}{ts_ms}".encode(), hashlib.sha256).hexdigest()
    return f"v={ts_ms},d={digest}"


def valid_retell(api_key: str, raw_body: str, header: str | None, max_age_s: int = 300) -> bool:
    if not header:
        return False
    try:
        parts = dict(p.split("=", 1) for p in header.split(","))
        ts = int(parts["v"])
    except (ValueError, KeyError):
        return False
    if abs(time.time() * 1000 - ts) > max_age_s * 1000:
        return False  # replayed or badly delayed request
    return hmac.compare_digest(retell_signature(api_key, raw_body, ts), header)
