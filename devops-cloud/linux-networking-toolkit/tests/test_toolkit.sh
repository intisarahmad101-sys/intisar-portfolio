#!/usr/bin/env bash
# Offline tests: argument handling and exit codes (no network required).
set -uo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
pass=0 fail=0
expect() {  # expect <code> <description> <cmd...>
  local want=$1 desc=$2; shift 2
  "$@" >/dev/null 2>&1; local got=$?
  if [[ $got -eq $want ]]; then pass=$((pass+1)); echo "ok   $desc"
  else fail=$((fail+1)); echo "FAIL $desc (want $want, got $got)"; fi
}
expect 64 "ssl-expiry-check needs a host"        "$here/bin/ssl-expiry-check"
expect 0  "ssl-expiry-check -h prints help"      "$here/bin/ssl-expiry-check" -h
expect 2  "ssl-expiry-check flags unreachable"   "$here/bin/ssl-expiry-check" 127.0.0.1:1
expect 64 "dns-audit needs exactly one domain"   "$here/bin/dns-audit"
expect 64 "port-check needs host and port"       "$here/bin/port-check" localhost
expect 1  "port-check rejects port 70000"        "$here/bin/port-check" localhost 70000
expect 1  "port-check reports closed port"       "$here/bin/port-check" 127.0.0.1 1
expect 64 "server-bootstrap needs -u and -k"     "$here/bin/server-bootstrap" -x
echo "$pass passed, $fail failed"
(( fail == 0 ))
