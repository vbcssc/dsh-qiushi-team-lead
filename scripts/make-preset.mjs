#!/usr/bin/env node
/**
 * make-preset.mjs — the ONLY writer of this bundle's cordis.patch.yml.
 *
 * This bundle is `dsh-qiushi-team` with three changes:
 *
 * 1. A prompt row mounting `src/discipline.js` — the team-lead discipline at -395.
 * 2. The delegation rows that `dsh-zcode-team` switches off now run instead, each with
 *    `agentPreset: qiushi-team-member`, so a plain subagent mounts the MEMBER preset for
 *    real instead of inheriting this one.
 * 3. A `./role` row, which gives a `spawn_teammate` teammate the member discipline by
 *    shadowing the inherited Lead section — the roster forwards no preset, so that path
 *    cannot use change 2.
 *
 * ## Why the delegation rows can carry a preset now, when the parent documents the opposite
 *
 * `dsh-zcode/scripts/layers.mjs` explains that its rows carry no `agentPreset` because a
 * child preset REPLACES the parent inheritance instead of extending it, and an earlier
 * revision dropped the child's `send_message` return channel that way. That reasoning
 * still holds; what changed is that a member preset now EXISTS and declares its own full
 * tool set. `scripts/check-patch.mjs` asserts the member bundle keeps the Team tools, so
 * the return channel cannot be lost again without a gate failing.
 *
 * `tool-subagent-fork` stays disabled: the fork provider declares
 * `agentPreset: false` and `inheritsParentContext: true`, and `dsh-subagent` rejects a
 * request that sets `agentPreset` on such a provider with `UNSUPPORTED_CAPABILITY`. Enabling
 * it would produce a tool that throws on every call.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PRESET as TEAM_PRESET,
  composePersona as composeTeamPersona,
  render as renderTeam,
} from '../../dsh-zcode-team/scripts/make-preset.mjs'
import { standardPlugins, standardSource } from '../../dsh-zcode/scripts/make-preset.mjs'
import { delegationRows as layerDelegationRows, topRows as layerTopRows } from '../../dsh-zcode/scripts/layers.mjs'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const PRESET_PATH = join(ROOT, 'cordis.patch.yml')
/** The methodology prose this bundle ships; a copy of the authored file below. */
export const METHODOLOGY_FILE = join(ROOT, 'text', 'methodology.md')
/** The one authored copy, shared by every qiushi bundle. */
export const METHODOLOGY_SOURCE = resolve(ROOT, '..', 'dsh-qiushi-ptc-team', 'text', 'methodology.md')
/** The Lead discipline prose this bundle ships. */
export const DISCIPLINE_FILE = join(ROOT, 'text', 'lead-discipline.md')

/** Preset identity this bundle contributes. */
export const PRESET = {
  rowId: 'preset-qiushi-team-lead',
  id: 'qiushi-team-lead',
  // One past the Team preset, so the picker lists this mode after its parent.
  order: TEAM_PRESET.order + 2,
  name: '求是 Team Lead 模式',
  description: '求是方法论 + team-lead 纪律：自己的活是整合、派活前先定分片与验收、简报四件套、被派出去的人拿到的是 team-member 纪律。委派仍只有 spawn_teammate（另含带 member 预设的普通子代理行）。',
}

/** Row ids of the two prompt rows this bundle mounts. */
export const METHODOLOGY_MODULE = 'dsh-qiushi-team/methodology'
export const METHODOLOGY_ROW_ID = 'qiushi-methodology'
export const DISCIPLINE_MODULE = 'dsh-qiushi-team-lead/discipline'
export const DISCIPLINE_ROW_ID = 'qiushi-lead-discipline'
export const ROLE_MODULE = 'dsh-qiushi-team-lead/role'
export const ROLE_ROW_ID = 'qiushi-team-role'

/** The preset a delegated subagent runs. */
export const MEMBER_PRESET_ID = 'qiushi-team-member'

/**
 * Delegation rows this bundle enables, each re-pointed at the member preset.
 *
 * `tool-subagent-control` is not here: it registers `send_message` / `interrupt_agent`
 * itself, and the Team row already provides those, so enabling it would double-register
 * them. `tool-subagent-fork` is not here either — see the module JSDoc.
 */
export const ENABLED_SUBAGENT_ROWS = [
  'tool-subagent',
  'tool-subagent-zcode-explore',
  'tool-subagent-zcode-general',
]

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
 * Turn the gated delegation rows back on, carrying the member preset.
 *
 * Each row is located by its `id:`/`name:` pair at indent 14. The `disabled: true` line is
 * removed and `agentPreset` is added to the row's `config:` block, which the row already
 * has (every one of these rows carries at least `provider`). The fold-back proves nothing
 * outside those rows changed.
 * @param text - the rendered patch, already re-stamped.
 * @returns the patch with those rows enabled.
 * @throws when a row is missing, ambiguous, ungated, or has no `config:` block.
 */
export function enableSubagentRows(text) {
  let patched = text
  const edited = []
  for (const id of ENABLED_SUBAGENT_ROWS) {
    // The whole row: its gated `id:`/`name:`/`disabled:` head plus the `config:` block
    // that follows. Matching only the head would leave `config:` outside the slice handed
    // to the rewrite, which is how the first version of this function failed.
    const pattern = new RegExp(
      `^ {14}- id: ${id}\\n {16}name: [^\\n]*\\n {16}disabled: true\\n {16}config:\\n(?: {18}[^\\n]*\\n)+`,
      'gm',
    )
    const matches = patched.match(pattern)
    if (matches === null) {
      throw new Error(`delegation row \`${id}\` is not present at indent 14 in its gated id/name/config form`)
    }
    if (matches.length !== 1) {
      throw new Error(`delegation row \`${id}\` appears ${matches.length} times; expected one`)
    }
    const [row] = matches
    // `agentPreset` joins the existing config block rather than replacing it, because
    // `provider`/`toolName`/`maxDepth` are what make the row this tool.
    const next = row
      .replace(/ {16}disabled: true\n/, '')
      .replace(/^( {16}config:\n)/m, `$1${' '.repeat(18)}agentPreset: ${MEMBER_PRESET_ID}\n`)
    if (!next.includes(`agentPreset: ${MEMBER_PRESET_ID}`)) {
      throw new Error(`delegation row \`${id}\`: dropping the gate did not expose a config block to carry agentPreset`)
    }
    patched = patched.replace(row, next)
    edited.push({ row, next })
  }
  let folded = patched
  for (const { row, next } of edited) folded = folded.replace(next, row)
  if (folded !== text) throw new Error('delegation-row edits touched bytes outside the edited rows')
  return patched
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
    '# `qiushi-team-role` gives a spawn_teammate teammate the MEMBER discipline: the roster',
    '# forwards no preset, so a teammate inherits this one, and the row shadows the',
    "# `qiushi:team-role` section in the teammate's own scope. Its section name is shared",
    '# verbatim with dsh-qiushi-team-member/discipline; a drift would render both',
    "# disciplines at once, so both bundles' checks assert the two sides agree.",
    '#',
    `# The ${ENABLED_SUBAGENT_ROWS.join(', ')} rows run with`,
    `# \`agentPreset: ${MEMBER_PRESET_ID}\`, so a plain subagent mounts that preset outright.`,
    '# A child preset replaces the parent composition rather than extending it, so the member',
    '# bundle declares its own full tool set — its check asserts the Team tools, the',
    '# `send_message` return channel above all, are still there.',
    '# `tool-subagent-fork` stays disabled: the fork provider declares `agentPreset: false`',
    '# and inherits parent context, so a preset request on it is rejected as',
    '# UNSUPPORTED_CAPABILITY rather than honoured.',
  ].join('\n')
  const withNote = text.replace(anchor, anchor + note + '\n')
  if (withNote === text) throw new Error('header annotation did not land')

  // The inherited header says the named subagent rows are inserted and that each carries
  // no `agentPreset`, so a delegating child joins this preset. Both statements are false
  // of this bundle, and a reader would otherwise be told the opposite of what this file
  // does. Replace each sentence in place rather than appending a contradiction after it.
  const staleList = [
    '# The child list is standard\'s list with these changes: the persona',
    '# `prefix:` line carries the persona text, the two shell `disabled:` gates are',
    '# inverted (bash mounted on every platform, pwsh on none — see SHELL_GATE), the',
    '# tool-schedule is disabled (see DISABLED_TOOLS),',
    '# tool-plugin-manager is forced off against standard\'s conditional gate (see FORCED_OFF_ROWS),',
    '# the named subagent rows are inserted inside',
    '# the delegation group, and this bundle\'s own plugin rows are appended at the end.',
  ].join('\n')
  const freshList = [
    '# The child list is standard\'s list with these changes: the persona',
    '# `prefix:` line carries the persona text, the two shell `disabled:` gates are',
    '# inverted (bash mounted on every platform, pwsh on none — see SHELL_GATE), the',
    '# tool-schedule is disabled (see DISABLED_TOOLS),',
    '# tool-plugin-manager is forced off against standard\'s conditional gate (see FORCED_OFF_ROWS),',
    '# the named subagent rows are inserted inside the delegation group and run with',
    `# \`agentPreset: ${MEMBER_PRESET_ID}\` instead of joining this preset, and this bundle's`,
    '# own plugin rows are appended at the end.',
  ].join('\n')
  if (!withNote.includes(staleList)) throw new Error('inherited child-list paragraph not found in render output')

  const staleRows = [
    '# Each named subagent is a plain tool-subagent row with no `agentPreset`: DSH 0.2.1',
    '# removed `persona`/`toolFilter` and a child preset REPLACES the parent inheritance',
    '# rather than extending it, so a delegating child joins the parent preset and gets',
    '# its full tool set, its persona, and the `send_message` return channel.',
  ].join('\n')
  if (!withNote.includes(staleRows)) throw new Error('inherited subagent-row paragraph not found in render output')

  return withNote.replace(staleList, freshList).replace(staleRows + '\n', '')
}

/**
 * Render the bundle patch.
 * @param args - the derived child list, persona, source text, and its location.
 * @returns the complete patch file text.
 */
export function render(args) {
  return annotateHeader(appendOwnRows(enableSubagentRows(renamePreset(renderTeam(args)))))
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(import.meta.filename)
if (isMain) {
  const bytes = syncMethodology()
  const { repo, file } = standardSource()
  const sourceText = readFileSync(file, 'utf8')
  const args = {
    plugins: standardPlugins(sourceText),
    persona: composeTeamPersona(),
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
