# API Reference

## Hooks

### `usePath()`

Returns the current path string (without query or hash).

```tsx
const path = usePath(); // "/users/42"
```

### `useNavigate()`

Returns a function to navigate to a new path.

```tsx
const navigate = useNavigate();
navigate('/dashboard');
```

### `useNavigation()`

Returns a full navigation object with path, history, and navigation controls.

```tsx
const {
  navigate,  // (path: string) => void
  back,      // (count?: number) => void
  forward,   // (count?: number) => void
  hasBack,   // boolean
  hasForward,// boolean
  path,      // string
  history,   // readonly string[]
  location,  // number — steps back from current
} = useNavigation();
```

### `useHistory()`

Returns the navigation history stack.

```tsx
const history = useHistory(); // readonly string[]
```

### `useParams()`

Returns route parameters extracted from the current matched path. Must be inside a `<Route>`.

```tsx
// Route path: "/users/:id"
// Current path: "/users/42"
const { id } = useParams(); // "42"
```

### `useRawParams()`

The route's parameters as written in the path, without URL-decoding: for a parameter that carries its
own encoding, such as an id joined from escaped parts (`a%3A%3Ab::7`), where decoding first would turn
an escaped delimiter into a real one. `useParams()` decodes.

### `useSearchParams()`

Returns query string and hash from the current path.

```tsx
// Current path: "/search?q=hello#results"
const { search, hash, query } = useSearchParams();
search.get('q'); // "hello"
hash;            // "results" (without the #, as query is without the ?)
query;           // "q=hello"
```

### `useNavigationBlocker(blocker)`

Asks `blocker(nextPath, currentPath)` before every navigation (navigate, back, forward) while the
calling component is mounted. Return a sentence to hold the navigation (unsaved work), or `null` to let
it through. Pass a stable function that reads current state. In a provider that has joined its parent
(`join`), the blocker is also asked about the parent's navigations, in this provider's paths.

```tsx
const blocker = useCallback(
  (next: string, current: string) => (hasUnsavedEdits() ? 'Discard unsaved changes?' : null),
  [],
);
useNavigationBlocker(blocker);
```

### `useBlockedNavigation()`

The navigation a blocker is holding, or `null`. The router shows nothing itself: render your own
prompt and call `proceed()` to navigate or `cancel()` to stay.

```tsx
const held = useBlockedNavigation();
return held && (
  <ConfirmDialog message={held.message} onConfirm={held.proceed} onCancel={held.cancel} />
);
```

### `useRouteError()`

Returns the current route error, if any. Use inside an `ErrorProvider`.

### `useRouteErrors()`

Returns all route errors. Use inside an `ErrorProvider`.

### `useFormData()`

Returns form data state for the current route. Use inside a `Form`.

### `useFormSubmission()`

Returns form submission handler. Use inside a `Form`.

## Components

### `<PathProvider>`

Root provider that manages routing state.

```tsx
<PathProvider
  path="/"               // initial path (required)
  basePath="/widgets"     // prefix stripped from externalPath
  externalPath={pathname} // controlled mode: driven by parent router
  onChange={onNavigate}   // called when internal navigation happens
>
  {children}
</PathProvider>
```

| Prop | Type | Description |
|------|------|-------------|
| `path` | `string` | Initial path. Required. |
| `basePath` | `string` | Base path prefix for connector mode. Default `"/"`. |
| `externalPath` | `string` | When set, path is controlled by an external source. |
| `onChange` | `(path: string) => void` | Fires on internal navigation (not on external sync). |
| `join` | `boolean` | Inside another `PathProvider`, join its router (see below). Without a parent, it keeps its own. |

#### Joining a parent router

A component that routes internally and is embedded in an app that routes too can join the app's router
instead of keeping a second, invisible one:

```tsx
// the host app
<PathProvider path="/">
  <Routes>
    <Route path="/db/*">
      <Editor />          {/* renders <PathProvider path="/" join> around its own routes */}
    </Route>
  </Routes>
</PathProvider>
```

A joined provider keeps no history of its own. Its location is the parent's under its base (`basePath`,
or the prefix of the parent route it renders in: `/db` here), so the editor sees `/orders` where the
host is at `/db/orders`. Its navigate moves the parent (relative paths resolve against the editor's
location), its back and forward are the parent's, and its blockers are asked about the parent's
navigations too, so the host leaving the editor asks before unsaved edits are lost. A held navigation is
visible through `useBlockedNavigation()` on both sides. With no `PathProvider` above it, a `join`
provider is an ordinary one starting at `path`.

### `<Routes>`

Matches its `<Route>` children against the current path.

- `match="all"` (the default) renders every matching route, so a wildcard layout and its page layer.
- `match="best"` renders only the most specific match: a literal segment beats a `:param`, which beats
  `*`, and ties keep declaration order. Use it for sibling pages, where `/:table/edit` must not also be
  read as `/:table/:id` with `id="edit"`.

```tsx
<Routes match="best">
  <Route path="/:table/:id" element={<Row />} />
  <Route path="/:table/edit" element={<CreateForm />} />
  <Route path="/" element={<Start />} />
</Routes>
```

`selectRoute(routePaths, path)` and `routeSpecificity(route)` expose the same choice.

Use `<Route>` elements as children. Any other element is still read as a route, as in 1.2.0, and warns in
development: with `match="all"` its children render at its `path` prop, or on every path when it has none;
`match="best"` takes it only when it has a `path`. The element itself is not rendered.

### `<Route>`

Declares a route pattern. Only rendered when inside `<Routes>` and the path matches.

```tsx
<Route path="/users/:id">
  <UserProfile />
</Route>
<Route path="/users/:id" element={<UserProfile />} />  {/* the same */}
```

Supports:
- Static segments: `/about`
- Dynamic parameters: `/users/:id`
- Wildcards: `/files/*`, which match the rest of the path. The match's `path` is the prefix (`/files`)
  and its `remainder` the rest; a query and hash after it are kept.

### `<Link>`

Anchor element that navigates on click without a page reload.

```tsx
<Link to="/about" className="nav-link">About</Link>
```

| Prop | Type | Description |
|------|------|-------------|
| `to` | `string` | Target path. Required. |
| ...rest | `<a>` props | All standard anchor props except `href` and `onClick`. |

### `<Form>`, `<SubmitButton>`, `<FormLink>`

Form handling components for managing form state within routes.

### `<ErrorProvider>`, `<RouterErrorBoundary>`

Error boundary components for catching and displaying route-level errors.
