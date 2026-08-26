/**
 * Whole-lane timing gate for the fast lane: runs the evaluation loop's exact
 * invocation and fails once its wall clock exceeds FAST_LANE_BUDGET_MS,
 * naming the slowest files so the next edit knows what to demote. Membership
 * hazards are verify-fast-lane's job; duration drift is this gate's.
 * @module scripts/run-fast-lane-gate
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { FAST_LANE_BUDGET_MS } from './test-lanes.ts'

const ROOT = resolve(import.meta.dirname, '..')

/** One completed spec file from the vitest JSON report. */
interface FileResult {
  readonly name: string
  readonly wallMs: number
}

/** Run one spec-file record's wall clock out of the raw vitest JSON result. */
function toFileResult(result: unknown): FileResult | undefined {
  if (typeof result !== 'object' || result === null) return undefined
  const record = result as Record<string, unknown>
  const { name, startTime, endTime } = record
  if (typeof name !== 'string' || typeof startTime !== 'number' || typeof endTime !== 'number') return undefined
  return { name, wallMs: endTime - startTime }
}

/**
 * Run the fast lane exactly as an evaluation loop does and enforce the budget.
 * @returns process exit code: 0 on time, 1 on test failure, overrun, or a
 * lane that did not execute.
 */
export function runFastLaneGate(): number {
  const directory = mkdtempSync(resolve(tmpdir(), 'dsh-fast-lane-gate-'))
  const report = resolve(directory, 'report.json')
  const started = performance.now()
  const execution = spawnSync(
    process.execPath,
    [
      // The exact evaluation-loop invocation; no tsx loader, no pnpm wrapper.
      fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url)),
      'run', '--config', 'vitest.fast.config.ts',
      '--reporter=json', `--outputFile=${report}`,
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
  const wallMs = Math.round(performance.now() - started)

  try {
    if (execution.status !== 0) {
      process.stderr.write(`fast-lane-gate: lane failed after ${String(wallMs)}ms.\n`)
      return execution.status ?? 1
    }

    const parsed: unknown = JSON.parse(readFileSync(report, 'utf8'))
    const results = parsed !== null && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).testResults)
      ? ((parsed as Record<string, unknown>).testResults as readonly unknown[])
      : []
    const files = results
      .map(toFileResult)
      .filter((file): file is FileResult => file !== undefined)
    const slowest = files.toSorted((a, b) => b.wallMs - a.wallMs).slice(0, 5)
    process.stdout.write(
      'fast-lane-gate: '
      + `${String(files.length)} file(s) in ${String(wallMs)}ms `
      + `(budget ${String(FAST_LANE_BUDGET_MS)}ms); slowest: `
      + slowest.map(file => `${file.name} ${String(file.wallMs)}ms`).join(', ')
      + '\n',
    )

    if (files.length === 0) {
      process.stderr.write('fast-lane-gate: no files ran; the manifest is empty or stale.\n')
      return 1
    }
    if (wallMs > FAST_LANE_BUDGET_MS) {
      process.stderr.write(`fast-lane-gate: ${String(wallMs)}ms exceeds the ${String(FAST_LANE_BUDGET_MS)}ms budget.\n`)
      return 1
    }
    return 0
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  process.exit(runFastLaneGate())
}
