import type { Job } from '../../shared/contracts.ts'
import { failureText, settle } from '../request.ts'
import { isPlayable } from './audio.ts'
import type { Ask, AudioAsk, ReaderService } from './service.ts'
import { samePassage } from './text.ts'

type AnyAsk = Ask | AudioAsk
/** What a finished request holds. Audio is a short-lived link to one recording. */
export type Ready<A extends AnyAsk> = A extends AudioAsk ? { url: string; segmentId: string } : { text: string }
export type Answer<A extends AnyAsk = Ask> =
  | { kind: 'idle' }
  | { kind: 'working'; slow: boolean }
  | { kind: 'ready' } & Ready<A>
  /** `retry` may send the request again. `check` only asks about work already sent. */
  | { kind: 'failed'; message: string; next: 'retry' | 'check' | null }

/** The identity of work already sent. It holds no text, so it can outlive a closed reader. */
type Request = { key: string; job: string | null }
type Entry = { operation: AnyAsk['operation']; request: Request; answer: Answer<AnyAsk>; run: number; timers: Set<ReturnType<typeof setTimeout>> }

const slowAfter = 15_000
const stopAfter = 60_000
const checkEvery = 2_000
const idle: Answer<never> = { kind: 'idle' }
const verbs = { explain: 'explain', translate: 'translate', audio: 'make audio from' } as const

function keyOf(ask: AnyAsk) {
  if (ask.operation === 'audio') return JSON.stringify([ask.operation, ask.chunk_id, ask.codec, ask.model, ask.speaker, ask.language])
  const { source: s, operation, language } = ask
  return JSON.stringify([
    s.library_item_id, s.document_id, s.document_version, s.chunk_id, s.start_offset, s.end_offset, operation, language,
  ])
}
/**
 * Shared by every reader on one service, so leaving and returning continues the same request.
 * A page reload empties it. Until the server recognises repeated work itself, live calls must stay off.
 */
const sent = new WeakMap<object, Map<string, Request>>()
function requestFor(service: object, subject: string, ask: AnyAsk, newKey: () => string): Request {
  const requests = sent.get(service) ?? new Map<string, Request>()
  sent.set(service, requests)
  const id = `${subject}:${keyOf(ask)}`
  const request = requests.get(id) ?? { key: newKey(), job: null }
  requests.set(id, request)
  return request
}

const isRefusal = (code: string) => code === 'forbidden' || code === 'unauthorized'
export const denied = ({ operation }: Pick<AnyAsk, 'operation'>) =>
  `You do not have permission to ${verbs[operation]} this text. Owning a copy does not give this permission.`

/** What a stopped job means for the user. Null means it is still running or has a result to collect. */
function stopped(job: Job, ask: AnyAsk): { message: string; next: 'retry' | 'check' | null; restart?: true; refused?: true } | null {
  const again = job.retryable ? { next: 'retry', restart: true } as const : { next: null }
  switch (job.state) {
    case 'failed': return { message: `This did not finish.${job.retryable ? ' You can try again.' : ''}`, ...again }
    case 'partial': return { message: 'The result was incomplete, so it is not shown.', ...again }
    case 'cancelled': return { message: 'This was cancelled.', next: null }
    case 'blocked_credit': return { message: failureText('credit_unavailable'), next: null }
    case 'blocked_permission': return { message: denied(ask), next: null, refused: true }
    case 'uncertain': return {
      message: 'It is not known whether this finished. It may already have been charged, so it will not be sent again.',
      next: 'check',
    }
    default: return null
  }
}

/**
 * Holds one request per passage, operation and language while the reader is open.
 * Reopening a passage shows the answer it already has. Every repeat reuses the first
 * idempotency key, except after the server reports a finished failure that may be retried.
 */
export function createInterpreter(
  service: Pick<ReaderService, 'interpret' | 'audio' | 'getJob'>,
  { subject, onRefused = () => {}, newKey = () => crypto.randomUUID() }: {
    subject: string
    /** Called after any refusal, so the reader can check that the text itself may still be shown. */
    onRefused?: (reason: string) => void
    newKey?: () => string
  },
) {
  const entries = new Map<string, Entry>()
  const listeners = new Set<() => void>()
  let opened = false

  function finish(entry: Entry, answer: Answer<AnyAsk>) {
    entry.run++
    entry.timers.forEach(clearTimeout)
    entry.timers.clear()
    show(entry, answer)
  }
  function show(entry: Entry, answer: Answer<AnyAsk>) {
    entry.answer = answer
    listeners.forEach(listener => listener())
  }
  function after(entry: Entry, ms: number, action: () => void) {
    const timer = setTimeout(() => { entry.timers.delete(timer); action() }, ms)
    entry.timers.add(timer)
  }
  /**
   * Final, whatever the retry flag says. Everything that needed the same right goes too: finished
   * answers are dropped, and work in progress is cancelled so a late success cannot appear.
   */
  function refuse(entry: Entry, ask: AnyAsk, signedOut: boolean) {
    const message = signedOut ? failureText('unauthorized') : denied(ask)
    const refusal: Answer<never> = { kind: 'failed', message, next: null }
    for (const other of entries.values()) {
      if (other === entry || !(signedOut || other.operation === ask.operation)) continue
      if (other.answer.kind === 'ready') finish(other, idle)
      if (other.answer.kind === 'working') finish(other, refusal)
    }
    finish(entry, refusal)
    onRefused(message)
  }
  const unfinished = (entry: Entry): Answer<never> => entry.request.job
    ? { kind: 'failed', next: 'check', message: 'This is taking longer than expected. Check again later. It will not be sent twice.' }
    : { kind: 'failed', next: 'retry', message: 'No reply yet. Trying again continues the same request.' }

  function send(ask: AnyAsk, idempotency_key: string) {
    if (ask.operation !== 'audio') return service.interpret({ idempotency_key, data: ask })
    const { chunk_id, model, speaker, language, codec } = ask
    return service.audio({ idempotency_key, data: { chunk_id, model, speaker, language, codec } })
  }
  function begin(entry: Entry, ask: AnyAsk) {
    finish(entry, { kind: 'working', slow: false })
    const { run } = entry
    after(entry, slowAfter, () => show(entry, { kind: 'working', slow: true }))
    after(entry, stopAfter, () => finish(entry, unfinished(entry)))
    return work(entry, ask, run)
  }

  async function work(entry: Entry, ask: AnyAsk, run: number) {
    const { request } = entry
    const live = () => entry.run === run
    const fail = (message: string, next: 'retry' | 'check' | null) => finish(entry, { kind: 'failed', message, next })
    for (;;) {
      const { job } = request
      if (job) {
        await new Promise<void>(resolve => after(entry, checkEvery, resolve))
        const status = await settle(() => service.getJob(job))
        if (!live()) return
        if (status.kind === 'failed' && isRefusal(status.code)) return refuse(entry, ask, status.code === 'unauthorized')
        if (status.kind === 'failed' && !status.retryable) return fail(failureText(status.code), 'check')
        if (status.kind !== 'saved') continue
        const end = stopped(status.data, ask)
        if (end?.restart) { request.key = newKey(); request.job = null }
        if (end?.refused) return refuse(entry, ask, false)
        if (end) return fail(end.message, end.next)
        if (status.data.state !== 'succeeded') continue
      }
      const outcome = await settle(async () => {
        const reply = await send(ask, request.key)
        // Kept even if this reply came too late, so the next step checks the job instead of sending again.
        if ('status' in reply && reply.status === 202) request.job = reply.data.job_id
        return reply
      })
      if (!live()) return
      if (outcome.kind === 'pending') continue
      if (outcome.kind === 'failed') {
        if (isRefusal(outcome.code)) return refuse(entry, ask, outcome.code === 'unauthorized')
        return fail(failureText(outcome.code), !outcome.retryable ? null : request.job ? 'check' : 'retry')
      }
      const { data } = outcome
      if (ask.operation === 'audio') {
        return 'url' in data && data.codec === ask.codec && isPlayable(data.url)
          ? finish(entry, { kind: 'ready', url: data.url, segmentId: data.segment_id })
          : fail('The reply was not the audio you asked for, so it is not played.', null)
      }
      return 'generated_text' in data && samePassage(data.source, ask.source) && data.generated_text.trim()
        ? finish(entry, { kind: 'ready', text: data.generated_text.trim() })
        : fail('The reply did not match this passage, so it is not shown.', null)
    }
  }

  return {
    /** The key includes the operation, so an entry always holds the result type of its own request. */
    get: <A extends AnyAsk>(ask: A) => (entries.get(keyOf(ask))?.answer ?? idle) as Answer<A>,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /**
     * Audio is asked for again even when a link is held or a reply is pending: both are dropped at once,
     * so only a check made after this call can start a player. The same key means no second charge.
     */
    async ask(ask: AnyAsk) {
      if (!opened) return
      let entry = entries.get(keyOf(ask))
      if (!entry) {
        entry = { operation: ask.operation, request: requestFor(service, subject, ask, newKey), answer: idle, run: 0, timers: new Set() }
        entries.set(keyOf(ask), entry)
      }
      const { answer } = entry
      const again = answer.kind === 'failed' ? answer.next : ask.operation === 'audio'
      if (answer.kind !== 'idle' && !again) return
      await begin(entry, ask)
    },
    open() { opened = true },
    /**
     * Stops every timer and check, drops all generated text and ignores late replies. Only request
     * keys and job IDs stay, so asking again is authorized by the server and is not charged twice.
     */
    close() {
      opened = false
      for (const entry of entries.values()) finish(entry, idle)
    },
  }
}
export type Interpreter = ReturnType<typeof createInterpreter>
