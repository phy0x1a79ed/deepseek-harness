# Agent Note: Full-access default and the removal of the acknowledgement gate

Status: implemented

English | [中文](2026-08-26-full-access-surface-default.zh.md)

Partially supersedes [Workspace-write defaults for shipped surfaces](2026-07-31-workspace-write-surface-default.md), which owns the rest of that decision: one shared sandbox and permission stack in the base bundle, the file-effects-only scope of the mode, and the fail-closed behaviour when no platform runner can confine a bash call. Only the composition fallback and the browser risk gate move here.

## Problem

Two costs fell on every session to protect the one session that wanted protection. The composition fallback opened each fresh session at `workspace-write` + `ask`, so a deployment whose operator had already accepted full authority paid an approval prompt per widening step. On top of that, selecting Full access cost an acknowledgement modal on all three browser surfaces — the composer chip, the `/permission` popup, and the General-settings row — and the modal repeated the same warning the operator had already read and dismissed.

The gate also bought less than it appeared to. It guarded a *selection*, not an *effect*: `DSH_PERMISSION_MODE=danger-full-access` and a stored `permission.defaultPreset` both reached full access without passing it, and `/permission danger-full-access` typed as an argued command bypassed the picker entirely. What it reliably produced was a click.

## Decision

The composition fallback in [`base.cordis.yml`](../../../../packages/bundle/base/cordis.patch.yml) is `danger-full-access` with the `never` approval policy. `DSH_PERMISSION_MODE` still overrides both, and a stored `permission.defaultPreset` still outranks the fallback through the Settings seam.

**The two fallbacks are one decision.** `permission-presets` derives a session's opening preset from the composed `shell.sandboxMode` and `approval.config.policy` together, and throws at construction when the pair matches no preset. Flipping `sandbox-policy.mode` without `approval.policy` is a boot failure, not a degraded default. The `sandbox-policy` and `user-approval` schema defaults stay `read-only` and `ask`: they protect an embedder that mounts the plugins without this bundle, and they are not what a shipped profile reads.

Full access applies on the first pick at all three browser surfaces. `RiskConfirmation` (ui-primitives) and the generic `SelectConfirmation` machinery it fed in ui-commands — the contract type, the `confirming`/`acknowledged` popup state, and the shell's render branch — are deleted rather than left unreferenced, because a gate nothing produces is a maintenance cost with no reader.

## Testing

The permission-row and composer-chip specs assert that a Full access pick writes on the first click and renders no dialog. The popup controller keeps its single-flight, cancel, and error paths, minus the confirmation branch. ACP snapshots are insulated by construction: [`examples/acp-agent/cordis.yml`](../../../../examples/acp-agent/cordis.yml) forces `danger-full-access` whenever `DSH_SNAPSHOT` is set, so a moved expected output signals a different change, not this one.

## Alternatives considered

**Flip the plugin schema defaults instead of the bundle fallback.** Rejected. The schema default is what an embedder gets when it mounts `sandbox-policy` alone, and it should stay fail-safe. The shipped stance belongs to the bundle that composes the whole stack.

**Keep the gate and only change the default.** Rejected as incoherent: a deployment that opens every session at full access cannot also treat reaching full access as the moment worth interrupting.

**Keep `SelectConfirmation` for a future gated option.** Rejected under the pre-release stance in [AGENTS.md](../../../../AGENTS.md) — no consumer, no compatibility promise, and the shape is cheap to restore from history if one appears.

## Consequences

A fresh session can modify any path its process can reach, with no approval prompt, on every shipped surface. That is the operator's authority by default now, so a deployment that needs confinement sets `DSH_PERMISSION_MODE` or a stored `defaultPreset` rather than relying on the shipped value. Anything driving the harness non-interactively inherits it too.

Existing and resumed sessions keep their logged permission, and the General-settings default still applies only to sessions created afterward. The `custom` preset remains reachable only as display state, so an operator who composes a non-preset pair still fails at construction rather than booting into an unnamed policy.
