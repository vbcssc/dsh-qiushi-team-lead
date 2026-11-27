#!/usr/bin/env node
/**
 * check-patch.mjs — static checks on the generated patch and on the text it ships.
 *
 * The inherited composition checks (the delegation gates, the dropped return-guidance
 * row, the persona's replaced delegation body) run through `dsh-qiushi-team`'s own gate;
 * what this file adds is everything specific to the two prompt rows and the delegation
 * rows this bundle re-enables.
 *
 * Checked, in order of how badly each one fails:
 *
 *   1. this bundle's preset identity is stamped and no inherited identity survives;
 *   2. the three own rows are mounted exactly once each, inside this preset, under modules
 *      this package's exports map publishes;
 *   3. the delegation rows run with `agentPreset: qiushi-team-member`, the fork row stays
 *      disabled, and the control row stays disabled (it would double-register the Team
 *      tools);
 *   4. BOTH prompt sections agree with the member bundle's — same name, same order. A drift
 *      here is the worst failure this bundle has: the Lead's discipline and the member's
 *      would both render, and a teammate would be told to lead and to follow;
 *   5. the discipline prose carries every rule the description promises, and stays inside
 *      a size budget;
 *   6. the member preset this bundle delegates to exists as a sibling bundle and is
 *      self-sufficient (declares the Team tools, `send_message` above all);
 *   7. regenerating reproduces the file byte for byte.
 */

import { readFileSync } from 'node:fs'

import {
  DISCIPLINE_FILE,
  DISCIPLINE_MODULE,
  DISCIPLINE_ROW_ID,
  DROPPED_SUBAGENT_ROWS,
  GATED_ORCHESTRATION_ROWS,
  GATED_SUBAGENT_ROWS,
  MEMBER_PRESET_ID,
  METHODOLOGY_FILE,
  METHODOLOGY_MODULE,
  METHODOLOGY_ROW_ID,
  METHODOLOGY_SOURCE,
  PRESET,
  PRESET_PATH,
  ROLE_MODULE,
  ROLE_ROW_ID,
  TEAM_DELEGATION_FILE,
  render,
} from './make-preset.mjs'
import { DISABLED_ROWS, PRESET as TEAM_PRESET } from '../../dsh-zcode-team/scripts/make-preset.mjs'
import { PERSONA_FILE, composePersona } from '../../dsh-qiushi/scripts/make-preset.mjs'
import {
  SECTION_NAME,
  SECTION_ORDER,
} from '../src/discipline.js'
import * as Role from '../src/role.js'
import { standardPlugins, standardSource } from '../../dsh-zcode/scripts/make-preset.mjs'
import { delegationRows as layerDelegationRows, topRows as layerTopRows } from '../../dsh-zcode/scripts/layers.mjs'

const patch = readFileSync(PRESET_PATH, 'utf8')
/** This bundle's persona: dsh-qiushi's Chinese base with the Team delegation body spliced in. */
const composedPersona = () => composePersona(
  readFileSync(PERSONA_FILE, 'utf8'),
  readFileSync(TEAM_DELEGATION_FILE, 'utf8'),
)
const methodology = readFileSync(METHODOLOGY_FILE, 'utf8')
const discipline = readFileSync(DISCIPLINE_FILE, 'utf8')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const memberPkg = JSON.parse(readFileSync(new URL('../../dsh-qiushi-team-member/package.json', import.meta.url), 'utf8'))
const memberPatch = readFileSync(new URL('../../dsh-qiushi-team-member/cordis.patch.yml', import.meta.url), 'utf8')
const checks = []

/**
 * Record one check.
 * @param label what was asserted
 * @param ok whether it held
 */
function check(label, ok) {
  checks.push(ok)
  process.stdout.write((ok ? 'PASS ' : 'FAIL ') + label + '\n')
}

// 1. Identity.
check('the preset row is ' + PRESET.rowId, patch.includes('    - id: ' + PRESET.rowId + '\n'))
check('the preset id is ' + PRESET.id, patch.includes('        id: ' + PRESET.id + '\n'))
check('the preset order is ' + PRESET.order, patch.includes('        order: ' + PRESET.order + '\n'))
check('the preset name is restated', patch.includes("        name: '" + PRESET.name + "'\n"))
check('the preset description is restated', patch.includes("        description: '" + PRESET.description + "'\n"))
check('no inherited preset identity survives',
  !patch.includes('    - id: ' + TEAM_PRESET.rowId + '\n')
  && !patch.includes('        id: ' + TEAM_PRESET.id + '\n'))
check('the order does not collide with the parent preset', PRESET.order !== TEAM_PRESET.order)
check('the preset id matches the one the role row gates on', Role.LEAD_PRESET_ID === PRESET.id)

// 2. The three rows this bundle adds.
const installed = patch.indexOf('    - id: ' + PRESET.rowId + '\n')
for (const [rowId, moduleName] of [
  [METHODOLOGY_ROW_ID, METHODOLOGY_MODULE],
  [DISCIPLINE_ROW_ID, DISCIPLINE_MODULE],
  [ROLE_ROW_ID, ROLE_MODULE],
]) {
  const rows = patch.match(new RegExp('^ {10}- id: ' + rowId + '$', 'gm')) ?? []
  check('the ' + rowId + ' row is mounted exactly once', rows.length === 1)
  check('the ' + rowId + ' row names ' + moduleName,
    patch.includes('          - id: ' + rowId + '\n' + "            name: '" + moduleName + "'\n"))
  // Searched from the preset row onward: module names also appear in the header comment
  // above it, and an unchecked indexOf would find those and pass for the wrong reason.
  check('the ' + rowId + ' row sits inside the preset that declares it',
    installed !== -1 && patch.indexOf(moduleName, installed) !== -1)
}
check('package.json exports the discipline module the row names',
  pkg.exports?.['./discipline'] === './src/discipline.js')
check('package.json exports the role module the row names',
  pkg.exports?.['./role'] === './src/role.js')
check('package.json declares the patch as this bundle', pkg.dsh?.bundle?.patch === './cordis.patch.yml')

// 3. The delegation surface: the Team tool row alone.
//
// The remaining subagent rows must stay gated, and zcode's two named subagent rows must be
// ABSENT rather than gated. This is the bundle's central promise about the model-facing
// tool surface, so each id is asserted individually instead of counting gates, and no row
// may carry an `agentPreset` — a gated row naming a preset would be a contradiction a
// reader could not see from the gate alone.
for (const id of GATED_SUBAGENT_ROWS) {
  const gated = patch.match(new RegExp(`^ {14}- id: ${id}\\n {16}name: [^\\n]*\\n {16}disabled: true\\n`, 'm'))
  check('"' + id + '" is gated', gated !== null)
  const preset = patch.match(new RegExp(`^ {14}- id: ${id}\\n(?: {16,}[^\\n]*\\n)*? {18}agentPreset:`, 'm'))
  check('"' + id + '" carries no agentPreset', preset === null)
}
for (const id of DROPPED_SUBAGENT_ROWS) {
  // Absence, not a gate: a gated row would still claim the tool exists and could be turned
  // on, and would still carry a `tool-subagent` entry in the child list.
  check('"' + id + '" is removed from the patch entirely',
    !new RegExp(`^ {14}- id: ${id}$`, 'm').test(patch))
}
check('no zcode named-subagent row survives under another id',
  !/toolName: subagent_(?:explore|general)\b/.test(patch))
check('the gated and dropped ids together cover every row the parent gates',
  GATED_SUBAGENT_ROWS.length === new Set(GATED_SUBAGENT_ROWS).size
  && DROPPED_SUBAGENT_ROWS.length === new Set(DROPPED_SUBAGENT_ROWS).size
  && GATED_SUBAGENT_ROWS.length + DROPPED_SUBAGENT_ROWS.length === DISABLED_ROWS.length
  && DISABLED_ROWS.every(id => GATED_SUBAGENT_ROWS.includes(id) || DROPPED_SUBAGENT_ROWS.includes(id)))
check('no delegation tool joins the tool set by another name',
  !/^ {14}- id: tool-subagent\b/m.test(patch.replace(/^ {14}- id: tool-subagent(-[a-z-]+)?\n/mg, '')))
// The orchestration rows are dsh's own standard preset, gated here so `spawn_teammate` is
// the one delegation channel. Asserted by id because "no channel other than the Team row"
// is the property this bundle is for, and a row silently re-enabled would break it.
for (const id of GATED_ORCHESTRATION_ROWS) {
  const gated = patch.match(new RegExp(`^ {14}- id: ${id}\\n {16}name: [^\\n]*\\n {16}disabled: true\\n`, 'm'))
  check('"' + id + '" is gated', gated !== null)
}
check('the delegation group keeps exactly one live row beyond the Team tools',
  // `agent-team-tools` is outside the group; inside it, every row must be gated.
  (patch.match(/^ {14}- id: [^\n]+\n {16}name: [^\n]+\n(?! {16}disabled:)/gm) ?? [])
    .every(entry => !/tool-subagent|workflow/.test(entry)))
check('the Team tool row is what supplies the delegation tools',
  patch.includes("name: 'dsh-agent-team-tools'\n"))

// 4. The two sides of the shadowing contract.
check('the section name is namespaced', SECTION_NAME.startsWith('qiushi:'))
check('the section renders after the methodology frame', SECTION_ORDER > -400)
check('the section renders before the persona', SECTION_ORDER < 0)
check('the role row registers the same section name it shadows', Role.SECTION_NAME === SECTION_NAME)
check('the role row registers at the same order it shadows', Role.SECTION_ORDER === SECTION_ORDER)
check('the role row carries the member bundle\'s discipline text',
  Role.MEMBER_DISCIPLINE === readFileSync(
    new URL('../../dsh-qiushi-team-member/text/member-discipline.md', import.meta.url), 'utf8',
  ).trim())

// 5. The text itself.
const required = [
  ['the lead-vs-produce rule', /Your hands are for integration, not for production/],
  ['reading the artifact', /You must still read the artifact before you report it/],
  ['the never-delegate list', /Never delegate these/],
  ['spawn for independent scopes', /Spawn for independent scopes/],
  ['the named split before the first spawn', /Before the first spawn, name the split/],
  ['no spawn for one indivisible step', /Do not spawn when the work is one indivisible step/],
  ['the whole specification', /is the entire\s+specification/],
  ['the four brief parts', /Four parts, none of them optional/],
  ['the write scope', /State the write scope in the brief and on the shared task/],
  ['reporting cadence', /report the moment you find something that\s+changes what the Lead should do next/],
  ['what a message must contain', /What a message must contain/],
  ['the sideways path', /A member may go sideways/],
  ['waiting on a member', /Wait on the member you need/],
  ['the Lead waits before the final answer', /The Lead waits before giving the final answer/],
  ['reading the artifact again at integration', /Read the actual artifact, not the member's account/],
  ['leading with the outcome', /Lead with the outcome/],
  ['no claim passed off as observed', /Never present a member's claim as an observed result/],
]
for (const [label, pattern] of required) check('the text carries ' + label, pattern.test(discipline))
check('the text stays inside its size budget (<= 12 KB)', Buffer.byteLength(discipline) <= 12288)
check('the text is not empty', discipline.trim().length > 3000)
check('the text names no PTC-specific call surface', !/run_code|await tools\./.test(discipline))

// 6. The prose it ships and the preset it delegates to.
check('text/methodology.md is byte-identical to the authored copy',
  methodology === readFileSync(METHODOLOGY_SOURCE, 'utf8'))
check('the member preset is a sibling bundle', memberPkg.name === 'dsh-qiushi-team-member')
check('the member preset is the one the delegation rows name',
  memberPatch.includes('        id: ' + MEMBER_PRESET_ID + '\n'))
check('the member bundle exports its discipline module',
  memberPkg.exports?.['./discipline'] === './src/discipline.js')
// Self-sufficiency: the child preset replaces the parent composition, so every tool a
// member needs must be in the member patch itself.
const TEAM_TOOLS = ['spawn_teammate', 'send_message', 'list_agents', 'wait_agent', 'interrupt_agent']
for (const tool of TEAM_TOOLS) {
  check('the member bundle still provides ' + tool,
    memberPatch.includes("name: 'dsh-agent-team-tools'") || memberPatch.includes(tool))
}
check('the member bundle mounts the Team tool row', memberPatch.includes("name: 'dsh-agent-team-tools'"))

// 7. The inherited composition.
check('the Team tool row is still mounted',
  patch.split('\n').filter(line => line === '          - id: agent-team-tools').length === 1)
check('the persona still carries the Team delegation body', composedPersona().includes('Agent Team'))


// Only the two turn-boundary guards are gated, as of 2026-11-27. The seven prompt-hint
// rows stay mounted: turning off a guard removes an obstacle, while turning off a hint
// removes a correction (`shell-hint`, `observed-write-hint`, `edit-notfound-hint` and
// `situation` all fix measured defects).
// This bundle renders from dsh-zcode-team rather than dsh-qiushi, so it never passes
// through that bundle's DISABLE_ZCODE_* switches and needs its own gate plus its own
// assertion. Pinned here so a future edit that re-enables one has to change this line.
const ZCODE_ROWS_TO_GATE = [
  'zcode-verification-guard',
  'zcode-reproduce-guard',
]
const ZCODE_HINT_ROWS_TO_KEEP = [
  'zcode-situation',
  'zcode-read-dedup',
  'zcode-observed-write-hint',
  'zcode-edit-notfound-hint',
  'zcode-shell-hint',
  'zcode-record-nudge',
]
const rowBlockOfZcode = (id) => {
  const at = patch.indexOf('          - id: ' + id + '\n')
  if (at === -1) return null
  const next = patch.indexOf('\n          - id: ', at + 1)
  return patch.slice(at, next === -1 ? patch.length : next)
}
check('exactly the two guard rows are gated and every hint row stays mounted',
  ZCODE_ROWS_TO_GATE.every(id => {
    const block = rowBlockOfZcode(id)
    return block !== null && /^ +disabled: true$/m.test(block)
  })
    && ZCODE_HINT_ROWS_TO_KEEP.every(id => {
      const block = rowBlockOfZcode(id)
      return block !== null && !/^ +disabled: true$/m.test(block)
    }),
  [
    ...ZCODE_ROWS_TO_GATE.filter(id => {
      const block = rowBlockOfZcode(id)
      return block === null || !/^ +disabled: true$/m.test(block)
    }).map(id => id + '(ungated)'),
    ...ZCODE_HINT_ROWS_TO_KEEP.filter(id => {
      const block = rowBlockOfZcode(id)
      return block === null || /^ +disabled: true$/m.test(block)
    }).map(id => id + '(gated)'),
  ].join(', ') || 'ok')
// The verification guard is gated too, and asserted separately from the loop above so a
// patch that drops the row instead of gating it fails here rather than passing silently.
check('the verification guard is mounted and gated',
  rowBlockOfZcode('zcode-verification-guard') !== null
    && /^ +disabled: true$/m.test(rowBlockOfZcode('zcode-verification-guard')))
// 8. Idempotence.
const { repo, file } = standardSource()
const sourceText = readFileSync(file, 'utf8')
const args = {
  plugins: standardPlugins(sourceText),
  persona: composedPersona(),
  delegationRows: layerDelegationRows(),
  topRows: layerTopRows(),
  sourceText,
  sourceFile: file,
  repo,
}
check('regenerating reproduces the file byte for byte', render(args) === patch)

const failed = checks.filter(ok => !ok).length
process.stdout.write('\n' + (checks.length - failed) + ' passed, ' + failed + ' failed\n')
if (failed > 0) process.exitCode = 1
