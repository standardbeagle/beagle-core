#!/usr/bin/env bash
# The packed virtual-router inside a real host application, in Chromium: server rendering, hydration, and
# the address in both directions. Works in a temporary copy.
# Usage: scripts/test-hosts.sh <react version> <host package>@<version>...
#   e.g. scripts/test-hosts.sh 19 react-router-dom@7 @tanstack/react-router@1 next@16
# Set PLAYWRIGHT_VERSION for a machine that has its browser already; else the browser is installed.
set -euo pipefail

[ $# -ge 2 ] || { echo "Usage: $0 <react version> <host package>@<version>..." >&2; exit 2; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REACT=$1
shift

WORK=$(mktemp -d)
SERVER=
# A process group of its own for each server: next starts others.
serve() { setsid "$@" & SERVER=$!; }
stop() {
    [ -n "$SERVER" ] || return 0
    kill -- "-$SERVER" 2>/dev/null || true
    wait "$SERVER" 2>/dev/null || true
    SERVER=
}
trap 'stop; rm -rf -- "$WORK"' EXIT
[ -d "$ROOT/node_modules" ] || (cd "$ROOT" && npm ci --no-audit --no-fund)
(cd "$ROOT/virtual-router" && npx vite build --outDir "$WORK/pack/dist" --emptyOutDir)
cp "$ROOT/virtual-router/package.json" "$WORK/pack/"
npm pack "$WORK/pack" --ignore-scripts --pack-destination "$WORK" >/dev/null
export NEXT_TELEMETRY_DISABLED=1

for host in "$@"; do
    port=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
    app="$WORK/$port"
    mkdir "$app"
    cp "$ROOT"/virtual-router/smoke/hosts/*.* "$app/"
    [[ $host != next@* ]] || cp -r "$ROOT"/virtual-router/smoke/hosts/next/. "$app/"
    cd "$app"
    echo '{"private":true}' > package.json
    npm install --no-audit --no-fund "$WORK"/standardbeagle-virtual-router-*.tgz "react@$REACT" "react-dom@$REACT" "$host" \
        esbuild@0.25 "playwright@${PLAYWRIGHT_VERSION:-1.65.2}"
    [ -n "${PLAYWRIGHT_VERSION:-}" ] || npx playwright install --with-deps chromium
    echo "== $host on React $(node -p "require('react/package.json').version")"
    case $host in
        next@*)
            for mode in dev start; do
                rm -rf .next
                [ $mode = dev ] || npx next build
                serve node node_modules/next/dist/bin/next $mode -H 127.0.0.1 -p "$port"
                node check.mjs "$port" /app-server /app-static /app-plain /pages-server /pages-static
                stop
            done ;;
        *)
            name=react-router
            [[ $host != @tanstack* ]] || name=tanstack
            serve node serve.mjs $name "$port"
            node check.mjs "$port" /w
            stop ;;
    esac
done
