import { useState } from 'react'
import type { InsightRead } from '../../shared/contracts.ts'
import { ActionPlanner } from '../actions/ActionPlanner.tsx'
import { chooseFirst, LoadError, LoadLatest, NoticeLine, TextField, useDraft, useSubmission, VersionChoice } from '../form.tsx'
import { describePlace } from '../library/book.ts'
import { newestFirst, type CaptureRecords } from '../records.ts'
import type { CaptureService } from '../request.ts'
import { RecallPrompt } from './RecallPrompt.tsx'
import { ReviewDate } from './ReviewDate.tsx'

/** Every saved insight for one goal, including those from stopped or removed books. */
export function InsightList({ service, goalId, records }: {
  service: CaptureService; goalId: string; records: CaptureRecords
}) {
  const { insights, actions } = records
  const own = insights.data && newestFirst(insights.data.filter(insight => insight.goal_id === goalId))
  return (
    <section aria-label="Insights">
      <h2>Insights</h2>
      <LoadError what="Your insights" error={insights.error} onRetry={() => void insights.reload()} />
      <LoadError what="Your actions" error={actions.error} onRetry={() => void actions.reload()} />
      {!insights.data && !insights.error && <p role="status">Loading your insights</p>}
      {own?.length === 0 && <p>No insights yet. Save one takeaway from any book.</p>}
      <ul>
        {own?.map(insight => (
          <li key={insight.id}><InsightCard insight={insight} service={service} records={records} /></li>
        ))}
      </ul>
    </section>
  )
}

function InsightCard({ insight, service, records }: {
  insight: InsightRead; service: CaptureService; records: CaptureRecords
}) {
  const draft = useDraft(insight.own_note, insight.revision)
  const [recalling, setRecalling] = useState(false)
  const form = useSubmission()
  const { source } = insight
  const reload = () => void records.insights.reload()
  const update = (next: Partial<InsightRead>) => records.insights.change(all =>
    all.map(entry => entry.id === insight.id ? { ...entry, ...next } : entry))

  async function save() {
    if (draft.stale) return form.reject(chooseFirst)
    const own_note = draft.value.trim()
    if (!own_note) return form.reject('Write your takeaway first.')
    const edit = { insight_id: insight.id, own_note, source, revision: draft.base }
    const saved = await form.send(submit => submit(edit, (idempotency_key, { revision, ...data }) =>
      service.editInsight({ idempotency_key, expected_revision: revision, data })), 'Insight updated.')
    if (!saved) return
    update(saved.data)
    draft.clear()
  }

  return (
    <article aria-label="Saved insight">
      {recalling ? null : !draft.editing ? (
        <>
          <p>{insight.own_note}</p>
          <button type="button" onClick={() => draft.set(insight.own_note)}>Edit insight</button>
        </>
      ) : (
        <form aria-label="Edit insight" onSubmit={event => { event.preventDefault(); void save() }}>
          {draft.stale && (
            <VersionChoice latest={insight.own_note}
              onMine={() => { draft.rebase(); form.clear() }} onLatest={() => { draft.clear(); form.clear() }} />
          )}
          <TextField label="Edit your takeaway" multiline value={draft.value} onChange={draft.set} />
          <button type="submit" disabled={form.busy}>Save changes</button>
          <button type="button" onClick={draft.clear}>Cancel edit</button>
          <LoadLatest show={form.conflict && !draft.stale} onLoad={reload} />
        </form>
      )}
      <NoticeLine notice={form.notice} />
      <p>
        <small>
          {source.ref_kind === 'manual_reported'
            ? `You reported this source: ${source.title_snapshot}. ${describePlace(source)}. Not checked against the book.`
            : 'From a passage saved in Reading OS.'}
        </small>
      </p>
      {!draft.editing && <RecallPrompt service={service} insight={insight} active={recalling} onActive={setRecalling} />}
      <ReviewDate service={service} insight={insight} onSaved={schedule => update({ schedule })} onReload={reload} />
      <ActionPlanner service={service} insight={insight} records={records} />
    </article>
  )
}
