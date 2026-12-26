// Synthetic, tab-local demo only. No test fixtures, network or real user records.
import { z } from 'zod'
import { actionRead, insightRead, libraryItem, ownRows, progressRead, recallRead, reviewPrecondition, sourceRef,
  reviewWrite, type Goal, type ResponseBody } from '../shared/contracts.ts'
import { exportSnapshot, type ExportPlan } from './previewExport.ts'
import { sameSourceId } from './progress.ts'
import { readerExample } from './previewReader.ts'
import type { CaptureService, ReaderService } from '../features/index.ts'

export type DemoRecords = CaptureService & ReaderService
export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>

function success<T>(data: T, revision = 1) {
  return { status: 200 as const, request_id: crypto.randomUUID(), data: structuredClone(data), revision }
}
function denied(code: 'forbidden' | 'unauthorized' | 'not_found' | 'conflict' | 'validation' | 'temp_failed') {
  return { request_id: crypto.randomUUID(), error: { code, retryable: code === 'temp_failed' } }
}

function position(data: Parameters<CaptureService['setProgress']>[0]['data']) {
  const s = data.source
  return s.ref_kind === 'manual_reported' && sourceRef.safeParse(s).success &&
    Boolean(s.location || s.chapter || s.page)
}

export function previewRecords(scenario: string, goal: Goal, now: () => number,
  hasGoal: (id: string) => boolean, storage?: DemoStorage): DemoRecords & {
    libraryVersion: () => string
    exportRecords: (plan: ExportPlan) => Blob
  } {
  const owner = goal.owner_id
  const reader = readerExample(scenario, owner)
  let interrupt = scenario === 'reader-error'
  const key = 'reading-demo:records:' + owner + ':' + scenario
  const expired = scenario === 'expired'
  const empty = scenario === 'empty' || scenario === 'second'
  const time = () => new Date(now()).toISOString()
  const stamp = new Date(now() - (scenario === 'idle' ? 8 : 1) * 86400000).toISOString()
  const row = (at = time()) => ({ id: crypto.randomUUID(), owner_id: owner, created_at: at, updated_at: at, revision: 1 })
  const item = { ...row(stamp), manual_title: 'Python for Data Analysis', manual_author: 'Wes McKinney',
    ownership_state: 'owned', format: 'physical', learning_status: 'reading' } as const
  const source = { ref_kind: 'manual_reported', library_item_id: item.id,
    title_snapshot: item.manual_title, chapter: 'III' } as const
  const note = { ...row(stamp), goal_id: goal.id, source, own_note: 'Check the column types before grouping rows.', schedule: null }
  const action = row(stamp)
  const schema = z.object({
    library: z.array(z.object({ item: libraryItem, progress: progressRead })).refine(rows =>
      rows.every(({ item, progress }) => item.owner_id === owner &&
        (!progress || sameSourceId(progress.source.library_item_id, item.id)))),
    notes: ownRows(insightRead, owner), actions: ownRows(actionRead, owner), attempts: ownRows(recallRead, owner),
  })
  const stored = storage?.getItem(key)
  let state = schema.parse(stored ? JSON.parse(stored) : empty ?
    { library: [], notes: [], actions: [], attempts: [] } : reader.book ? {
      library: [{ item: { ...row(stamp), ...reader.book }, progress: null }],
      notes: [], actions: [], attempts: [],
    } : {
      library: [{ item, progress: { source, updated_at: stamp, revision: 1, segment_id: null, position_ms: null } }],
      notes: [note],
      actions: [{ ...action, goal_id: goal.id, insight_id: note.id, status: 'active', confirmed_at: stamp,
        what: 'Inspect a sample dataset', fallback: 'Check one column.',
        when_where_cue: 'After breakfast, open a practice notebook.',
        events: [{ action_id: action.id, client_event_id: crypto.randomUUID(), event_kind: 'confirmed',
          occurred_at: stamp, recorded_at: stamp }] }],
      attempts: [{ ...row(stamp), insight_id: note.id, prompt: 'What do you check before grouping?',
        basis: 'own_note', mode: 'skipped', attempted_at: stamp, answer: null, feedback: null }],
    })
  // Persist the initial IDs and timestamps, too. A reload isn't a progress update.
  if (!stored && !expired) storage?.setItem(key, JSON.stringify(state))
  const book = (id: string) => state.library.find(entry => entry.item.id === id)
  const insight = (id: string) => state.notes.find(entry => entry.id === id)
  let conflict = scenario === 'conflict'
  function write<I extends { idempotency_key: string }, T>(apply: (input: I) => ResponseBody<T>) {
    const seen = new Map<string, { body: string; response: ResponseBody<T> }>()
    return async (input: I) => {
      if (expired) return denied('unauthorized')
      const body = JSON.stringify(input)
      const saved = seen.get(input.idempotency_key)
      if (saved) return saved.body === body ? structuredClone(saved.response) : denied('conflict')
      const previous = structuredClone(state)
      try {
        const response = apply(input)
        if ('error' in response) return response
        state = schema.parse(state)
        storage?.setItem(key, JSON.stringify(state))
        seen.set(input.idempotency_key, { body, response: structuredClone(response) })
        return response
      } catch {
        state = previous
        return denied('temp_failed')
      }
    }
  }
  function progressWrite(data: Parameters<CaptureService['createProgress']>[0]['data'], expected: number | undefined) {
    const entry = book(data.source.library_item_id)
    if (!entry) return denied('not_found')
    if (entry.progress?.revision !== expected) return denied('conflict')
    if (data.source.ref_kind === 'verified_in_app') {
      if (!reader.mapping(entry.item) || !reader.passage(data.source)) return denied('forbidden')
      if (data.segment_id !== null || data.position_ms !== null) return denied('validation')
    } else if (!position(data)) return denied('validation')
    const revision = (expected ?? 0) + 1
    entry.progress = { ...data, updated_at: time(), revision }
    return success({ ...row(), ...entry.progress }, revision)
  }
  function advance(record: { revision: number; updated_at: string }) {
    record.revision++
    record.updated_at = time()
  }
  return {
    exportRecords: plan => exportSnapshot(owner, plan, state, time()),
    // Progress and notes do not affect catalogue ranking.
    libraryVersion: () => JSON.stringify(state.library.map(({ item }) => [item.id, item.revision])),
    async listLibrary() {
      return expired ? denied('unauthorized') :
        success(state.library.map(entry => ({ ...entry, access: [], document: reader.mapping(entry.item) })))
    },
    async chunks(documentId) {
      const mapping = reader.book && reader.mapping(book(reader.book.id)?.item)
      if (!mapping || mapping.document_id !== documentId) return denied('forbidden')
      if (interrupt) {
        // Concurrent mounts share one failed read. The next user retry can succeed.
        queueMicrotask(() => { interrupt = false })
        return denied('temp_failed')
      }
      return success(reader.chunks)
    },
    async interpret({ data }) {
      const mapping = reader.mapping(book(data.source.library_item_id)?.item)
      const answer = mapping && reader.answer(data)
      if (!answer) return denied('forbidden')
      return success({ source: data.source, generated_text: answer })
    },
    async audio() { return denied('forbidden') },
    async getJob() { return denied('not_found') },
    async listInsights() { return expired ? denied('unauthorized') : success(state.notes) },
    async listActions() { return expired ? denied('unauthorized') : success(state.actions) },
    async listRecallAttempts(id) {
      return expired ? denied('unauthorized') : success(state.attempts.filter(a => a.insight_id === id))
    },
    registerBook: write(({ data }) => {
      if (data.catalog_resource_id && state.library.some(r => r.item.catalog_resource_id === data.catalog_resource_id)) {
        return denied('conflict')
      }
      const added = libraryItem.parse({ ...data, ...row(), learning_status: 'saved' })
      state.library.push({ item: added, progress: null })
      return success(added)
    }),
    createProgress: write(({ data }) => progressWrite(data, undefined)),
    setProgress: write(({ data, expected_revision }) => progressWrite(data, expected_revision)),
    changeBookStatus: write(({ data, expected_revision }) => {
      const entry = book(data.library_item_id)
      if (!entry) return denied('not_found')
      if (entry.item.revision !== expected_revision) return denied('conflict')
      if (data.learning_status === 'replaced' &&
        (!book(data.replaced_by_id ?? '') || data.replaced_by_id === entry.item.id)) return denied('validation')
      entry.item.learning_status = data.learning_status
      entry.item.replaced_by_id = data.replaced_by_id ?? null
      advance(entry.item)
      return success(entry.item, entry.item.revision)
    }),
    removeBook: write(({ data, expected_revision }) => {
      const entry = book(data.library_item_id)
      if (!entry) return denied('not_found')
      if (entry.item.revision !== expected_revision) return denied('conflict')
      state.library = state.library.filter(r => r !== entry)
      return success({ removed: true as const })
    }),
    createInsight: write(({ data }) => {
      if (!hasGoal(data.goal_id) || !book(data.source.library_item_id)) return denied('not_found')
      if (data.source.ref_kind === 'verified_in_app' &&
          (!reader.mapping(book(data.source.library_item_id)?.item) || !reader.passage(data.source))) return denied('forbidden')
      const created = { ...data, ...row() }
      state.notes.push({ ...created, schedule: null })
      return success(created)
    }),
    editInsight: write(({ data, expected_revision }) => {
      const target = insight(data.insight_id)
      if (!target) return denied('not_found')
      if (conflict) {
        conflict = false
        target.own_note = 'Newer demo edit from a second device.'
        advance(target)
        storage?.setItem(key, JSON.stringify(state))
      }
      if (target.revision !== expected_revision) return denied('conflict')
      target.own_note = data.own_note
      advance(target)
      return success(target, target.revision)
    }),
    recall: write(({ data }) => {
      const current = insight(data.insight_id)
      if (!current) return denied('not_found')
      const result = { basis: 'own_note' as const, feedback: data.mode === 'skipped' ? null : current.own_note }
      state.attempts.push({ ...row(), ...data, ...result })
      return success(result)
    }),
    scheduleReview: write(input => {
      if (!reviewWrite.safeParse(input).success) return denied('validation')
      const current = insight(input.data.insight_id)
      if (!current) return denied('not_found')
      const expected = reviewPrecondition(current)
      if (input.revision_source !== expected.revision_source ||
          input.expected_revision !== expected.expected_revision) return denied('conflict')
      const revision = (current.schedule?.revision ?? 0) + 1
      const { next_review_date } = input.data
      const status = next_review_date === null ? 'paused' as const : 'due' as const
      current.schedule = { next_review_date, status, revision }
      return success({ next_review_date, status }, revision)
    }),
    proposeAction: write(({ data }) => {
      const current = insight(data.insight_id)
      return current ? success({ goal_id: current.goal_id, insight_id: current.id, what: 'Try one idea from my note',
        when_where_cue: 'At my desk after lunch', fallback: 'Reread the takeaway' }) : denied('not_found')
    }),
    confirmAction: write(({ data }) => {
      const { confirmed, ...plan } = data
      if (!confirmed || insight(plan.insight_id)?.goal_id !== plan.goal_id) return denied('not_found')
      const created = { ...row(), ...plan, status: 'planned' as const, confirmed_at: time() }
      state.actions.push({ ...created, events: [{ action_id: created.id, client_event_id: crypto.randomUUID(),
        event_kind: 'confirmed', occurred_at: time(), recorded_at: time() }] })
      return success(created)
    }),
    editAction: write(({ data, expected_revision }) => {
      const target = state.actions.find(a => a.id === data.action_id)
      if (!target || target.insight_id !== data.insight_id || target.goal_id !== data.goal_id) return denied('not_found')
      if (target.revision !== expected_revision) return denied('conflict')
      const { what, when_where_cue, fallback } = data
      Object.assign(target, { what, when_where_cue, fallback })
      advance(target)
      return success(target, target.revision)
    }),
    recordAction: write(({ data, expected_revision }) => {
      const target = state.actions.find(a => a.id === data.action_id)
      if (!target) return denied('not_found')
      if (target.events.some(e => e.client_event_id === data.client_event_id)) return success(target, target.revision)
      if (target.revision !== expected_revision) return denied('conflict')
      target.events.push({ ...data, recorded_at: time() })
      if (data.event_kind === 'completed') target.status = 'complete'
      if (data.event_kind === 'cancelled') target.status = 'cancelled'
      advance(target)
      return success(target, target.revision)
    }),
  }
}
