# Linux & Networking Toolkit

Small, dependency-light Bash tools I use on servers and during client handovers. Each one validates its input, prints a clear fix when something is wrong, and returns meaningful exit codes, so it can run from cron or CI.

| Tool | What it does |
|---|---|
| `bin/server-bootstrap` | first-boot setup for a fresh Ubuntu VPS: admin user with SSH key, key-only SSH (validated with `sshd -t`), ufw, swap, unattended upgrades |
| `bin/ssl-expiry-check` | days until TLS expiry for many hosts; exit 1 on warning, 2 on critical or unreachable; works for any port (`smtp.example.com:465`) |
| `bin/dns-audit` | A/AAAA, NS with SOA-serial sync check, MX, SPF (duplicate and `+all` detection), DMARC policy, CAA |
| `bin/port-check` | TCP reachability with latency using `/dev/tcp`, for boxes without nmap or nc |

## Examples

```bash
bin/ssl-expiry-check -w 30 calvyrn.com example.com:8443
bin/dns-audit example.com
bin/port-check db.internal 5432 6379
sudo bin/server-bootstrap -u deploy -k "$(cat ~/.ssh/id_ed25519.pub)"
```

Cron alert when a certificate is close to expiry:

```cron
0 8 * * * /opt/toolkit/bin/ssl-expiry-check -w 21 app.example.com api.example.com || mail -s "TLS expiry warning" ops@example.com
```

## Tests

```bash
shellcheck bin/* tests/*.sh
tests/test_toolkit.sh      # offline: argument handling and exit codes
```
