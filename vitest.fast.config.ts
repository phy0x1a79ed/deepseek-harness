import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'
import { fastLaneTests } from './scripts/test-lanes.ts'
import { standardDecoratorPlugin, vitestExecArgv } from './vitest.shared.ts'

/**
 * Evaluation-facing fast lane: the curated manifest from
 * scripts/test-lanes.ts (`fastLaneTests`) with none of the root config's
 * coverage, Windows-composition, or probe machinery. Membership is gated by
 * scripts/fast-lane.ts and the whole-lane wall clock by
 * scripts/run-fast-lane-gate.ts; this config only keeps the run honest:
 * source-plane resolution, the forked-worker stability guard, the shared
 * per-file invariant setup, and a tight per-test timeout so a misfit suite
 * fails loudly instead of quietly eating the budget.
 *
 * The decorator pre-transform stays: it is a regex no-op for files without
 * decorator syntax and removes the parse-failure class when a listed suite
 * transitively imports a decorated module.
 */
export default defineConfig({
  plugins: [tsconfigPaths({ projects: ['./tsconfig.base.json'] }), standardDecoratorPlugin()],
  test: {
    name: 'fast',
    execArgv: vitestExecArgv,
    pool: 'forks',
    setupFiles: ['./scripts/test-invariants.ts'],
    // Exact repository-relative spec paths; the verify gates prove they exist
    // and stay inside the root inventory's include globs.
    include: fastLaneTests,
    testTimeout: 2000,
  },
})
