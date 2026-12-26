import { sameSourceId } from './progress.ts'
import { goal, ownRows, type ActionRead, type Goal, type InsightRead, type LibraryItem,
  type ProgressRead, type RecallRead, type SourceRef } from '../shared/contracts.ts'

type Records = {
  library: { item: LibraryItem; progress: ProgressRead }[]
  notes: InsightRead[]
  attempts: RecallRead[]
  actions: ActionRead[]
}

export type ExportPlan = { goals: Goal[]; featured: string | null; steps: (goal: Goal) => string | null }

// Project each level, including nested references. Never serialize a service response or tab storage.
function anchor(source: SourceRef) {
  const { ref_kind, library_item_id } = source
  if (source.ref_kind === 'manual_reported') {
    const { title_snapshot, chapter, page, location } = source
    return { ref_kind, library_item_id, title_snapshot, chapter, page, location }
  }
  const { document_id, document_version, chunk_id, start_offset, end_offset } = source
  return { ref_kind, library_item_id, document_id, document_version, chunk_id, start_offset, end_offset }
}

export function exportSnapshot(subject: string, plan: ExportPlan, records: Records, timestamp: string) {
  const goals = ownRows(goal, subject).parse(plan.goals)
  const { library, notes, attempts, actions } = records
  const hasGoal = (id: string) => goals.some(g => g.id === id)
  // Reject a mixed snapshot as a whole. Removed books can still have retained personal notes.
  if ((plan.featured !== null && !hasGoal(plan.featured)) ||
      library.some(({ item, progress }) => item.owner_id !== subject ||
        (progress && !sameSourceId(progress.source.library_item_id, item.id))) ||
      notes.some(n => n.owner_id !== subject || !hasGoal(n.goal_id)) ||
      attempts.some(r => r.owner_id !== subject || !notes.some(n => n.id === r.insight_id)) ||
      actions.some(a => a.owner_id !== subject || !notes.some(n => n.id === a.insight_id && n.goal_id === a.goal_id) ||
        a.events.some(e => e.action_id !== a.id))) throw new Error('Inconsistent demo records')

  const snapshot = {
    version: 1, synthetic: true, exported_at: timestamp, featured_goal_id: plan.featured,
    goals: goals.map(g => ({
      id: g.id, intent: g.intent, interpreted_outcome: g.interpreted_outcome, experience_level: g.experience_level,
      time_budget_minutes: g.time_budget_minutes, language: g.language, budget_preference: g.budget_preference,
      status: g.status, roadmap_steps: plan.steps(g), created_at: g.created_at, updated_at: g.updated_at,
    })),
    library: library.map(({ item, progress }) => ({
      id: item.id, catalog_resource_id: item.catalog_resource_id, title: item.manual_title, author: item.manual_author,
      edition: item.edition, isbn: item.isbn, format: item.format, ownership_state: item.ownership_state,
      learning_status: item.learning_status, replaced_by_id: item.replaced_by_id,
      progress: progress && { source: anchor(progress.source), position_ms: progress.position_ms, updated_at: progress.updated_at },
    })),
    insights: notes.map(({ id, goal_id, own_note, source, schedule, created_at, updated_at }) => ({
      id, goal_id, own_note, source: anchor(source), created_at, updated_at,
      schedule: schedule && { next_review_date: schedule.next_review_date, status: schedule.status },
    })),
    recall: attempts.map(({ insight_id, attempted_at, mode, basis, answer }) =>
      ({ insight_id, attempted_at, mode, basis, answer })),
    actions: actions.map(({ id, goal_id, insight_id, what, when_where_cue, fallback, status, confirmed_at, events }) => ({
      id, goal_id, insight_id, what, when_where_cue, fallback, status, confirmed_at,
      events: events.map(({ event_kind, occurred_at, recorded_at }) => ({ event_kind, occurred_at, recorded_at })),
    })),
  }
  return new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
}
