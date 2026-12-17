/**
 * Holds what each agent's SessionStart hook produced until the agent's first
 * model request, which waits for the hook to finish.
 * @module @deepseek-ai/dsh-hook-protocol/start-gate
 */

/** Per-agent store of pending start-hook contexts; see {@link createStartGate}. */
export interface StartGate<Key extends object, Context> {
  /**
   * Record one start-hook run. The run settles with its context, or `undefined` when it
   * produced none or failed; it must not reject.
   * @param key - the agent the hook ran for.
   * @param run - the hook run and its continuation.
   */
  begin(key: Key, run: Promise<Context | undefined>): void
  /**
   * Resolve once every start-hook run recorded for the agent has settled.
   * @param key - the agent about to make a model request.
   */
  settled(key: Key): Promise<void>
  /**
   * Remove and return the contexts the agent's settled runs produced, in settling order.
   * @param key - the agent whose step is entering.
   * @returns the contexts.
   */
  take(key: Key): Context[]
}

interface Pending<Context> {
  runs: Promise<void>[]
  contexts: Context[]
}

/**
 * Create a start gate. A bridge calls `begin` on session start, awaits `settled` in its pre-step
 * listener ahead of the model request, and folds `take` into the step it enters.
 * @returns the gate.
 */
export function createStartGate<Key extends object, Context>(): StartGate<Key, Context> {
  const pending = new WeakMap<Key, Pending<Context>>()
  return {
    begin(key, run) {
      const entry = pending.get(key) ?? { runs: [], contexts: [] }
      pending.set(key, entry)
      entry.runs.push(run.then((context) => { if (context !== undefined) entry.contexts.push(context) }))
    },
    async settled(key) {
      await Promise.allSettled(pending.get(key)?.runs ?? [])
    },
    take(key) {
      const entry = pending.get(key)
      pending.delete(key)
      return entry?.contexts ?? []
    },
  }
}
