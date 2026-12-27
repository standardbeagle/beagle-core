#!/usr/bin/env bash
# The code samples of virtual-router's README, taken from it: compiled against the packed package and the
# real host routers, then run. Works in a temporary copy.
# Usage: scripts/test-readme.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK=$(mktemp -d)
SERVER=
trap '[ -z "$SERVER" ] || kill -- "-$SERVER" 2>/dev/null || true; rm -rf -- "$WORK"' EXIT
[ -d "$ROOT/node_modules" ] || (cd "$ROOT" && npm ci --no-audit --no-fund)
(cd "$ROOT/virtual-router" && npx vite build --outDir "$WORK/pack/dist" --emptyOutDir)
cp "$ROOT/virtual-router/package.json" "$ROOT/virtual-router/README.md" "$WORK/pack/"
npm pack "$WORK/pack" --ignore-scripts --pack-destination "$WORK" >/dev/null

mkdir "$WORK/app"
cd "$WORK/app"
echo '{"private":true}' > package.json
npm install --no-audit --no-fund "$WORK"/standardbeagle-virtual-router-*.tgz react@19 react-dom@19 @types/react@19 \
    @types/react-dom@19 @types/node@22 react-router-dom@7 @tanstack/react-router@1 next@16 typescript@5 esbuild@0.25 jsdom@24
# The README npm shows is the one in the package.
node "$ROOT/virtual-router/smoke/readme/extract.mjs" node_modules/@standardbeagle/virtual-router/README.md . \
    "$(node -p "require('$ROOT/virtual-router/package.json').name")"

echo '{"compilerOptions":{"strict":true,"jsx":"react-jsx","module":"esnext","moduleResolution":"bundler","target":"es2022","lib":["es2022","dom","dom.iterable"],"skipLibCheck":true,"noEmit":true},"include":["**/*.tsx"]}' > tsconfig.json
npx tsc


cp "$ROOT"/virtual-router/smoke/readme/{run.jsx,dom.mjs} .
# Bundled as for a browser: under Node's conditions TanStack Router is its server build.
npx esbuild run.jsx --bundle --platform=browser --format=esm '--external:node:*' --external:jsdom --jsx=automatic --outfile=run.mjs --log-level=warning
node run.mjs

# The Next.js sample in both routers: the server's HTML for an address.
export NEXT_TELEMETRY_DISABLED=1
echo 'export default function Layout({ children }: { children: React.ReactNode }) { return <html><body>{children}</body></html>; }' > app/layout.tsx
for router in app pages; do
    if [ $router = pages ]; then
        mkdir -p pages/settings
        sed "s#'../../../SettingsPages'#'../../SettingsPages'#" 'app/settings/[[...path]]/page.tsx' > 'pages/settings/[[...path]].tsx'
        echo 'export const getServerSideProps = async () => ({ props: {} });' >> 'pages/settings/[[...path]].tsx'
        rm -r app .next
    fi
    npx next build
    port=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
    setsid node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$port" & SERVER=$!
    curl -sf --retry 20 --retry-connrefused --retry-delay 1 "http://127.0.0.1:$port/settings/members?page=2" > "$WORK/page.html"
    sed 's/<!-- -->//g' "$WORK/page.html" | grep -q 'Members, page 2</h2>' || { echo "Next.js ($router): not the page of the address" >&2; exit 1; }
    kill -- "-$SERVER" 2>/dev/null || true
    wait "$SERVER" 2>/dev/null || true
    SERVER=
    echo "README sample of Next.js ok in the $router router"
done
