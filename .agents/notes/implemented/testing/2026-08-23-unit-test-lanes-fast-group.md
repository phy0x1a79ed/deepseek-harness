# Agent Note: Unit-test lanes, tag groups, and the slim fast default

Status: implemented

English | [中文](2026-08-23-unit-test-lanes-fast-group.zh.md)

## Problem

The unit inventory ran as one undifferentiated Vitest invocation: roughly 870 files and 14 thousand tests at about 200 seconds wall on the 16-core reference dev box — too slow for an evaluation loop that needs a sub-five-second signal. Suites owning durable stores or child-process lifecycles failed under full file parallelism (eleven tests in a baseline run), and every invocation through the pnpm wrapper paid about two seconds of CPU-bound CLI boot before Vitest started.

## Decision

The inventory partitions into three lanes declared in [`scripts/test-lanes.ts`](../../../../scripts/test-lanes.ts): `unit` runs at full parallelism, `process-bound` suites each get an uncontended forked worker, and `serialized` suites own host resources shared across concurrent files — durable-store locks, append/rollback byte accounting, decode budgets, process-group reaping — and run one file at a time. The `verify-test-lanes` gate proves every entry exists, sits inside the include globs, and is claimed by exactly one lane; Vitest exits 0 on a stale include, so the manifest cannot be allowed to drift silently.

Root-config selections execute as two sequential invocations through `scripts/test-group.ts`: the parallel bulk (`unit` plus `process-bound`) first, then the `serialized` project alone on the quiet host the bulk leaves behind. Sequencing is what delivers the quiet host; running both phases concurrently kept failing the fragile suites while stretching total wall time to about 460 seconds.

Tag groups select possibly overlapping subsets: `fast`, `frontend`, `backend`, and `all`. A suite shared by two groups runs once, in its proper lane. The default `test` command selects the fast group; `test:all` sweeps the complete inventory, and every consumer that needs that sweep (the `check-all` unit leaf, the sandbox workflow's darwin-parity step) names it explicitly.

The fast lane is the evaluation loop's entry: a curated manifest of one historically-fast suite per harness area, run by the lean `vitest.fast.config.ts` (forks pool, source-plane resolution, shared invariant setup, tight per-test timeout, no coverage machinery). Membership screening (`verify-fast-lane`) rejects nonexistent entries, entries outside the inventory, durable-store paths, jsdom pragmas, and process-spawning sources. The whole-lane wall clock is budgeted at `FAST_LANE_BUDGET_MS` (4000) by `run-fast-lane-gate`, which runs the exact evaluation-loop command — plain `node node_modules/vitest/vitest.mjs run --config vitest.fast.config.ts`, no pnpm wrapper, no tsx loader — and fails past budget while naming the slowest files. The shared decorator plugin loads TypeScript lazily so config evaluation stays off every lane's boot path; the fast lane boots in about 0.8 seconds before its first worker starts.

## Alternatives considered

**Retry flaky suites until green.** Rejected: a surfaced flake is a bug, and retries convert a loud failure into an intermittent one.

**Remove slow suites from the default command.** Rejected: this change categorizes the inventory; coverage includes, thresholds, and CI semantics are untouched.

**Run the serialized project concurrently with the bulk** (`fileParallelism: false` alone). Rejected on measurement: the fragile suites still failed beside the parallel bulk because their enemy is a saturated host, not intra-lane concurrency.

**Use worker threads or disabled isolation for the fast lane.** Rejected: forks-per-file isolation is the stability stance ([jsdom Web Storage ownership](2026-07-30-vitest-jsdom-webstorage-ownership.md)), and shared module state trades ghost flakes for speed.

**Speed up pnpm itself.** Rejected: the cost is upstream CLI bundle boot, not repository configuration; runners bypass the wrapper instead of changing the `packageManager` pin.

## Consequences

`pnpm run test` no longer means the full sweep; agents wanting everything must say `test:all`. The fast lane holds fourteen suites at roughly 3.4–3.9 seconds warm against its four-second budget, and growth is gated: per-file fork overhead (about 110 milliseconds marginal on the reference box) dominates over parallelism, so new entries must keep the timing gate green. The serialized lane starts with thirteen suites; entries burn down when their suites survive full parallelism.

Full-sweep determinism keeps a small measured residual: isolated timing victims still surface occasionally among the 14 thousand bulk tests (single occurrences in `acp-demo` task admission and `tool-subagent-report` busy-parent batching); their fixes belong to their packages, not to lane placement. Two `session-persistence-sqlite` tests fail identically on an idle machine — the journal-mode pacing stubs and the randomized differential, whose workload outgrew its 60-second timeout — so they are schedule-independent and owned by that package. Lane membership neither causes nor fixes them.
