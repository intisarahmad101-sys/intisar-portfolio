"""Send a signed JSON payload to the service, exactly as a voice platform (or signing proxy) would.

    python examples/send_signed.py http://localhost:8000/webhooks/vapi examples/vapi-tool-call.json
"""

import hashlib
import hmac
import json
import os
import sys
import time
import urllib.request


def main(url: str, path: str) -> None:
    secret = os.environ["WEBHOOK_SECRET"]
    with open(path, "rb") as fh:
        body = json.dumps(json.load(fh)).encode()
    ts = str(int(time.time()))
    sig = "sha256=" + hmac.new(secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "X-Signature-Timestamp": ts, "X-Signature": sig,
    })
    with urllib.request.urlopen(req) as resp:
        print(json.dumps(json.loads(resp.read()), indent=2))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
