import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createSubmission, failureText, type Outcome } from './request.ts'
import { editDraft, isStale, rebaseDraft, remoteFor, type Draft, type Remote } from './state.ts'

type Notice = { tone: 'status' | 'alert'; text: string } | null

/** Shared request state for one form. A failure leaves the user's text in place. */
export function useSubmission() {
  const [submit] = useState(() => createSubmission())
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const [conflict, setConflict] = useState(false)

  async function send<T>(request: (submit: ReturnType<typeof createSubmission>) => Promise<Outcome<T>>, success: string) {
    setBusy(true)
    setNotice(null)
    const outcome = await request(submit)
    setBusy(false)
    setConflict(outcome.kind === 'failed' && outcome.code === 'conflict')
    setNotice(outcome.kind === 'saved' ? { tone: 'status', text: success }
      : outcome.kind === 'pending' ? { tone: 'status', text: 'Still working. This is not finished yet.' }
        : { tone: 'alert', text: failureText(outcome.code) })
    return outcome.kind === 'saved' ? outcome : null
  }
  return {
    busy, notice, conflict, send,
    reject: (text: string) => setNotice({ tone: 'alert', text }),
    clear: () => { setNotice(null); setConflict(false) },
  }
}

/** Unsaved input for one record. `current` is the version now on screen, `base` the one the user started from. */
export function useDraft<T, B>(saved: T, current: B) {
  const [draft, setDraft] = useState<Draft<T, B>>(null)
  return {
    value: draft ? draft.value : saved,
    base: draft ? draft.base : current,
    editing: draft !== null,
    stale: isStale(draft, current),
    set: (value: T) => setDraft(previous => editDraft(previous, value, current)),
    clear: () => setDraft(null),
    rebase: () => setDraft(previous => rebaseDraft(previous, current)),
  }
}

/**
 * Loads one server list and lets a confirmed write update it. If a write lands while a
 * read is in flight, the read runs again, so an older reply cannot hide the new record.
 */
export function useRemote<T>(load: () => Promise<Outcome<T>>) {
  const [state, setState] = useState<Remote<T>>({ load, data: null, error: null })
  const { data, error } = remoteFor(state, load)
  const writes = useRef(0)
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const run = ++latest.current
    let seen: number
    let outcome: Outcome<T>
    do {
      seen = writes.current
      outcome = await load()
    } while (run === latest.current && seen !== writes.current)
    if (run !== latest.current) return
    setState(previous => outcome.kind === 'saved' ? { load, data: outcome.data, error: null } : {
      ...remoteFor(previous, load),
      error: outcome.kind === 'pending' ? 'It is still loading.' : failureText(outcome.code),
    })
  }, [load])

  useEffect(() => {
    void reload()
    return () => { latest.current++ }
  }, [reload])

  const change = useCallback((update: (data: T) => T) => {
    writes.current++
    // A write that finishes after the loader changed belongs to the previous list, so it is dropped.
    setState(previous => previous.load !== load || previous.data === null ? previous
      : { ...previous, data: update(previous.data) })
  }, [load])
  return { data, error, reload, change }
}

export function LoadError({ what, error, onRetry }: { what: string; error: string | null; onRetry: () => void }) {
  return error && (
    <div role="alert">
      <p>{what} could not be loaded. {error}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>
  )
}

/** Offered after a conflict. It fetches the newer version and keeps the user's draft. */
export function LoadLatest({ show, onLoad }: { show: boolean; onLoad: () => void }) {
  return show && <button type="button" onClick={onLoad}>Load the latest version</button>
}

/** Shown when the record changed under an open draft. Saving waits for one of these choices. */
export function VersionChoice({ latest, onMine, onLatest }: { latest: string; onMine: () => void; onLatest: () => void }) {
  return (
    <div role="group" aria-label="Newer version">
      <p>This changed since you started. The latest version: {latest}</p>
      <button type="button" onClick={onMine}>Replace it with mine</button>
      <button type="button" onClick={onLatest}>Keep the latest version</button>
    </div>
  )
}
export const chooseFirst = 'This changed since you started. Choose which version to keep, then save.'

export function NoticeLine({ notice }: { notice: Notice }) {
  return (
    <>
      <p role="status">{notice?.tone === 'status' ? notice.text : ''}</p>
      <p role="alert">{notice?.tone === 'alert' ? notice.text : ''}</p>
    </>
  )
}

export function Field({ label, hint, children }: {
  label: string; hint?: string; children: (ids: { id: string; 'aria-describedby'?: string }) => ReactNode
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(hint && { 'aria-describedby': `${id}-hint` }) })}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  )
}

export function TextField({ label, hint, value, onChange, required, multiline }: {
  label: string; hint?: string; value: string; onChange: (value: string) => void
  required?: boolean; multiline?: boolean
}) {
  return (
    <Field label={label} {...(hint && { hint })}>
      {ids => multiline
        ? <textarea {...ids} rows={3} value={value} aria-required={required} onChange={event => onChange(event.target.value)} />
        : <input {...ids} type="text" value={value} aria-required={required} onChange={event => onChange(event.target.value)} />}
    </Field>
  )
}

export function SelectField<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string>; onChange: (value: T) => void
}) {
  return (
    <Field label={label}>
      {ids => (
        <select {...ids} value={value} onChange={event => onChange(event.target.value as T)}>
          {(Object.entries(options) as [T, string][]).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      )}
    </Field>
  )
}
