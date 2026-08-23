# Agent Note: Subagent branch rows swap the status dot for the disclosure twist on hover

Status: implemented

English | [中文](2026-08-23-session-row-twist-status-hover-swap.zh.md)

## Problem

[Subagent chats nest in the Workspace sidebar](../feature/2026-08-23-subagent-sidebar-nesting.md) gave a row that owns a subagent branch a collapsed-by-default disclosure "twisty". The twisty took over the row's leading 16px status slot, so a branch-owning session could never show its status dot — running, descendant activity, or the finished-but-unviewed reminder were all invisible on the row itself. The row title alignment had to be preserved (every row's title sits at the same x), so the fix could not simply add a second column.

## Decision

The branch-owning session row now reserves the leading status slot exactly as before, renders the status dot by default, and swaps in the disclosure twist on row hover — the same CSS-only on:hover swap the project row's folder → chevron pair in `Rows.module.css` already uses (`.projectRow:hover .chevron`). A row with no live status (no pending interaction, running/descendant activity, or completion reminder) shows the twist outright, since there is no dot to swap out. The swap is pure CSS (`display` control in the same module), so the title never moves.

The swapped-out twist is clipped (1px), not dismantled: it stays in the accessible tree and the tab order, so a keyboard user can still reach and disclose a hidden branch; the row's `:focus-within` reveals the twist exactly as hovering does. Toggling still owns `stopPropagation` and never opens the row. The status labels (visually hidden text paired with the aria-hidden `StateDot`) render in the slot as before, so the row's accessible name regains the `n subagent running` / `n subagents running` / `Completed` reading that the twist previously suppressed.

## Alternatives considered

**Place the twist and the dot side by side.** Rejected: the slot is exactly 16px wide and the title alignment depends on that fixed lead, so a second affordance would require widening the slot (moving every title) or shrinking the dot below its figma size.

**Use JavaScript to swap the two elements on mouseenter/mouseleave.** Rejected: the swap is presentational, so it belongs in CSS — matching the project-row pattern and avoiding React state churn on hover.

**Hide the twist from the tab order while clipped.** Rejected: the twist is a disclosure control, and a keyboard user must be able to open the branch; `:focus-within` reveal keeps it reachable at the cost of a clipped-but-focusable element.

## Consequences

- A branch-owning row's status is visible while the pointer is away and replaced by the disclosure affordance on hover — the operator trades a glance at status for the ability to disclose, exactly as with workspace folders.
- The row's accessible name materializes the status labels again whenever the branch owner has a live status; the `sidebar-subagent-activity` assembled-app snapshot still pins the running-subagent row name.
- The change is presentation-only: no data, no slots, no row identity, and no derivation changed.