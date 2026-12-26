import type { Checked, Saved } from '../request.ts'

export type ActionPlan = Saved<'proposeAction'>
export type PlanFields = Pick<ActionPlan, 'what' | 'when_where_cue' | 'fallback'>

/** Checks the user's edited plan. Saving still requires an explicit confirmation. */
export function actionInput(links: Pick<ActionPlan, 'goal_id' | 'insight_id'>, fields: PlanFields): Checked<ActionPlan> {
  const what = fields.what.trim()
  const when_where_cue = fields.when_where_cue.trim()
  const fallback = fields.fallback.trim()
  if (!what) return { ok: false, message: 'Enter one small step.' }
  if (!when_where_cue) return { ok: false, message: 'Enter when and where you will do it.' }
  if (!fallback) return { ok: false, message: 'Enter a fallback for a busy day.' }
  return { ok: true, value: { goal_id: links.goal_id, insight_id: links.insight_id, what, when_where_cue, fallback } }
}
