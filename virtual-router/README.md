# @standardbeagle/virtual-router

Give a React component its own routes inside an app that already has a router. Use it for a settings panel, wizard, editor, or widget from another team or package.

Your component gets its own `Link`, `Routes`, route parameters, and navigation history. It does not need to know where the app mounts it.

- **Keep navigation inside the component.** `PathProvider` stores the path in memory. The browser address stays the same.
- **Put the component's path in the browser address.** A connector keeps the component and the app's router (the host router) in sync. You set the URL prefix with `basePath`. Browser Back and Forward, reloads, and shared links work.

Do not use this package as your app's primary router. Use React Router, TanStack Router, or your framework's router for top-level routing. This package loads no data and splits no code.

## Install

```bash
npm install @standardbeagle/virtual-router
```

Your app needs `react` and `react-dom`. Both are peer dependencies of this package. If you use a connector, install its host router too. You do not need the other routers.

## First example

Render `<PeoplePanel />` in your app. Click Ada to open her page, then click All people to return to the list. The browser address stays the same.

<!-- sample: PeoplePanel.tsx -->
```tsx
import { Link, PathProvider, Route, Routes, useParams } from '@standardbeagle/virtual-router';

const people = [
  { id: '1', name: 'Ada' },
  { id: '2', name: 'Grace' },
];

function PeopleList() {
  return (
    <ul>
      {people.map((person) => (
        <li key={person.id}>
          <Link to={`/people/${person.id}`}>{person.name}</Link>
        </li>
      ))}
    </ul>
  );
}

function PersonPage() {
  const { id } = useParams();
  const person = people.find((candidate) => candidate.id === id);
  return (
    <>
      <h2>{person ? person.name : 'Nobody here'}</h2>
      <Link to="/">All people</Link>
    </>
  );
}

export function PeoplePanel() {
  return (
    <PathProvider path="/">
      <Routes match="best">
        <Route path="/" element={<PeopleList />} />
        <Route path="/people/:id" element={<PersonPage />} />
      </Routes>
    </PathProvider>
  );
}
```

`path` sets the starting route. `match="best"` renders only the most specific matching route. The default, `match="all"`, renders every matching route, such as a layout route at `/*` alongside its page.

## With a host router

For React Router, Next.js, or TanStack Router, wrap your component in the matching connector. The connector provides the router, so leave `PathProvider` out of the component. For another router, use `PathProvider` directly.

Set `basePath` to the URL prefix where the host app mounts your component. The examples use `SettingsPages` at `/settings`. The component sees `/members` when you visit `/settings/members?page=2`. It reads `page=2` with `useUrlQuery()`. Clicking `<Link to="/members">` takes you to `/settings/members`.

Next.js uses the `'use client'` directive. Other setups ignore it.

<!-- sample: SettingsPages.tsx -->
```tsx
'use client';

import { Link, Route, Routes, useUrlQuery } from '@standardbeagle/virtual-router';

function Members() {
  const page = Number(useUrlQuery().get('page') ?? '1');
  return (
    <>
      <h2>Members, page {page}</h2>
      <Link to={`?page=${page + 1}`}>Next page</Link>
    </>
  );
}

export function SettingsPages() {
  return (
    <>
      <nav>
        <Link to="/">Profile</Link> <Link to="/members">Members</Link>
      </nav>
      <Routes match="best">
        <Route path="/" element={<h2>Profile</h2>} />
        <Route path="/members" element={<Members />} />
      </Routes>
    </>
  );
}
```

Your host router must define a splat or catch-all route that covers every path under `basePath`.

### React Router

Works with React Router 6 and 7.

<!-- sample: react-router.tsx -->
```tsx
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ReactRouterConnector } from '@standardbeagle/virtual-router/connectors/react-router';
import { SettingsPages } from './SettingsPages';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route
          path="/settings/*"
          element={
            <ReactRouterConnector basePath="/settings">
              <SettingsPages />
            </ReactRouterConnector>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
```

### Next.js

The connector supports Next.js 13 to 16. For the App Router, save this example as `app/settings/[[...path]]/page.tsx`. For the Pages Router, use `pages/settings/[[...path]].tsx` and adjust the import of `SettingsPages` to `../../SettingsPages` if it sits at the project root.

<!-- sample: app/settings/[[...path]]/page.tsx -->
```tsx
'use client';

import { NextRouterConnector } from '@standardbeagle/virtual-router/connectors/nextjs';
import { SettingsPages } from '../../../SettingsPages';

export default function SettingsPage() {
  return (
    <NextRouterConnector basePath="/settings">
      <SettingsPages />
    </NextRouterConnector>
  );
}
```

If the App Router renders your page at build time, wrap components that call `useUrlQuery()` or `useUrlHash()` in `<Suspense>`. This applies, for example, to pages that use `generateStaticParams`. Next.js has the same requirement for its own `useSearchParams()` hook. `next build` reports a missing boundary. If you use neither URL hook, you need no extra wrapper.

### TanStack Router

Works with TanStack Router 1.

<!-- sample: tanstack.tsx -->
```tsx
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { TanStackRouterConnector } from '@standardbeagle/virtual-router/connectors/tanstack';
import { SettingsPages } from './SettingsPages';

const rootRoute = createRootRoute();

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/$',
  component: () => (
    <TanStackRouterConnector basePath="/settings">
      <SettingsPages />
    </TanStackRouterConnector>
  ),
});

const router = createRouter({ routeTree: rootRoute.addChildren([settingsRoute]) });

export function App() {
  return <RouterProvider router={router} />;
}
```

### Another router

Pass the host's current path, including `basePath`, to `externalPath`. For example, pass `/settings/members?page=2`. Include the query and hash if you want the component to read them. When the component navigates, `onChange` receives the new path with `basePath` included.

<!-- sample: OwnHost.tsx -->
```tsx
import { useState } from 'react';
import { PathProvider } from '@standardbeagle/virtual-router';
import { SettingsPages } from './SettingsPages';

export function OwnHost() {
  const [address, setAddress] = useState('/settings/members?page=2');
  return (
    <>
      <p>{address}</p>
      <PathProvider basePath="/settings" externalPath={address} onChange={setAddress}>
        <SettingsPages />
      </PathProvider>
    </>
  );
}
```

## Query and hash

<!-- sample: ResultList.tsx -->
```tsx
import { useNavigate, usePath, useUrlHash, useUrlQuery } from '@standardbeagle/virtual-router';

export function ResultList() {
  const path = usePath();
  const query = useUrlQuery();
  const hash = useUrlHash();
  const navigate = useNavigate();

  return (
    <>
      <p>
        {path}, sorted by {query.get('sort') ?? 'name'}, at {hash || 'the top'}
      </p>
      <button onClick={() => navigate('?sort=date')}>Sort by date</button>
      <button onClick={() => navigate('#details')}>Details</button>
      <button onClick={() => navigate(path)}>Clear</button>
    </>
  );
}
```

- `usePath()` returns only the path, never the query string or hash.
- `useUrlQuery()` returns a `URLSearchParams` object. Read values from it without mutating it, and call `navigate` to change the address.
- `useUrlHash()` returns the hash string without `#`.

`useUrlQuery()` and `useUrlHash()` follow the browser address when you use a connector. Without a connector, they read the virtual router's own path.

They reflect changes from a host link, browser Back, or `navigate()` even when the path stays the same. `usePath()` still returns the same path.

You can change the query or hash without changing the path:

- `navigate('?a=1')` replaces the entire query on the current path and drops the hash.
- `navigate('#x')` keeps the current path and drops the query.
- Navigating to the path alone clears both the query and the hash.

With a connector, use `useUrlQuery()` and `useUrlHash()` to read the host's URL. The `useSearchParams()` hook from `@standardbeagle/virtual-router` reads the virtual router's own query and hash. It follows changes to the host's query only while a mounted component uses one of the two URL hooks.

## Server rendering

On the server, `PathProvider` renders the route for its `path` prop. Under a connector, both the server and the first browser render show the route for the host's address. Leave out the connector's `path` prop for this behavior. If you pass `path`, that prop controls the first render and the host's address takes over afterward.

Browser tests found no hydration mismatches with React Router 6 and 7, TanStack Router 1, or Next.js 13 to 16 in either the App Router or the Pages Router.

Browsers do not send the URL hash to the server. With a connector, `useUrlHash()` returns `""` on the server and during hydration. It then returns the browser's hash without `#`. A standalone `PathProvider` can read a hash from its `path` prop on the server.

Next.js pages rendered at build time get the query after hydration. In the Pages Router, an automatically static catch-all page also lacks the requested path at build time.

## API

### Components

| Component | Props |
| --- | --- |
| `PathProvider` | `path` sets the starting path. If you omit it, the router starts at `externalPath` without `basePath`, or at `"/"` if you supply neither. `basePath` defaults to `"/"` for an independent router. `externalPath` follows the host. `onChange(path)` reports navigation to the host. `join` shares a parent provider's router. |
| `Routes` | `match`: `"all"` (default) or `"best"` |
| `Route` | `path` (such as `"/about"`, `"/users/:id"`, `"/files/*"`), `element` or `children` |
| `Link` | `to`, plus the props of `<a>` except `href` and `onClick` |
| `Form` | `action`, `method` (default `"GET"`), `onSubmit(data, navigate)`. With an `action`, `GET` puts text fields in the query and `POST` puts them in the hash (`#formData=...`). Both navigate without submitting a request. Both omit files. If you pass `onSubmit`, the form calls it instead. |
| `SubmitButton` | Renders a submit button. |
| `FormLink` | `to`, `formData`, `method`. Renders a link that navigates the same way as `Form`. |
| `ErrorProvider` | Stores errors that you add with `useRouteErrors().addError`. |
| `RouterErrorBoundary` | Catches rendering errors and shows `fallback` or a default error message. Accepts an optional `onError` callback. |
| `ReactRouterConnector` (`@standardbeagle/virtual-router/connectors/react-router`) | `basePath` (required), `path` (optional) |
| `NextRouterConnector` (`@standardbeagle/virtual-router/connectors/nextjs`) | `basePath` (required), `path` (optional) |
| `TanStackRouterConnector` (`@standardbeagle/virtual-router/connectors/tanstack`) | `basePath` (required), `path` (optional) |

### Hooks

| Hook | Returns |
| --- | --- |
| `usePath()` | `string`, the current path without query or hash |
| `useUrlQuery()` | `URLSearchParams` of the address |
| `useUrlHash()` | `string`, the hash without `#` |
| `useNavigate()` | `(path) => void`; accepts absolute paths (`"/a"`), relative paths (`"a"`, `".."`), queries (`"?a=1"`), and hashes (`"#x"`) |
| `useNavigation()` | `{ navigate, back, forward, hasBack, hasForward, path, history, location }` |
| `useHistory()` | The router's stored paths, newest first. Going back or forward changes your position without removing entries. |
| `useParams()` | Parameters of the matched route, URL-decoded |
| `useRawParams()` | Parameters of the matched route as written in the path |
| `useSearchParams()` | `{ search, query, hash }` of the router's own path |
| `useNavigationBlocker(blocker)` | Calls `blocker(nextPath, currentPath)` before a change of path, query, or hash. Return a nonempty message to pause navigation or `null` to allow it. |
| `useBlockedNavigation()` | Held navigation `{ message, nextPath, proceed, cancel }`, or `null` |
| `useRouteError()` | The first error in `ErrorProvider`, or `null` |
| `useRouteErrors()` | `{ errors, addError, clearErrors, clearError }`, or `null` outside an `ErrorProvider` |
| `useFormData()` | Fields a `POST` `Form` wrote into the hash, or `null` |
| `useFormSubmission()` | Placeholder that always returns `{ isSubmitting: false, lastSubmission: null, error: null }` |

### Functions

- `matchPath(route, path)`
- `selectRoute(routes, path)`
- `routeSpecificity(route)`
- `combinePaths(current, next)`

See the [API documentation](https://dev.standardbeagle.com/beagle-core/) for details on each export.

## React versions

This package supports React 18.2 and later 18 releases, and React 19. The test suite runs every change on React 18.2.0, the newest React 18, and the newest React 19. The package ships as ES modules only and includes TypeScript declarations.

## Limits

- Without a connector, reloading resets the component to its starting path. The browser's Back button follows browser history, not the component's history.
- Blockers check navigation within the virtual router. A provider with `join` also checks its parent router's navigations. Blockers do not intercept changes from the host router or the browser's Back button.
- Under a connector, calling `back()` or `forward()` on the component sends a new entry to the host router instead of stepping through browser history.
- If the host router refuses or redirects a navigation without changing its path, the component stays on the path it navigated to.
- In Next.js, `useUrlHash()` returns `""` on the first render when you navigate to a URL with a hash and the page mounts fresh. It returns the hash right after, because Next.js has no hook for the hash. Do not start an action on an empty hash in a page's first effect.
- `Link` uses `to` as the anchor's `href` without adding `basePath`. For example, a link to `/members` under `/settings` opens `/members` if you use the browser's context menu to open a new tab. Ctrl+click navigates in the current tab.
- Use `onSubmit` for private data. Otherwise, a `Form` with an `action` puts text fields in the query (`GET`) or hash (`POST`). With a connector, those values appear in the browser address bar and history.

## Moving from 1.4

You can upgrade from 1.4 to 1.5 without changing your code. `usePath()` and `useParams()` still exclude the query and hash. With a connector, the router follows the host's query and hash only while a mounted component calls `useUrlQuery()` or `useUrlHash()`. During that time, `useNavigation()`, `useHistory()`, and `useSearchParams()` can include those values.

- **Initial route under a connector**: A connector without `path` now starts on the route matching the host address. Version 1.4 rendered `"/"` first and then switched. Pass `path="/"` for the previous behavior.
- **New APIs**: `useUrlQuery` and `useUrlHash` are new, and `path` on `PathProvider` is now optional.
- **TypeScript**: Connectors now include TypeScript declarations. In 1.4, empty declaration files caused import errors.
- **Next.js**: You can use `NextRouterConnector` in the Pages Router without `transpilePackages`.
- **React 18**: Server rendering no longer logs `useLayoutEffect` warnings.

See the [changelog](https://github.com/standardbeagle/beagle-core/blob/main/CHANGELOG.md) for the full list of changes.

## License

MIT
