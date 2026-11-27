#!/usr/bin/env node
/**
 * make-preset.mjs — the ONLY writer of this bundle's cordis.patch.yml.
 *
 * This bundle is `dsh-qiushi-team` with two changes:
 *
 * 1. A prompt row mounting `src/discipline.js` — the team-lead discipline at -395.
 * 2. A `./role` row, which gives a `spawn_teammate` teammate the member discipline by
 *    shadowing the inherited Lead section.
 *
 * ## Why the five delegation rows stay switched off
 *
 * The Team tool row is the ONE delegation channel here, exactly as in the parent bundle.
 * Three separate subagent tools — `subagent`, `subagent_explore`, `subagent_general` — all
 * running the same member preset are not three capabilities, they are three names for one,
 * and the model has no basis for choosing among them. Fewer, unambiguous channels is the
 * point: a Lead that must decide between "spawn a teammate" and "spawn a subagent" is
 * deciding about the harness instead of about the work.
 *
 * `tool-subagent-control` must stay off regardless: it registers `send_message` /
 * `interrupt_agent` / `list_agents`, which the Team row already provides, so enabling both
 * would double-register those names.
 *
 * `tool-subagent-fork` must stay off for a second reason: the fork provider declares
 * `agentPreset: false` and `inheritsParentContext: true`, so a preset request on it is
 * rejected with `UNSUPPORTED_CAPABILITY` rather than honoured.
 *
 * ## What this costs
 *
 * `qiushi-team-member` is then reachable only through the `qiushi-team-role` shadowing
 * path, not by mounting as an independent child preset. A teammate still gets the member
 * discipline; what no longer exists is a way to spawn a worker that runs that preset for
 * real. That is the deliberate trade: one channel, one discipline swap.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PRESET as TEAM_PRESET,
  render as renderTeam,
} from '../../dsh-zcode-team/scripts/make-preset.mjs'
// The persona base and the delegation-body splicer come from dsh-qiushi: it authors the
// Chinese text, and its anchors are the ones that text actually contains.
import { PERSONA_FILE, composePersona } from '../../dsh-qiushi/scripts/make-preset.mjs'
import { standardPlugins, standardSource } from '../../dsh-zcode/scripts/make-preset.mjs'
import { delegationRows as layerDelegationRows, topRows as layerTopRows } from '../../dsh-zcode/scripts/layers.mjs'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const PRESET_PATH = join(ROOT, 'cordis.patch.yml')
/** The methodology prose this bundle ships; a copy of the authored file below. */
export const METHODOLOGY_FILE = join(ROOT, 'text', 'methodology.md')
/**
 * The one authored copy, shared by every qiushi bundle.
 *
 * It lives in `dsh-qiushi` because that bundle authors the Chinese text; before the
 * translation the authority was `dsh-qiushi-ptc-team`, whose copy is now a stale English
 * generation that nothing rewrites.
 */
export const METHODOLOGY_SOURCE = resolve(ROOT, '..', 'dsh-qiushi', 'text', 'methodology.md')
/** The Team delegation prose, authored in dsh-qiushi next to the persona it replaces a section of. */
export const TEAM_DELEGATION_FILE = resolve(ROOT, '..', 'dsh-qiushi', 'text', 'persona-delegation-team.md')
/** The Lead discipline prose this bundle ships. */
export const DISCIPLINE_FILE = join(ROOT, 'text', 'lead-discipline.md')

/** Preset identity this bundle contributes. */
export const PRESET = {
  rowId: 'preset-qiushi-team-lead',
  id: 'qiushi-team-lead',
  // One past the Team preset, so the picker lists this mode after its parent.
  order: TEAM_PRESET.order + 2,
  name: '求是 Team Lead 模式',
  description: '求是方法论 + team-lead 纪律：自己的活是整合、派活前先定分片与验收、简报四件套、被派出去的人拿到的是 team-member 纪律。委派只有一条通道：spawn_teammate。',
}

/** Row ids of the two prompt rows this bundle mounts. */
export const METHODOLOGY_MODULE = 'dsh-qiushi-team/methodology'
export const METHODOLOGY_ROW_ID = 'qiushi-methodology'
export const DISCIPLINE_MODULE = 'dsh-qiushi-team-lead/discipline'
export const DISCIPLINE_ROW_ID = 'qiushi-lead-discipline'
export const ROLE_MODULE = 'dsh-qiushi-team-lead/role'
export const ROLE_ROW_ID = 'qiushi-team-role'

/** The preset a delegated worker runs; still the id the role row swaps text for. */
export const MEMBER_PRESET_ID = 'qiushi-team-member'

/**
 * Delegation rows this bundle requires to stay GATED.
 *
 * Named explicitly rather than inherited from the parent's list so the intent is visible
 * here: this bundle delegates through the Team tool row alone, and a future change that
 * re-enables any of these would be a decision about the model-facing tool surface, not a
 * detail. `scripts/check-patch.mjs` asserts every one of them still carries
 * `disabled: true`, and that none gained an `agentPreset`.
 */
export const GATED_SUBAGENT_ROWS = [
  'tool-subagent-control',
  'tool-subagent',
  'tool-subagent-fork',
]

/**
 * Delegation rows this bundle removes from the patch entirely.
 *
 * These are `dsh-zcode`'s two named subagents, inserted by its `delegationRows()` and
 * gated by `dsh-zcode-team`. This bundle is not a zcode mode and has no use for them, so
 * they are dropped rather than carried as dead gated rows: a gated row still tells a
 * reader the tool exists and could be turned on, and it still costs a `tool-subagent`
 * plugin entry in the child list.
 *
 * Removal happens AFTER `renderTeam`, not before: that renderer gates a fixed
 * `DISABLED_ROWS` list and throws when a row it expects is absent, so dropping them from
 * `delegationRows()` would fail the generator instead of shrinking the patch.
 */
export const DROPPED_SUBAGENT_ROWS = [
  'tool-subagent-zcode-explore',
  'tool-subagent-zcode-general',
]

/**
 * Orchestration rows this bundle gates: the workflow engine and its model-facing tool.
 *
 * `spawn_teammate` is the one way work leaves this preset, and it is the only way that
 * keeps the member discipline, the roster, and the `send_message` return channel intact.
 * A workflow run's workers get none of those: the engine calls `startActivation` without
 * an `agentPreset`, so each worker joins the CALLER's composition — the Lead discipline —
 * and `delivery: 'caller'` means the model only ever sees the script's final JSON, never
 * the workers' own messages.
 *
 * Two delegation channels with different discipline is worse than one channel: the model
 * picks by cost rather than by which discipline the work needs, and nothing in the result
 * says which happened. Gated rather than removed because both rows are dsh's own standard
 * preset, and a reader should be able to see that the surface was closed on purpose.
 */
export const GATED_ORCHESTRATION_ROWS = [
  'workflow-ptc',
  'tool-workflow',
]

/**
 * Remove {@link DROPPED_SUBAGENT_ROWS} from the rendered patch.
 *
 * Each row is removed as its whole `- id:`/`name:`/`disabled:`/`config:` block at indent
 * 14. The fold-back re-inserts the removed blocks at their recorded offsets in descending
 * order and requires the original text back byte for byte, so a regex that over- or
 * under-matched cannot pass unnoticed.
 * @param text - the rendered patch, already re-stamped.
 * @returns the patch without those two rows.
 * @throws when a row is missing, appears twice, or is not in the expected gated shape.
 */
export function dropSubagentRows(text) {
  // Locate every block against the ORIGINAL text first: offsets recorded while removing
  // one block no longer address the next one, which is what made the fold-back fail.
  const blocks = []
  for (const id of DROPPED_SUBAGENT_ROWS) {
    // The whole block: the row head plus every indented line that follows it. Stopping at
    // the `disabled:` line would leave `config:` behind as an orphan.
    const pattern = new RegExp(
      `^ {14}- id: ${id}\\n {16}name: [^\\n]*\\n(?:(?: {16}| {18})[^\\n]*\\n)+`,
      'gm',
    )
    const matches = [...text.matchAll(pattern)]
    if (matches.length === 0) {
      throw new Error(`delegation row \`${id}\` is not present in its gated id/name/config form`)
    }
    if (matches.length !== 1) {
      throw new Error(`delegation row \`${id}\` appears ${matches.length} times; expected one`)
    }
    const [match] = matches
    blocks.push({ id, start: match.index, block: match[0] })
  }
  // Descending order, so each removal leaves the earlier offsets valid.
  blocks.sort((a, b) => b.start - a.start)
  for (let index = 1; index < blocks.length; index += 1) {
    if (blocks[index].start + blocks[index].block.length > blocks[index - 1].start) {
      throw new Error(`removal blocks for \`${blocks[index].id}\` and \`${blocks[index - 1].id}\` overlap`)
    }
  }
  let patched = text
  for (const { start, block } of blocks) {
    patched = patched.slice(0, start) + patched.slice(start + block.length)
  }
  // Fold back: re-inserting every removed block at its original offset must recover the
  // input byte for byte, so an over- or under-matching regex cannot pass unnoticed.
  let folded = patched
  for (const { start, block } of [...blocks].sort((a, b) => a.start - b.start)) {
    folded = folded.slice(0, start) + block + folded.slice(start)
  }
  if (folded !== text) throw new Error('subagent-row removal touched bytes outside the removed rows')
  return patched
}

/**
 * Gate {@link GATED_ORCHESTRATION_ROWS} by inserting `disabled: true` under each row's
 * `name:` line.
 *
 * The two rows differ in whether a `config:` block follows, and the gate goes directly
 * after `name:` either way, so one pattern covers both. The fold-back removes exactly the
 * inserted lines and requires the input back, so a gate cannot land outside its row.
 * @param text - the rendered patch.
 * @returns the patch with the orchestration rows gated.
 * @throws when a row is missing, appears twice, or already carries a gate.
 */

/**
 * The inherited `dsh-zcode-mode` rows this bundle gates, mirroring
 * `dsh-qiushi`’s switches.
 *
 * These four bundles render from `dsh-zcode-team` / `dsh-zcode-ptc-team`, not from
 * `dsh-qiushi`, so they never pass through that bundle’s `gateOrchestrationRows`
 * and its `DISABLE_ZCODE_*` switches. The decision those switches carry applies here
 * all the same, so the same list is restated rather than silently skipped:
 * All nine are off as of 2026-11-27. `zcode-reproduce-guard` misfires on `.c`/`.h` probe
 * work; the rest, including `zcode-verification-guard`, were turned off by the same
 * decision after being evaluated separately. The guard switches stay independent in
 * `dsh-qiushi` so either one can be restored alone.
 *
 * `zcode-subagent-return-guidance` is absent from `dsh-qiushi-team` and
 * `dsh-qiushi-team-member` — those replace the whole delegation section, and
 * `dropSubagentRows` removes the row. `gateZcodeRows` tolerates an absent row.
 */
export const GATED_ZCODE_ROWS = [
  'zcode-situation',
  'zcode-subagent-return-guidance',
  'zcode-read-dedup',
  'zcode-observed-write-hint',
  'zcode-edit-notfound-hint',
  'zcode-shell-hint',
  'zcode-verification-guard',
  'zcode-record-nudge',
  'zcode-reproduce-guard',
]


/**
 * Gate the inherited `dsh-zcode-mode` rows listed in {@link GATED_ZCODE_ROWS}.
 *
 * A row that is not present is skipped rather than throwing: the delegation-replacing
 * bundles legitimately drop one of them, and a gate list shared across four bundles
 * cannot assume every row survives every render.
 * @param text - the rendered patch.
 * @returns the patch with each present row carrying `disabled: true`.
 */
export function gateZcodeRows(text) {
  const gate = ' '.repeat(12) + 'disabled: true\n'
  let patched = text
  for (const id of GATED_ZCODE_ROWS) {
    // Indent 10: the inherited `dsh-zcode-mode` rows sit at the top level of the plugin
    // list. The workflow rows gated above sit at 14 because they are nested one level
    // deeper, which is why this cannot reuse that function's offsets.
    const pattern = new RegExp(`^ {10}- id: ${id}\\n {12}name: [^\\n]*\\n`, 'gm')
    const matches = [...patched.matchAll(pattern)]
    if (matches.length === 0) continue
    if (matches.length !== 1) {
      throw new Error(`zcode row \`${id}\` appears ${matches.length} times; expected one`)
    }
    const [match] = matches
    const at = match.index + match[0].length
    if (patched.startsWith(' '.repeat(12) + 'disabled:', at)) continue
    patched = patched.slice(0, at) + gate + patched.slice(at)
  }
  return patched
}
export function gateOrchestrationRows(text) {
  const inserts = []
  for (const id of GATED_ORCHESTRATION_ROWS) {
    const pattern = new RegExp(`^ {14}- id: ${id}\\n {16}name: [^\\n]*\\n`, 'gm')
    const matches = [...text.matchAll(pattern)]
    if (matches.length === 0) {
      throw new Error(`orchestration row \`${id}\` not found at indent 14 in its id/name form`)
    }
    if (matches.length !== 1) {
      throw new Error(`orchestration row \`${id}\` appears ${matches.length} times; expected one`)
    }
    const [match] = matches
    const at = match.index + match[0].length
    if (text.startsWith(`${' '.repeat(16)}disabled:`, at)) {
      throw new Error(`orchestration row \`${id}\` already carries a gate; set it there instead`)
    }
    inserts.push({ at, gate: `${' '.repeat(16)}disabled: true\n` })
  }
  // Descending order, so each insertion leaves the earlier offsets valid. Offsets are
  // recorded against the ORIGINAL text, because the gate text is identical for every row
  // and a `replace`-based fold-back would consume the first occurrence twice.
  let patched = text
  for (const { at, gate } of [...inserts].sort((a, b) => b.at - a.at)) {
    patched = patched.slice(0, at) + gate + patched.slice(at)
  }
  let folded = patched
  for (const { at, gate } of [...inserts].sort((a, b) => a.at - b.at)) {
    if (folded.slice(at, at + gate.length) !== gate) {
      throw new Error('orchestration gate did not land at its recorded offset')
    }
    folded = folded.slice(0, at) + folded.slice(at + gate.length)
  }
  if (folded !== text) throw new Error('orchestration gates touched bytes outside the gated rows')
  return patched
}

/** The row this bundle's prompt rows follow, so the additions cannot drift into another group. */
const TEAM_TOOLS_ANCHOR = [
  '          - id: agent-team-tools',
  "            name: 'dsh-agent-team-tools'",
].join('\n')

/**
 * Refresh this bundle's copy of the methodology prose from the authored file.
 * @returns the bytes written
 * @throws when the authored file is missing or empty
 */
export function syncMethodology() {
  const prose = readFileSync(METHODOLOGY_SOURCE, 'utf8')
  if (prose.trim().length === 0) throw new Error('the authored methodology file is empty: ' + METHODOLOGY_SOURCE)
  writeFileSync(METHODOLOGY_FILE, prose)
  return Buffer.byteLength(prose)
}

/**
 * Re-stamp the preset identity onto the inherited render.
 *
 * Line-anchored so a layout change upstream fails loudly instead of leaving two presets
 * sharing one id, which would make one of them unselectable.
 * @param text - the inherited render.
 * @returns the same patch under this bundle's identity.
 * @throws when any identity line is not found verbatim.
 */
export function renamePreset(text) {
  const substitutions = [
    ['    - id: ' + TEAM_PRESET.rowId + '\n', '    - id: ' + PRESET.rowId + '\n'],
    ['        id: ' + TEAM_PRESET.id + '\n', '        id: ' + PRESET.id + '\n'],
    ['        order: ' + TEAM_PRESET.order + '\n', '        order: ' + PRESET.order + '\n'],
    ["        name: '" + TEAM_PRESET.name + "'\n", "        name: '" + PRESET.name + "'\n"],
    ["        description: '" + TEAM_PRESET.description + "'\n", "        description: '" + PRESET.description + "'\n"],
  ]
  let out = text
  for (const [from, to] of substitutions) {
    if (!out.includes(from)) {
      throw new Error('preset identity line not found in the inherited render: ' + JSON.stringify(from))
    }
    out = out.replace(from, to)
  }
  return out
}

/**
 * Append this bundle's prompt and role rows after the Team tool row.
 *
 * The anchor is that row rather than the end of the file so the additions land inside the
 * preset's plugin list, adjacent to the other rows this composition appends.
 * @param text - the patch, already carrying the enabled delegation rows.
 * @returns the patch with three more indent-10 rows.
 * @throws when the anchor is missing, ambiguous, or the fold-back differs.
 */
export function appendOwnRows(text) {
  const at = text.indexOf(TEAM_TOOLS_ANCHOR)
  if (at === -1) throw new Error('agent-team-tools row anchor not found in the render')
  if (text.indexOf(TEAM_TOOLS_ANCHOR, at + 1) !== -1) throw new Error('agent-team-tools row anchor appears more than once')
  const appended = [
    '          - id: ' + METHODOLOGY_ROW_ID,
    "            name: '" + METHODOLOGY_MODULE + "'",
    '          - id: ' + DISCIPLINE_ROW_ID,
    "            name: '" + DISCIPLINE_MODULE + "'",
    '          - id: ' + ROLE_ROW_ID,
    "            name: '" + ROLE_MODULE + "'",
  ].join('\n')
  const cut = at + TEAM_TOOLS_ANCHOR.length
  const patched = text.slice(0, cut) + '\n' + appended + text.slice(cut)
  // Fold back: removing exactly the insertion must recover the input byte for byte.
  if (patched.replace('\n' + appended, '') !== text) {
    throw new Error('own-row addition touched bytes outside the appended rows')
  }
  return patched
}

/**
 * Say in the generated header what this bundle adds.
 *
 * The inherited header explains the delegation gates as gated and says each subagent row
 * carries no `agentPreset`; both statements are false of this bundle, so leaving them
 * would describe the opposite of this file.
 * @param text - the rendered patch.
 * @returns the patch with extra header lines.
 * @throws when an anchor is not found verbatim or a replacement did not land.
 */
export function annotateHeader(text) {
  const anchor = '# must be restated here.\n'
  if (!text.includes(anchor)) throw new Error('header anchor sentence not found in render output')
  const note = [
    '#',
    '# This bundle mounts three of its own rows after the Team tool row:',
    '#',
    '#   qiushi-methodology       (dsh-qiushi-team/methodology)        order -400',
    '#   qiushi-lead-discipline   (dsh-qiushi-team-lead/discipline)    order -395',
    '#   qiushi-team-role         (dsh-qiushi-team-lead/role)',
    '#',
    '# The methodology text is copied from dsh-qiushi-ptc-team by npm run preset.',
    '#',
    '# The Team tool row is the ONLY delegation channel: the three shipped subagent rows',
    '# stay gated, and zcode\'s two named subagent rows are removed outright (see',
    '# DROPPED_SUBAGENT_ROWS) because this bundle is not a zcode mode and has no use for',
    '# them. Several subagent tools under one preset are one capability under several',
    '# names, and the model has no basis for choosing among them.',
    '# `tool-subagent-control` additionally must stay off because it registers',
    '# `send_message` / `interrupt_agent` / `list_agents`, which the Team row already',
    '# provides; `tool-subagent-fork` must stay off because its provider declares',
    '# `agentPreset: false` and inherits parent context.',
    '#',
    '# The two orchestration rows are gated too (see GATED_ORCHESTRATION_ROWS):',
    '# `workflow-ptc` starts its workers without an `agentPreset`, so each one joins this',
    '# preset and reads the Lead discipline, while `delivery: caller` keeps them out of the',
    '# roster and away from the return channel. A second delegation channel under a second',
    '# discipline is worse than one channel, because nothing in the result says which one ran.',
    '#',
    '# `qiushi-team-role` gives a spawn_teammate teammate the MEMBER discipline: the roster',
    '# forwards no preset, so a teammate inherits this one, and the row shadows the',
    "# `qiushi:team-role` section in the teammate's own scope. Its section name is shared",
    '# verbatim with dsh-qiushi-team-member/discipline; a drift would render both',
    "# disciplines at once, so both bundles' checks assert the two sides agree.",
  ].join('\n')
  const patched = text.replace(anchor, anchor + note + '\n')
  if (patched === text) throw new Error('header annotation did not land')
  // The inherited header describes the gated rows and says a delegating child joins this
  // preset. Both statements are TRUE of this bundle again, so they are left alone — the
  // previous revision had to rewrite them because it enabled those rows.
  return patched
}

/**
 * Render the bundle patch.
 * @param args - the derived child list, persona, source text, and its location.
 * @returns the complete patch file text.
 */
/**
 * Add the python tool row right after `tool-bash`.
 *
 * `python_run` reads its program from stdin, so a model that needs Python does not have to
 * thread a heredoc through a shell quoting layer — the failure mode that makes
 * `bash -c "python -c \"...\""` go wrong in ways the exit code does not show. Placing it
 * beside `tool-bash` keeps the two execution tools together in the list.
 *
 * The row mounts `dsh-tool-python` from the profile, not this bundle: the package ships its
 * own `dist/` and is linked into the profile, exactly like the shipped tool rows.
 * @param text - the rendered patch.
 * @returns the patch with the python row added.
 * @throws when the `tool-bash` row is missing, appears twice, or the fold-back differs.
 */
export function appendPythonRow(text) {
  // Idempotent: a bundle whose parent already added this row must not add it twice.
  if (text.includes(PYTHON_ROW_MARK)) return text
  const at = text.indexOf(BASH_ROW_ANCHOR)
  if (at === -1) throw new Error('tool-bash row anchor not found in the inherited render')
  if (text.indexOf(BASH_ROW_ANCHOR, at + 1) !== -1) throw new Error('tool-bash row anchor appears more than once')
  const appended = [
    '          - id: tool-python',
    "            name: 'dsh-tool-python'",
    '          - id: qiushi-python-guard',
    "            name: 'dsh-qiushi/python-guard'",
  ].join('\n')
  const cut = at + BASH_ROW_ANCHOR.length
  const patched = text.slice(0, cut) + '\n' + appended + text.slice(cut)
  // Fold back: removing exactly the insertion must recover the input byte for byte.
  if (patched.replace('\n' + appended, '') !== text) {
    throw new Error('python row addition touched bytes outside the appended row')
  }
  return patched
}

/** The `tool-bash` row the python row is inserted after. */
const PYTHON_ROW_MARK = '          - id: tool-python'

const BASH_ROW_ANCHOR = [
  '          - id: tool-bash',
  "            name: '@deepseek-ai/dsh-tool-bash'",
].join('\n')

export function render(args) {
  return annotateHeader(
    appendOwnRows(gateZcodeRows(gateOrchestrationRows(dropSubagentRows(renamePreset(appendPythonRow(renderTeam(args))))))),
  )
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(import.meta.filename)
if (isMain) {
  const bytes = syncMethodology()
  const { repo, file } = standardSource()
  const sourceText = readFileSync(file, 'utf8')
  const args = {
    plugins: standardPlugins(sourceText),
    persona: composePersona(readFileSync(PERSONA_FILE, 'utf8'), readFileSync(TEAM_DELEGATION_FILE, 'utf8')),
    delegationRows: layerDelegationRows(),
    topRows: layerTopRows(),
    sourceText,
    sourceFile: file,
    repo,
  }
  const out = render(args)
  writeFileSync(PRESET_PATH, out)
  if (render(args) !== out) process.stdout.write('WARNING: generator is not byte-idempotent\n')
  process.stdout.write('synced text/methodology.md (' + bytes + ' bytes) and wrote cordis.patch.yml ('
    + out.length + ' chars) from ' + file + '\n')
}
