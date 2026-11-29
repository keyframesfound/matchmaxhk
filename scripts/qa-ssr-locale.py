#!/usr/bin/env python3
"""SSR locale check: strip script/style, then measure CJK vs ASCII words in the rendered body."""
import re, html, subprocess, sys

PATHS = ["/zh", "/zh/tutors", "/zh/guide", "/zh/help", "/zh/case-request", "/zh/join",
         "/cn", "/cn/tutors", "/cn/help", "/en", "/en/tutors", "/en/guide"]

def fetch(p):
    return subprocess.run(["curl", "-s", "https://matchmax.hk" + p], capture_output=True, text=True).stdout

def body_text(h):
    h = re.sub(r"<script[\s\S]*?</script>", " ", h)
    h = re.sub(r"<style[\s\S]*?</style>", " ", h)
    t = re.sub(r"<[^>]+>", " ", h)
    return html.unescape(t)

for p in PATHS:
    t = body_text(fetch(p))
    cjk = len(re.findall(r"[\u4e00-\u9fff]", t))
    eng = len(re.findall(r"\b(the|your|find|tutor|tutors|search|case|marketplace|saved|guide|help|and|with|from)\b", t, re.I))
    total = cjk + eng
    ratio = (cjk / total * 100) if total else 0
    print(f"{p:<18} cjk={cjk:<6} eng_words={eng:<6} cjk_share={ratio:5.1f}%")
