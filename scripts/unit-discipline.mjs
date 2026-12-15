#!/usr/bin/env node
/**
 * unit-discipline.mjs — the two prompt rows, mounted for real in one preset scope.
 *
 * check-patch.mjs proves the generated document says the right thing. This proves the
 * modules it names actually do it — and, for the two rows this bundle mounts, that they
 * land where the check says: the discipline after the methodology frame and before the
 * persona, and the role row mounted without a section of its own (it registers one per
 * teammate instead, so a Lead must not gain a duplicate).
 *
 * Checked:
 *   1. the methodology section and the discipline section each render exactly once;
 *   2. they order after the methodology slot and before the persona;
 *   3. each body is the file on disk, byte for byte;
 *   4. the role row contributes NO section in the preset scope — it acts per teammate;
 *   5. a scope that mounts neither row gets neither section (the rows are scope-local);
 *   6. the discipline carries no template hole (it is registered with interpolate:false).
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'

import * as Discipline from '../src/discipline.js'
import * as Role from '../src/role.js'
import * as Methodology from '../../dsh-qiushi-team/src/methodology.js'

const fromTools = createRequire(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-tools'))
const { createScope, scopeOf } = await import(pathToFileURL(fromTools.resolve('@deepseek-ai/dsh-scope')).href)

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

/** A persona section at the slot the shipped persona occupies, so ordering is observable. */
function persona(ctx) {
  return ctx.get('systemPrompt').section({
    name: 'test:persona',
    order: 0,
    interpolate: false,
    text: () => 'PERSONA',
  })
}

/**
 * Build a context with a preset scope that does or does not mount the rows.
 * @param options - which rows to mount
 * @returns the context and the scope key to assemble for
 */
async function harness({ mounted = true } = {}) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  // The persona lives in the OUTER scope, like the harness's own persona row: the sections
  // under test must order against a section they do not own.
  persona(ctx)
  let preset
  await ctx.plugin((inner) => {
    preset = createScope(inner, { name: 'qiushi-lead-preset' })
  })
  if (mounted) {
    await preset.ctx.plugin(Methodology)
    await preset.ctx.plugin(Discipline)
    await preset.ctx.plugin(Role)
  }
  return { ctx, key: scopeOf(preset.ctx) }
}

const DISCIPLINE_TEXT = readFileSync(new URL('../text/lead-discipline.md', import.meta.url), 'utf8').trim()
const METHODOLOGY_TEXT = readFileSync(new URL('../../dsh-qiushi-team/text/methodology.md', import.meta.url), 'utf8').trim()

await test('each section renders exactly once', async () => {
  const { ctx, key } = await harness()
  const sections = (await ctx.get('systemPrompt').assemble({ scope: key })).sections
  assert.equal(sections.filter(section => section.name === Discipline.SECTION_NAME).length, 1)
  assert.equal(sections.filter(section => section.name === Methodology.SECTION_NAME).length, 1)
})

await test('the discipline orders after the methodology frame and before the persona', async () => {
  const { ctx, key } = await harness()
  const order = (await ctx.get('systemPrompt').assemble({ scope: key })).sections.map(section => section.name)
  const at = order.indexOf(Discipline.SECTION_NAME)
  assert.ok(at !== -1, 'section missing: ' + order.join(','))
  assert.ok(at > order.indexOf(Methodology.SECTION_NAME), 'renders before the methodology: ' + order.join(','))
  assert.ok(at < order.indexOf('test:persona'), 'renders after the persona: ' + order.join(','))
})

await test('the rendered bodies are the files on disk', async () => {
  const { ctx, key } = await harness()
  const sections = (await ctx.get('systemPrompt').assemble({ scope: key })).sections
  assert.equal(sections.find(section => section.name === Discipline.SECTION_NAME).text, DISCIPLINE_TEXT)
  assert.equal(sections.find(section => section.name === Methodology.SECTION_NAME).text, METHODOLOGY_TEXT)
})

await test('the role row adds no section in the preset scope', async () => {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  let preset
  await ctx.plugin((inner) => { preset = createScope(inner, { name: 'lead-preset' }) })
  await preset.ctx.plugin(Discipline)
  const before = (await ctx.get('systemPrompt').assemble({ scope: scopeOf(preset.ctx) })).sections
  await preset.ctx.plugin(Role)
  const after = (await ctx.get('systemPrompt').assemble({ scope: scopeOf(preset.ctx) })).sections
  // It registers a section per TEAMMATE; a Lead that gained one would be reading the
  // member discipline.
  assert.equal(after.length, before.length, 'the role row changed the Lead prompt')
})

await test('a scope that mounts neither row gets neither section', async () => {
  const { ctx, key } = await harness({ mounted: false })
  const names = (await ctx.get('systemPrompt').assemble({ scope: key })).sections.map(section => section.name)
  assert.ok(!names.includes(Discipline.SECTION_NAME), 'leaked into: ' + names.join(','))
  assert.ok(!names.includes(Methodology.SECTION_NAME), 'leaked into: ' + names.join(','))
})

await test('the discipline carries no template hole', () => {
  assert.ok(!DISCIPLINE_TEXT.includes('${'), 'interpolate:false, so a hole would print literally')
})

process.stdout.write('\n' + passed + ' passed, ' + failures.length + ' failed\n')
if (failures.length > 0) process.exitCode = 1
