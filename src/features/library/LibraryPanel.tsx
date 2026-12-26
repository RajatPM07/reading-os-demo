import { useCallback, useRef, useState, type ReactNode } from 'react'
import type { LibraryItem } from '../../shared/contracts.ts'
import {
  chooseFirst, LoadError, LoadLatest, NoticeLine, SelectField, TextField, useDraft, useRemote, useSubmission, VersionChoice,
} from '../form.tsx'
import { settle, type CaptureService, type Saved } from '../request.ts'
import { ownedBy, upsert } from '../state.ts'
import { bookInput, describePlace, formats, ownership, positionRef, savedStatus, statusChange, statuses, type Place, type Status } from './book.ts'
import { isIdle } from './idle.ts'
import { PlaceFields } from './PlaceFields.tsx'

type Entry = Saved<'listLibrary'>[number]

export function LibraryPanel({ service, subject, children, now = Date.now }: {
  service: CaptureService
  /** Verified ID of the signed-in user. */
  subject: string
  /** Optional content for each book, such as insight capture. */
  children?: (book: LibraryItem) => ReactNode
  now?: () => number
}) {
  const load = useCallback(async () =>
    ownedBy(await settle(() => service.listLibrary()), subject, ({ item }) => item.owner_id), [service, subject])
  const { data, error, reload, change } = useRemote(load)
  const entries = data?.toSorted((a, b) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at))
  const update = (id: string, next: Partial<Entry>) =>
    change(all => all.map(entry => entry.item.id === id ? { ...entry, ...next } : entry))

  return (
    <section aria-label="Library">
      <h2>Library</h2>
      <LoadError what="Your library" error={error} onRetry={() => void reload()} />
      {!entries && !error && <p role="status">Loading your library</p>}
      {entries && (
        <>
          <AddBook service={service} onAdded={item => change(all =>
            upsert(all, { item, access: [], progress: null }, entry => entry.item))} />
          {entries.length === 0 && <p>No books yet. Add one you are reading anywhere.</p>}
          <ul>
            {entries.map(entry => (
              <li key={entry.item.id}>
                <BookCard entry={entry} service={service} idle={isIdle(entry, now())}
                  others={entries.map(({ item }) => item).filter(item =>
                    item.owner_id === subject && item.id.toLowerCase() !== entry.item.id.toLowerCase())}
                  onChanged={next => update(entry.item.id, next)} onReload={() => void reload()}
                  onRemoved={() => change(all => all.filter(({ item }) => item.id !== entry.item.id))} />
                {children?.(entry.item)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function AddBook({ service, onAdded }: { service: CaptureService; onAdded: (item: LibraryItem) => void }) {
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [format, setFormat] = useState<LibraryItem['format']>('physical')
  const [owned, setOwned] = useState<LibraryItem['ownership_state']>('unknown')
  const form = useSubmission()

  async function save() {
    const input = bookInput({ title, author, format, ownership: owned })
    if (!input.ok) return form.reject(input.message)
    const saved = await form.send(submit => submit(input.value, (idempotency_key, data) =>
      service.registerBook({ idempotency_key, data })), 'Book added.')
    if (!saved) return
    onAdded(saved.data)
    setTitle('')
    setAuthor('')
  }

  return (
    <form aria-label="Add a book" noValidate onSubmit={event => { event.preventDefault(); void save() }}>
      <h3>Add a book</h3>
      <TextField label="Title" required value={title} onChange={setTitle} />
      <TextField label="Author (optional)" value={author} onChange={setAuthor} />
      <SelectField label="Format" value={format} options={formats} onChange={setFormat} />
      <SelectField label="Ownership" value={owned} options={ownership} onChange={setOwned} />
      <p><small>Owning a book does not give permission to import or process its text.</small></p>
      <button type="submit" disabled={form.busy}>Add book</button>
      <NoticeLine notice={form.notice} />
    </form>
  )
}

const titleOf = (item: LibraryItem) => item.manual_title ?? 'Untitled book'

function BookCard({ entry, others, service, idle, onChanged, onReload, onRemoved }: {
  entry: Entry; others: LibraryItem[]; service: CaptureService; idle: boolean
  onChanged: (next: Partial<Entry>) => void; onReload: () => void; onRemoved: () => void
}) {
  const { item } = entry
  const draft = useDraft(savedStatus(item), item.revision)
  const { status } = draft.value
  // Never submit a hidden ID if the replacement disappeared while editing.
  const selected = draft.value.replacement.toLowerCase()
  const replacement = others.find(book => book.id.toLowerCase() === selected)?.id ?? ''
  const setStatus = (next: Status) => draft.set({ ...draft.value, status: next })
  const [confirming, setConfirming] = useState(false)
  // Continuing records nothing, so this lasts only until the library is opened again.
  const [continued, setContinued] = useState(false)
  const position = useRef<HTMLDivElement>(null)
  const form = useSubmission()
  const removal = useSubmission()

  async function saveStatus(next: Status) {
    if (draft.stale) return form.reject(chooseFirst)
    const change = statusChange(item, next, replacement)
    if (!change.ok) return form.reject(change.message)
    const saved = await form.send(submit => submit({ change: change.value, revision: draft.base }, (idempotency_key, data) =>
      service.changeBookStatus({ idempotency_key, expected_revision: data.revision, data: data.change })), 'Status updated.')
    if (!saved) return
    onChanged({ item: saved.data })
    draft.clear()
  }
  async function remove() {
    const saved = await removal.send(submit => submit({ library_item_id: item.id, revision: item.revision }, (idempotency_key, data) =>
      service.removeBook({ idempotency_key, expected_revision: data.revision, data: { library_item_id: data.library_item_id } })), 'Book removed.')
    if (saved) onRemoved()
  }

  return (
    <article aria-label={titleOf(item)}>
      <h3>{titleOf(item)}</h3>
      {item.manual_author && <p>{item.manual_author}</p>}
      <p>{formats[item.format]}. Ownership: {ownership[item.ownership_state]}. {statuses[item.learning_status]}.</p>
      {idle && !continued && (
        <div role="group" aria-label={`Still reading ${titleOf(item)}?`}>
          <p>No progress recorded for seven days. What would you like to do?</p>
          <button type="button" onClick={() => setContinued(true)}>Continue</button>
          <button type="button" onClick={() => position.current?.querySelector('input')?.focus()}>Update my position</button>
          {item.learning_status !== 'selected_parts' && (
            <button type="button" disabled={form.busy} onClick={() => void saveStatus('selected_parts')}>Read selected parts</button>
          )}
          <button type="button" onClick={() => setStatus('replaced')}>Replace it</button>
          <button type="button" disabled={form.busy} onClick={() => void saveStatus('stopped')}>Stop reading</button>
        </div>
      )}
      <div ref={position}>
        <Position entry={entry} service={service} onSaved={progress => onChanged({ progress })} onReload={onReload} />
      </div>
      <form aria-label={`Status of ${titleOf(item)}`} onSubmit={event => { event.preventDefault(); void saveStatus(status) }}>
        <SelectField label="Reading status" value={status} options={statuses} onChange={setStatus} />
        {status === 'replaced' && (
          <SelectField label="Replaced by" value={replacement} onChange={next => draft.set({ ...draft.value, replacement: next })}
            options={{ '': 'Choose a book', ...Object.fromEntries(others.map(book => [book.id, titleOf(book)])) }} />
        )}
        {draft.stale && (
          <VersionChoice latest={statuses[item.learning_status]}
            onMine={() => { draft.rebase(); form.clear() }} onLatest={() => { draft.clear(); form.clear() }} />
        )}
        <button type="submit" disabled={form.busy}>Update status</button>
        <NoticeLine notice={form.notice} />
        <LoadLatest show={form.conflict && !draft.stale} onLoad={onReload} />
      </form>
      {confirming ? (
        <div role="group" aria-label={`Remove ${titleOf(item)}`}>
          <p>Remove this book? Your saved insights and actions stay.</p>
          <button type="button" disabled={removal.busy} onClick={() => void remove()}>Remove book</button>
          <button type="button" onClick={() => setConfirming(false)}>Keep book</button>
          <NoticeLine notice={removal.notice} />
          <LoadLatest show={removal.conflict} onLoad={onReload} />
        </div>
      ) : <button type="button" onClick={() => setConfirming(true)}>Remove from library</button>}
    </article>
  )
}

function Position({ entry, service, onSaved, onReload }: {
  entry: Entry; service: CaptureService; onSaved: (progress: Entry['progress']) => void; onReload: () => void
}) {
  const { progress } = entry
  const draft = useDraft<Place, number | null>({}, progress?.revision ?? null)
  const place = draft.value
  const form = useSubmission()

  async function save() {
    if (draft.stale) return form.reject(chooseFirst)
    const next = positionRef(entry.item, place, titleOf(entry.item))
    if (!next.ok) return form.reject(next.message)
    const input = { position: { source: next.value, segment_id: null, position_ms: null }, revision: draft.base }
    const saved = await form.send(submit => submit(input, (idempotency_key, data) =>
      data.revision === null
        ? service.createProgress({ idempotency_key, data: data.position })
        : service.setProgress({ idempotency_key, expected_revision: data.revision, data: data.position })), 'Position saved.')
    if (!saved) return
    const { source, segment_id, position_ms, updated_at } = saved.data
    onSaved({ source, segment_id, position_ms, updated_at, revision: saved.revision })
    draft.clear()
  }

  return (
    <form aria-label={`Position in ${titleOf(entry.item)}`} onSubmit={event => { event.preventDefault(); void save() }}>
      <p>{progress ? `Your position: ${describePlace(progress.source)}` : 'No position recorded.'}</p>
      <PlaceFields place={place} onChange={draft.set} />
      {draft.stale && (
        <VersionChoice latest={progress ? describePlace(progress.source) : 'No position recorded'}
          onMine={() => { draft.rebase(); form.clear() }} onLatest={() => { draft.clear(); form.clear() }} />
      )}
      <button type="submit" disabled={form.busy}>Save position</button>
      <NoticeLine notice={form.notice} />
      <LoadLatest show={form.conflict && !draft.stale} onLoad={onReload} />
    </form>
  )
}
