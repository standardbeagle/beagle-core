# Framework Connectors

Virtual Router can be embedded inside apps that already use a parent routing framework. Connectors sync the parent router's current path with the virtual router's internal state.

## How It Works

```
Parent Router (owns browser URL)
  └── Connector (bidirectional sync)
        └── PathProvider (controlled mode)
              └── Your components (Routes, Link, usePath, etc.)
```

When the parent URL changes, the connector updates the virtual router's path. When internal navigation happens (via `useNavigate` or `<Link>`), the connector pushes the change back to the parent router.

## React Router 6 and 7

Your React Router route must cover everything under the base path, such as `/widgets/*`.

```bash
npm install react-router-dom
```

```tsx
import { Routes, Route } from '@standardbeagle/virtual-router';
import { ReactRouterConnector } from '@standardbeagle/virtual-router/connectors/react-router';

// Inside your React Router route tree:
function WidgetPage() {
  return (
    <ReactRouterConnector basePath="/widgets">
      <Routes>
        <Route path="/">
          <WidgetList />
        </Route>
        <Route path="/:id">
          <WidgetDetail />
        </Route>
      </Routes>
    </ReactRouterConnector>
  );
}
```

Navigating to `/widgets/42` in the browser sets the virtual router path to `/:id` with `id = "42"`. Internal `<Link to="/123">` navigates the browser to `/widgets/123`.

## Next.js

Works with Next.js 13 to 16, in both the App Router and the Pages Router. Your catch-all route must cover everything under the base path, such as `app/widgets/[[...path]]/page.tsx` in the App Router or `pages/widgets/[[...path]].tsx` in the Pages Router. In the App Router, the file needs `'use client'` at the top.

```tsx
'use client';

import { Routes, Route } from '@standardbeagle/virtual-router';
import { NextRouterConnector } from '@standardbeagle/virtual-router/connectors/nextjs';

// In a Next.js page or layout:
export default function WidgetsPage() {
  return (
    <NextRouterConnector basePath="/widgets">
      <Routes>
        <Route path="/">
          <WidgetList />
        </Route>
        <Route path="/:id">
          <WidgetDetail />
        </Route>
      </Routes>
    </NextRouterConnector>
  );
}
```

In the App Router, this connector uses `usePathname()` and `useRouter().push()` from `next/navigation`, and `useSearchParams()` only in components that call `useUrlQuery()` or `useUrlHash()`.

## TanStack Router

Your TanStack Router route must cover everything under the base path, such as `/widgets/$`.

```tsx
import { Routes, Route } from '@standardbeagle/virtual-router';
import { TanStackRouterConnector } from '@standardbeagle/virtual-router/connectors/tanstack';

function WidgetRoute() {
  return (
    <TanStackRouterConnector basePath="/widgets">
      <Routes>
        <Route path="/">
          <WidgetList />
        </Route>
        <Route path="/:id">
          <WidgetDetail />
        </Route>
      </Routes>
    </TanStackRouterConnector>
  );
}
```

Uses `useLocation()` and `useNavigate()` from `@tanstack/react-router`.

## Query and Hash

`useUrlQuery()` and `useUrlHash()` read the query string and hash from the host address. They update even when only the query or hash changes. `usePath()` returns only the path and never includes the query string or hash.

The connector follows changes to the host's query and hash only while a mounted component uses `useUrlQuery()` or `useUrlHash()`. When the last such component unmounts, `useSearchParams()`, `useNavigation()`, and `useHistory()` can still return values the router already stored.

In the Next.js App Router, a page rendered at build time (such as one using `generateStaticParams`) needs a React `<Suspense>` boundary around components that call `useUrlQuery()` or `useUrlHash()`, just like Next.js's `useSearchParams()`. If you omit it, `next build` reports the missing boundary. Pages that do not call those hooks need no extra wrapper.

## First Render

Without `path`, a connector starts on the host's route if the host knows it. If you pass `path`, it sets the first route. The connector then follows the host. Next.js pages rendered at build time get the query after hydration. In the Pages Router, an automatically static catch-all page also starts at `"/"` unless you pass `path`.

## ConnectorProps

All connectors accept the same props:

| Prop | Type | Description |
|------|------|-------------|
| `basePath` | `string` | The parent route prefix to strip/prepend. Required. |
| `children` | `ReactNode` | Your virtual router component tree. |
| `path` | `string` | Optional starting path. Defaults to the host's path. |

## Manual Controlled Mode

You can use `PathProvider` directly with another router. Pass the host's path, including `basePath`, to `externalPath`. You can include the query and hash. `onChange` receives the new path with `basePath` included. Omit `path` unless you want to override the starting route:

```tsx
import { useState } from 'react';
import { PathProvider } from '@standardbeagle/virtual-router';

function CustomConnector() {
  const [externalPath, setExternalPath] = useState('/widgets');

  return (
    <PathProvider
      basePath="/widgets"
      externalPath={externalPath}
      onChange={(newPath) => {
        // Push to your router
        setExternalPath(newPath);
      }}
    >
      {/* ... */}
    </PathProvider>
  );
}
```
