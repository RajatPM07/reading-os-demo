import { z } from 'zod'

const id = z.uuid()
const positive = z.int().positive()
const text = z.string().trim().min(1)

export const sourceRef = z.discriminatedUnion('ref_kind', [
  z.strictObject({
    ref_kind: z.literal('manual_reported'), library_item_id: id,
    title_snapshot: text, chapter: text.optional(), page: text.optional(), location: text.optional(),
  }),
  z.strictObject({
    ref_kind: z.literal('verified_in_app'), library_item_id: id,
    document_id: id, document_version: positive, chunk_id: id,
    start_offset: z.int().nonnegative(), end_offset: positive,
  }).refine(ref => ref.end_offset > ref.start_offset, 'Empty or reversed anchor'),
])

export const permissions = z.strictObject({
  allow_read: z.boolean().default(false), allow_process: z.boolean().default(false),
  allow_translate: z.boolean().default(false), allow_audio: z.boolean().default(false),
})

// Half-open [start, end) offsets in UTF-16 code units match Reader's String.slice.
export const readableDocument = z.strictObject({
  document_id: id, document_version: positive, offset_unit: z.literal('utf16'),
  status: z.enum(['ready', 'partial']), permissions: permissions.extend({ allow_read: z.literal(true) }),
})
export type ReadableDocument = z.infer<typeof readableDocument>

const versioned = {
  id, owner_id: id, created_at: z.iso.datetime(), updated_at: z.iso.datetime(), revision: positive,
}
export const libraryItem = z.strictObject({
  ...versioned,
  catalog_resource_id: id.nullish(), manual_title: text.nullish(), manual_author: text.nullish(),
  edition: text.nullish(), isbn: text.nullish(), replaced_by_id: id.nullish(),
  ownership_state: z.enum(['owned', 'unowned', 'unknown']),
  format: z.enum(['physical', 'kindle', 'pdf', 'web', 'other']),
  learning_status: z.enum(['saved', 'reading', 'selected_parts', 'stopped', 'completed', 'replaced']),
}).refine(item => !!(item.catalog_resource_id || item.manual_title), 'Missing title or resource')

export const mutation = <T extends z.ZodType>(data: T) =>
  z.strictObject({ idempotency_key: id, data })

export const update = <T extends z.ZodType>(data: T) =>
  mutation(data).extend({ expected_revision: positive })

export const errorCode = z.enum([
  'unauthorized', 'forbidden', 'not_found', 'validation', 'conflict',
  'rate_limited', 'credit_unavailable', 'temp_failed', 'partial',
])

function allowsRetry(code: z.infer<typeof errorCode> | undefined) {
  return code === 'temp_failed' || code === 'rate_limited' || code === 'partial'
}

export const response = <T extends z.ZodType>(data: T) => z.union([
  z.strictObject({ status: z.literal(200), request_id: id, revision: positive, data }),
  z.strictObject({
    status: z.literal(202), request_id: id, revision: positive,
    data: z.strictObject({ job_id: id }),
  }),
  z.strictObject({
    request_id: id,
    error: z.strictObject({ code: errorCode, retryable: z.boolean() })
      .refine(e => !e.retryable || allowsRetry(e.code)),
  }),
])

export const job = z.strictObject({
  job_id: id,
  topic: z.enum(['roadmap', 'parse', 'audio', 'explain', 'translate', 'recall', 'delete_document']),
  state: z.enum([
    'queued', 'leased', 'submitted', 'waiting_provider', 'processing_result', 'succeeded',
    'partial', 'failed', 'blocked_credit', 'blocked_permission', 'uncertain', 'cancelled',
  ]),
  retryable: z.boolean(),
  error_code: errorCode.optional(),
  progress: z.strictObject({
    completed: z.int().nonnegative(), total: positive,
  }).refine(count => count.completed <= count.total).optional(),
  partial_chunk_ids: z.array(id).optional(),
}).refine(j => !j.retryable ||
  (['failed', 'partial'].includes(j.state) && allowsRetry(j.error_code)))

export const accessType = z.enum([
  'link_only', 'preview', 'borrow', 'free_full_text', 'open_licensed', 'paid', 'unknown',
  'authorized_in_app',
])
export const goal = z.strictObject({
  ...versioned, intent: text, interpreted_outcome: text.nullable(), experience_level: text.nullable(),
  time_budget_minutes: positive.nullable(), language: text,
  budget_preference: z.enum(['free_only', 'include_paid']),
  status: z.enum(['active', 'paused', 'completed', 'archived']),
})

export type SourceRef = z.infer<typeof sourceRef>
export type Permissions = z.infer<typeof permissions>
export type LibraryItem = z.infer<typeof libraryItem>
export type AccessType = z.infer<typeof accessType>
export type Goal = z.infer<typeof goal>
export type Job = z.infer<typeof job>
export type Mutation<T> = z.infer<ReturnType<typeof mutation<z.ZodType<T>>>>
export type Update<T> = z.infer<ReturnType<typeof update<z.ZodType<T>>>>
export type ResponseBody<T> = z.infer<ReturnType<typeof response<z.ZodType<T>>>>

export function ownRows<T extends z.ZodType<{ owner_id: string }>>(schema: T, subject: string) {
  const owner = id.parse(subject)
  return z.array(schema).refine(rows => rows.every(row => row.owner_id === owner))
}

const date = z.iso.date().nullable()
const scheduleState = z.strictObject({
  next_review_date: date, status: z.enum(['due', 'paused', 'complete']),
})

export const insightRead = z.strictObject({
  ...versioned, goal_id: id, source: sourceRef, own_note: text,
  schedule: scheduleState.extend({ revision: positive }).nullable(),
})

export const recallRead = z.strictObject({
  ...versioned, insight_id: id, prompt: text, attempted_at: z.iso.datetime(),
  mode: z.enum(['unaided', 'hinted', 'revealed', 'skipped']),
  basis: z.enum(['authorized_passage', 'own_note']),
  answer: text.nullable(), feedback: text.nullable(),
}).refine(r => r.mode !== 'skipped' || (r.answer === null && r.feedback === null))
  .refine(r => r.mode !== 'unaided' || r.answer !== null)

const event = z.strictObject({
  action_id: id, client_event_id: id,
  event_kind: z.enum(['confirmed', 'completed', 'rescheduled', 'missed', 'cancelled']),
  occurred_at: z.iso.datetime(), recorded_at: z.iso.datetime(),
})
export const actionRead = z.strictObject({
  ...versioned, goal_id: id, insight_id: id, what: text, when_where_cue: text, fallback: text,
  status: z.enum(['planned', 'active', 'paused', 'complete', 'cancelled']),
  confirmed_at: z.iso.datetime(), events: event.array(),
}).refine(action => action.events.every(entry => entry.action_id === action.id))

export const progressRead = z.strictObject({
  source: sourceRef, segment_id: id.nullable(), position_ms: z.int().nonnegative().nullable(),
  updated_at: z.iso.datetime(), revision: positive,
}).nullable()

// An insight precondition requires the schedule to be absent at write time.
export const reviewWrite = update(z.strictObject({ insight_id: id, next_review_date: date }))
  .extend({ revision_source: z.enum(['insight', 'schedule']) })

export function reviewPrecondition({ revision, schedule }: InsightRead) {
  return schedule === null
    ? { revision_source: 'insight', expected_revision: revision } as const
    : { revision_source: 'schedule', expected_revision: schedule.revision } as const
}

export type InsightRead = z.infer<typeof insightRead>
export type RecallRead = z.infer<typeof recallRead>
export type ActionRead = z.infer<typeof actionRead>
export type ProgressRead = z.infer<typeof progressRead>
export type ReviewWrite = z.infer<typeof reviewWrite>
export type ScheduleState = z.infer<typeof scheduleState>
