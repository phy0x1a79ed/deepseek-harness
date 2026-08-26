/**
 * Fast-lane membership gate for the manifest in scripts/test-lanes.ts:
 * every entry must exist, sit inside the root inventory's include globs, and
 * carry no hazard the lean vitest.fast.config.ts cannot afford. The marker
 * scan sees only the spec file itself; a suite that spawns through a helper
 * module passes it and is caught by the whole-lane timing gate instead.
 * @module scripts/fast-lane
 */

import { existsSync, globSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fastLaneTests, testIncludes } from './test-lanes.ts'

const ROOT = resolve(import.meta.dirname, '..')

/** Substring markers of suites the fast lane must never list, with reasons. */
const forbiddenPathMarkers: readonly [RegExp, string][] = [
  [/persistence|sqlite/u, 'durable-store suites have no slack under contention'],
]

/** Source markers a listed spec may not contain, with reasons. */
const forbiddenSourceMarkers: readonly [RegExp, string][] = [
  [/\bchild_process\b|\bworker_threads\b|\bcluster\b/u, 'spawns processes or workers with unbounded wall time'],
  [/@vitest-environment[^\n]*jsdom/u, 'boots the jsdom environment per file'],
]

/**
 * Report fast-manifest violations for the given entries.
 * @param root - Repository root the include globs and entries resolve against.
 * @param entries - Fast-lane spec paths to verify; defaults to the repository's own.
 * @returns one diagnostic per nonexistent entry, per entry no include glob
 * matches, per durable-store path, and per forbidden source marker.
 */
export function collectFastLaneViolations(root: string, entries: readonly string[] = fastLaneTests): string[] {
  const violations: string[] = []
  const included = new Set(
    testIncludes
      .flatMap(pattern => globSync(pattern, { cwd: root }))
      .map(path => path.split(sep).join('/')),
  )

  for (const entry of entries) {
    if (!existsSync(resolve(root, entry))) {
      violations.push(`${entry} does not exist`)
      continue
    }
    if (!included.has(entry)) violations.push(`${entry} matches no root include glob`)
    for (const [marker, reason] of forbiddenPathMarkers) {
      if (marker.test(entry)) violations.push(`${entry}: ${reason}`)
    }
    const source = readFileSync(resolve(root, entry), 'utf8')
    for (const [marker, reason] of forbiddenSourceMarkers) {
      if (marker.test(source)) violations.push(`${entry}: ${reason}`)
    }
  }
  return violations
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const violations = collectFastLaneViolations(ROOT)
  if (violations.length > 0) {
    process.stderr.write('fast-lane: violations found:\n')
    for (const violation of violations) process.stderr.write(`  ${violation}\n`)
    process.exit(1)
  }

  process.stdout.write(`fast-lane: ${String(fastLaneTests.length)} manifest entr(ies) clean.\n`)
}
