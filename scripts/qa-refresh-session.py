#!/usr/bin/env python3
"""QA helper: refresh the saved e2e session and write a storageState file for the MCP browser.
Never prints token values."""
import json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV = os.path.join(ROOT, ".env.local")
STATE = os.path.join(ROOT, "tests/e2e/.auth/user.json")
OUT = os.path.expanduser("~/../../private/var/folders/wt/yh1d_j155xx4j0xlrz1pc5wc0000gn/T/opencode/qa-state.json")

env = {}
for line in open(ENV):
    line = line.strip()
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        env[k] = v

apikey = env.get("SUPABASE_PUBLISHABLE_KEY") or env.get("VITE_SUPABASE_PUBLISHABLE_KEY")
url = (env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL")).rstrip("/")

state = json.load(open(STATE))
lskey = [i["name"] for i in state["origins"][0]["localStorage"] if i["name"].endswith("-auth-token")][0]
raw = json.loads([i["value"] for i in state["origins"][0]["localStorage"] if i["name"] == lskey][0])
rt = raw.get("refresh_token") or (raw.get("session") or {}).get("refresh_token")
if not rt:
    print("NO_REFRESH_TOKEN"); sys.exit(1)

req = urllib.request.Request(
    url + "/auth/v1/token?grant_type=refresh_token",
    data=json.dumps({"refresh_token": rt}).encode(),
    headers={"Content-Type": "application/json", "apikey": apikey, "Authorization": "Bearer " + apikey},
)
try:
    with urllib.request.urlopen(req, timeout=20) as r:
        fresh = json.loads(r.read())
except urllib.error.HTTPError as e:
    print("REFRESH_FAILED", e.code, e.read()[:200].decode(errors="replace")); sys.exit(1)

# Rebuild the supabase auth-token localStorage entry in the shape supabase-js expects.
new_val = json.dumps(fresh)
for item in state["origins"][0]["localStorage"]:
    if item["name"] == lskey:
        item["value"] = new_val

os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(state, open(OUT, "w"))
print("OK refreshed, wrote", OUT, "user:", fresh.get("user", {}).get("email", "?")[:3] + "***")
