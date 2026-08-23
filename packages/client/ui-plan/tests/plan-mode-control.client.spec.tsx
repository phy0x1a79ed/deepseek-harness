// @vitest-environment jsdom
/**
 * PlanChip over the `plan` projection: nothing renders while the capability
 * is absent. While the effective target (`pending ? !active : active`, a
 * folded host value) is plan mode, the seat renders the status chip and
 * executes /plan off; otherwise it renders the neutral entry button and
 * executes /plan. Either button stays visible through failures until the
 * projection confirms the transition.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import type { PlanProjection } from '@deepseek-ai/dsh-plan-mode/client'
import { PlanChip, type PlanChipProps } from '../src/client/PlanModeControl.tsx'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

// The framework-injected t seat, stubbed over the zh dictionaries (the default locale).
const t: PlanChipProps['t'] = makeTranslate(zh, commonZh)

function setup(
  plan: PlanProjection | undefined,
  options: {
    exitPlanMode?: () => Promise<string | null>
    enterPlanMode?: () => Promise<string | null>
    locked?: boolean
  } = {},
) {
  const exitPlanMode = vi.fn(options.exitPlanMode ?? (() => Promise.resolve<string | null>(null)))
  const enterPlanMode = vi.fn(options.enterPlanMode ?? (() => Promise.resolve<string | null>(null)))
  const store = createSnapshotStore<{ value: PlanProjection | undefined }>({ value: plan })
  const useProjection = (_key: string, selector?: (v: unknown) => unknown) =>
    bindSnapshotSelector(store)(s => (selector ?? (v => v))(s.value))
  const props = {
    useProjection, locked: options.locked ?? false, exitPlanMode, enterPlanMode, t,
  } as unknown as PlanChipProps
  const view = render(<PlanChip {...props} />)
  return { store, exitPlanMode, enterPlanMode, view }
}

const chip = () => screen.getByRole('button', { name: 'plan mode 已开启，按下关闭' })
const entry = () => screen.getByRole('button', { name: 'plan mode 已关闭，按下开启' })

describe('PlanChip', () => {
  it('renders nothing for an absent capability', () => {
    const absent = setup(undefined)
    expect(absent.view.container.innerHTML).toBe('')
  })

  it('renders the entry button for an inactive or pending-exit target', () => {
    setup({ active: false, pending: false })
    expect(entry().textContent).toBe('Plan')
    cleanup()
    setup({ active: true, pending: true })
    expect(entry().textContent).toBe('Plan')
  })

  it('renders the status chip for an active or pending-entry target', () => {
    setup({ active: true, pending: false })
    expect(chip().textContent).toBe('Plan')
    cleanup()
    setup({ active: false, pending: true })
    expect(chip().textContent).toBe('Plan')
  })

  it('executes /plan off once and follows the projection down', async () => {
    let resolve!: (value: string | null) => void
    const { store, exitPlanMode } = setup(
      { active: true, pending: false },
      { exitPlanMode: () => new Promise<string | null>((done) => { resolve = done }) },
    )
    fireEvent.click(chip())
    expect(exitPlanMode).toHaveBeenCalledTimes(1)
    fireEvent.click(chip())
    expect(exitPlanMode).toHaveBeenCalledTimes(1)
    resolve(null)
    store.set({ value: { active: true, pending: true } })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'plan mode 已开启，按下关闭' })).toBeNull()
    })
  })

  it('executes /plan once and follows the projection down', async () => {
    let resolve!: (value: string | null) => void
    const { store, enterPlanMode } = setup(
      { active: false, pending: false },
      { enterPlanMode: () => new Promise<string | null>((done) => { resolve = done }) },
    )
    fireEvent.click(entry())
    expect(enterPlanMode).toHaveBeenCalledTimes(1)
    fireEvent.click(entry())
    expect(enterPlanMode).toHaveBeenCalledTimes(1)
    resolve(null)
    store.set({ value: { active: false, pending: true } })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'plan mode 已关闭，按下开启' })).toBeNull()
    })
  })

  it('disables the status chip under the locked owner prop', () => {
    setup({ active: true, pending: false }, { locked: true })
    expect((chip() as HTMLButtonElement).disabled).toBe(true)
  })

  it('disables the entry button under the locked owner prop', () => {
    setup({ active: false, pending: false }, { locked: true })
    expect((entry() as HTMLButtonElement).disabled).toBe(true)
  })

  it('surfaces admission and transport failures on exit while staying visible', async () => {
    const exitPlanMode = vi.fn()
      .mockResolvedValueOnce('host said no')
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce('socket closed')
    setup({ active: true, pending: false }, { exitPlanMode })
    fireEvent.click(chip())
    expect((await screen.findByText('failed to exit plan mode')).getAttribute('title')).toBe('host said no')
    expect(chip()).toBeTruthy()

    fireEvent.click(chip())
    expect(await screen.findByTitle('network down')).toBeTruthy()

    fireEvent.click(chip())
    expect(await screen.findByTitle('socket closed')).toBeTruthy()
  })

  it('surfaces admission and transport failures on entry while staying visible', async () => {
    const enterPlanMode = vi.fn()
      .mockResolvedValueOnce('host said no')
      .mockRejectedValueOnce(new Error('network down'))
    setup({ active: false, pending: false }, { enterPlanMode })
    fireEvent.click(entry())
    expect((await screen.findByText('failed to enter plan mode')).getAttribute('title')).toBe('host said no')
    expect(entry()).toBeTruthy()

    fireEvent.click(entry())
    expect(await screen.findByTitle('network down')).toBeTruthy()
  })

  it('ignores in-flight fulfillment and rejection after unmount', () => {
    let resolve!: (value: string | null) => void
    const successful = setup(
      { active: true, pending: false },
      { exitPlanMode: () => new Promise<string | null>((done) => { resolve = done }) },
    )
    fireEvent.click(chip())
    successful.view.unmount()
    expect(() => { resolve(null) }).not.toThrow()

    let reject!: (reason: unknown) => void
    const { view } = setup(
      { active: true, pending: false },
      { exitPlanMode: () => new Promise<string | null>((_done, fail) => { reject = fail }) },
    )
    fireEvent.click(chip())
    view.unmount()
    expect(() => { reject(new Error('late')) }).not.toThrow()
  })
})
