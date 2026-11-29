#!/usr/bin/env python3
"""Same measurement as qa-ssr-locale.py against the local dev server."""
import re, html, subprocess

BASE = "http://localhost:3001"
for p in ["/zh", "/cn", "/en", "/zh/tutors", "/en/tutors"]:
    h = subprocess.run(["curl", "-s", "--max-time", "40", BASE + p], capture_output=True, text=True).stdout
    h = re.sub(r"<script[\s\S]*?</script>", " ", h)
    h = re.sub(r"<style[\s\S]*?</style>", " ", h)
    t = html.unescape(re.sub(r"<[^>]+>", " ", h))
    cjk = len(re.findall(r"[\u4e00-\u9fff]", t))
    eng = len(re.findall(r"\b(the|your|find|tutor|tutors|search|case|marketplace|saved|guide|help|and|with|from)\b", t, re.I))
    total = cjk + eng
    print(f"{p:<14} cjk={cjk:<6} eng_words={eng:<6} cjk_share={(cjk/total*100 if total else 0):5.1f}%")
