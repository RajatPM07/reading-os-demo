import type { ActionRead, InsightRead } from '../shared/contracts.ts'

// Review dates are calendar days. Only event timestamps represent instants.
export function localDay(now: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const year = String(now.getFullYear()).padStart(4, '0')
  return `${year}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function todaySummary(subject: string, goalId: string, notes: InsightRead[], actions: ActionRead[]) {
  const belongs = (row: InsightRead | ActionRead) => row.owner_id === subject && row.goal_id === goalId
  const focused = notes.filter(belongs)
  const ids = new Set(focused.map(note => note.id))
  const review = focused.flatMap(({ schedule }) =>
    schedule?.status === 'due' && schedule.next_review_date ? [schedule.next_review_date] : []
  ).sort()[0]

  const plans = actions.filter(plan => belongs(plan) && ids.has(plan.insight_id))
  const history = plans.flatMap(plan => plan.events
    .filter(event => event.action_id === plan.id)
    .map(event => ({ ...event, what: plan.what })))
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at) ||
      Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
    .slice(0, 3)

  return {
    hasNotes: ids.size > 0, review, history,
    action: plans.find(plan => plan.status === 'active' || plan.status === 'planned')?.what,
  }
}
