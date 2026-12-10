#!/bin/bash
# run.sh <worktree> <port> <label>: start the harness door, record the page, stop the door by its PID.
set -u
wt=$1; port=$2; label=$3; ev=/root/work/charter-hunt-1210-e-ev
cd "$wt"
node_modules/.bin/tsx "$ev/probe/door.mts" "$wt" "$port" > "$ev/door-$label.log" 2>&1 &
dpid=$!
for i in $(seq 1 30); do grep -q "open 200" "$ev/door-$label.log" 2>/dev/null && break; sleep 0.5; done
cat "$ev/door-$label.log"
node "$ev/probe/record.mjs" "$wt" "$port" "$ev" "$label"; rc=$?
kill $dpid
ffmpeg -y -loglevel error -i "$ev/$label.webm" -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$ev/$label.mp4"
echo "record rc=$rc"; ls -la "$ev/$label.mp4"
