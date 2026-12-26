import type { ProgressRead } from '../../shared/contracts.ts'
import { failureText, settle, type Outcome } from '../request.ts'
import { ownedBy } from '../state.ts'
import type { Drafts } from './drafts.ts'
import { rightsFor, type Rights } from './rights.ts'
import type { Chunk, ReaderService } from './service.ts'
import { latestPlace, toSections, type Section } from './text.ts'

export type Access =
  | { kind: 'checking' }
  /** The check did not finish, so it proves nothing. */
  | { kind: 'failed'; message: string }
  | { kind: 'closed'; message: string }
  | { kind: 'open'; sections: Section[]; rights: Rights; progress: ProgressRead }

const closed = {
  forbidden: 'You do not have permission to read this text here. Owning a copy does not give this permission.',
  not_found: 'This text is no longer available.',
  unauthorized: 'Sign in again to read this text.',
  untrusted: 'This text could not be matched to its source, so it is not shown.',
  mismatch: 'This text does not match your library record, so it is not shown. It may have changed.',
  other: 'This text could not be opened.',
}
const close = (why: keyof typeof closed): Access => ({ kind: 'closed', message: closed[why] })

/** Null when the reply is usable. A refusal is final, whatever its retry flag says. */
function problem(outcome: Outcome<unknown>): Access | null {
  if (outcome.kind === 'saved') return null
  if (outcome.kind === 'pending') return { kind: 'failed', message: 'It is still loading.' }
  const { code } = outcome
  if (code === 'forbidden' || code === 'not_found' || code === 'unauthorized') return close(code)
  return outcome.retryable ? { kind: 'failed', message: failureText(code) } : close('other')
}

type Library = Extract<Awaited<ReturnType<ReaderService['listLibrary']>>, { status: 200 }>['data']
export function decide(chunks: Outcome<Chunk[]>, library: Outcome<Library>, bookId: string, documentId: string): Access {
  const problems = [problem(chunks), problem(library)].filter(found => found !== null)
  if (problems.length > 0) return problems.find(({ kind }) => kind === 'closed') ?? problems[0]!
  if (chunks.kind !== 'saved' || library.kind !== 'saved') return close('other')
  const entry = library.data.find(row => row.item.id === bookId)
  if (!entry) return close('not_found')
  const sections = toSections(chunks.data, bookId, documentId)
  if (!sections) return close('untrusted')
  const rights = rightsFor(entry.document, documentId, chunks.data)
  return rights ? { kind: 'open', sections, rights, progress: entry.progress } : close('mismatch')
}

/**
 * The right to show the text, the rights to its tools and the saved place, read together. Every check
 * closes the text at once. Only the newest check can open it again, and only when both replies succeed.
 */
export function createAccess(service: Pick<ReaderService, 'chunks' | 'listLibrary'>, { subject, bookId, documentId, drafts }: {
  subject: string; bookId: string; documentId: string; drafts?: Drafts
}) {
  const listeners = new Set<() => void>()
  let access: Access = { kind: 'checking' }
  let latest = 0
  /** A place saved while a check was running, which that check may not have seen. */
  let saved: NonNullable<ProgressRead> | null = null
  function show(next: Access) {
    access = next
    drafts?.follow(next)
    listeners.forEach(listener => listener())
  }
  return {
    get: () => access,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async check() {
      const run = ++latest
      saved = null
      show({ kind: 'checking' })
      const [chunks, library] = await Promise.all([settle(() => service.chunks(documentId)), settle(() => service.listLibrary())])
      if (run !== latest) return
      const next = decide(chunks, ownedBy(library, subject, row => row.item.owner_id), bookId, documentId)
      show(next.kind === 'open' && saved ? { ...next, progress: latestPlace(next.progress, saved) } : next)
    },
    savePlace(progress: NonNullable<ProgressRead>) {
      saved = saved ? latestPlace(saved, progress) : progress
      if (access.kind === 'open') show({ ...access, progress: latestPlace(access.progress, progress) })
    },
    /** Nothing that is still loading can open the text after this. */
    stop() {
      latest++
      drafts?.clear()
      show({ kind: 'checking' })
    },
  }
}
