#!/bin/bash
# SSR locale check: does the server-rendered body match the URL locale?
for p in /zh /zh/tutors /zh/guide /zh/help /zh/case-request /zh/join /zh/group-classes /cn /cn/tutors /en; do
  html=$(curl -s "https://matchmax.hk$p")
  cjk=$(printf '%s' "$html" | grep -o '[一-鿿]' | wc -l | tr -d ' ')
  # crude english-word count in stripped text
  text=$(printf '%s' "$html" | sed 's/<script[^>]*>.*<\/script>//g' | sed 's/<[^>]*>/ /g')
  words=$(printf '%s' "$text" | grep -oE '\b(the|your|find|tutors|search|case|marketplace|saved|guide|help)\b' | wc -l | tr -d ' ')
  printf '%-18s cjk_chars=%-6s english_words=%-6s\n' "$p" "$cjk" "$words"
done
