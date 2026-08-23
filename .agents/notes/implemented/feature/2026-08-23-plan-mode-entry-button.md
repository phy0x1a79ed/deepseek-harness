# Agent Note: Composer Plan entry button

Status: implemented

English | [中文](2026-08-23-plan-mode-entry-button.zh.md)

## Problem

[`@deepseek-ai/dsh-client-ui-plan`](../../../../packages/client/ui-plan/README.md)'s `PlanChip` occupied the `conversation.input.plan` seat only while plan mode was the effective target, rendering the warn-colored "Plan ×" status button and nothing otherwise. The package's own README recorded this as a Known Limitation ("this package renders no inactive plan control"): entering plan mode required typing `/plan` or finding it in the composer's `+` command menu, and users reported plan mode as simply absent from the UI.

## Decision

`PlanChip` now branches on the folded effective target (`pending ? !active : active`, still a host value rather than client optimism) and renders one of two buttons, never both: while inactive, a neutral "Plan" entry button that dispatches `/plan`; while active, the existing warn-colored "Plan ×" status button that dispatches `/plan off`. Both directions execute through the same `ctx.remote.commands.execute(sessionId, <command>, [])` path and share one busy/error cycle — `PlanChipProps`'s local `leaving` state is renamed `busy` and a `run(action)` helper replaces the single hard-coded `off()` handler, since only one button is ever mounted at a time and neither needs to guard against the other's in-flight request.

The browser half's `PlanChipInjected` gained `enterPlanMode: () => Promise<string | null>`, implemented in `packages/client/ui-plan/src/client/index.ts` beside the existing `exitPlanMode`, symmetric in shape and error mapping (`unmatched command` / RPC error / null-on-success). The entry button's accessible strings reuse the locale keys `chip.off.aria` / `chip.off.title`, which already existed in both `en` and `zh` locale bundles but were unused before this change — adopted as-is rather than adding new keys.

Locale-independent behavior stays locale-independent: the entry button's visible wordmark is the design literal `Plan` in every locale, matching the existing status chip's own `Plan` wordmark, and both buttons' failure text stays English per the package's existing error-surface policy (not localized).

## Alternatives considered

**Add new locale keys for the entry button's aria/title strings instead of reusing `chip.off.*`.** Rejected: `chip.off.aria` / `chip.off.title` already read as "Plan mode off, press to turn on," which is exactly the entry button's semantics, and both locales already carry a translated, reviewed string — adding parallel keys would duplicate content the pairing gate then has to keep in sync for no product difference.

**Give the entry and status buttons independent busy/error state.** Rejected: the two buttons are mutually exclusive by construction (the projection's effective target selects exactly one), so a shared `busy`/`error` pair is simpler and cannot leak state between them.

**Route the entry button through a different transport than `/plan` (e.g. a dedicated RPC verb).** Rejected: `/plan` is already the model- and user-visible way to enter plan mode, and `dsh-plan-mode` owns the command, the `plan/mode` state, and the policy section; the chip's role stays "render the projection and send what a user could equally type," matching how `exitPlanMode` already relates to `/plan off`.

## Testing

`plan-mode-control.client.spec.tsx` pins rendering nothing for an absent capability, the entry button for an inactive-or-pending-exit target, the status chip for an active-or-pending-entry target, `/plan` dispatch and projection fold-through, the `locked` prop disabling each button independently, and admission/transport failure surfacing on both entry and exit without the button disappearing. `browser-plugin.client.spec.ts` pins `enterPlanMode` executing `/plan` once and folding the same admission outcomes as `exitPlanMode`.

## Consequences

- The composer now always shows a Plan control for any host that supports plan mode (previously only while active), which is the intended fix — users who could not find `/plan` now have a persistent entry point.
- `packages/client/ui-plan/README.md`'s Known Limitations section no longer states the missing-inactive-control gap; the remaining listed limitations (guidance-not-a-sandbox, seat ownership during whole-composer interactions) are unrelated and unchanged.
- Reusing `chip.off.*` for the entry button means the two keys now serve two call sites; a future copy change to either button's accessible text must consider both, since the pairing gate does not know they are shared by convention rather than by key name.
