# @deepseek-ai/dsh-client-ui-plan

English | [中文](README.zh.md)

Plan-mode seat control, a pure browser surface plugin. The browser half occupies the conversation-declared `conversation.input.plan` single seat (to the right of the access-mode control); the node half is an empty apply (the roster row). Plan behavior itself — the `/plan` command, the boundary-or-idle-committed `plan/mode` state, the `plan` projection unit, and the policy section — is owned by [`@deepseek-ai/dsh-plan-mode`](../../plan/plan-mode/README.md), composed independently on the host roster.

The seat renders one of two buttons over the host-computed `plan` projection's effective target (`pending ? !active : active` — a folded host value, not client optimism, so an arriving frame corrects the button either way), or nothing for a host without plan-mode (or a Draft with no session). While the effective target is plan mode, the seat renders the warn-colored "Plan ×" status button, which executes `/plan off` through `command.execute`; otherwise it renders the neutral "Plan" entry button, which executes `/plan` the same way. Either button also remains reachable from the composer's `+` Command menu and by typing `/plan` or `/plan off` directly. While plan mode is the effective target, the composer textarea's placeholder switches to the plan-task hint — "describe your task to generate plan", localized through ui-conversation's `conversation` locale namespace (the `placeholder.plan` / `hint.plan` keys) and shared verbatim with the claimed `/plan` command hint (rendered by the composer from the same projection; owner-supplied placeholders win).

The status button carries the accessible description "Plan mode on, press to turn off"; the entry button carries "Plan mode off, press to turn on". Admission failures (`matched: false`, business errors, transport faults) surface as an inline error and the button stays until the projection confirms the transition.

The model exits plan mode through the stable `exit_plan_mode` tool; its plan review uses the composed Web question channel.

## Model Experience

Indirectly, through the `/plan off` command line the chip dispatches: `@deepseek-ai/dsh-plan-mode` owns the model-visible policy section, the exit-tool schema, and the logged state that line drives, while this package only renders the projection and sends what a user could equally type.

#### KV Cache effect

Entering or leaving plan mode changes the active `plan:policy` system-prompt section and therefore the request prefix; the chip itself adds no prompt content.

## Known Limitations and Deferred Work

- **Plan mode is guidance, not an execution sandbox** — deployments that require enforced read-only planning must compose the independent sandbox and approval policies.
- **The seat belongs to the default composer** — a pending whole-composer interaction such as plan review temporarily replaces the InputBar and its buttons.
