import { useEffect, useRef, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { IconCloseFill14 } from '@deepseek-ai/dsh-client-ui-primitives'
// Type-only: pulls the ui-conversation SlotMap merge (the input.plan seat and
// its {locked} owner share).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PlanChipInjected } from './index.ts'
import css from './PlanModeControl.module.css'

/** Full plan-seat component props: runtime share (standard kit + locked owner prop) & injected share & the locale seat. */
export type PlanChipProps =
  PropsRuntime<'conversation.input.plan'> & InjectFace<PlanChipInjected> & PropsLocale<'plan'>

/**
 * Plan-mode status over the host-computed `plan` projection. While the
 * effective target is plan mode (`pending ? !active : active` — a folded
 * host value, not client optimism) the seat renders the warn-state status
 * chip and executes /plan off; otherwise it renders a neutral entry button
 * that executes /plan. Both directions share one busy/error cycle since
 * only one direction is ever mounted at a time.
 */
export function PlanChip({ useProjection, locked, exitPlanMode, enterPlanMode, t }: PlanChipProps) {
  const plan = useProjection('plan')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  if (plan === undefined) return null
  const active = plan.pending ? !plan.active : plan.active

  const run = (action: () => Promise<string | null>): void => {
    // No busy/locked guard: both disable the button, so no click arrives.
    setBusy(true)
    setError(null)
    void action().then((failure) => {
      if (!aliveRef.current) return
      setBusy(false)
      setError(failure)
    }, (reason: unknown) => {
      if (!aliveRef.current) return
      setBusy(false)
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }

  if (!active) {
    return (
      <span className={css.wrap}>
        <button
          type="button"
          className={css.entry}
          aria-label={t('chip.off.aria')}
          title={t('chip.off.title')}
          disabled={locked || busy}
          onClick={() => { run(enterPlanMode) }}
        >
          {/* Design literal, not copy: the entry wordmark stays 'Plan' in every locale. */}
          Plan
        </button>
        {/* Failure copy stays English (error-surface policy: not localized). */}
        {error !== null && <span className={css.error} role="status" title={error}>failed to enter plan mode</span>}
      </span>
    )
  }

  return (
    <span className={css.wrap}>
      <button
        type="button"
        className={css.chip}
        aria-label={t('chip.on.aria')}
        title={t('chip.on.title')}
        disabled={locked || busy}
        onClick={() => { run(exitPlanMode) }}
      >
        {/* Design literal, not copy: the chip wordmark stays 'Plan' in every locale. */}
        Plan
        <span className={css.close} aria-hidden>
          <IconCloseFill14 size={12} />
        </span>
      </button>
      {/* Failure copy stays English (error-surface policy: not localized). */}
      {error !== null && <span className={css.error} role="status" title={error}>failed to exit plan mode</span>}
    </span>
  )
}
