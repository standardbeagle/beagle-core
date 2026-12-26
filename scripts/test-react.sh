#!/usr/bin/env bash
# virtual-router against one React version: type check, tests and models, build, then the packed package
# in a consumer of its own. Works in a temporary copy, so the checkout and its lockfile stay as they are.
# Usage: scripts/test-react.sh <react version or range, e.g. 18.2.0, 18, 19>
set -euo pipefail

[ $# -eq 1 ] || { echo "Usage: $0 <react version>" >&2; exit 2; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REACT=$(npm view "react@$1" version --json | node -e 'const v=JSON.parse(require("fs").readFileSync(0));const n=x=>x.split(".").map(Number);console.log([v].flat().sort((a,b)=>n(a)[0]-n(b)[0]||n(a)[1]-n(b)[1]||n(a)[2]-n(b)[2]).at(-1))')
# Sorted above: npm lists versions as published, and a fix to an old line comes out after the newest one.
MAJOR=${REACT%%.*}
echo "== virtual-router on React $REACT"

WORK=$(mktemp -d)
trap 'rm -rf -- "$WORK"' EXIT
mkdir "$WORK/src" "$WORK/consumer"
(cd "$ROOT" && git ls-files -z package.json package-lock.json virtual-router tools | xargs -0 -I{} cp --parents {} "$WORK/src/")

cd "$WORK/src"
node - "$REACT" "$MAJOR" <<'JS'
const fs = require('fs');
const [react, major] = process.argv.slice(2);
const edit = (file, change) => {
    const json = JSON.parse(fs.readFileSync(file));
    change(json);
    fs.writeFileSync(file, JSON.stringify(json, null, 2));
};
edit('package.json', (p) => {
    p.workspaces = ['virtual-router'];
    // Every copy in the tree: with two Reacts, hooks and elements of one fail in the other.
    p.overrides = { react, 'react-dom': react };
});
// The lockfile keeps the other dependencies where CI has them; it must not keep its React.
edit('package-lock.json', (lock) => {
    for (const key of Object.keys(lock.packages)) {
        if (/node_modules\/(react|react-dom|scheduler|@types\/react|@types\/react-dom)$/.test(key)) delete lock.packages[key];
    }
});
edit('virtual-router/package.json', (p) => {
    Object.assign(p.devDependencies, {
        react, 'react-dom': react, '@types/react': `^${major}`, '@types/react-dom': `^${major}`,
    });
});
JS
npm install --no-audit --no-fund

cd virtual-router
installed=$(node -p "require('react/package.json').version + ' ' + require('react-dom/package.json').version")
[ "$installed" = "$REACT $REACT" ] || { echo "installed react/react-dom $installed, wanted $REACT" >&2; exit 1; }
copies=$(find "$WORK/src" -path '*/node_modules/react/package.json' -o -path '*/node_modules/react-dom/package.json' |
    xargs -I{} node -p "require('{}').version" | sort -u)
[ "$copies" = "$REACT" ] || { echo "more than one React installed: $copies" >&2; exit 1; }
npx tsc
EXPECT_REACT="$REACT" npx vitest run
npx vite build
npm pack --ignore-scripts --pack-destination "$WORK" >/dev/null

cp smoke/app.mjs smoke/types.tsx "$WORK/consumer/"
cd "$WORK/consumer"
echo '{"private":true,"type":"module"}' > package.json
npm install --no-audit --no-fund "$WORK"/standardbeagle-virtual-router-*.tgz \
    "react@$REACT" "react-dom@$REACT" "@types/react@^$MAJOR" "@types/react-dom@^$MAJOR" \
    react-router-dom@6 jsdom@24 typescript@5
node app.mjs
npx tsc --noEmit --strict --jsx react-jsx --module esnext --moduleResolution bundler --target es2022 \
    --lib es2022,dom types.tsx
echo "== virtual-router on React $REACT: ok"
