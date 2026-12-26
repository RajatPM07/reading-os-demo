import type { errorCode } from '../shared/contracts.ts'
import type { ReadingServiceV1 } from '../shared/services.ts'
import type { z } from 'zod'

export type CaptureService = Pick<ReadingServiceV1,
  'listLibrary' | 'listInsights' | 'listRecallAttempts' | 'listActions' | 'registerBook' | 'createProgress' | 'setProgress' | 'changeBookStatus' | 'removeBook' |
  'createInsight' | 'editInsight' | 'recall' | 'scheduleReview' |
  'proposeAction' | 'confirmAction' | 'editAction' | 'recordAction'>

/** What a service method returns on success. */
export type Saved<M extends keyof CaptureService> =
  Extract<Awaited<ReturnType<CaptureService[M]>>, { status: 200 }>['data']

type ErrorCode = z.infer<typeof errorCode>
type Reply = { status: 200; data: unknown; revision: number } | { status: 202; data: { job_id: string } } |
  { error: { code: ErrorCode; retryable: boolean } }
type DataOf<R> = Extract<R, { status: 200 }> extends { data: infer D } ? D : never

export type Outcome<T> =
  | { kind: 'saved'; data: T; revision: number }
  | { kind: 'pending' }
  | { kind: 'failed'; code: ErrorCode; retryable: boolean }

/** Turns any reply into one of three states. Error details never reach the screen. */
export async function settle<R extends Reply>(call: () => Promise<R>): Promise<Outcome<DataOf<R>>> {
  let reply: Reply
  try {
    reply = await call()
  } catch {
    return { kind: 'failed', code: 'temp_failed', retryable: true }
  }
  if ('error' in reply) return { kind: 'failed', code: reply.error.code, retryable: reply.error.retryable }
  if (reply.status === 202) return { kind: 'pending' }
  return { kind: 'saved', data: reply.data as DataOf<R>, revision: reply.revision }
}

/**
 * One submission per form. A failed or pending request keeps its idempotency key while
 * the data is unchanged, so a retry cannot create a second record. A double tap shares
 * the request already in flight.
 */
export function createSubmission(newKey: () => string = () => crypto.randomUUID()) {
  let current: { payload: string; key: string; active: Promise<Outcome<unknown>> | null } | null = null
  return async <P, R extends Reply>(data: P, call: (key: string, data: P) => Promise<R>): Promise<Outcome<DataOf<R>>> => {
    const payload = JSON.stringify(data)
    if (current?.payload !== payload) current = { payload, key: newKey(), active: null }
    const request = current
    request.active ??= settle(() => call(request.key, data)).then(outcome => {
      request.active = null
      if (outcome.kind === 'saved' && current === request) current = null
      return outcome
    })
    return request.active as Promise<Outcome<DataOf<R>>>
  }
}

/** Holds the ID and time of one user event, so retrying it cannot record a second event. */
export function createDraft(newId: () => string = () => crypto.randomUUID()) {
  let current: { signature: string; id: string; at: string } | null = null
  return {
    stamp(signature: string) {
      if (current?.signature !== signature) current = { signature, id: newId(), at: new Date().toISOString() }
      return { id: current.id, at: current.at }
    },
    clear() { current = null },
  }
}

const failures: Record<ErrorCode, string> = {
  unauthorized: 'Sign in again to continue. Your text is still here.',
  forbidden: 'You do not have permission to do this.',
  not_found: 'This item is no longer available.',
  validation: 'Some details were not accepted. Check them and try again.',
  conflict: 'This changed on another device. Your version is still here and was not applied.',
  rate_limited: 'Too many requests. Wait a moment, then try again.',
  credit_unavailable: 'This feature is unavailable because there is no approved credit for it.',
  temp_failed: 'This did not finish. Check your connection and try again.',
  partial: 'Only part of this finished. Try again to complete it.',
}
export function failureText(code: ErrorCode): string { return failures[code] }

export type Checked<T> = { ok: true; value: T } | { ok: false; message: string }
