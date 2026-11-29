# Ansible Server Baseline

One playbook that takes a fresh Ubuntu 22.04/24.04 VPS to a production-ready web server: hardened SSH, firewall, fail2ban, Docker and nginx with free Let's Encrypt SSL. It is idempotent, so the second run reports zero changes.

| Role | What it does |
|---|---|
| `common` | base packages, timezone, unattended security upgrades, admin users with key-only access |
| `hardening` | sshd drop-in (no root, no passwords, `AllowUsers`, validated with `sshd -t` before restart), kernel sysctl hardening, fail2ban for SSH and nginx rate-limit abuse |
| `firewall` | ufw: SSH is rate-limited and allowed *before* the firewall turns on (the session never gets locked out), 80/443 open, everything else denied |
| `docker` | Docker CE from the official deb822 repo, log rotation, `live-restore`, `no-new-privileges` |
| `nginx_ssl` | reverse proxy per domain, ACME webroot, certbot certificates, TLS 1.2/1.3, HSTS and security headers, per-IP rate limit, reload hook after renewal |

The SSL flow avoids the chicken-and-egg problem: nginx first serves HTTP only, certbot gets the certificate through the webroot, then the template adds the HTTPS server block.

## Run

```bash
ansible-galaxy collection install -r requirements.yml
# edit inventories/production/hosts.ini and group_vars/all.yml (domains, SSH key)
ansible-playbook site.yml --check --diff   # dry run
ansible-playbook site.yml
```

Set `letsencrypt_staging: true` while testing so you don't hit Let's Encrypt rate limits.

## Checks

```bash
ansible-playbook site.yml --syntax-check
ansible-lint            # production profile, 0 failures
```
