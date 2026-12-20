#!/usr/bin/env bash
# usage: 271-drive.sh <main|branch> <run-id> <journey> [--phone]
side=$1; run=$2; j=$3; shift 3
cd /home/user/mylder-verify/271-$side || exit 2
mkdir -p .verify/$run/journeys
cp /home/user/mylder-verify/271-journeys/$j.ts .verify/$run/journeys/$j.ts
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium
node .claude/skills/verify-mylder/scripts/drive.ts $run .verify/$run/journeys/$j.ts "$@" > .verify/$run/$j.drive.log 2>&1
code=$?
echo "== $side $run $j exit $code"; tail -25 .verify/$run/$j.drive.log
