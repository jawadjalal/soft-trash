#!/usr/bin/env bash
# Runs on the render box (never on the Mac). Usage: bash scripts/box.sh <task>
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  check)
    npx tsc --noEmit -p . 2>&1 | head -40
    ;;
  serve)
    [ -f vite.pid ] && kill "$(cat vite.pid)" 2>/dev/null || true
    nohup npx vite --port 5180 --strictPort > vite.log 2>&1 &
    echo $! > vite.pid
    sleep 4
    ;;
  build)
    npm run build 2>&1 | tail -8
    ;;
  film)
    nohup node scripts/film.mjs "http://localhost:5180/?rec=1&film=1" out/film > film.log 2>&1 &
    echo "film started"
    ;;
  stills)
    ONLY="${2:-0}" node scripts/film.mjs "http://localhost:5180/?rec=1&film=1" out/fs 2>&1 | tail -3
    ;;
  encode)
    F="$HOME/ff/node_modules/ffmpeg-static/ffmpeg"
    ls -la "$F"
    "$F" -y -hide_banner -loglevel error -framerate 30 -i out/film/%05d.jpg \
      -vf "scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p" -c:v libx264 -preset slow -crf 15 \
      -movflags +faststart out/soft-trash.mp4
    ls -la out/soft-trash.mp4
    "$F" -hide_banner -i out/soft-trash.mp4 2>&1 | grep -E "Duration|Stream" || true
    ;;
  shots)
    rm -rf out
    CHROMIUM= node scripts/shots.mjs "http://localhost:5180/?rec=1" out/s2 trash >&2
    [ "${2:-}" = "copy" ] && node scripts/shots.mjs "http://localhost:5180/?rec=1&variant=copy" out/copy copy >&2 || true
    ;;
  *) echo "unknown task" >&2; exit 1 ;;
esac
