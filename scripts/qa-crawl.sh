#!/bin/bash
# BFS crawl of internal links, reporting status codes. Read-only.
BASE="https://matchmax.hk"
SEEDS="/en /zh /cn /en/tutors /zh/tutors /en/help /en/guide /en/legal/notes-terms /en/group-classes /en/join /en/case-request /en/auth /en/feedback /en/copyright /en/privacy-policy /en/tos /en/search /en/design-system /en/tutors?view=materials /en/business/join"
seen_file=$(mktemp)
queue_file=$(mktemp)
for s in $SEEDS; do echo "$s" >> "$queue_file"; done
: > /tmp/qa-broken.txt
: > /tmp/qa-ok.txt
count=0
while [ -s "$queue_file" ] && [ $count -lt 220 ]; do
  url=$(head -1 "$queue_file"); sed -i '' 1d "$queue_file"
  case "$url" in http*|mailto*|tel*|"#"*) continue;; esac
  if grep -qxF "$url" "$seen_file"; then continue; fi
  echo "$url" >> "$seen_file"
  count=$((count+1))
  code=$(curl -s -o /tmp/qa-page.html -w '%{http_code}' -L --max-time 25 "$BASE$url")
  if [ "$code" = "200" ]; then echo "$code $url" >> /tmp/qa-ok.txt; else echo "$code $url" >> /tmp/qa-broken.txt; fi
  # extract internal hrefs
  grep -oE 'href="/[^"#]*"' /tmp/qa-page.html | sed 's/href="//;s/"$//' | grep -vE '\.(png|jpg|jpeg|svg|webp|ico|css|js|json|xml|txt|pdf)$' | sort -u >> "$queue_file"
done
echo "visited: $count"
echo "--- non-200 ---"; cat /tmp/qa-broken.txt
