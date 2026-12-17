import { describe, expect, it } from 'vitest'
import { createStartGate } from '../src/start-gate.ts'

describe('createStartGate', () => {
  it('hands over the contexts of settled runs once, and ignores a run that produced none', async () => {
    const gate = createStartGate<object, string>()
    const agent = {}
    gate.begin(agent, Promise.resolve('first'))
    gate.begin(agent, Promise.resolve(undefined))
    await gate.settled(agent)
    expect(gate.take(agent)).toEqual(['first'])
    expect(gate.take(agent)).toEqual([])
  })

  it('waits for a slow run, but an aborted signal releases the wait at once', async () => {
    const gate = createStartGate<object, string>()
    const agent = {}
    let finish!: (context: string) => void
    gate.begin(agent, new Promise<string>((resolve) => { finish = resolve }))
    const controller = new AbortController()
    let released = false
    const waiting = gate.settled(agent, controller.signal).then(() => { released = true })
    await Promise.resolve()
    expect(released).toBe(false)
    controller.abort()
    await waiting
    expect(released).toBe(true)
    finish('late')
    await gate.settled(agent)
    expect(gate.take(agent)).toEqual(['late'])
  })
})
