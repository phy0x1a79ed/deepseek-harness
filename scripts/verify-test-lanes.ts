/**
 * Prove the unit-lane manifest (scripts/test-lanes.ts) selects real, disjoint
 * suites inside the include globs: vitest exits 0 on an include pattern that
 * matches nothing, so lane drift must be caught here instead.
 * @module scripts/verify-test-lanes
 */

import { existsSync, globSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { repositoryTestLanes, type TestLanes } from './test-lanes.ts'

const ROOT = resolve(import.meta.dirname, '..')

/**
 * Report manifest violations for the given lane lists.
 * @param root - Repository root the include globs and entries resolve against.
 * @param lanes - Lane manifest to verify; defaults to the repository's own.
 * @returns one diagnostic per nonexistent entry, per entry no include glob
 * matches, and per entry claimed by more than one lane.
 */
export function collectTestLaneViolations(root: string, lanes: TestLanes = repositoryTestLanes): string[] {
  const violations: string[] = []
  const included = new Set(
    lanes.includes
      .flatMap(pattern => globSync(pattern, { cwd: root }))
      .map(path => path.split(sep).join('/')),
  )
  const claimers = new Map<string, string[]>()
  const memberLanes = [
    ['process-bound', lanes.processBound],
    ['serialized', lanes.serialized],
    ['fast', lanes.fast],
  ] as const

  for (const [lane, entries] of memberLanes) {
    for (const entry of entries) {
      if (!existsSync(resolve(root, entry))) violations.push(`${lane}: ${entry} does not exist`)
      if (!included.has(entry)) violations.push(`${lane}: ${entry} matches no include glob`)
      const prior = claimers.get(entry)
      if (prior === undefined) claimers.set(entry, [lane])
      else violations.push(`${entry}: listed in both ${prior.join(' and ')} and ${lane}; a suite runs in exactly one lane`)
    }
  }
  return violations
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const violations = collectTestLaneViolations(ROOT)
  if (violations.length > 0) {
    process.stderr.write('verify-test-lanes: violations found:\n')
    for (const violation of violations) process.stderr.write(`  ${violation}\n`)
    process.exit(1)
  }

  process.stdout.write(
    'verify-test-lanes: manifest aligned '
    + `(process-bound=${String(repositoryTestLanes.processBound.length)}`
    + `, serialized=${String(repositoryTestLanes.serialized.length)}`
    + `, fast=${String(repositoryTestLanes.fast.length)}).\n`,
  )
}
