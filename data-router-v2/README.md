# Data Router v2

Data Router v2 is a requirements and design effort for structured, component-local routing where a single string path is too small to describe the UI.

The previous experimental implementation has been removed. This directory is now intentionally documentation-only until the problem, scope, and user stories are stable enough to justify new code.

## Documents

- [Spec](./docs/spec.md)
- [User Stories](./docs/user-stories.md)

## Core Thesis

Traditional routers work well when an application has one primary location. They break down when UI transitions are better described as registered actions over bound state: toggle this global boolean, increment this value, append to the collection under the current parent JPath, upsert a scoped query key, select this record, or update several independent panels atomically.

The intended model is closer to Redux-style action/reducer registration with an RxJS-compatible effect stream than to a richer URL path format. Links and forms bind to parameterized actions; reducers update the structured store; effects observe committed actions or state deltas.

The key API simplification is that route code does not choose between `navigate(...)` and `dispatch(...)`. Data Router has one primitive: dispatch a registered action. Navigation behavior comes from action metadata, scoped history, serialization, and optional URL bridging.

The URL bridge is a later-phase integration point. The URL should be a two-way binding to selected data state or action records, not directly to component state:

```text
URL <-> data-router store/actions <-> declarative component bindings
```

That is how existing browser router functionality can participate without becoming the component state model.

One practical principle is to push router code away from local event handlers. Routine transitions should be declarative:

```tsx
<D action="global.toggleReadOnly" />
<D action="counter.increment" by={1} />
<D action="folder.query.upsert" keyName="filter" value="tsx" />
<DataForm action="items.append" target="items" />
```

Data Router v2 should focus on these cases:

- Multiple independent panels that each need scoped actions and history.
- Complex UIs where updating one root variable should not rewrite unrelated UI state.
- Node-specific query-like state addressed through JPath-style bindings.
- Delta-based links such as toggle, increment, append, upsert, replace, delete, and transaction.
- Visible and hidden forms that dispatch the same registered action pipeline.
- URL synchronization that binds to selected data state instead of direct component state.
- Portable components that need internal navigation without owning the browser URL.

## Non-Goals For Now

- Data fetching framework.
- Entity cache.
- Persistence layer.
- DevTools platform.
- General application state manager.
- Contract-discovery system.

Those may become integrations later, but they are not part of the first implementation target.
