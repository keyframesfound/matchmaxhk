#!/bin/bash
# Production error-rate probe: hits a route N times and counts 5xx / empty bodies.
ROUTE="${1:-/en}"
N="${2:-20}"
fail=0; ok=0
declare -a codes
for i in $(seq 1 "$N"); do
  read -r code size <<< "$(curl -s -o /dev/null -w '%{http_code} %{size_download}' --max-time 30 "https://matchmax.hk$ROUTE")"
  codes+=("$code/$size")
  if [ "$code" != "200" ] || [ "$size" -lt 1000 ]; then fail=$((fail+1)); else ok=$((ok+1)); fi
  sleep 0.4
done
echo "$ROUTE: ok=$ok fail=$fail"
echo "  codes: $(printf '%s\n' "${codes[@]}" | sort | uniq -c | sort -rn | tr '\n' ' ')"
