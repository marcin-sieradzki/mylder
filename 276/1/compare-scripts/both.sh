#!/usr/bin/env bash
# both.sh <journey> [--phone]: drives the journey on the branch, then main, back to back.
j=$1; shift
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium
for r in branch main; do
  cd /home/user/mylder-verify/268-$r
  node .claude/skills/verify-mylder/scripts/drive.ts $r-268-r1 .verify/$r-268-r1/journeys/$j.ts "$@" >/dev/null 2>&1
  echo "$r $j exit $?: $(python3 -c "import json;d=json.load(open('.verify/$r-268-r1/$j/result.json'));print(d.get('error') or d.get('result') or '')" 2>/dev/null | head -c 600)"
done
