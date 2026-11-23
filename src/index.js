/**
 * dsh-qiushi-team-lead — the bundle patch, the Lead discipline row, and the teammate role
 * swap.
 *
 * The preset this bundle contributes is generated into `cordis.patch.yml`; the runtime
 * API here is three modules:
 *
 * - `./discipline` — one prompt section, `qiushi:team-role`, carrying the Lead discipline.
 *   Named identically to the member bundle's section so a teammate's own scope can shadow
 *   it.
 * - `./role` — the swap itself: on `agent/created`, a `spawn_teammate` teammate of this
 *   preset's Team gets the member discipline in place of the inherited Lead text.
 * - `.` — this file; nothing but documentation.
 *
 * What this bundle changes relative to `dsh-qiushi-team`:
 *
 * - The methodology frame is unchanged (same row, same order -400).
 * - One extra prompt section at -395 with the Lead discipline.
 * - The delegation rows that were disabled now run under `agentPreset:
 *   qiushi-team-member`, so a plain subagent gets the member preset for real rather than
 *   inheriting this one.
 * - The `./role` row is appended last.
 * @module dsh-qiushi-team-lead
 */

export {}
