# Agent Note: Subagent chats nest in the Workspace sidebar

Status: implemented

English | [中文](2026-08-23-subagent-sidebar-nesting.zh.md)

## Problem

The [subagent catalog decision](../../implemented/feature/2026-07-27-web-subagent-conversations.md) hid every `origin: 'subagent'` row from the grouped and flat sidebars outright, so a chat spawned by a subagent was reachable only through the parent's header catalog. Users could not browse or search their own subagent conversations from the sidebar, and a session whose spawning lineage became unreachable — an archived or missing parent — had no sidebar path back to it at all.

## Decision

`resolveSubagentAttachment()` in `packages/client/ui-workspace/src/client/tree.ts` walks each subagent-origin session's `parentId` to the nearest renderable ancestor and nests it there as a `SessionNode` child, recursively, so depth can exceed one when the ancestor is itself a subagent row. A session with no renderable ancestor — missing, archived, or hidden-because-blank — is promoted to a top-level Ungrouped row instead of being dropped; a `resolving` guard promotes rather than loops when a walk rediscovers a session already in progress. `deriveGroups` and `deriveSearchResults` (`deriveFlat` already included every session) stopped excluding subagent rows entirely; flat mode and search still render every session, subagent-origin included, as a top-level row — nesting is a grouped-mode-only presentation. `GroupNode.sessions` stays top-level-only because drag-and-drop ordering and the collapse-limit truncation both index into it by position; nested children live only in `SessionNode.children`.

A row owning a subagent branch renders a collapsed-by-default twisty (`WorkspaceBrowser.tsx`'s `SessionRowTree`) showing the total nested descendant count. Expanding it calls the new `observeSubagents(parentSessionId, open)` injected callback to live-subscribe to that branch's catalog membership; collapsing releases the subscription. The branch containing the current selection auto-expands on mount, without overriding a branch the operator already collapsed explicitly (tracked by presence in the persisted `sessionExpansion` map, not just its value). The view store's `WorkspaceViewState` gained `sessionExpansion: Record<string, boolean>` plus `setSessionExpanded`/`pruneSessionExpansion` actions, and the persist key moved `dsh.workspace.view.v5` → `v6` since the shape changed.

A subagent-origin row — nested or promoted — never drags and renders no Fork/Archive/Rename menu, in either grouped or flat mode. `SessionNode` gained optional `depth`, `children`, `subagent`, `parentId`, and `subagentDescendantCount`; `SearchResultNode` gained `subagent`/`parentId`. Opening a row routes through the new `openRowTarget()` helper: an ordinary row calls `open(id)` directly, while a subagent row calls the new `openSubagentChild(parentSessionId, childSessionId)` injected callback instead. `openSubagentChild` resolves the child's catalog address first (refreshing the parent's catalog when the address is not yet discovered) and falls back to an ordinary `open()` only on throw — a plain `open(childId)` succeeds but is wrong, since it resolves no subagent address, so `configureSubagent` never fires and a one-shot child gets an editable composer instead of the read-only one the catalog address drives.

The blue running-descendant activity indicator, its hover/assistive count, and the pending-interaction/running/completed precedence rules are unchanged from the superseded note; they now apply per-row across the nested tree instead of being pre-aggregated onto the nearest visible ordinary ancestor.

### Fork asymmetry

A fork made by the `subagent_fork` model **tool** carries `origin: 'subagent'` and a `parentId`, so it nests like any other subagent-origin session. A fork made from the **GUI Fork button** carries a `parentSession` for lineage but no `origin`, so `topLevelVisible()` treats it as an ordinary session and it stays a top-level sibling regardless of which row it was forked from. This asymmetry is intentional, not a gap: only `subagent_fork` produces the descriptor-backed catalog membership that nesting and the read-only composer depend on.

## Supersedes

This decision reverses one sentence of the [subagent catalog decision](../../implemented/feature/2026-07-27-web-subagent-conversations.md)'s "Client object layer and presentation" section: *"Session list summaries and incremental Host frames project it so grouped and flat sidebars omit duplicate child rows while preserving ordinary forks."* That note's remaining scope — the continuable/one-shot contract, the Host adapter and wire contract, generic-route denial, and the header catalog itself — is unchanged and still current; this is a partial supersession, so both notes stay active and cross-linked rather than one consolidating into the other.

## Alternatives considered

**Keep the header catalog as the only sidebar path and add a "jump to subagent" search shortcut instead of nesting.** Rejected: it does not fix the underlying gap (no ordinary sidebar entry for the chat) and adds a second parallel navigation surface to maintain.

**Nest subagent rows in flat mode and search too.** Rejected: flat mode is explicitly the un-grouped, un-nested view, and search results are a flat ranked list; nesting either would contradict their own contract rather than extend grouped mode's.

**Drop an orphaned subagent chat (missing/archived parent) rather than promoting it.** Rejected: the product invariant is that no chat becomes unreachable through this change; promotion to Ungrouped preserves that at the cost of a session whose product `origin` no longer matches its rendered position.

**Recursively fetch and cache every branch's catalog eagerly.** Rejected for cost: `observeSubagents` subscribes only the expanded branch, matching the header catalog's existing lazy-disclosure design instead of adding an eager tree-wide read.

## Testing

`tree.client.spec.ts` pins nesting under the spawning row, promotion for an orphaned/archived-parent/cyclic chain, blank-child hiding, fork-lineage non-interference, and flat mode's no-nesting invariant. `rows.client.spec.tsx` pins drag/menu suppression on subagent rows (and that suppression does not leak to ordinary rows), twisty rendering and toggle-without-open, and `observeSubagents`/`openSubagentChild` wiring. `workspace-browser.client.spec.tsx` and `apply.client.spec.ts` cover the injected-callback contract end to end.

## Consequences

- The sidebar now needs a per-row nesting pass (`resolveSubagentAttachment`) on every derivation; cost is bounded by session count and reuses the existing `SessionListState.byId` map, with no additional network read beyond the pre-existing `observeSubagents` branch subscription.
- `dsh.workspace.view.v5` persisted state is dropped, not migrated, on first load after this change: the view store already treats a version bump as an intentional reset (pre-release stance, no on-disk compatibility promise), so operators lose only their expand/collapse and order preferences, not session data.
- A GUI-forked child of a subagent chat still cannot be told apart from any other ordinary fork by sidebar position alone, matching the pre-existing catalog's own origin/lineage distinction; this is accepted as consistent with the rest of the product, not a new gap.
