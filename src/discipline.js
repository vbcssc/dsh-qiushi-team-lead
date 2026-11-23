/**
 * `dsh-qiushi-team-lead/discipline` — the team-lead discipline as one prompt section.
 *
 * ## Why the section name is shared with the member bundle, on purpose
 *
 * This section is named `qiushi:team-role`, and `dsh-qiushi-team-member/discipline`
 * registers a section under the SAME name at the SAME order. That is not a collision; it
 * is the mechanism. `systemPrompt.section()` is scope-aware: a section registered in a
 * nearer scope shadows one with the same name from an outer scope. A teammate created by
 * `spawn_teammate` inherits the Lead's preset, so without the member row it would read
 * the Lead's discipline verbatim — told to split work and never do the divisible part
 * itself, which is the opposite of what a member should do. The member row re-registers
 * the name in the member's own scope and the Lead's text stops being rendered there.
 *
 * Renaming either side breaks this silently: both sections would then render, and a
 * teammate would be told both to lead and to follow. `scripts/check-patch.mjs` asserts
 * the two names and orders are byte-identical so that mistake fails a gate instead.
 *
 * ## Why a section at order -395
 *
 * The methodology frame sits at -400 and says how to decide; this section says what a
 * Lead does about it, so it reads after the frame and before the persona at 0. The gap is
 * deliberate: any future role text belongs between them.
 *
 * @module dsh-qiushi-team-lead/discipline
 */

import { readFileSync } from 'node:fs'

export const name = 'qiushi-lead-discipline'

/** The one registry this row reads. */
export const inject = ['systemPrompt']

/**
 * Section name, shared verbatim with `dsh-qiushi-team-member/discipline`.
 *
 * The sharing is the shadowing contract; see the module JSDoc.
 */
export const SECTION_NAME = 'qiushi:team-role'

/** Placement: after the methodology frame at -400, before the persona at 0. */
export const SECTION_ORDER = -395

/** The discipline prose, read once at module load. */
export const SECTION_TEXT = readFileSync(new URL('../text/lead-discipline.md', import.meta.url), 'utf8').trim()

/**
 * Register the Lead discipline for the mounting scope.
 * @param ctx - the plugin context; its scope decides which preset is affected
 */
export function apply(ctx) {
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    interpolate: false,
    text: SECTION_TEXT,
  })
}
