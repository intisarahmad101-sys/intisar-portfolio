import time

from twilio.request_validator import RequestValidator

from app.signatures import retell_signature, twilio_signature, valid_retell, valid_twilio


def test_twilio_signature_matches_official_sdk():
    url = "https://voice.test/twilio/voice/dial-result"
    params = {"CallSid": "CA123", "From": "+15125550123", "DialCallStatus": "no-answer", "To": "+15125550199"}
    official = RequestValidator("secret-token").compute_signature(url, params)
    assert twilio_signature("secret-token", url, params) == official
    assert valid_twilio("secret-token", url, params, official)
    assert not valid_twilio("secret-token", url, {**params, "From": "+10000000000"}, official)
    assert not valid_twilio("secret-token", url, params, None)


def test_retell_signature_roundtrip_and_replay_window():
    body = '{"event":"call_analyzed"}'
    now = int(time.time() * 1000)
    header = retell_signature("key_abc", body, now)
    assert header.startswith(f"v={now},d=")
    assert valid_retell("key_abc", body, header)
    assert not valid_retell("other_key", body, header)
    assert not valid_retell("key_abc", body + " ", header)
    old = retell_signature("key_abc", body, now - 10 * 60 * 1000)
    assert not valid_retell("key_abc", body, old)
    assert not valid_retell("key_abc", body, "garbage")
