#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tools="${HYDRA_SMOKE_TOOLS_DIR:-$PWD/.swift-artifacts/HYDRA.app/Contents/Resources/Tools}"
yt="$tools/yt-dlp"
ff="$tools/ffmpeg"
[[ -x "$yt" && -x "$ff" ]] || { echo "Build HYDRA Swift with bundled tools first." >&2; exit 66; }
tmp="$(mktemp -d)"
pid=""
clean() { if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi; rm -rf "$tmp"; }
trap clean EXIT
"$ff" -v error -f lavfi -i color=c=purple:s=160x90:r=10 -f lavfi -i sine=frequency=440 \
  -t 1 -c:v mpeg4 -c:a aac "$tmp/sample.mp4"
/usr/bin/python3 -u - "$tmp" >"$tmp/port" 2>"$tmp/server.log" <<'PY' &
import functools
import http.server
import sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
print(server.server_port, flush=True)
server.serve_forever()
PY
pid=$!
for _ in {1..100}; do [[ -s "$tmp/port" ]] && break; sleep .1; done
read -r port <"$tmp/port"
HYDRA_SMOKE_SOURCE="http://127.0.0.1:$port/sample.mp4" \
HYDRA_SMOKE_YTDLP="$yt" HYDRA_SMOKE_FFMPEG="$ff" swift test --scratch-path .build-swift --filter RealMediaTests
