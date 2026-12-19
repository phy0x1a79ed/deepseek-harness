/**
 * The `plan` projection unit (session-projection RFC's complete example): a
 * event fold over the session log. `command/run` records named `plan` with
 * recorded input set the candidate target (`off` → false, anything else →
 * true); `command/done` keeps successful candidates and drops failures;
 * `plan/mode` commits and clears a selection. `view` reports pending only while
 * an outstanding selection differs from the logged state.
 * `since` is the time of the event that began plan mode and `ended` how the
 * last exit says it ended. The state is thereby a pure replay quantity — a cold
 * fold answers it without the service's in-memory intent. Composition without
 * plan-mode has no `plan` key; unloading the fiber removes it (HMR safety).
 */

import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry, { agentEvents } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import SessionStore from '@deepseek-ai/dsh-session'
import type { Session } from '@deepseek-ai/dsh-session'
import { CallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import UserQuestionService from '@deepseek-ai/dsh-user-questions'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { CommandId } from '@deepseek-ai/dsh-commands/brand'
import PlanModeController, { EXIT_PLAN_MODE } from '@deepseek-ai/dsh-plan-mode'

interface Bench {
  ctx: Context
  session: Session
  values: () => Record<string, unknown>
}

async function harness(withPlanMode: boolean): Promise<Bench> {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(SystemPrompt, { persona: '' })
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(UserQuestionService)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SessionProjectionRegistry)
  if (withPlanMode) await ctx.plugin(PlanModeController, { section: 'plan policy' })
  const session = ctx.sessions.create()
  ctx.agents.register({ id: session.id, session, status: 'idle', ctx } as Agent)
  return {
    ctx,
    session,
    values: () => ctx.sessionProjections.snapshot(session).values,
  }
}

/** Append one logged /plan selection record (the executor's command/run shape). */
function runPlanCommand(session: Session, args: string, index: number): CommandId {
  const commandId = CommandId(`plan-proj-${String(index)}`)
  session.append('command/run', {
    commandId,
    name: 'plan',
    args,
    source: { kind: 'user' },
  })
  return commandId
}

/** Append the paired settlement for one projected plan command. */
function settlePlanCommand(session: Session, commandId: CommandId, kind: 'success' | 'error'): void {
  session.append('command/done', { commandId, kind })
}

/** Commit one plan/mode flip inside an open turn (the invariant's turn-enclosure rule). */
function commitPlanMode(session: Session, active: boolean, turn: number): void {
  session.append('turn/start', { turn })
  session.append('plan/mode', { active })
  session.append('turn/end', { turn, reason: { kind: 'completed' } })
}

describe('plan projection unit', () => {
  it('serves inactive/not-pending for the empty log', async () => {
    const bench = await harness(true)
    expect(bench.values()).toEqual({ plan: { active: false, pending: false } })
  })

  it('a logged /plan selection reads pending until plan/mode records it', async () => {
    const bench = await harness(true)
    const commandId = runPlanCommand(bench.session, '', 0)
    expect(bench.values().plan).toEqual({ active: false, pending: true })
    settlePlanCommand(bench.session, commandId, 'success')
    expect(bench.values().plan).toEqual({ active: false, pending: true })
    commitPlanMode(bench.session, true, 0)
    expect(bench.values().plan).toEqual({ active: true, pending: false, since: expect.any(Number) as number })
  })

  it('drops a plan selection when its command settles with an error', async () => {
    const bench = await harness(true)
    commitPlanMode(bench.session, true, 0)
    const commandId = runPlanCommand(bench.session, 'off', 0)
    expect(bench.values().plan).toMatchObject({ active: true, pending: true })
    settlePlanCommand(bench.session, commandId, 'error')
    expect(bench.values().plan).toMatchObject({ active: true, pending: false })
  })

  it('folds `off` args and non-plan commands correctly, and a matching selection is not pending', async () => {
    const bench = await harness(true)
    commitPlanMode(bench.session, true, 0)
    // Another command's record never touches plan state.
    bench.session.append('command/run', {
      commandId: CommandId('other-1'), name: 'compact', args: '', source: { kind: 'user' },
    })
    expect(bench.values().plan).toMatchObject({ active: true, pending: false })
    // A command lifecycle with omitted input carries no plan selection.
    bench.session.append('command/run', {
      commandId: CommandId('plan-no-input'), name: 'plan', source: { kind: 'user' },
    })
    expect(bench.values().plan).toMatchObject({ active: true, pending: false })
    runPlanCommand(bench.session, ' off', 1)
    expect(bench.values().plan).toMatchObject({ active: true, pending: true })
    commitPlanMode(bench.session, false, 1)
    expect(bench.values().plan).toMatchObject({ active: false, pending: false })
    // Selecting the already-committed state folds to not-pending (net zero).
    runPlanCommand(bench.session, 'off', 2)
    expect(bench.values().plan).toMatchObject({ active: false, pending: false })
  })

  it('a /plan message-argument selection targets plan mode', async () => {
    const bench = await harness(true)
    runPlanCommand(bench.session, ' sketch the refactor first', 0)
    expect(bench.values().plan).toEqual({ active: false, pending: true })
  })

  it('has no plan key when plan-mode is not composed', async () => {
    const bench = await harness(false)
    expect('plan' in bench.values()).toBe(false)
  })

  it('drops the key when the plan-mode fiber unloads (HMR safety)', async () => {
    const bench = await harness(false)
    const fiber = await bench.ctx.plugin(PlanModeController, { section: 'plan policy' })
    expect(bench.values().plan).toEqual({ active: false, pending: false })
    await fiber.dispose()
    expect('plan' in bench.values()).toBe(false)
  })

  it('cold replay recovers pending from the log alone (a fresh registry refolds it)', async () => {
    const bench = await harness(true)
    runPlanCommand(bench.session, '', 0)
    // A second registry over the same log (the cold-read shape): no service
    // memory involved, the fold alone answers {active:false, pending:true}.
    const cold = await harness(true)
    for (const event of bench.session.events) {
      if (event.type === 'command/run' || event.type === 'command/done' || event.type === 'plan/mode') {
        cold.session.append(event.type, event.data)
      }
    }
    expect(cold.values().plan).toEqual({ active: false, pending: true })
  })

  it('a log whose exit does not say how it ended replays with no ending, even after one that does', async () => {
    const { session, values } = await harness(true)
    session.append('plan/mode', { active: true })
    session.append('plan/mode', { active: false })
    expect(values().plan).toEqual({ active: false, pending: false, since: session.events[0]?.time })
    session.append('plan/mode', { active: true })
    session.append('plan/mode', { active: false, ended: 'approved' })
    session.append('plan/mode', { active: true })
    session.append('plan/mode', { active: false })
    expect(values().plan).not.toHaveProperty('ended')
  })

  /** A live session in plan mode with a running turn, its review, and the replay of its log in a fresh store. */
  async function reviewed() {
    const bench = await harness(true)
    const { ctx, session } = bench
    await ctx.plugin(CommandRuntime)
    await vi.waitFor(() => { expect(ctx.get('commands')).toBeDefined() })
    const agent = ctx.agents.get(session.id)!
    const signal = new AbortController().signal
    type Reply = (selected: string, custom?: string) => void
    let ask!: (reply: Reply) => void
    const review = new Promise<Reply>((resolve) => { ask = resolve })
    ctx.userQuestions.registerProvider({
      ask: () => new Promise((resolve) => {
        ask((selected, custom) => {
          resolve({ answers: [{ id: 'plan-review', selected: [selected], ...custom !== undefined && { custom } }] })
        })
      }),
    })
    session.append('plan/mode', { active: true })
    session.append('turn/start', { turn: 0 })
    return {
      session,
      values: bench.values,
      review,
      exit: () => ctx.tools.execute({
        callId: CallId('exit'), name: EXIT_PLAN_MODE, arguments: { plan: '# P' }, signal, agent,
      }),
      command: (line: string) => ctx.commands.execute(agent, line, [], signal),
      nextStep: () => agentEvents(ctx, agent).waterfall(
        'agent/pre-step',
        { messages: [createUserMessage({ content: [], source: { kind: 'user' } })], turn: 0, step: 1, signal },
        () => Promise.resolve({ kind: 'enter' as const, messages: [] }),
      ),
      async replayed() {
        const cold = await harness(true)
        const copy = cold.ctx.sessions.create(undefined, { seed: session.events })
        return cold.ctx.sessionProjections.snapshot(copy).values.plan
      },
    }
  }

  it('replays an approval, which a new plan mode keeps', async () => {
    const run = await reviewed()
    const since = run.session.events[0]?.time
    const call = run.exit()
    ;(await run.review)('Approve')
    expect((await call).isError).toBe(false)
    expect(run.values().plan).toEqual({ active: true, pending: false, since })
    await run.nextStep()
    expect(await run.replayed()).toEqual({ active: false, pending: false, since, ended: 'approved' })
    await run.command('/plan')
    await run.nextStep()
    const again = run.session.events.findLast(event => event.type === 'plan/mode')
    expect(again?.data).toEqual({ active: true })
    expect(await run.replayed()).toEqual({ active: true, pending: false, since: again?.time, ended: 'approved' })
    await run.command('/plan off')
    await run.nextStep()
    expect(await run.replayed()).toMatchObject({ active: false, ended: 'dropped' })
  })

  it('replays a `/plan off` with no review waiting as dropped, between turns and during one', async () => {
    for (const idle of [true, false]) {
      const run = await reviewed()
      if (idle) run.session.append('turn/end', { turn: 0, reason: { kind: 'completed' } })
      await run.command('/plan off')
      if (!idle) await run.nextStep()
      expect(await run.replayed()).toMatchObject({ active: false, pending: false, ended: 'dropped' })
    }
  })

  it('replays a `/plan off` while a review waits as dropped, and feedback alone as still planning', async () => {
    for (const off of [true, false]) {
      const run = await reviewed()
      const call = run.exit()
      const reply = await run.review
      if (off) await run.command('/plan off')
      reply('Keep planning', 'shorter')
      expect((await call).isError).toBe(true)
      await run.nextStep()
      const plan = await run.replayed()
      expect(plan).toMatchObject({ active: !off, pending: false })
      expect(plan?.ended).toBe(off ? 'dropped' : undefined)
    }
  })
})
