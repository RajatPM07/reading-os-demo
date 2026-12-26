import { reviewPrecondition, type InsightRead } from '../../shared/contracts.ts'
import { chooseFirst, Field, LoadLatest, NoticeLine, useDraft, useSubmission, VersionChoice } from '../form.tsx'
import type { CaptureService } from '../request.ts'

export function ReviewDate({ service, insight, onSaved, onReload }: {
  service: CaptureService; insight: InsightRead
  onSaved: (schedule: InsightRead['schedule']) => void; onReload: () => void
}) {
  const saved = insight.schedule?.next_review_date ?? null
  const draft = useDraft(saved ?? '', reviewPrecondition(insight))
  const date = draft.value
  const form = useSubmission()

  async function save(next_review_date: string | null) {
    if (draft.stale) return form.reject(chooseFirst)
    if (next_review_date === '') return form.reject('Choose a date.')
    const request = { ...draft.base, data: { insight_id: insight.id, next_review_date } }
    const result = await form.send(submit => submit(request, (idempotency_key, input) =>
      service.scheduleReview({ idempotency_key, ...input })),
    next_review_date ? 'Review date saved.' : 'Review date cleared.')
    if (!result) return
    onSaved({ ...result.data, revision: result.revision })
    draft.clear()
  }

  return (
    <form aria-label="Review date" onSubmit={event => { event.preventDefault(); void save(date) }}>
      <p>{saved ? `Review date: ${saved}` : 'No review date.'}</p>
      <Field label="Review on (optional)">
        {ids => <input {...ids} type="date" value={date} onChange={event => draft.set(event.target.value)} />}
      </Field>
      {draft.stale && (
        <VersionChoice latest={saved ?? 'No review date'}
          onMine={() => { draft.rebase(); form.clear() }} onLatest={() => { draft.clear(); form.clear() }} />
      )}
      <button type="submit" disabled={form.busy}>Save date</button>
      {saved && <button type="button" disabled={form.busy} onClick={() => void save(null)}>Clear date</button>}
      <NoticeLine notice={form.notice} />
      <LoadLatest show={form.conflict && !draft.stale} onLoad={onReload} />
    </form>
  )
}
