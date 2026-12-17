# Changelog

Both packages, `@standardbeagle/virtual-router` and `@standardbeagle/data-router`, share one version
(`scripts/version.sh`).

## 1.3.0 (2026-12-17)

### virtual-router

Fixes:
- **Forward reaches the newest entry.** After navigate, back, forward the router stayed where it was:
  FORWARD never returned to location 0, whose path it did not keep.
- **Navigate after back keeps the older history.** It kept the entries ahead of the current path and
  dropped the ones behind, so a later back skipped pages and repeated others.
- **useNavigate, and useNavigation's navigate, back and forward, are stable** for the provider's lifetime,
  and useNavigation and useSearchParams keep their identity while nothing they depend on changes. A new
  function every render re-ran every effect and memo that depended on it.
- **A query or hash alone** (`navigate('?page=2')`) replaces the current one; it used to become a path
  segment no route matched. An empty target keeps the current location.
- **An absolute nested route** that already starts with its parent's path (`/app/*` with `/app/dashboard`)
  is no longer joined twice into `/app/app/dashboard`.
- **Routes ignores children that are not Route elements**; a stray element used to render as a wildcard.
- **matchPath** splits the query and hash off the whole path first, so `/?x=1` and `/users/?x=1` match as
  their paths do; a prefixed `*` reports the prefix as `path` and the tail as `remainder`.

New:
- `<Routes match="best">` renders only the most specific matching route (a literal segment beats a
  `:param`, which beats `*`), so `/:table/edit` is never read as `/:table/:id` with `id="edit"`. The
  default, `match="all"`, still layers every match. `selectRoute` and `routeSpecificity` are exported.
- `<Route element={...}>`, alongside children.
- `useNavigationBlocker(blocker)` and `useBlockedNavigation()`: every navigation asks the blockers, and one
  they refuse is held until the app calls `proceed()` or `cancel()`.
- `<PathProvider join>`: inside another PathProvider, a provider becomes a view of the parent's router under
  its base, with one history, and blockers asked whichever side navigates.
- `useRawParams()`: a route's parameters as written, for ids that carry their own encoding.
- `matchPath` and `combinePaths` are exported.

These came from BifrostQL's edit-db, which had kept its own copy of this router since it was extracted
here in 2024. With them it uses this package.

Every virtual-router and data-router test runs in CI (`tests` workflow), with statewalk lifecycle models
of the router's history, route selection and joined providers.

### data-router

No changes.
