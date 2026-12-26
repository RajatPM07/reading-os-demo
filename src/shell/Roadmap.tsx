import { useEffect, useRef, useState } from 'react'
import type { Goal } from '../shared/contracts'
import type { Candidate, Stage } from '../shared/services'
import type { DemoSession } from './preview'

const accessLabels = {
  free_full_text: 'Free full text', paid: 'Paid', preview: 'Preview', borrow: 'Borrow',
  link_only: 'Link only', open_licensed: 'Open licence', unknown: 'Access unknown',
}

export function Roadmap({ goal, session }: { goal: Goal; session: DemoSession }) {
  const [plan, setPlan] = useState(() => session.roadmaps.read(goal))
  const { steps, result, stale } = plan
  function remember(next: typeof plan) {
    setPlan(next)
    try {
      session.roadmaps.write(goal, next)
    } catch {
      setError('Your steps are available until you reload. Tab storage is unavailable.')
    }
  }
  const [busy, setBusy] = useState<'search' | 'save'>()
  const [error, setError] = useState('')
  const saveKeys = useRef(new Map<string, string>())
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function search() {
    setBusy('search')
    setError('')
    try {
      const stages = steps.split('\n').map(s => s.trim()).filter(Boolean)
        .map(outcome => ({ id: crypto.randomUUID(), outcome }))
      const found = await session.findBooks(goal, stages)
      if (active.current) remember({ steps, result: found })
    } catch {
      setError('Couldn’t check your library and sources. Try again.')
    } finally {
      setBusy(undefined)
    }
  }

  async function save(book: Candidate) {
    setBusy('save')
    setError('')
    try {
      const idempotency_key = saveKeys.current.get(book.resource_id) ?? crypto.randomUUID()
      saveKeys.current.set(book.resource_id, idempotency_key)
      const response = await session.registerBook({ idempotency_key, data: {
        catalog_resource_id: book.resource_id, manual_title: book.title, manual_author: book.author,
        edition: book.edition, format: 'web', ownership_state: 'unknown',
      } })
      if ('error' in response || response.status !== 200 || response.data.owner_id !== session.subject ||
          response.data.catalog_resource_id !== book.resource_id) throw new Error()
      saveKeys.current.delete(book.resource_id)
      if (!active.current || !result) return
      // A save can change the primary choice and remove purchase suggestions
      // on several steps. Only cache rankings from the committed library.
      setPlan({ steps })
      try {
        const updated = await session.findBooks(goal, result.stages)
        if (!active.current) return
        remember({ steps, result: updated })
      } catch {
        if (!active.current) return
        remember({ steps, stale: 'Book saved. Refresh to check the remaining choices.' })
      }
      location.hash = '/library'
    } catch {
      setError('Couldn’t save this book. Check your library before trying again.')
    } finally {
      setBusy(undefined)
    }
  }

  return <>
    <form className="panel roadmap" onSubmit={event => { event.preventDefault(); void search() }}>
      <h2>{goal.intent}</h2>
      <p>{goal.interpreted_outcome}</p>
      <label>Learning steps
        <small>One topic per line, in order. Try Python, statistics or JavaScript.</small>
        <textarea rows={2} value={steps} disabled={!!busy} onChange={e => {
          setError('')
          remember({ steps: e.target.value })
        }} />
      </label>
      <small>Demo catalogue · Simulated source checks. {goal.budget_preference === 'free_only'
        ? 'Owned and free books only.' : 'Paid options allowed.'}</small>
      {stale && <p role="status">{stale}</p>}
      <div className="controls">
        <button className="button" disabled={!!busy || !steps.trim()}>
          {result?.status === 'retryable' || error ? 'Retry search' : stale ? 'Refresh books' : 'Find books'}
        </button>
        <a href="#/library" className="inline">View library</a>
      </div>
      {busy === 'search' && <p role="status">Checking book sources… <progress aria-label="Checking sources" /></p>}
      {busy === 'save' && <p role="status">Saving to your library…</p>}
      {error && <p role="alert">{error}</p>}
      {!busy && result?.status === 'retryable' &&
        <p role="alert">Some sources didn’t respond. Retry to check for more books.</p>}
    </form>
    {result?.stages.map(stage => <section key={stage.id} className="stage">
      <h2>{stage.ordinal}. {stage.outcome}</h2>
      {stage.status === 'no_match' ? <p role="status">{result.status === 'retryable'
        ? 'No confirmed choices yet.' : 'No match. Change the topic or add a book in Library.'}</p> :
        <><p>{stage.estimated_effort} · {stage.level}</p>
          <div className="options">{stage.choices.map(choice =>
            <BookChoice key={choice.resource.resource_id} choice={choice}
              owned={result.owned.has(choice.library_item_id ?? '')} busy={!!busy} save={save} />)}
          </div></>}
    </section>)}
  </>
}

function BookChoice({ choice, owned, busy, save }: {
  choice: Stage['choices'][number]; owned: boolean; busy: boolean; save: (book: Candidate) => void
}) {
  const { resource, kind, library_item_id, estimates, gaps } = choice
  return <article className="panel option">
    <small className="kicker">{kind === 'primary' ? 'First choice' : 'Alternative'}</small>
    <h3>{resource.title}</h3>
    <p>{[resource.author, resource.edition].filter(Boolean).join(' · ')}</p>
    <div className="tags">
      {library_item_id && <span>{owned ? 'Owned' : 'In library'}</span>}
      <span>{accessLabels[resource.access]}</span>
    </div>
    <p>{choice.rationale}</p>
    <details>
      <summary>Compare fit and difficulty</summary>
      <p>Fit · {estimates.fit}<br />Difficulty · {estimates.difficulty}<br />Overlap · {estimates.overlap}</p>
      <p>Gaps · {gaps.join(', ') || 'None in indexed topics'}</p>
    </details>
    <small>{resource.provider} · Simulated check {resource.verified_at.slice(0, 10)}</small>
    <div className="controls">
      {library_item_id ? <a className="button" href="#/library">Open library</a> :
        <button className="button" disabled={busy} onClick={() => save(resource)}>Save to library</button>}
      <a className="inline" href={resource.source_url} target="_blank" rel="noreferrer" aria-label={'Open source for ' + resource.title + ' in a new tab'}>View source</a>
    </div>
  </article>
}
