// Client contract only. The authenticated service derives the owner and checks all IDs,
// permissions, revisions and idempotency keys. Nothing here authorizes a request.
import type {
  ActionRead, InsightRead, ReadableDocument, RecallRead, ProgressRead, ReviewWrite, ScheduleState,
  AccessType, Goal, Job, LibraryItem, Mutation, Permissions, ResponseBody, SourceRef, Update,
} from './contracts.ts'

type Id = string
type Result<T> = Promise<ResponseBody<T>>
type Versioned = Pick<Goal, 'id' | 'owner_id' | 'revision' | 'created_at' | 'updated_at'>
type GoalInput = Omit<Goal, keyof Versioned | 'status'>
type Goals = { goals: Goal[]; featured_goal_id: Id | null }
type BookInput = Omit<LibraryItem, keyof Versioned | 'learning_status' | 'replaced_by_id'>
type Passage = Extract<SourceRef, { ref_kind: 'verified_in_app' }>
type Access = {
  access_type: AccessType
  source_url: string | null
  verified_at: string | null
  evidence: string | null
}
export type Candidate = {
  resource_id: Id
  title: string
  author: string
  edition: string | null
  classification: 'nonfiction'
  provider: string
  provider_id: string
  source_url: string
  verified_at: string
  access: Exclude<AccessType, 'authorized_in_app'>
}
type Choice = {
  resource: Candidate
  kind: 'primary' | 'alternative'
  library_item_id: Id | null
  rationale: string
  estimates: { fit: string; difficulty: string; overlap: string }
  gaps: string[]
}
export type Stage = {
  id: Id
  ordinal: number
  outcome: string
  estimated_effort: string
  level: string
} & ({ status: 'no_match'; choices: [] } | { status: 'ready'; choices: [Choice, ...Choice[]] })

type Progress = { source: SourceRef; segment_id: Id | null; position_ms: number | null }
type InsightInput = { goal_id: Id; source: SourceRef; own_note: string }
type Recall = {
  insight_id: Id
  prompt: string
  attempted_at: string
} & (
  | { mode: 'skipped'; answer: null }
  | { mode: 'unaided' | 'hinted' | 'revealed'; answer: string | null }
)
type Action = { goal_id: Id; insight_id: Id; what: string; when_where_cue: string; fallback: string }
type SavedAction = Omit<ActionRead, 'events'>
type DocumentState = {
  document_id: Id
  status: 'upload_pending' | 'queued' | 'processing' | 'partial' | 'ready' | 'failed' | 'deleting' | 'deleted'
  missing_ranges: { first_page: number; last_page: number }[]
}

export interface ReadingServiceV1 {
  listGoals(): Result<Goals>
  createGoal(input: Mutation<GoalInput>): Result<Goals>
  updateGoal(input: Update<{ goal_id: Id; changes: Partial<GoalInput> }>): Result<Goals>
  featureGoal(input: Update<{ goal_id: Id | null }>): Result<Goals>
  stopGoal(input: Update<{ goal_id: Id; status: 'paused' | 'archived' }>): Result<Goals>

  search(input: { query: string; keywords: string[] }): Result<Candidate[]>
  generateRoadmap(input: Update<{
    goal_id: Id; constraints: string[]; library_item_ids: Id[]
  }>): Result<Stage[]>
  replaceStage(input: Update<{ stage_id: Id; resource_id: Id }>): Result<Stage>
  reviseStage(input: Update<{
    stage_id: Id; resource_id: Id; feedback: 'too_hard' | 'already_know' | 'relevant' | 'not_relevant'
  }>): Result<Stage>

  listLibrary(): Result<{ item: LibraryItem; access: Access[]; progress: ProgressRead; document?: ReadableDocument | null }[]>
  registerBook(input: Mutation<BookInput>): Result<LibraryItem>
  recordAccess(input: Mutation<{ library_item_id: Id; source_url: string }>): Result<Access>
  createProgress(input: Mutation<Progress>): Result<Progress & Versioned>
  setProgress(input: Update<Progress>): Result<Progress & Versioned>
  changeBookStatus(input: Update<{
    library_item_id: Id; learning_status: LibraryItem['learning_status']; replaced_by_id?: Id
  }>): Result<LibraryItem>
  removeBook(input: Update<{ library_item_id: Id }>): Result<{ removed: true }>

  authorizeImport(input: Mutation<{
    library_item_id: Id; declared_source: string; license: string; permissions: Permissions
    bytes: number; sha256: string; mime: 'text/plain' | 'application/pdf'; page_count: number | null
  }>): Result<{ document_id: Id; upload_url: string }>
  finalizeImport(input: Update<{ document_id: Id }>): Result<DocumentState>
  chunks(document_id: Id): Result<{ source: Passage; text: string }[]>
  audio(input: Mutation<{
    chunk_id: Id; model: string; speaker: string; language: string; codec: 'mp3' | 'opus'
  }>): Result<{ segment_id: Id; url: string; codec: 'mp3' | 'opus' }>
  interpret(input: Mutation<{
    source: Passage; operation: 'explain' | 'translate'; language: string
  }>): Result<{ source: Passage; generated_text: string }>

  listInsights(): Result<InsightRead[]>
  listRecallAttempts(insight_id: Id): Result<RecallRead[]>
  listActions(): Result<ActionRead[]>
  createInsight(input: Mutation<InsightInput>): Result<InsightInput & Versioned>
  editInsight(input: Update<{ insight_id: Id; own_note: string; source: SourceRef }>): Result<InsightInput & Versioned>
  recall(input: Mutation<Recall>): Result<{
    basis: 'authorized_passage' | 'own_note'; feedback: string | null
  }>
  // Response revision is the schedule revision, including after clearing the date.
  scheduleReview(input: ReviewWrite): Result<ScheduleState>
  proposeAction(input: Mutation<{ insight_id: Id }>): Result<Action>
  confirmAction(input: Mutation<Action & { confirmed: true }>): Result<SavedAction>
  editAction(input: Update<Action & { action_id: Id }>): Result<SavedAction>
  recordAction(input: Update<{
    action_id: Id; client_event_id: Id; occurred_at: string
    event_kind: 'completed' | 'rescheduled' | 'missed' | 'cancelled'
  }>): Result<SavedAction>

  exportAccount(): Result<Blob>
  deleteData(input: Update<{
    target: { kind: 'account' } | { kind: 'document'; document_id: Id }; confirmed: true
  }>): Result<{ local_deleted: boolean; provider_retention: string }>
  getJob(job_id: Id): Result<Job>
}
