/**
 * Tag-group test runner: resolves named, possibly overlapping groups of unit
 * suites and invokes vitest directly (no pnpm wrapper tax), with every suite
 * running in its own lane project. Groups:
 *
 * - `fast` — the curated fast-lane manifest; alone it runs the lean
 *   vitest.fast.config.ts, which is the evaluation loop's sub-budget entry.
 * - `frontend` — every unit spec under packages/client/ and apps/web/.
 * - `backend` — every other inventory spec.
 * - `all` — the complete inventory, unfiltered.
 *
 * Any multi-tag selection unions the groups into one selection, so a suite
 * shared by two tags runs once, in its proper lane (scripts/test-lanes.ts).
 * Root-config selections run as two sequential invocations: the parallel
 * bulk first, then the serialized lane alone — its durable-store and timing
 * families need a quiet host, not just internal sequencing.
 * @module scripts/test-group
 */

import { globSync, readdirSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { fastLaneTests, serializedTests, testIncludes } from './test-lanes.ts'

const ROOT = resolve(import.meta.dirname, '..')
const VITEST = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url))

const tags = ['fast', 'frontend', 'backend', 'all'] as const

/** One selectable test group. */
type Tag = (typeof tags)[number]

/** Positional filters selecting a group against the root config. */
const groupFilters: Record<Exclude<Tag, 'fast' | 'all'>, readonly string[]> = {
  frontend: ['packages/client/', 'apps/web/'],
  backend: [
    ...readdirSync(resolve(ROOT, 'packages'), { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name !== 'client')
      .map(entry => `packages/${entry.name}/`),
    'apps/cli/',
    'examples/',
    'scripts/',
  ],
}

/** One vitest invocation within a selection plan. */
export interface Invocation {
  /** Config file the invocation runs under. */
  readonly config: string
  /** Positional filters; empty selects the config's whole inventory. */
  readonly filters: readonly string[]
  /** Project narrowing; empty runs every project the config defines. */
  readonly projects: readonly string[]
}

/** A resolved selection: the ordered vitest invocations that execute it. */
export interface SelectionPlan {
  /** Human-facing name of the selection. */
  readonly label: string
  /** Invocations in execution order; the runner stops at the first failure. */
  readonly invocations: readonly Invocation[]
}

/** Whether any positional filter can select a serialized-lane suite. */
function selectsSerialized(filters: readonly string[]): boolean {
  return serializedTests.some(file =>
    filters.some(filter => filter.endsWith('/') ? file.startsWith(filter) : file === filter))
}

/**
 * Root-config invocations for one filter set: the parallel bulk first, then
 * the serialized lane alone on the quiet host the bulk left behind.
 */
function rootInvocations(filters: readonly string[]): SelectionPlan['invocations'] {
  const invocations: Invocation[] = [
    { config: 'vitest.config.ts', filters, projects: ['unit', 'process-bound'] },
  ]
  if (filters.length === 0 || selectsSerialized(filters)) {
    invocations.push({ config: 'vitest.config.ts', filters, projects: ['serialized'] })
  }
  return invocations
}

/**
 * Union the selected tags into an execution plan.
 * @param selection - Tags named on the command line.
 * @returns the ordered invocations for the selection.
 */
export function planSelection(selection: readonly Tag[]): SelectionPlan {
  const unique = [...new Set(selection)]
  if (unique.length === 1 && unique[0] === 'fast') {
    return {
      label: 'fast',
      invocations: [{ config: 'vitest.fast.config.ts', filters: [], projects: [] }],
    }
  }

  if (unique.length === 1 && unique[0] === 'all') {
    // `all` is unfiltered so each lane project selects its own manifest.
    return { label: 'all', invocations: rootInvocations([]) }
  }

  const filters: string[] = []
  if (unique.includes('fast')) filters.push(...fastLaneTests)
  for (const tag of ['frontend', 'backend'] as const) {
    if (unique.includes(tag)) filters.push(...groupFilters[tag])
  }
  return { label: unique.join('+'), invocations: rootInvocations(filters) }
}

/**
 * Enumerate the complete unit inventory from the include globs.
 * @returns sorted repository-relative spec paths.
 */
function inventory(): string[] {
  return testIncludes
    .flatMap(pattern => globSync(pattern, { cwd: ROOT }))
    .map(path => path.split(sep).join('/'))
    .sort()
}

/** Print the group catalog with resolved suite counts. */
function printList(): void {
  const files = inventory()
  process.stdout.write('test groups (overlapping allowed; a shared suite runs once):\n')
  process.stdout.write(`  fast     ${String(fastLaneTests.length)} curated suites via vitest.fast.config.ts\n`)
  for (const [tag, filters] of Object.entries(groupFilters)) {
    const count = new Set(files.filter(file => filters.some(filter => file.includes(filter)))).size
    process.stdout.write(`  ${tag.padEnd(8)} ${String(count)} suites\n`)
  }
  process.stdout.write(`  all      ${String(files.length)} suites\n`)
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const argv = process.argv.slice(2)
  if (argv.includes('--list')) {
    printList()
    process.exit(0)
  }

  const selection = argv as Tag[]
  const unknown = selection.filter(tag => !tags.includes(tag))
  if (unknown.length > 0) {
    process.stderr.write(`test-group: unknown tag(s) ${unknown.map(tag => JSON.stringify(tag)).join(', ')}; known: ${tags.join(', ')}\n`)
    process.exit(2)
  }
  if (selection.length === 0) selection.push('fast')

  const plan = planSelection(selection)
  for (const [index, invocation] of plan.invocations.entries()) {
    const scope = invocation.projects.length === 0 ? invocation.config : invocation.projects.join('+')
    process.stdout.write(
      `test-group: ${plan.label} [${String(index + 1)}/${String(plan.invocations.length)}]`
      + ` ${scope}${invocation.filters.length === 0 ? '' : ` (${String(invocation.filters.length)} filter(s))`}\n`,
    )
    const execution = spawnSync(
      process.execPath,
      // Vitest loads TS configs itself; the tsx loader would only add boot tax.
      [
        VITEST, 'run', '--config', invocation.config,
        ...invocation.projects.flatMap(project => ['--project', project]),
        ...invocation.filters,
      ],
      { cwd: ROOT, stdio: 'inherit' },
    )
    if (execution.status !== 0) process.exit(execution.status ?? 1)
  }
}
