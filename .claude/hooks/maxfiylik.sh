#!/usr/bin/env bash
# Stop hook: ochiq sahifa (ilova/ochiq) da bank nomi yoki taqiqlangan so'z qolmaganini tekshiradi.
# Topilsa — 2-kod: ish "tugadi" deb yopilmaydi, Claude tuzatishi kerak.
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
[ -f ilova/ochiq_eksport.py ] || exit 0
out=$(python3 ilova/ochiq_eksport.py --tekshir 2>&1)
if [ $? -ne 0 ]; then
  echo "Ochiq sahifa maxfiylik tekshiruvidan o'tmadi — tuzating:" >&2
  echo "$out" | head -40 >&2
  exit 2
fi
exit 0
