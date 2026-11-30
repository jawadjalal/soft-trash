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
  compare)
    F="$HOME/ff/node_modules/ffmpeg-static/ffmpeg"
    ONLY=14,150 node scripts/film.mjs "http://localhost:5180/?rec=1&film=1" out/fl 2>&1 | tail -1
    ONLY=14,150 node scripts/film.mjs "http://localhost:5180/?rec=1&film=1&theme=dark" out/fd 2>&1 | tail -1
    mkdir -p out/cmp
    "$F" -loglevel error -y -ss 0.3 -i ~/matteo-upload.mp4 -frames:v 1 -vf "crop=1700:560:300:780" out/cmp/m-rest.png
    "$F" -loglevel error -y -ss 3.2 -i ~/matteo-upload.mp4 -frames:v 1 -vf "crop=1700:700:300:690" out/cmp/m-mid.png
    "$F" -loglevel error -y -i out/fl/00150.jpg -vf "crop=1700:560:110:426" out/cmp/o-rest.png
    "$F" -loglevel error -y -i out/fl/00014.jpg -vf "crop=1700:700:110:356" out/cmp/o-mid.png
    "$F" -loglevel error -y -i out/fd/00150.jpg -vf "crop=1700:560:110:426" out/cmp/d-rest.png
    "$F" -loglevel error -y -i out/fd/00014.jpg -vf "crop=1700:700:110:356" out/cmp/d-mid.png
    D="$PWD/out/cmp"
    node scripts/compare.mjs out/compare.jpg "[[{\"src\":\"$D/m-rest.png\",\"label\":\"Matteo\"},{\"src\":\"$D/o-rest.png\",\"label\":\"Soft trash\"}],[{\"src\":\"$D/m-mid.png\",\"label\":\"\"},{\"src\":\"$D/o-mid.png\",\"label\":\"\"}]]"
    BG=#0f1012 node scripts/compare.mjs out/dark.jpg "[[{\"src\":\"$D/d-rest.png\",\"label\":\"\"},{\"src\":\"$D/d-mid.png\",\"label\":\"\"}]]"
    ls -la out/compare.jpg out/dark.jpg
    ;;
  compare2)
    F="$HOME/ff/node_modules/ffmpeg-static/ffmpeg"
    ONLY=3,150 node scripts/film.mjs "http://localhost:5180/?rec=1&film=1" out/fl 2>&1 | tail -1
    ONLY=3,150 node scripts/film.mjs "http://localhost:5180/?rec=1&film=1&theme=dark" out/fd 2>&1 | tail -1
    mkdir -p out/cmp
    "$F" -loglevel error -y -ss 3.2 -i ~/matteo-upload.mp4 -frames:v 1 -vf "crop=1900:700:150:690" out/cmp/m-mid.png
    "$F" -loglevel error -y -i out/fl/00003.jpg -vf "crop=1900:700:10:356" out/cmp/o-mid.png
    "$F" -loglevel error -y -i out/fd/00003.jpg -vf "crop=1900:700:10:356" out/cmp/d-mid.png
    "$F" -loglevel error -y -i out/fd/00150.jpg -vf "crop=1900:560:10:426" out/cmp/d-rest.png
    D="$PWD/out/cmp"
    node scripts/compare.mjs out/compare-mid.jpg "[[{\"src\":\"$D/m-mid.png\",\"label\":\"Matteo\"},{\"src\":\"$D/o-mid.png\",\"label\":\"Soft trash\"}]]"
    BG=#0f1012 node scripts/compare.mjs out/dark2.jpg "[[{\"src\":\"$D/d-rest.png\",\"label\":\"\"},{\"src\":\"$D/d-mid.png\",\"label\":\"\"}]]"
    ;;
  side)
    # Side by side with Matteo at the same pill size (his pill: 390px tall at 1079,1049 in 2160x2160).
    # OURS=<mp4> TIMES="t0 t1 t2" (ours) MT="t0 t1 t2" (his) OUT=<jpg>. Ours: pill 504px at 960,648 in 1080p.
    F="$HOME/ff/node_modules/ffmpeg-static/ffmpeg"
    mkdir -p out/side; i=0
    set -- $TIMES; o0=$1; o1=$2; o2=$3
    set -- $MT; m0=$1; m1=$2; m2=$3
    for pair in "$m0 $o0" "$m1 $o1" "$m2 $o2"; do
      set -- $pair
      "$F" -loglevel error -y -ss "$1" -i ~/media/matteo-upload.mp4 -frames:v 1 -vf "${MVF:-crop=1400:740:379:642}" out/side/m$i.png
      "$F" -loglevel error -y -ss "$2" -i "$OURS" -frames:v 1 -vf "${OVF:-scale=1486:836,crop=1400:740:43:94}" out/side/o$i.png
      i=$((i+1))
    done
    D="$PWD/out/side"
    node scripts/compare.mjs "$OUT" "[[{\"src\":\"$D/m0.png\",\"label\":\"Matteo\"},{\"src\":\"$D/o0.png\",\"label\":\"Soft trash\"}],[{\"src\":\"$D/m1.png\",\"label\":\"\"},{\"src\":\"$D/o1.png\",\"label\":\"\"}],[{\"src\":\"$D/m2.png\",\"label\":\"\"},{\"src\":\"$D/o2.png\",\"label\":\"\"}]]"
    ls -la "$OUT"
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
