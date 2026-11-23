#!/usr/bin/env node
/**
 * census.mjs — WHERE must the role row listen to see a teammate's `agent/created`?
 *
 * This is the one question `src/role.js` depends on that no static check can answer, and
 * the first version of that row got it wrong. Evidence from the harness source:
 *
 *   · the registry dispatches with `scopeTarget(agent, agent)`, so the routing key is the
 *     AGENT OBJECT itself (`core/agent/src/index.ts:489`, `core/agent/src/dispatch.ts:95`);
 *   · an agent's `ctx` is `createScope(loopCtx, this).ctx` — the same agent object is the
 *     scope key (`core/agent-loop/src/agent.ts:147`), and it has NO parent binding;
 *   · the carrier filter admits a listener only when its scope tag is on the routing key's
 *     ancestor chain (`core/scope/src/index.ts:172-186`), and that chain is just the agent;
 *   · every shipped listener of this event therefore uses `{ global: true }` or a root ctx
 *     (`session-controller/src/state/listener.ts:46`, `file-reference-local/src/index.ts:93`).
 *
 * So a listener mounted on a PRESET scope cannot see a child agent's creation. The row has
 * to listen globally and gate on membership instead. These tests pin that, so the wrong
 * shape cannot come back unnoticed.
 */

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'

const fromTools = createRequire(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-tools'))
const { createScope, scopeOf, bindScopeParent, scopeTarget, scopeChainOf, carrierKeyOf } = await import(
  pathToFileURL(fromTools.resolve('@deepseek-ai/dsh-scope')).href)

let passed = 0
const failures = []
async function test(label, body) {
  try { await body(); passed += 1; process.stdout.write('PASS ' + label + '\n') }
  catch (e) { failures.push(label); process.stdout.write('FAIL ' + label + ' - ' + e.message + '\n') }
}

/**
 * Build an agent the way the real loop does: its ctx IS its own scope, keyed by the agent
 * object, with no parent binding — plus an unrelated preset scope to listen from.
 * @returns the pieces each test needs.
 */
async function harness() {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, {})

  // An unrelated preset scope, like the Lead preset the row is mounted in.
  let preset
  await ctx.plugin((c) => { preset = createScope(c, { name: 'lead-preset' }) })

  // The agent: ctx keyed by the agent object, exactly as `createScope(loopCtx, this)` does.
  const agent = { id: 'teammate-1', session: { header: {} } }
  const scope = createScope(ctx, agent)
  agent.ctx = scope.ctx

  return { ctx, preset, agent, agentKey: scopeOf(agent.ctx), presetKey: scopeOf(preset.ctx) }
}

await test('the agent scope key IS the agent object (not a separate key)', async () => {
  const { agent, agentKey } = await harness()
  assert.equal(agentKey, agent)
})

await test('the agent scope chain does not contain any preset scope', async () => {
  const { agentKey, presetKey } = await harness()
  assert.ok(!scopeChainOf(agentKey).includes(presetKey), 'if this ever becomes true the scoped shape would work')
})

await test('the carrier routes on the agent object, not on a scope key', async () => {
  const { agent } = await harness()
  assert.equal(carrierKeyOf(scopeTarget(agent, agent)), agent)
})

await test('a PRESET-scope listener does NOT receive a child agent/created', async () => {
  const { ctx, preset, agent } = await harness()
  const seen = []
  preset.ctx.on('agent/created', (p) => { seen.push(p?.agent?.id) })
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  // Pinned as a REGRESSION GUARD: the first implementation of the role row relied on this
  // very delivery, and it silently never fired.
  assert.deepEqual(seen, [], 'scoped delivery now works — revisit the global listener')
})

await test('a GLOBAL listener DOES receive a child agent/created', async () => {
  const { ctx, preset, agent } = await harness()
  const seen = []
  // Mounted through a plugin in the preset scope, but subscribed globally: this is the
  // shape the role row must use, because the mount location is the preset while the
  // visibility has to be process-wide.
  await preset.ctx.plugin({
    name: 'role-like-row',
    apply(c) {
      c.on('agent/created', (p) => { seen.push(p?.agent?.id) }, { global: true })
    },
  })
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  assert.deepEqual(seen, ['teammate-1'])
})

await test('the global payload carries { agent }, so the row must read payload.agent', async () => {
  const { ctx, preset, agent } = await harness()
  let payload
  await preset.ctx.plugin({
    name: 'payload-probe',
    apply(c) { c.on('agent/created', (p) => { payload = p }, { global: true }) },
  })
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  assert.equal(payload?.agent, agent)
})

await test('a globally-subscribed row can still read the teammate services off its ctx', async () => {
  const { ctx, agent, preset } = await harness()
  await ctx.plugin({ name: 'svc', apply(c) {
    c.provide('agentTeams', { tryMembership: () => ({ role: 'teammate', name: 'w1' }) })
    c.provide('agentPresets', { composedPreset: () => 'qiushi-team-lead' })
  }})
  const seen = []
  await preset.ctx.plugin({
    name: 'services-probe',
    apply(c) {
      c.on('agent/created', (p) => {
        const teams = c.get('agentTeams')
        const presets = c.get('agentPresets')
        seen.push(teams?.tryMembership(p.agent)?.role, presets?.composedPreset(p.agent.ctx))
      }, { global: true })
    },
  })
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  assert.deepEqual(seen, ['teammate', 'qiushi-team-lead'])
})

process.stdout.write('\n' + passed + ' passed, ' + failures.length + ' failed\n')
if (failures.length > 0) process.exitCode = 1
