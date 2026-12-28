# Data Router v2 Spec

## Status

Draft. No implementation is assumed.

## Corrected Model

Data Router v2 is not a path router with richer path syntax.

It is closer to binding Redux-style state transitions, RxJS-style event/effect streams, and a reducer pattern library into a declarative routing surface for React component trees.

The API simplification is intentional: route code should not choose between `navigate(...)` and `dispatch(...)`. Data Router has one transition primitive:

```text
dispatch a registered action
```

Navigation is a property of the dispatched action, controlled by scope, history, serialization, and effect metadata.

The browser URL, when used, is a bridge to the data state. It is not the primary source of component state and should not bind directly to arbitrary component props in the first phase.

```text
URL <-> selected store bindings/action records <-> declarative component bindings
```

This closes the loop with existing router functionality while keeping the component tree bound to one coherent data model.

The core primitive is:

```text
registered action + binding context + reducer/effect execution
```

A link or form does not have to encode a destination path. It can encode a parameterized action:

```ts
{ type: "view.toggleReadOnly" }
{ type: "counter.increment", by: 1 }
{ type: "folder.query.upsert", key: "filter", value: "tsx" }
{ type: "items.append", value: { id: "a", title: "Draft" } }
```

The action is interpreted through a registered reducer/effect pipeline. The binding context supplies where the action applies, usually through an inherited parent JPath plus optional local or global targets.

## Problem

Single-string routing models one active location well:

```text
/settings/users?tab=permissions
```

It falls short when UI state is not one location:

```json
{
  "workspace": "acme",
  "globals": {
    "readOnly": false,
    "revision": 12
  },
  "panels": {
    "left": { "selectedFolder": "src", "query": { "filter": "tsx" } },
    "editor": { "file": "src/App.tsx", "tab": "preview" },
    "right": { "selectedSymbol": "App", "group": "exports" }
  }
}
```

Useful UI transitions are often actions, not locations:

```text
dispatch view.toggleReadOnly
dispatch counter.increment by 1
dispatch folder.query.upsert for current parent JPath
dispatch editor.openFile with file src/App.tsx
dispatch items.delete for selected row
```

Encoding those as one route string forces fragile conventions, whole-route reconstruction, and root path surgery when a deep control wants to change one bound value.

Splitting the API between route navigation and store dispatch creates another problem: some controls call `navigate`, some call `dispatch`, and some must coordinate both. Data Router should collapse that awkward boundary into one succinct declarative dispatch syntax.

## Design Goal

Provide a declarative syntax that binds component trees and component properties to structured store state, and treats most user-visible state transitions as navigation events.

Data Router v2 should make links and forms dispatch registered actions through deterministic reducers, with optional async effects, scoped history, and serializable operation records.

The strongest design constraint is that routine router code should not require local `onClick` handlers. A route transition should be declared as data:

```tsx
<D action="view.toggleReadOnly" />
<D action="counter.increment" by={1} />
<D action="folder.query.upsert" keyName="filter" value="tsx" />
<DataForm action="items.append" target="items" />
```

Imperative event handlers remain an escape hatch for ordinary application code, but they should not be necessary to express navigation-like state transitions.

## Core Concepts

### Store

The router owns or adapts a structured store.

The store is JSON-like by default:

```ts
type JsonStore = JsonObject;
```

The first implementation should avoid becoming a general application state manager. It should provide enough store semantics to route internal UI state and integrate with external stores later.

### Binding Context

A binding context is inherited through the component tree.

```ts
type BindingContext = {
  scope: ScopeId;
  parent?: JPath;
  aliases?: Record<string, JPath>;
};
```

Examples:

```text
scope: "leftPanel",  parent: "$.panels.left"
scope: "editor",     parent: "$.panels.editor"
scope: "folder:src", parent: "$.folders.src"
scope: "global",     parent: "$"
```

Child controls can derive their target from the parent:

```text
parent $.folders.src + local query.filter = $.folders.src.query.filter
```

They can also bind to explicit global targets:

```text
$.globals.readOnly
$.globals.revision
$.workspace.id
```

This is the key distinction from path routing: a deeply nested component can act on its local parent JPath, a sibling scope, or a global variable without editing a root URL string.

### JPath Subset

Bindings use a small JPath-like selector subset. The project must not claim full JSONPath support unless it actually implements it.

Required subset:

- Root: `$`
- Object property: `$.panel.left`
- Bracket property for escaped names: `$["panel.with.dot"]`
- Array index: `$.tabs[0]`
- Relative property under parent context: `query.filter`

Deferred features:

- Wildcards.
- Recursive descent.
- Filters.
- Slices.
- Script expressions.

### Action Registry

Links and forms dispatch registered actions.

```ts
type RouteAction<P extends JsonObject = JsonObject> = {
  type: string;
  target?: JPath | BindingAlias;
  params?: P;
  meta?: {
    scope?: ScopeId;
    history?: "push" | "replace" | "silent";
    async?: boolean;
  };
};
```

Actions must be:

- Serializable.
- Registered before use.
- Validated before reducer execution.
- Deterministic at the reducer layer.
- Reversible or snapshot-backed when they participate in history.

The router should not execute arbitrary Redux action objects by default. It should execute action types registered with known reducers, validators, and optional effects.

### Reducer Pattern Library

The first implementation should provide a small reducer pattern library rather than hard-coding all behavior into link components.

Useful reducer patterns:

```ts
type ReducerPattern =
  | "set"
  | "toggle"
  | "increment"
  | "merge"
  | "append"
  | "upsert"
  | "replace"
  | "delete"
  | "transaction";
```

Example registrations:

```ts
router.registerAction("view.toggleReadOnly", {
  target: "$.globals.readOnly",
  reducer: patterns.toggle()
});

router.registerAction("counter.increment", {
  target: "$.globals.revision",
  reducer: patterns.increment({ byParam: "by", min: 0 })
});

router.registerAction("folder.query.upsert", {
  target: "query",
  reducer: patterns.upsert({ keyParam: "key", valueParam: "value" })
});
```

`target: "query"` is resolved against the current parent JPath. If the parent is `$.folders.src`, the effective target is `$.folders.src.query`.

### Links

A data route link is a dispatch surface.

```tsx
<DataLink action="view.toggleReadOnly" />

<DataLink
  action="counter.increment"
  params={{ by: 1 }}
/>

<DataLink
  action="folder.query.upsert"
  params={{ key: "filter", value: "tsx" }}
/>
```

Links can still look and behave like navigation. The difference is that navigation means "apply this registered transition and record it in history," not necessarily "move to this path string."

The preferred mental model is "dispatch everywhere." A link that changes selected file, a button that toggles read-only, and a tab that changes editor mode all dispatch actions. The action registration decides whether the transition participates in history, serialization, scoped back/forward, async effects, or URL bridging.

Links may render as anchors, buttons, menu items, tabs, or custom components. Their behavior is still declared through `action`, `target`, `params`, and `meta`, not a component-local `onClick` callback.

Illustrative forms:

```tsx
<DataButton action="view.toggleReadOnly" />

<DataMenuItem
  action="editor.openFile"
  params={{ file: "src/App.tsx" }}
/>

<DataTab
  action="editor.setTab"
  params={{ tab: "preview" }}
/>
```

The exact component names are not final. The requirement is that common interactive elements can dispatch registered route actions declaratively.

The final public API should bias toward a succinct syntax for common cases. For example:

```tsx
<D action="view.toggleReadOnly" />
<D action="counter.increment" by={1} />
<D action="editor.openFile" file="src/App.tsx" />
<D action="folder.query.upsert" keyName="filter" value="tsx" />
```

Long-form `params` should remain available for explicitness and dynamic payloads:

```tsx
<DataLink
  action="editor.openFile"
  params={{ file: selectedFile }}
/>
```

### Forms

Forms are also dispatch surfaces. They can be visible UI forms or data-only hidden forms.

```tsx
<DataForm action="items.append" target="items">
  <input name="title" />
  <button type="submit">Add</button>
</DataForm>

<DataForm
  hidden
  action="selection.replace"
  target="$.panels.editor"
  values={{ file: "src/App.tsx", tab: "preview" }}
/>
```

Required form operations:

- `append`: add an item to a list.
- `upsert`: insert or update by key.
- `replace`: replace the target value.
- `delete`: remove by key, id, index, or predicate declared by the action registration.

Forms must be able to:

- Bind fields to parent-context-relative targets.
- Bind fields to explicit global targets.
- Submit parameterized actions.
- Record a navigation/history event when configured.
- Trigger async effects after the reducer commits.

Form submit behavior should be configured by action registration and form props. Application code should not need an `onSubmit` handler for routine append, upsert, replace, or delete transitions.

### Effects And Event Streams

Reducers must be deterministic and synchronous. Async work belongs in effects.

The effect layer can be modeled as an observable action/state-delta stream:

```ts
router.registerEffect("items.append", ({ action, before, after }) => {
  return saveItem(action.params);
});
```

The exact implementation does not need to depend on RxJS in v1, but the architecture should be compatible with RxJS-style operators:

- Observe action dispatches.
- Observe committed state deltas.
- Debounce or batch selected actions.
- Cancel stale async work.
- Dispatch follow-up actions.
- Report pending, success, and failure state.

Async effects must not make reducer output nondeterministic.

### URL Bridge

The URL bridge is a two-way synchronization layer between browser URL state and selected data-router state.

The first phase should support:

- Encode selected store bindings into URL path/search/hash.
- Decode URL path/search/hash into registered actions or state patches.
- Apply decoded URL changes through the same dispatch/reducer pipeline.
- Avoid binding URL values directly to component-local state.
- Let existing routers own the browser URL while Data Router owns structured UI state.

Example:

```text
/workspace/acme?file=src/App.tsx&tab=preview
```

can decode into:

```ts
[
  { type: "workspace.switch", params: { id: "acme" } },
  { type: "editor.openFile", params: { file: "src/App.tsx" } },
  { type: "editor.setTab", params: { tab: "preview" } }
]
```

Those actions update the store. Components then re-render from store bindings, not from the URL adapter directly.

Outbound synchronization works the other direction:

```text
registered action -> reducer commit -> selected state projection -> URL update
```

This lets Data Router interoperate with existing browser routers without making every component depend on URL shape.

### Declarative Component Binding

Components should be able to declare how props bind to store values.

```tsx
<DataScope scope="folder:src" parent="$.folders.src">
  <FolderPanel
    selected="$:selected"
    filter="$:query.filter"
    readOnly="$.globals.readOnly"
  />
</DataScope>
```

This syntax is illustrative, not final. The requirement is that the component tree can declare:

- Parent JPath.
- Local property bindings.
- Global property bindings.
- Action bindings for events.
- Optional derived values.

For example, a component should be able to expose event-like props as action bindings:

```tsx
<BoundFolderRow
  selected="$:selected"
  readOnly="$.globals.readOnly"
  onSelectAction="folder.select"
  onRenameAction="folder.rename"
/>
```

This keeps component integration declarative without forcing router code to write glue handlers such as `onClick={() => dispatch(...)}` at every usage site.

### Scope

A scope is an independently navigable region: `leftPanel`, `editor`, `details`, `modal`, `folder:src`, `widget:sales`, or `global`.

Scopes provide:

- Binding context.
- History partitioning.
- Serialization boundaries.
- Optional defaults.

Applying a folder query action in `leftPanel` must not rewrite `editor`, `rightPanel`, or `modal` unless the registered action is explicitly transactional.

### History

History is operation-based and scope-aware.

Each history entry should store one of:

- Action plus computed inverse.
- Before/after delta.
- Scope-local snapshot.

Back in `editor` must not move `leftPanel`. Back in `global` can undo a read-only toggle or revision increment without touching selected records.

### Transactions

A transaction is an ordered set of registered actions applied atomically.

```ts
router.dispatch({
  type: "transaction",
  params: {
    actions: [
      { type: "folder.select", target: "$.panels.left", params: { folder: "src" } },
      { type: "editor.openFile", target: "$.panels.editor", params: { file: "src/App.tsx" } },
      { type: "outline.selectSymbol", target: "$.panels.right", params: { symbol: "App" } }
    ]
  }
});
```

Transactions are required when one user action intentionally updates several scopes.

## Required Capabilities

### 1. Parameterized Action Links

Acceptance criteria:

- A link can dispatch a registered action.
- Link-style navigation and store updates use the same dispatch primitive.
- Action params are validated.
- The action resolves target bindings from parent JPath, explicit target, or global alias.
- The transition can be serialized and restored.
- History policy is controlled by action metadata.
- Common link, button, tab, and menu transitions do not require local `onClick` handlers.

### 2. Parent JPath Binding

Acceptance criteria:

- A parent scope can provide `$.folders.src`.
- A child control can bind to `query.filter` and resolve `$.folders.src.query.filter`.
- The same child control can be reused under `$.folders.docs`.
- Local bindings do not require reconstructing any root path.

### 3. Global Bindings From Deep Controls

Acceptance criteria:

- A deep control can dispatch `view.toggleReadOnly` against `$.globals.readOnly`.
- A deep control can increment `$.globals.revision`.
- Global changes do not rewrite local panel state.
- History can be scoped globally or grouped with the initiating scope.

### 4. Independent Panel Operations

Acceptance criteria:

- Left panel selection can change independently.
- Editor tab can change independently.
- Details panel state can change independently.
- Back/forward can be scoped to one panel.
- A transaction can intentionally update several panels.

### 5. Forms As Navigation

Acceptance criteria:

- A visible form can append, upsert, replace, and delete.
- A hidden data-only form can dispatch the same registered actions.
- Form submission can create a history entry.
- Form submission can trigger async effects after commit.
- Failed effects have defined retry, rollback, or error-state behavior.
- Routine form transitions do not require local `onSubmit` handlers.

### 6. Root Context Changes Without State Loss

Acceptance criteria:

- A root context variable can be set through a registered action.
- Dependent state can declare a remap or fallback policy.
- Incompatible state is handled explicitly.
- The result is deterministic and testable.

### 7. Per-Node Query State

Acceptance criteria:

- `$.folders.src.query.filter` can differ from `$.folders.docs.query.filter`.
- Navigating away and back restores node-local query state.
- Updating one query key does not rewrite sibling query bags.
- A component can ask for effective query using defined inheritance rules.

### 8. Async Effects

Acceptance criteria:

- Reducers commit synchronously.
- Effects observe committed actions or state deltas.
- Effects can dispatch follow-up registered actions.
- Effects can be cancelled or deduplicated by key.
- Effect status is inspectable by scope/action.

### 9. URL Two-Way Binding

Acceptance criteria:

- URL synchronization binds to selected data state, not directly to component props.
- Incoming URL changes decode into registered actions or validated state patches.
- Outgoing state changes can project selected bindings into URL path/search/hash.
- Existing browser routers can own navigation mechanics.
- Components continue reading from store bindings.

## Non-Goals For First Implementation

- Full Redux replacement.
- Full RxJS dependency requirement.
- Full JSONPath implementation.
- Data fetching framework.
- Entity cache.
- Persistence layer.
- DevTools platform.
- Server routing.

## Open Design Questions

- Should the core store be internal only, or should external Redux-like stores be first-class adapters?
- How much of the reducer pattern library should ship in core versus optional packages?
- What is the exact JSX binding syntax that feels declarative without hiding too much?
- Should hidden forms use DOM form semantics, synthetic router dispatch, or both?
- Should async rollback be automatic, explicit, or action-specific?
- How should action records be serialized for browser URL bridges?
- Should URL decoding prefer action replay, direct validated patches, or a mix by binding?
