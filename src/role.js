/**
 * `dsh-qiushi-team-lead/role` — give a `spawn_teammate` teammate the MEMBER discipline.
 *
 * ## The problem this solves
 *
 * A teammate created through `spawn_teammate` joins the Lead's preset revision:
 * `SpawnTeammateRequest` carries no preset field and the roster calls
 * `startActivation({ request: { prompt, parent } })`, so the child resolves through
 * `selectedPreset ?? composedPreset(parent)`. There is no supported way to hand it an
 * independent preset from the tool layer.
 *
 * That is fine for tool access — the member should have the Lead's tools — and wrong for
 * the discipline text: an inherited Lead section tells a teammate to split work it does
 * not own and never to do the divisible part itself.
 *
 * ## How the swap works, and why it is not a hack
 *
 * `systemPrompt.section()` documents that a section registered in a nearer scope shadows
 * a section with the same name from an outer scope. The member's own `agent.ctx` is a
 * nearer scope than the preset it inherits, so registering the same section name there
 * replaces the text rather than appending to it.
 *
 * This is the same mechanism `dsh-multitask`'s `worker-persona` uses to replace a
 * coordinator persona on a delegated child; the details that matter are copied from it:
 * dedupe with a `WeakSet` (`agent/created` fires again on the resume path, and a duplicate
 * registration in one scope is a hard rejection), read the Agent from `payload.agent`
 * (the payload is `{ agent }`, not the agent itself), and never throw (an exception here
 * costs the teammate its whole session, which is far worse than a discipline that did not
 * get swapped).
 *
 * ## The gate, and the direction that must not be got wrong
 *
 * Only a `tryMembership(...)` result of `role === 'teammate'` is touched. The failure
 * direction is asymmetric: missing a teammate leaves it with the Lead's text, which is
 * merely wrong; hitting the Lead replaces the Lead's own discipline with the member's,
 * which inverts the whole preset. So every unknown resolves to "do nothing".
 *
 * `tryMembership` accepts the `provisioning` phase, and `agent/created` is announced
 * after registry publication, so the membership is readable in this window.
 *
 * ## What this does NOT do
 *
 * It does not narrow the teammate's tool surface, and it does not change the preset id
 * recorded in its session header — the shadowed section is text, and
 * `session.header.agentPreset` still names the Lead's preset. Anything filtering on that
 * field still sees the Lead. Widening this to tools would be a different decision with a
 * much larger failure surface.
 *
 * @module dsh-qiushi-team-lead/role
 */

import { readFileSync } from 'node:fs'

export const name = 'qiushi-team-role'

/**
 * No `inject` on purpose.
 *
 * What this module needs is an event (`agent/created`) and a per-agent service read off
 * `agent.ctx`. Declaring `inject: ['systemPrompt']` would bind the row to the host
 * service's readiness, while the design premise is "read what is there, stand down
 * quietly when it is not".
 */
export const inject = []

/** Section name shared with the member bundle; shadowing only works on an exact match. */
export const SECTION_NAME = 'qiushi:team-role'

/** Same order as the Lead's own section: the swap must not move the text in the prompt. */
export const SECTION_ORDER = -395

/** The member discipline text, read once at module load. */
export const MEMBER_DISCIPLINE = readFileSync(
  new URL('../../dsh-qiushi-team-member/text/member-discipline.md', import.meta.url),
  'utf8',
).trim()

/** Report one reason once per process, with a greppable marker. */
function warnOnceFactory(ctx) {
  const seen = new Set()
  return (message) => {
    if (seen.has(message)) return
    seen.add(message)
    try {
      ctx.logger?.warn?.(`dsh-qiushi-team-lead/role: ${message}`)
    } catch {
      // A logging channel that is unavailable must not take the session down with it.
    }
  }
}

/**
 * Read the `systemPrompt` service for one agent's own scope.
 *
 * `get()` comes FIRST, and that order is load-bearing. Reading `agent.ctx.systemPrompt`
 * as a property requires the reading fiber to declare `inject: ['systemPrompt']`, and this
 * row declares none; the property read therefore throws, and a `catch` around the whole
 * sequence would swallow that throw and return `undefined` before `get()` ever ran — the
 * swap would then stand down silently and no test that only looks at the result could
 * tell that apart from "this child was not a teammate".
 * @param agent - the candidate Agent.
 * @returns its scoped service, or undefined when the agent is not usable.
 */
function systemPromptOf(agent) {
  try {
    const viaGet = agent?.ctx?.get?.('systemPrompt')
    if (viaGet !== undefined && viaGet !== null) return viaGet
  } catch {
    // Fall through to the property read; neither path is guaranteed on every context.
  }
  try {
    const direct = agent?.ctx?.systemPrompt
    if (direct !== undefined && direct !== null) return direct
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Resolve one agent's Team membership without throwing.
 * @param ctx - the plugin context.
 * @param agent - the candidate Agent.
 * @returns membership, or undefined when the Team service is absent or refuses.
 */
function membershipOf(ctx, agent) {
  try {
    const teams = ctx.get('agentTeams')
    if (typeof teams?.tryMembership !== 'function') return undefined
    return teams.tryMembership(agent)
  } catch {
    return undefined
  }
}

/**
 * Decide whether this Lead preset is the one that spawned the membership's Team.
 *
 * Without this check the row would also rewrite teammates belonging to a Team created by
 * a different Lead preset mounted in the same process, which is a scope it was never
 * meant to reach.
 * @param ctx - the plugin context.
 * @param membership - the teammate's Team identity.
 * @returns true when this preset owns the Team Lead.
 */
function ownLeadPreset(ctx, membership) {
  try {
    const presets = ctx.get('agentPresets')
    if (typeof presets?.composedPreset !== 'function') return false
    return presets.composedPreset(membership.root.ctx) === LEAD_PRESET_ID
  } catch {
    return false
  }
}

/** The preset id this bundle contributes; the Lead-side gate above compares against it. */
export const LEAD_PRESET_ID = 'qiushi-team-lead'

/**
 * Install the module: swap the discipline on every teammate of this preset's Teams.
 * @param ctx - the preset scope's plugin context.
 */
export function apply(ctx) {
  const warn = warnOnceFactory(ctx)

  /**
   * Agents already handled. A `WeakSet` so a collected Agent is not kept alive here.
   *
   * Dedupe is required, not defensive: `agent/created` fires again on the resume path,
   * and registering the same section name twice in one scope is rejected outright.
   */
  const handled = new WeakSet()

  const installDiscipline = (agent) => {
    if (handled.has(agent)) return

    // ── The asymmetry gate: anything that is not provably a teammate is left alone. ──
    const membership = membershipOf(ctx, agent)
    if (membership?.role !== 'teammate') return
    if (!ownLeadPreset(ctx, membership)) return

    const service = systemPromptOf(agent)
    if (service === undefined || service === null || typeof service.section !== 'function') {
      warn(
        'a teammate scope exposes no systemPrompt.section(); it keeps the Lead discipline '
          + '[QIUSHI-ROLE-SKIPPED reason=no-system-prompt]',
      )
      handled.add(agent)
      return
    }

    try {
      service.section({
        name: SECTION_NAME,
        order: SECTION_ORDER,
        interpolate: false,
        text: MEMBER_DISCIPLINE,
      })
      handled.add(agent)
      ctx.logger?.info?.(
        `dsh-qiushi-team-lead: teammate "${membership.name}" given the member discipline [QIUSHI-ROLE-ENGAGED]`,
      )
    } catch (error) {
      handled.add(agent)
      warn(
        `registering the member discipline was declined: ${error instanceof Error ? error.message : String(error)} — `
          + 'that teammate keeps the Lead discipline [QIUSHI-ROLE-SKIPPED reason=section-threw]',
      )
    }
  }

  // `agent/created` is the safe window: it fires after registry publication (so
  // `tryMembership` resolves) and before the first prompt assembly (so the shadowed
  // section still affects that request).
  //
  // `global: true` is REQUIRED, not a convenience. The registry dispatches through
  // `scopeTarget(agent, agent)`, so the routing key is the AGENT OBJECT itself, and an
  // agent's ctx is `createScope(loopCtx, this)` — keyed by that same object with no parent
  // binding. A listener mounted on this preset's scope is therefore not on the routing
  // key's ancestor chain and receives nothing: the first version of this row subscribed
  // that way and never fired once. Every shipped listener of this event subscribes
  // globally for the same reason. The cost of global reach is that this row now sees every
  // agent in the process, which is why the membership and ownership gates below are
  // load-bearing rather than defensive.
  ctx.on('agent/created', (payload) => {
    try {
      installDiscipline(payload?.agent)
    } catch (error) {
      warn(`handling agent/created failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, { global: true })
}
