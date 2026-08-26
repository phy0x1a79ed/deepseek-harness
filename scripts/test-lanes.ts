/**
 * Unit-lane membership shared by every unit vitest configuration
 * (vitest.config.ts, vitest.fast.config.ts) and verified by the
 * verify-test-lanes gate.
 *
 * The include globs in `testIncludes` partition into exactly three lanes:
 *
 * - `processBoundTests` run in the `process-bound` project: each suite needs
 *   its own forked worker because it touches process-global state or timing-
 *   sensitive process I/O that concurrent files cannot isolate.
 * - `serializedTests` run in the `serialized` project one file at a time:
 *   each suite's correctness depends on a host resource shared across
 *   concurrent test files (a durable store on disk, child-process reaping,
 *   decode budgets), so file parallelism produces contention failures.
 * - every remaining matched suite runs in the `unit` project at default
 *   parallelism; it is the residual and lists nothing.
 *
 * A suite belongs to exactly one lane. Entries are exact repository-relative
 * spec paths so the gate can prove existence — vitest exits 0 on an include
 * pattern that matches nothing, which would silently drop suites. Fix the
 * isolation inside a suite to retire its serialized entry; do not grow the
 * lane with suites that merely fail.
 */

/** Include globs selecting the complete unit-test inventory. */
export const testIncludes = [
  'packages/*/*/tests/**/*.spec.{ts,tsx}',
  'apps/*/tests/**/*.spec.ts',
  'examples/*/tests/**/*.spec.ts',
  'scripts/**/*.spec.ts',
]

export const processBoundTests = [
  // Real subprocess lifecycles and process-global timers/worker state.
  'packages/subagent/subagent-acp/tests/subagent-acp.spec.ts',
  'packages/subprocess/subprocess-local/tests/process-exit.spec.ts',
  'packages/context/time-context/tests/time-context.spec.ts',
  'packages/llm/llm-pi-ai/tests/adapter.spec.ts',
  'packages/boot/app-boot/tests/app-boot.spec.ts',
  'packages/workflow/workflow-worker-thread/tests/session.spec.ts',
]

export const serializedTests = [
  // SQLite durable stores: lock waits and journal-mode pacing assume quiet disks.
  'packages/session/session-persistence-sqlite/tests/sqlite.spec.ts',
  'packages/session/session-persistence-sqlite/tests/differential.spec.ts',
  'packages/experimental/agent-team/tests/team.spec.ts',
  'packages/experimental/agent-team/tests/persistence.spec.ts',
  'packages/session-query/session-query-sqlite/tests/sqlite.spec.ts',
  'packages/storage/storage-sqlite/tests/sqlite-backend.spec.ts',
  // JSONL coordinator: append/rollback byte accounting against real files.
  'packages/session/session-persistence-jsonl/tests/jsonl.spec.ts',
  'packages/session/session-persistence-jsonl/tests/zstd.spec.ts',
  // Attachment store commits and image budgets against real object storage.
  'packages/attachment/attachment-local/tests/index.spec.ts',
  'packages/attachment/attachment-local/tests/store.spec.ts',
  'packages/attachment/attachment-local/tests/request-image.spec.ts',
  // Child-process lifecycle windows: zombie-group reaping and LSP exit escalation.
  'packages/subprocess/subprocess-local/tests/spawn.spec.ts',
  'packages/lsp/lsp-stdio/tests/instance.spec.ts',
]

/**
 * Fast-lane manifest for vitest.fast.config.ts: one curated suite per harness
 * area, giving an evaluation loop a sub-budget whole-system smoke. Membership
 * rule: a suite is historically fast (<300ms wall), spawns no child processes
 * or workers, carries no jsdom pragma, and owns no durable store;
 * hazard-screened entries only, since the lane has no slack for surprises.
 * The lane fits roughly sixteen suites inside FAST_LANE_BUDGET_MS on the
 * reference dev box — per-file fork overhead dominates, so grow it only with
 * the timing gate green. The timing gate fails the lane once its budget is
 * exceeded, naming the slowest files.
 */
export const fastLaneTests: readonly string[] = [
  // Agent core: loop, orchestration, session log, tools, prompts, scope.
  'packages/core/agent-loop/tests/agent.spec.ts',
  'packages/core/agent/tests/model-selection.spec.ts',
  'packages/core/session/tests/json.spec.ts',
  'packages/core/tools/tests/schema.spec.ts',
  'packages/core/scope/tests/scope.spec.ts',
  // LLM adapters and request assembly.
  'packages/llm/llm/tests/assembler.spec.ts',
  'packages/llm/llm-deepseek/tests/sse.spec.ts',
  // Context compaction.
  'packages/compaction/compaction/tests/tool-pairing.spec.ts',
  // Util and filesystem seams.
  'packages/util/atomic-write/tests/invariant.spec.ts',
  'packages/fs/fs/tests/invariant.spec.ts',
  // Session metadata, settings, workspace, hooks, sandbox policy.
  'packages/session/session-title/tests/session-title.spec.ts',
  'packages/settings/settings/tests/redact.spec.ts',
  'packages/hooks/hook-protocol/tests/codec.spec.ts',
  'packages/workspace/workspace/tests/invariant.spec.ts',
]

/** Wall-clock budget in milliseconds for the whole fast lane. */
export const FAST_LANE_BUDGET_MS = 4000

/** The three explicit lanes plus their covering include globs. */
export interface TestLanes {
  /** Include globs selecting the full inventory; every lane entry must match. */
  readonly includes: readonly string[]
  /** Suites requiring an uncontended forked worker (`process-bound` project). */
  readonly processBound: readonly string[]
  /** Suites requiring sequential execution (`serialized` project). */
  readonly serialized: readonly string[]
  /** Curated fast suites (`vitest.fast.config.ts`). */
  readonly fast: readonly string[]
}

/** This repository's lane manifest. */
export const repositoryTestLanes: TestLanes = {
  includes: testIncludes,
  processBound: processBoundTests,
  serialized: serializedTests,
  fast: fastLaneTests,
}
