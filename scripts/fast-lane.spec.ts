import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectFastLaneViolations } from './fast-lane.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixtureRoot(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'dsh-fast-lane-'))
  roots.push(root)
  return root
}

/** Write one spec file inside a package tree so the root include globs match it. */
function writeSpec(root: string, name: string, source: string): string {
  const relative = `packages/group/pkg/tests/${name}`
  mkdirSync(resolve(root, relative, '..'), { recursive: true })
  writeFileSync(resolve(root, relative), source)
  return relative
}

describe('fast-lane membership gate', () => {
  it('accepts a clean in-inventory spec', () => {
    const root = fixtureRoot()
    const spec = writeSpec(root, 'clean.spec.ts', "import { expect, it } from 'vitest'\n")

    expect(collectFastLaneViolations(root, [spec])).toEqual([])
  })

  it('rejects a nonexistent entry without reading anything else', () => {
    const root = fixtureRoot()
    const spec = writeSpec(root, 'clean.spec.ts', "import { it } from 'vitest'\n")

    expect(collectFastLaneViolations(root, [spec, 'packages/group/pkg/tests/vanished.spec.ts'])).toEqual([
      'packages/group/pkg/tests/vanished.spec.ts does not exist',
    ])
  })

  it('rejects an existing file outside the include globs', () => {
    const root = fixtureRoot()
    mkdirSync(resolve(root, 'misc'), { recursive: true })
    writeFileSync(resolve(root, 'misc/stray.spec.ts'), "import { it } from 'vitest'\n")

    expect(collectFastLaneViolations(root, ['misc/stray.spec.ts'])).toEqual([
      'misc/stray.spec.ts matches no root include glob',
    ])
  })

  it('rejects durable-store paths regardless of source content', () => {
    const root = fixtureRoot()
    const spec = writeSpec(
      root,
      'sqlite-cache.spec.ts',
      "import { expect, it } from 'vitest'\nit('fast in isolation', () => { expect(1).toBe(1) })\n",
    )

    expect(collectFastLaneViolations(root, [spec])).toEqual([
      `${spec}: durable-store suites have no slack under contention`,
    ])
  })

  it('rejects process-spawning and jsdom sources', () => {
    const root = fixtureRoot()
    const spawner = writeSpec(
      root,
      'spawner.spec.ts',
      "import { execFile } from 'node:child_process'\nimport { it } from 'vitest'\n",
    )
    const dom = writeSpec(
      root,
      'dom.spec.ts',
      "// @vitest-environment jsdom\nimport { it } from 'vitest'\n",
    )

    expect(collectFastLaneViolations(root, [spawner, dom])).toEqual([
      `${spawner}: spawns processes or workers with unbounded wall time`,
      `${dom}: boots the jsdom environment per file`,
    ])
  })
})
