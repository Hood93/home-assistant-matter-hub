#!/bin/sh
# Probe only loopback, not the public/admin API. No credentials are required.
port_file="${HAMH_HEALTH_PORT_FILE:-/run/hamh-web-port}"
if ! port="$(cat "$port_file" 2>/dev/null)" || [ -z "$port" ]; then
  echo "Waiting for the Supervisor ingress port" >&2
  exit 1
fi
case "$port" in
  *[!0-9]*) echo "Invalid healthcheck port" >&2; exit 1 ;;
esac
if [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
  echo "Invalid healthcheck port" >&2
  exit 1
fi
if ! wget -q -T 3 -O /dev/null "http://127.0.0.1:$port/api/health/ready"; then
  echo "Solar Matter Energy is not ready (web service or HA connection unavailable)" >&2
  exit 1
fi
