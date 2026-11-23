#!/usr/bin/env node
/**
 * verify-mount.mjs — does a real dsh boot ACCEPT these two bundles and ACTIVATE the presets?
 *
 * `npm run check` proves the generated document says the right thing, and `npm run unit`
 * proves the modules do what it says when mounted in a hand-built context. Neither proves
 * the thing a user actually does: install both bundles into a profile and let the real
 * loader compose them. A preset can compose and still fail to activate — the registry then
 * reports it as a `broken` roster row, and a plugin row whose module path does not resolve
 * throws during acquisition instead.
 *
 * The home is built here from the shipped `web` profile template, with both packages laid
 * in as installed packages and their patches replayed as the profile layer. Nothing is read
 * from a shared profile and nothing is written outside this directory.
 *
 * What it proves:
 *   1. both bundles install and both preset ids appear in the live roster;
 *   2. neither row is `broken`, and neither scope throws while acquiring;
 *   3. `qiushi-team-lead` assembles the methodology section, the Lead discipline, and —
 *      critically — NOT the member discipline;
 *   4. `qiushi-team-member` assembles the methodology section and the member discipline;
 *   5. the two disciplines are byte-identical to the shipped files;
 *   6. the Lead scope carries exactly one `qiushi:team-role` section, so the role row did
 *      not leave a stray section on the Lead itself.
 *
 * Set `QIUSHI_REPO` to override the harness checkout.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  bootProfile, copyTree, discoverInstallAnchor, loadLauncher, nativeLoaderProblem, presetList,
} from '../../dsh-zcode/scripts/lib/real-channel.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SIBLING = resolve(ROOT, '..', 'dsh-qiushi-team-member')
const SCRATCH = join(ROOT, 'scripts', '.verify-home')

/** The two preset ids this gate boots, and the discipline each must render. */
const LEAD_ID = 'qiushi-team-lead'
const MEMBER_ID = 'qiushi-team-member'

const LEAD_TEXT = readFileSync(join(ROOT, 'text', 'lead-discipline.md'), 'utf8').trim()
const MEMBER_TEXT = readFileSync(join(SIBLING, 'text', 'member-discipline.md'), 'utf8').trim()
const SECTION = 'qiushi:team-role'
const METHODOLOGY = 'qiushi:methodology'

const failures = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`
  process.stdout.write(line + '\n')
  if (!ok) failures.push(line)
}

/**
 * Lay one package into a profile's `node_modules` the way an install would.
 * @param dir - the profile directory.
 * @param source - the package directory to lay in.
 * @returns the installed package directory.
 */
function installInto(dir, source) {
  const pkg = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
  const target = join(dir, 'node_modules', pkg.name)
  rmSync(target, { recursive: true, force: true })
  // `node_modules` is excluded: it is a junction to a dev store, and recursing into it
  // would copy the whole installation.
  for (const entry of ['package.json', 'src', 'text', 'cordis.patch.yml']) {
    copyTree(join(source, entry), join(target, entry))
  }
  return target
}

/**
 * Read the assembled sections for one preset scope.
 * @param ctx - the booted context.
 * @param id - preset id.
 * @returns section rows, or a thrown error.
 */
async function sectionsOf(ctx, id) {
  const presets = ctx.get('agentPresets')
  const scope = await presets.acquireScope(id)
  try {
    return (await ctx.get('systemPrompt').assemble({ scope: scope.key })).sections
      .map(section => ({ name: section.name, text: section.text }))
  } finally {
    await scope[Symbol.asyncDispose]?.()
  }
}

// The anchor is where `@deepseek-ai/dsh` itself is installed. Discover it rather than
// hardcode it; when the machine has no such installation (a desktop build running from
// inside `app.asar` is not one), say so plainly instead of failing with a stack trace.
let anchorInstall
try {
  anchorInstall = discoverInstallAnchor()
} catch (error) {
  const reason = String(error?.message ?? error).split('\n')[0]
  process.stdout.write('SKIP cannot locate a bootable dsh installation — ' + reason + '\n')
  process.stdout.write('NOTE this gate needs a `@deepseek-ai/dsh` package installed on disk.\n')
  process.stdout.write('NOTE a desktop build that ships it inside app.asar does not satisfy that.\n')
  process.stdout.write('NOTE `npm run check` and `npm run unit` cover everything except the real boot.\n')
  process.exitCode = 0
  process.exit()
}
const nativeProblem = await nativeLoaderProblem(anchorInstall)
try {
  const launcher = await loadLauncher(anchorInstall)
  rmSync(SCRATCH, { recursive: true, force: true })
  const home = join(SCRATCH, 'h')
  const dir = join(home, 'profiles', 'web')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({
    name: 'dsh-profile-web',
    private: true,
    dependencies: {
      'dsh-qiushi-team-lead': `file:${ROOT}`,
      'dsh-qiushi-team-member': `file:${SIBLING}`,
    },
    dsh: {
      profile: {
        bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-qiushi-team-lead', 'dsh-qiushi-team-member'],
      },
    },
  }, null, 2)}\n`)
  writeFileSync(join(dir, 'cordis.yml'), '[]\n')
  writeFileSync(join(dir, 'cordis.patch.yml'), '[]\n')
  writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n')

  const leadTarget = installInto(dir, ROOT)
  const memberTarget = installInto(dir, SIBLING)
  check('both bundles are laid into the profile as installed packages',
    existsSync(join(leadTarget, 'src', 'role.js')) && existsSync(join(memberTarget, 'src', 'discipline.js')))

  // Both bundle patches are applied as the profile layer, in install order.
  writeFileSync(join(dir, 'cordis.patch.yml'),
    readFileSync(join(SIBLING, 'cordis.patch.yml'), 'utf8') + readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8'))

  const { ctx } = await bootProfile({ launcher, dir, home, anchor: anchorInstall, cwd: ROOT })

  // ── Roster ──
  const roster = await presetList(ctx)
  const byId = new Map(roster.map(row => [row.id, row]))
  for (const id of [LEAD_ID, MEMBER_ID]) {
    const row = byId.get(id)
    check(`the live roster carries ${id}`, row !== undefined)
    if (row !== undefined) {
      check(`${id} is not broken`, row.broken === undefined, row.broken ?? '')
    }
  }

  // ── Lead scope ──
  const lead = await sectionsOf(ctx, LEAD_ID)
  const leadNames = lead.map(s => s.name)
  check(`${LEAD_ID} renders the methodology frame`, leadNames.includes(METHODOLOGY))
  check(`${LEAD_ID} renders exactly one ${SECTION}`, lead.filter(s => s.name === SECTION).length === 1)
  check(`${LEAD_ID} renders the LEAD discipline`,
    lead.find(s => s.name === SECTION)?.text === LEAD_TEXT)
  check(`${LEAD_ID} does NOT render the member discipline`,
    lead.find(s => s.name === SECTION)?.text !== MEMBER_TEXT)
  check(`${LEAD_ID} renders the methodology before the role section`,
    leadNames.indexOf(METHODOLOGY) < leadNames.indexOf(SECTION))

  // ── Member scope ──
  const member = await sectionsOf(ctx, MEMBER_ID)
  const memberNames = member.map(s => s.name)
  check(`${MEMBER_ID} renders the methodology frame`, memberNames.includes(METHODOLOGY))
  check(`${MEMBER_ID} renders exactly one ${SECTION}`, member.filter(s => s.name === SECTION).length === 1)
  check(`${MEMBER_ID} renders the MEMBER discipline`,
    member.find(s => s.name === SECTION)?.text === MEMBER_TEXT)

  // ── The two are actually different ──
  check('the two presets ship different discipline text', LEAD_TEXT !== MEMBER_TEXT)
} catch (error) {
  const reason = String(error?.message ?? error).split('\n')[0]
  process.stdout.write(`\nFAIL the boot threw — ${reason}\n`)
  if (nativeProblem !== undefined) {
    process.stdout.write(`NOTE the same installation's native loader is also unusable — ${nativeProblem}\n`)
  }
  process.exitCode = 1
} finally {
  rmSync(SCRATCH, { recursive: true, force: true })
}

process.stdout.write('\n' + (failures.length === 0 ? 'all checks passed' : failures.length + ' failed') + '\n')
if (failures.length > 0) process.exitCode = 1
