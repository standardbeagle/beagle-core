# Data Router v2 User Stories

## Story Format

Each story uses:

- User
- Problem
- Story
- Acceptance criteria
- Why string routing falls short

## 1. Multi-Panel IDE

User: Developer using an embedded code workspace.

Problem: The file tree, editor, outline, terminal, and problems panel all have independent state transitions.

Story: As a developer, I want each panel to dispatch registered actions against its own bindings so that changing the file tree selection does not destroy my editor, outline, terminal, or view settings.

Acceptance criteria:

- File tree scope binds its parent to `$.panels.left`.
- Editor scope binds its parent to `$.panels.editor`.
- Outline scope binds its parent to `$.panels.right`.
- `folder.select` updates only the left panel binding.
- `editor.openFile` updates only the editor binding unless registered as a transaction.
- Back in editor returns to the previous editor state only.

Why string routing falls short:

One route string has one current location. Encoding every panel and view variable into one path creates a custom mini-language and makes simple updates require whole-route reconstruction.

## 2. Deep Control Toggles Global Read-Only

User: Operator working inside a nested editor panel.

Problem: A deeply nested control needs to toggle global read-only mode.

Story: As an operator, I want a link deep in the component tree to dispatch `view.toggleReadOnly` against `$.globals.readOnly`.

Acceptance criteria:

- The action is registered with a toggle reducer.
- The link does not need to know or edit the root route string.
- The action flips `true` to `false` and `false` to `true`.
- Back can restore the previous value.
- No local panel state is rewritten.

Why string routing falls short:

A URL-like route must encode read-only mode as a path segment or global query parameter, so a deep toggle becomes a full string rewrite.

## 3. Global Counter Increment

User: Engineer using a review tool with many panels.

Problem: Multiple controls need to increment a global revision counter from different parts of the tree.

Story: As an engineer, I want any bound control to dispatch `counter.increment` with `{ by: 1 }` against `$.globals.revision`.

Acceptance criteria:

- The action is registered with an increment reducer.
- The increment amount is parameterized.
- Min/max rules can be declared by the reducer registration.
- Back restores the previous counter value when history is enabled.
- The action does not mutate panel-local bindings.

Why string routing falls short:

A path route can represent `revision=12`, but the user action is "increment from current value." Reconstructing a whole destination is unnecessary and fragile.

## 4. Folder Query Bound By Parent JPath

User: Developer browsing a large repository.

Problem: Each folder needs its own sort, filter, expansion, and view mode.

Story: As a developer, I want a reusable folder query control to bind to its parent JPath so the same control can update `src`, `docs`, or any other folder.

Acceptance criteria:

- A `DataScope` can provide parent `$.folders.src`.
- The query control can dispatch `folder.query.upsert` with target `query`.
- The effective target resolves to `$.folders.src.query`.
- Under parent `$.folders.docs`, the same control resolves to `$.folders.docs.query`.
- Updating one folder query does not mutate sibling folder queries.

Why string routing falls short:

URL query parameters are global to the whole route. To keep per-folder query state, the app has to invent namespaced keys or encode JSON into the URL.

## 5. Append Form

User: Planner adding items to a nested checklist.

Problem: The form should append to the list owned by the current parent binding.

Story: As a planner, I want a visible form under `$.projects.alpha.checklists.launch` to dispatch `items.append` so the new item is added to that checklist.

Acceptance criteria:

- The form action is registered with an append reducer.
- The form target can be relative, such as `items`.
- The effective target resolves from the parent JPath.
- Submission creates a history entry when configured.
- An async effect can persist the appended item after the reducer commits.

Why string routing falls short:

Appending an item is not a destination path. It is a mutation against a bound collection.

## 6. Hidden Data Form

User: Product engineer wiring non-visual transitions.

Problem: Some transitions are data-only but should still use the same action/reducer pipeline as visible forms.

Story: As an engineer, I want a hidden form to dispatch `selection.replace` when another part of the UI changes.

Acceptance criteria:

- Hidden forms can submit registered actions.
- Hidden forms can provide static values or values derived from bindings.
- The reducer path is the same as visible form submission.
- The action can be included in history or marked silent.
- Effects can observe the committed action.

Why string routing falls short:

The transition is not user navigation to a path. It is a declarative state transition that still needs routing semantics, history policy, and effects.

## 7. Upsert And Delete Forms

User: Admin editing a table of rules.

Problem: The UI needs create, update, and delete operations against a scoped collection.

Story: As an admin, I want forms to dispatch `rules.upsert` and `rules.delete` against the current rules collection.

Acceptance criteria:

- `rules.upsert` inserts a rule if the id is new.
- `rules.upsert` updates a rule if the id exists.
- `rules.delete` removes by id.
- Reducer registrations define identity and conflict behavior.
- Failed async persistence can report error state without making reducer output nondeterministic.

Why string routing falls short:

CRUD operations over collections do not map cleanly to one current path string, especially when the collection is one panel among many.

## 8. Root Workspace Switch

User: Operator switching between customer workspaces.

Problem: A root variable changes from one workspace to another, but the UI should preserve compatible scoped state.

Story: As an operator, I want `workspace.switch` to set `$.workspace.id` from `acme` to `globex` while preserving panel layout, detail state, and active modal when valid.

Acceptance criteria:

- Workspace switch is a registered action.
- Compatible scoped bindings are remapped.
- Incompatible scoped bindings follow an explicit fallback policy.
- The result is deterministic and inspectable.

Why string routing falls short:

The app must rewrite a route like `/workspace/acme/project/a/files/x?panel=details` into `/workspace/globex/...` while preserving only some subparts. This is fragile string surgery.

## 9. Master Detail With Independent Detail History

User: Analyst reviewing records.

Problem: Selecting records in a table should update the detail panel, but the detail panel also needs its own drill-down history.

Story: As an analyst, I want table selection and detail navigation to be linked when I select a record, but independent when I drill into detail subviews.

Acceptance criteria:

- Table scope stores query state under `$.table.query`.
- Detail scope stores selected record under `$.detail.selectedRecordId`.
- Selecting row `456` dispatches `detail.selectRecord`.
- Drilling detail to audit log dispatches `detail.setTab`.
- Back in detail restores the previous detail binding, not the previous table filter.

Why string routing falls short:

A single string makes table filter and detail drill-down part of the same history stack, even though users experience them as separate navigation surfaces.

## 10. Dashboard With Independent Widgets

User: Manager using a dense operations dashboard.

Problem: Widgets have local tabs, filters, expanded rows, drill-downs, and async refresh behavior.

Story: As a manager, I want each dashboard widget to bind to its own parent JPath and dispatch actions independently.

Acceptance criteria:

- Sales widget parent is `$.widgets.sales`.
- Inventory widget parent is `$.widgets.inventory`.
- Alerts widget parent is `$.widgets.alerts`.
- Widget controls dispatch relative actions such as `query.upsert` or `row.expand`.
- Refresh actions can trigger async effects per widget.

Why string routing falls short:

Putting widget state into one URL produces a long, unstable query string and makes each widget responsible for preserving every other widget's state.

## 11. Portable Package Component

User: Library author shipping a reusable inspector component.

Problem: The component needs routing semantics, but host apps may use React Router, Next.js, TanStack Router, Wouter, or no browser routing.

Story: As a library author, I want internal structured routing so my component can bind panels, selected nodes, and local filters to a store without owning the host URL.

Acceptance criteria:

- Multiple inspector instances can run on one page.
- Each instance has isolated bindings, actions, reducers, and history.
- The host can optionally observe serialized action records or state deltas.
- The component does not require a browser router dependency.

Why string routing falls short:

If the component owns browser URLs, it conflicts with the host router. If it only uses local React state, it loses navigation semantics, history, and shareable snapshots.

## 12. Browser URL Bridge

User: Product engineer embedding the router in a page that still needs share links.

Problem: Only part of the structured router state should be exposed in the browser URL, and incoming URL changes should update data state without bypassing the action/reducer model.

Story: As an engineer, I want the URL to be a two-way binding to selected data-router state so existing browser router functionality can close the loop without binding URL values directly to components.

Acceptance criteria:

- Serializer can include selected bindings such as `$.workspace.id`, `$.panels.editor.file`, and `$.panels.details.selectedId`.
- Serializer can exclude transient scopes such as hover cards and temporary modals.
- Deserializer can restore included values by dispatching registered actions or applying validated patches.
- Incoming URL changes update store state first.
- Components re-render from store bindings, not from the URL adapter directly.
- Missing private bindings get defaults.

Why string routing falls short:

A single route string cannot distinguish durable shareable state from local transient UI state without custom conventions. Directly binding component props to URL values also splits the state model.

## Priority Cut

The first implementation should prove these stories first:

1. Deep Control Toggles Global Read-Only.
2. Global Counter Increment.
3. Folder Query Bound By Parent JPath.
4. Append Form.
5. Hidden Data Form.
6. Multi-Panel IDE.
7. Browser URL Bridge.
