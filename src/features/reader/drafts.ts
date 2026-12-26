import { createSubmission, failureText, type Outcome } from '../request.ts'
import type { Access } from './access.ts'
import type { Passage } from './service.ts'
import { samePassage } from './text.ts'

type Submit = ReturnType<typeof createSubmission>
export type Draft = {
  source: Passage; note: string
  /** One per draft, so saving again after a recheck cannot create a second record. */
  submit: Submit
  /**
   * The note can change only while editing, so a reply always describes the text on screen. `unclear`
   * means the last save may have worked. Saving again with the same key is the only way to find out.
   */
  state: 'editing' | 'saving' | 'unclear'
  /** Text that an earlier try may have saved. A later refusal of the same text does not settle that. */
  doubt: string | null
  notice: { tone: 'status' | 'alert'; text: string } | null
}
/** These replies do not say whether the note was saved. A lost connection is reported as `temp_failed`. */
const isUnclear = (outcome: Outcome<unknown>) => outcome.kind === 'pending' ||
  outcome.kind === 'failed' && (outcome.code === 'temp_failed' || outcome.code === 'partial')
export const written = (draft: Draft | null) => draft !== null && draft.note.trim() !== ''

const unclear = 'This note may already be saved. Save it again to find out. That will not create a second note. If you change it instead, both versions may be saved.'
const stillUnclear = 'An earlier try may still have saved this note. If you change it, both versions may be saved.'

/**
 * Unsaved practice notes, held in memory for one user, goal and document. A note survives a permission
 * check but is not shown during it. It returns only with the exact passage and version it was written
 * for. If the text is refused, or that passage is gone, the note is dropped: it may quote the text.
 */
export function createDrafts() {
  const listeners = new Set<() => void>()
  let drafts: readonly Draft[] = []
  let lost: 'unsaved' | 'saving' | null = null
  function show(next: readonly Draft[]) {
    drafts = next
    listeners.forEach(listener => listener())
  }
  const get = (source: Passage) => drafts.find(draft => samePassage(draft.source, source)) ?? null
  /** A draft that was dropped or replaced has another `submit`, so a late reply cannot touch the new one. */
  const change = (submit: Submit, update: Partial<Draft>) =>
    show(drafts.map(draft => draft.submit === submit ? { ...draft, ...update } : draft))
  function keep(allowed: (draft: Draft) => boolean) {
    const dropped = drafts.filter(draft => written(draft) && !allowed(draft))
    if (dropped.length > 0) lost = dropped.some(({ state }) => state !== 'editing') ? 'saving' : 'unsaved'
    show(drafts.filter(allowed))
  }
  function write(source: Passage, note: string) {
    const draft = get(source)
    if (!draft) show([...drafts, { source, note, submit: createSubmission(), state: 'editing', doubt: null, notice: null }])
    else if (draft.state === 'editing') change(draft.submit, { note })
  }
  return {
    get, write,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /**
     * Resolves to the saved record, or null. The result is kept with the draft, not with the form.
     * `send` gets the source the draft began with. A retry must repeat it exactly, or it would use a new key.
     */
    async save<T>(source: Passage, send: (submit: Submit, own_note: string, original: Passage) => Promise<Outcome<T>>): Promise<T | null> {
      if (!get(source)) write(source, '')
      const { source: original, submit, note, state, doubt } = get(source)!
      if (state === 'saving') return null
      const own_note = note.trim()
      if (!own_note) {
        change(submit, { notice: { tone: 'alert', text: 'Write one idea to remember.' } })
        return null
      }
      change(submit, { state: 'saving', notice: { tone: 'status', text: 'Saving your note…' } })
      const outcome = await send(submit, own_note, original)
      if (outcome.kind === 'saved') {
        show(drafts.filter(draft => draft.submit !== submit))
        return outcome.data
      }
      if (isUnclear(outcome)) change(submit, { state: 'unclear', doubt: own_note, notice: { tone: 'alert', text: unclear } })
      else {
        const refused = outcome.kind === 'failed' ? failureText(outcome.code) : ''
        change(submit, doubt === own_note ? { state: 'unclear', notice: { tone: 'alert', text: `${refused} ${stillUnclear}` } }
          : { state: 'editing', notice: { tone: 'alert', text: refused } })
      }
      return null
    },
    /** The user's own choice after the warning. The earlier version may still turn out to be saved. */
    editAnyway(source: Passage) {
      const draft = get(source)
      if (draft?.state === 'unclear') change(draft.submit, { state: 'editing', notice: null })
    },
    discard(source: Passage) { show(drafts.filter(draft => !samePassage(draft.source, source))) },
    clear() { lost = null; show([]) },
    follow(access: Access) {
      if (access.kind === 'checking') lost = null
      if (access.kind === 'closed') keep(() => false)
      if (access.kind === 'open') keep(({ source }) =>
        access.sections.some(({ paragraphs }) => paragraphs.some(paragraph => samePassage(paragraph.source, source))))
    },
    notice(access: Access): string | null {
      if (lost === 'saving') return 'Your practice note may already be saved, but this text closed before that was confirmed. Check your insights to see if it was saved.'
      if (lost) return 'Your unsaved practice note was not kept, because the text it was written for is no longer available here.'
      return access.kind !== 'open' && drafts.some(written) ? 'Your unsaved practice note is kept until this check finishes. Stay on this page.' : null
    },
  }
}
export type Drafts = ReturnType<typeof createDrafts>
