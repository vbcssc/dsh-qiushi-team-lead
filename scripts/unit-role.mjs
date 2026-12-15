#!/usr/bin/env node
/**
 * unit-role.mjs — the teammate discipline swap, exercised against a real prompt assembly.
 *
 * check-patch.mjs proves the generated document says the right thing. This proves the
 * `./role` row actually swaps the text at runtime, which is the only claim this bundle
 * makes that a static check cannot settle.
 *
 * The harness reproduces the real relationship, not a convenient one:
 *
 *   preset scope (the Lead preset a `spawn_teammate` child inherits)
 *     └── teammate scope (the child's own `agent.ctx`, bound as a child scope)
 *
 * `createScope` does not nest scopes by plugin nesting; a parent link is explicit
 * (`bindScopeParent`). An earlier probe built sibling scopes and reported "shadowing
 * confirmed" while the child had never seen the Lead section at all — so every test here
 * asserts the BEFORE state first. A test that only checks the AFTER state passes on a
 * harness where nothing was inherited.
 *
 * Checked:
 *   1. the child inherits the Lead section before the swap (the premise);
 *   2. after the swap exactly one section carries the name, and its body is the member
 *      discipline printed from disk;
 *   3. the Lead's own scope keeps the Lead text — the failure direction that inverts the
 *      preset;
 *   4. a non-teammate subagent is left alone;
 *   5. a teammate of a DIFFERENT Lead preset is left alone;
 *   6. the row is idempotent: a second `agent/created` for the same agent does not throw
 *      and does not duplicate the section (the resume path fires it twice, and a duplicate
 *      registration in one scope is a hard rejection);
 *   7. the shipped texts are different, so a passing test means something.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'

import * as Role from '../src/role.js'
import * as LeadDiscipline from '../src/discipline.js'
import * as MemberDiscipline from '../../dsh-qiushi-team-member/src/discipline.js'

const fromTools = createRequire(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-tools'))
const { createScope, scopeOf, bindScopeParent, scopeTarget } = await import(
  pathToFileURL(fromTools.resolve('@deepseek-ai/dsh-scope')).href)

const LEAD_TEXT = readFileSync(new URL('../text/lead-discipline.md', import.meta.url), 'utf8').trim()
const MEMBER_TEXT = readFileSync(new URL('../../dsh-qiushi-team-member/text/member-discipline.md', import.meta.url), 'utf8').trim()

let passed = 0
const failures = []

async function test(label, body) {
  try {
    await body()
    passed += 1
    process.stdout.write('PASS ' + label + '\n')
  } catch (error) {
    const line = 'FAIL ' + label + ' - ' + error.message
    failures.push(line)
    process.stdout.write(line + '\n')
  }
}

/**
 * Build a context plus a fake Team service, so the role row's gates can be driven.
 * @param options - the preset id the fake preset registry reports for the Lead scope
 * @returns the context, the Lead preset scope key, and a factory for children
 */
async function harness({ leadPreset = Role.LEAD_PRESET_ID } = {}) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)

  // The Lead preset scope, carrying the Lead discipline exactly as the patch mounts it.
  let preset
  await ctx.plugin((inner) => { preset = createScope(inner, { name: 'lead-preset' }) })
  await preset.ctx.plugin(LeadDiscipline)
  const presetKey = scopeOf(preset.ctx)
  // The Lead agent itself: the `root` a teammate's membership points at. The ownership
  // gate reads `composedPreset(root.ctx)`, so this is the object that must carry the
  // preset scope.
  const lead = { id: 'lead-session', ctx: preset.ctx, session: { header: {} } }

  /**
   * Create a child scope under a preset and give it a fake Agent identity.
   * @param options - what the Team service should report about this child
   * @returns the fake agent and its scope key
   */
  const child = async ({ role }) => {
    // Both halves of the real relationship, because each one hid a different bug when
    // modelled alone:
    //
    //   · the ctx is keyed by the AGENT OBJECT (as `createScope(loopCtx, this)` does), so a
    //     preset-scope listener cannot see its events;
    //   · its key is bound to the PRESET key, which is what `composeFrom` -> `join` ->
    //     `bindScopeParent(childKey, generation.key)` does, so it inherits the preset's
    //     sections. Without this link the child inherits nothing and the swap has nothing
    //     to shadow — a harness that skipped it reported "shadowing works" for the wrong
    //     reason.
    const agent = {
      id: 'child-' + Math.random().toString(36).slice(2),
      session: { header: { parentSession: lead.id } },
    }
    const scope = createScope(ctx, agent)
    agent.ctx = scope.ctx
    bindScopeParent(scopeOf(agent.ctx), presetKey)
    // Services must be PROVIDED, not assigned: `ctx.get(name)` reads Cordis's service
    // registry, so `ctx.agentTeams = {...}` is invisible to the row under test — which
    // then stands down quietly by design, and a test would read that as "the swap did not
    // happen" rather than "the harness never installed the service".
    ctx.provide('agentTeams', {
      // The Team service answers for this agent only; every other agent has no membership.
      tryMembership: (candidate) => (candidate === agent ? role : undefined),
    })
    ctx.provide('agentPresets', {
      // The preset registry reports the Lead's preset for the Lead's scope, nothing else.
      composedPreset: (candidate) => (candidate === preset.ctx ? leadPreset : undefined),
    })
    return { agent, key: scopeOf(agent.ctx), lead }
  }

  return { ctx, presetKey, lead, child }
}

/** Read the sections carrying the shared role name, for one scope. */
async function roleSections(ctx, key) {
  return (await ctx.get('systemPrompt').assemble({ scope: key })).sections
    .filter(section => section.name === Role.SECTION_NAME)
}

await test('the shipped texts differ, so a swap can be observed at all', () => {
  assert.notEqual(LEAD_TEXT, MEMBER_TEXT)
  assert.equal(Role.SECTION_NAME, LeadDiscipline.SECTION_NAME)
  assert.equal(Role.SECTION_NAME, MemberDiscipline.SECTION_NAME)
  assert.equal(Role.SECTION_ORDER, MemberDiscipline.SECTION_ORDER)
})

await test('the child inherits the Lead section before the row acts (the premise)', async () => {
  const { ctx, lead, child } = await harness()
  const { key } = await child({ role: { role: 'teammate', name: 'w1', root: lead } })
  const before = await roleSections(ctx, key)
  // Asserted BEFORE the swap on purpose: a test that only checks "after" also passes on a
  // harness where nothing was inherited, which is exactly how the delivery bug survived.
  assert.equal(before.length, 1, 'inherited ' + before.length + ' sections')
  assert.equal(before[0].text, LEAD_TEXT)
})

await test('a teammate gets exactly one role section, carrying the member text', async () => {
  const { ctx, lead, child } = await harness()
  // `root` is the real Lead agent, so the ownership gate reads `composedPreset(lead.ctx)`.
  const { agent, key } = await child({ role: { role: 'teammate', name: 'w1', root: lead } })

  Role.apply(ctx)
  // `apply` subscribes to `agent/created`; a real Team spawn announces the child, and the
  // announcement carries `{ agent }` — not the agent itself.
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })

  const after = await roleSections(ctx, key)
  assert.equal(after.length, 1, 'the swap must not duplicate the section')
  assert.equal(after[0].text, MEMBER_TEXT)
})

await test('the Lead scope keeps the Lead text', async () => {
  const { ctx, presetKey, lead, child } = await harness()
  const { agent } = await child({ role: { role: 'teammate', name: 'w1', root: lead } })
  Role.apply(ctx)
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  const leadSections = await roleSections(ctx, presetKey)
  assert.equal(leadSections.length, 1)
  assert.equal(leadSections[0].text, LEAD_TEXT)
})

await test('a non-teammate child is left alone', async () => {
  const { ctx, child } = await harness()
  const { agent, key } = await child({ role: undefined })
  Role.apply(ctx)
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  const after = await roleSections(ctx, key)
  assert.equal(after.length, 1)
  assert.equal(after[0].text, LEAD_TEXT, 'an ordinary subagent must keep the inherited text')
})

await test('a teammate of another Lead preset is left alone', async () => {
  const { ctx, lead, child } = await harness({ leadPreset: 'someone-else' })
  const { agent, key } = await child({ role: { role: 'teammate', name: 'w1', root: lead } })
  Role.apply(ctx)
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  const after = await roleSections(ctx, key)
  assert.equal(after.length, 1)
  assert.equal(after[0].text, LEAD_TEXT, 'a teammate of another Lead preset must be left alone')
})

await test('a second announcement does not duplicate or throw', async () => {
  const { ctx, lead, child } = await harness()
  const { agent, key } = await child({ role: { role: 'teammate', name: 'w1', root: lead } })
  Role.apply(ctx)
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  // The resume path re-announces; a duplicate registration in one scope is rejected
  // outright, so the row must dedupe rather than retry.
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'resume' })
  const after = await roleSections(ctx, key)
  assert.equal(after.length, 1)
  assert.equal(after[0].text, MEMBER_TEXT)
})

await test('a missing Team service is a no-op, not a crash', async () => {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  let scope
  await ctx.plugin((inner) => { scope = createScope(inner, { name: 'orphan' }) })
  const agent = { id: 'orphan', ctx: scope.ctx, session: { header: {} } }
  Role.apply(ctx)
  await ctx.serial(scopeTarget(agent, agent), 'agent/created', { agent, source: 'startup' })
  assert.equal((await roleSections(ctx, scopeOf(scope.ctx))).length, 0)
})

process.stdout.write('\n' + passed + ' passed, ' + failures.length + ' failed\n')
if (failures.length > 0) process.exitCode = 1
