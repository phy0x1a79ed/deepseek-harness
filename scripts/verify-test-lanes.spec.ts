import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectTestLaneViolations } from './verify-test-lanes.ts'
import { testIncludes } from './test-lanes.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixtureRoot(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'dsh-test-lanes-'))
  roots.push(root)
  return root
}

/** Write one real spec file inside a package tree so the include globs match it. */
function writePackageSpec(root: string, name: string): string {
  const relative = `packages/group/pkg/tests/${name}`
  mkdirSync(resolve(root, relative, '..'), { recursive: true })
  writeFileSync(resolve(root, relative), "import { it } from 'vitest'\nit('placeholder', () => {})\n")
  return relative
}

describe('test lane manifest gate', () => {
  it('accepts the repository manifest against the real tree', () => {
    expect(collectTestLaneViolations(resolve(import.meta.dirname, '..'))).toEqual([])
  })

  it('accepts an aligned synthetic manifest', () => {
    const root = fixtureRoot()
    const spec = writePackageSpec(root, 'kept.spec.ts')

    expect(collectTestLaneViolations(root, {
      includes: testIncludes,
      processBound: [spec],
      serialized: [],
      fast: [],
    })).toEqual([])
  })

  it('rejects a nonexistent entry and an entry outside the include globs', () => {
    const root = fixtureRoot()
    const spec = writePackageSpec(root, 'kept.spec.ts')
    const stray = 'extra/stray.spec.ts'
    mkdirSync(resolve(root, stray, '..'), { recursive: true })
    writeFileSync(resolve(root, stray), "import { it } from 'vitest'\n")

    expect(collectTestLaneViolations(root, {
      includes: testIncludes,
      processBound: ['packages/group/pkg/tests/vanished.spec.ts'],
      serialized: [stray],
      fast: [spec],
    })).toEqual([
      'process-bound: packages/group/pkg/tests/vanished.spec.ts does not exist',
      'process-bound: packages/group/pkg/tests/vanished.spec.ts matches no include glob',
      `serialized: ${stray} matches no include glob`,
    ])
  })

  it('rejects a suite claimed by two lanes', () => {
    const root = fixtureRoot()
    const spec = writePackageSpec(root, 'shared.spec.ts')

    expect(collectTestLaneViolations(root, {
      includes: testIncludes,
      processBound: [spec],
      serialized: [spec],
      fast: [],
    })).toEqual([
      `${spec}: listed in both process-bound and serialized; a suite runs in exactly one lane`,
    ])
  })
})
