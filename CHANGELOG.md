# Changelog

Both packages, `@standardbeagle/virtual-router` and `@standardbeagle/data-router`, share one version
(`scripts/version.sh`).

## virtual-router 1.5.0

- **Read the host's query and hash with `useUrlQuery()` and `useUrlHash()`.** Both hooks update when only the
  query or hash changes. `usePath()` still returns the path alone. Connectors follow only the host's path when
  an app uses neither hook.
- **Connectors start on the host's route.** A connector without `path` now renders the route for the host's
  address on the server and on the first browser render if the host knows the path. Pass `path="/"` to keep
  the 1.4 behavior. `path` on `PathProvider` is now optional.
- **Connectors ship TypeScript declarations.** The connector declaration files were empty in 1.4, so importing
  a connector was an error in TypeScript.
- **`NextRouterConnector` works in the Pages Router without `transpilePackages`.** It also no longer fails
  while Next.js does not know the path of a page yet.
- **No `useLayoutEffect` warning on React 18 server renders.** Server rendering in development no longer logs
  "useLayoutEffect does nothing on the server" for each `PathProvider` (introduced in 1.4.0; the HTML was
  correct).
- **New package README.** Replaced the README with examples for standalone use, connectors, query and hash
  hooks, and server rendering.
- **MIT license.** The package now names its license and includes the text. The repository has the same one.
- **A host that redirects back at once is no longer sent forward again.** On React 18, when the host went to an
  address and left it before the router had rendered it (a redirect or a guard), a connector sent the host to
  the abandoned address again. That added a history entry, or left the user there if the guard redirects once.

Behavior change:
- **`externalPath` without `onChange`:** if the host's address arrives late and equals the start path, the app
  keeps its own page. 1.4.0 followed the host.

Known issues, also in 1.4.0:
- **A refused navigation can leave the host and the app on different addresses.** This happens when the app
  navigates and the host refuses before the new page has rendered, for example with a React Router loader
  redirect or `useBlocker`. They stay apart until the host goes to another address.
- **A navigation made as the host arrives can be dropped.** This happens when the app navigates in the same
  commit in which the host arrives at an address with a query or an encoded character.

## 1.4.0 (2026-12-17)

### data-router

Every fix below came from statewalk lifecycle models of the hooks (`data-router/models`), each pinned
by a test that failed first.

Fixes:
- **The latest fetch wins.** An older fetch answering after a refetch no longer replaces the newer
  answer: an answer lands only while its request is the current one.
- **`cancel()` cancels.** It aborts the fetch, ends loading, and the late answer is ignored. It used to
  pass a request id to a queue keyed by command id, so nothing stopped.
- **Optimistic changes are layers.** Of two overlapping optimistic mutations, one settling no longer
  erases the other's pending change; each is kept as an update over the last confirmed value.
- **useOptimisticUpdates** gives each update its own id, so `rollbackAll` and `optimisticUpdateIds`
  work, and a list rollback keeps later additions.
- **Nothing runs after unmount.** A retry waiting in useAsyncData, useAsyncBatch or useAsyncMutation
  stops; useAutoInvalidation's debounce debounces, and its timer is cleared.
- **`cacheTime: 0`** drops the data at unmount, not as soon as it arrives.
- **Mutations** keep their own retry counts, and a failing fire-and-forget `mutate()` no longer leaves an
  unhandled rejection.
- **Navigation** gets virtual-router 1.3's history fixes (forward reaches the newest entry; navigate after
  back keeps the older history) and stable navigate functions.

Additions (all optional): the fetcher receives an `AbortSignal`; `apply` takes an updater; `ASYNC_START`
takes an optional updater; `DataContext` gains `optimisticBase` and `head`.

### virtual-router

Published to npm on 2026-12-26. The release before it on npm is 1.2.0: 1.3.0 was tagged but never
published, so this version holds everything under 1.3.0 below as well.

#### React 19

- The peer range is `^18.2.0 || ^19.0.0`.
- The build no longer bundles React 18's JSX runtime. 1.2.0 did, and fails to load on React 19.
  `react/jsx-runtime` is now imported from your React.
- CI runs the tests, the type check and the packed package on React 18.2.0, the newest 18 and the
  newest 19.

#### What a React 18 app can notice, compared with 1.2.0

History:
- Forward after back reaches the newest page. It stayed where it was.
- Navigating after back keeps the pages behind the current one and drops those ahead. It did the
  reverse, so `useHistory()` and `location` read differently.

Paths:
- A trailing slash is removed before a query or hash too: `/users/?x=1` becomes `/users?x=1`.
- `navigate('?page=2')` or `navigate('#top')` replaces the current query or hash. It added a segment
  in some cases. An empty target keeps the current location.
- `basePath` is matched by whole segments: with `basePath="/w"`, `/wx/a` is no longer read as `x/a`.
  `onChange` then reports `/w/wx/a`, and `/w?k=1` where it reported `/w/?k=1`.
- The React Router, Next.js and TanStack connectors follow: the host URL keeps the query and no
  longer gains a trailing slash.
- `onChange` is no longer called for a path the host handed in through `externalPath`, on mount or after
  an outside navigation. With the React Router connector each such call added a second history entry,
  so the browser's Back stayed on the same page, and removed the query from the URL.

Matching:
- A query or hash no longer stops a match: the route `/` matches `/?x=1`, `/users` matches
  `/users/?x=1`, and `/users/:id` matches `/users/1#h`. A route that did not render for such a
  URL now does.
- An absolute nested route that starts with its parent's path (`/app/*` with `/app/dash`) matches
  `/app/dash`. It matched `/app/app/dash` instead.
- For a route such as `/users/*`, `matchPath` reports the prefix as `path` and the tail as
  `remainder`.

`<Routes>`:
- A child that is not a `<Route>` still renders as it did in 1.2.0. In development the first one now
  logs a warning; a later major version may ignore it.

Hooks:
- `useNavigate`, and the functions of `useNavigation`, are stable for the provider's lifetime.
  `useNavigation()` and `useSearchParams()` return the same object until something in it changes, so
  effects that depend on them run less often.
- The built package keeps `console.warn` calls; it still drops `console.log` and `console.error`.

#### New

- `<Routes match="best">` and `<Route element>`.
- `useNavigationBlocker`, `useBlockedNavigation`, `useRawParams`, and a type parameter on `useParams`.
- `<PathProvider join>`.
- `matchPath`, `combinePaths`, `selectRoute` and `routeSpecificity` are exported.
- The types gain `NavContext.head` and `PathData.rawData`.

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
