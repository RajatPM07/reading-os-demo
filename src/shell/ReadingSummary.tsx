import { useEffect, useState } from 'react'
import type { DemoSession } from './preview'
import { Reader } from '../features/index'
import { readableDocument } from '../shared/contracts'
import { Icon } from './Icon'
import { positionLabel } from './progress'
import { localDay, todaySummary } from './today'

const eventLabels = {
  confirmed: 'Confirmed', missed: 'Missed', completed: 'Completed', rescheduled: 'Rescheduled', cancelled: 'Cancelled',
}

function CalendarDate({ value }: { value: string | Date }) {
  // Keep date-only reviews fixed. Format event instants directly in the device timezone.
  const date = typeof value === 'string' ? new Date(value + 'T00:00:00Z') : value
  const day = typeof value === 'string' ? value : localDay(date)
  // A westward offset can put the earliest supported instant before year 1 locally.
  const beforeAD = value instanceof Date && date.getFullYear() < 1
  return <time dateTime={beforeAD ? date.toISOString() : day}>{date.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    ...(typeof value === 'string' && { timeZone: 'UTC' }),
    ...(beforeAD && { era: 'short' }),
  })}</time>
}

async function readSummary(session: DemoSession, goalId: string) {
  const [books, notes, actions] = await Promise.all([
    session.listLibrary(), session.listInsights(), session.listActions(),
  ])
  if ('error' in books || 'error' in notes || 'error' in actions ||
    books.status !== 200 || notes.status !== 200 || actions.status !== 200) throw new Error()
  const library = books.data.filter(({ item }) => item.owner_id === session.subject)
  const readable = library.flatMap(({ item, document }) => {
    const mapping = readableDocument.safeParse(document)
    return mapping.success ? [{ book: { id: item.id, title: item.manual_title ?? 'Untitled book' },
      document: mapping.data }] : []
  })
  const entry = library.filter(({ item }) =>
    ['reading', 'selected_parts'].includes(item.learning_status))
    .sort((a, b) => (b.progress?.updated_at ?? '').localeCompare(a.progress?.updated_at ?? ''))[0]
  const mapped = readable.find(row => row.book.id === entry?.item.id)
  const position = positionLabel(entry?.item.id, entry?.progress?.source, mapped?.document)
  return {
    item: entry?.item, readable, mapped, position,
    ...todaySummary(session.subject, goalId, notes.data, actions.data),
  }
}

export function ReadingSummary({ session, goalId, date, reader = false }: {
  session: DemoSession; goalId: string; date: Date; reader?: boolean
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof readSummary>> | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    readSummary(session, goalId).then(result => { if (active) setData(result) },
      () => { if (active) setData(null) })
    return () => { active = false }
  }, [session, goalId, attempt])
  if (data === undefined) return <p role="status">Loading your books…</p>
  if (!data) return <section className="panel">
    <p role="alert">Couldn’t read your books. <a className="inline" href="#/library">Open library</a></p>
    <button type="button" className="button" onClick={() => {
      setData(undefined)
      setAttempt(value => value + 1)
    }}>Try again</button>
  </section>
  if (reader) return <ReaderPage session={session} goalId={goalId} data={data} />
  const { item, position, action, hasNotes, review, history } = data
  const today = localDay(date)
  return <>
    <div className="columns">
      <section>
        <h2>Continue reading</h2>
        {item ? <a className="panel book" href="#/reader">
          <div className="cover" aria-hidden="true">READING OS<b>{item.manual_title?.[0]}</b></div>
          <div><h3>{item.manual_title}</h3><p>{item.manual_author}</p>
            <small className="inline"><Icon name="book" />{position}</small>
          </div><Icon name="next" />
        </a> : <a className="panel inline" href="#/library">Choose a book from Library <Icon name="arrow" /></a>}
        {item && <a className="inline library-link" href="#/library">Reading options in Library <Icon name="arrow" /></a>}
      </section>
      <section><h2>Up next</h2>
        <div className="panel tasks">
          {action && <a href="#/actions"><Icon name="actions" /><div><small>Action</small>{action}</div><Icon name="next" /></a>}
          <a href={hasNotes ? '#/insights' : '#/library'}><Icon name="insights" />
            {review ? <div><small>Optional review</small>
              {review < today ? 'Overdue' : review === today ? 'Due today' : 'Next review'} · <CalendarDate value={review} />
            </div> : <div><small>Insight</small>{hasNotes ? 'Revisit your notes' : 'Save a takeaway'}</div>}
            <Icon name="next" /></a>
        </div>
      </section>
    </div>
    {history.length > 0 && <section className="recent">
      <div><h2>Recent actions</h2><a className="inline" href="#/actions">View all actions <Icon name="arrow" /></a></div>
      <ol className="panel" aria-label="Recent actions">
        {history.map(event => <li key={event.action_id + event.client_event_id}>
          <strong>{eventLabels[event.event_kind]}</strong>
          <span>{event.what}</span>
          <CalendarDate value={new Date(event.occurred_at)} />
        </li>)}
      </ol>
    </section>}
  </>
}

function ReaderPage({ session, goalId, data }: {
  session: DemoSession; goalId: string; data: Awaited<ReturnType<typeof readSummary>>
}) {
  const [selection, setSelection] = useState(data.mapped?.book.id)
  const current = data.readable.find(row => row.book.id === selection)
  const others = data.readable.filter(row => row !== current)
  return <div className="reader">
    <div className="context">
      <a className="inline" href="#/library">Back to Library</a>
      <a className="inline" href="#/insights">View insights <Icon name="arrow" /></a>
    </div>
    {current ? <>
      <p className="demo-note">Arnold Bennett · Chapter XI · Public-domain excerpt.</p>
      <p className="answer-notice">Demo · All answers are prewritten examples.</p>
      <Reader key={current.document.document_version} service={session} subject={session.subject} goalId={goalId}
        book={current.book} documentId={current.document.document_id} />
    </> : <section className="panel">
      <h2>{data.item?.manual_title ?? 'No current book'}</h2>
      {data.item && <p>{data.position} (self-reported). Continue in your own copy. In-app reading requires a permitted text.</p>}
      {!others.length && <p>To try the sample, open <a href="#/settings">Settings</a> and select Reader · Sample text.</p>}
    </section>}
    {others.map(row => <button className="button" key={row.book.id} onClick={() => setSelection(row.book.id)}>
      Read {row.book.title}
    </button>)}
  </div>
}
