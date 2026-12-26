import { useState } from 'react'
import type { ActionRead, InsightRead } from '../../shared/contracts.ts'
import { chooseFirst, LoadLatest, NoticeLine, TextField, useDraft, useSubmission, VersionChoice } from '../form.tsx'
import { newestFirst, type CaptureRecords } from '../records.ts'
import { createDraft, type CaptureService, type Saved } from '../request.ts'
import { upsert } from '../state.ts'
import { actionInput, type PlanFields } from './action.ts'

type EventKind = 'completed' | 'missed' | 'cancelled'
const empty: PlanFields = { what: '', when_where_cue: '', fallback: '' }

const statusText: Record<ActionRead['status'], string> = {
  planned: 'Planned', active: 'Active', paused: 'Paused', complete: 'Completed', cancelled: 'Cancelled',
}
const eventText: Record<EventKind, string> = {
  completed: 'You marked this done.', missed: 'Missed this time. The plan stays.', cancelled: 'Action cancelled.',
}
const historyText: Record<ActionRead['events'][number]['event_kind'], string> = {
  confirmed: 'Confirmed', completed: 'Done', rescheduled: 'Rescheduled', missed: 'Missed', cancelled: 'Cancelled',
}

function PlanFieldset({ plan, onChange }: { plan: PlanFields; onChange: (plan: PlanFields) => void }) {
  return (
    <>
      <TextField label="One small step" required value={plan.what} onChange={what => onChange({ ...plan, what })} />
      <TextField label="When and where" required value={plan.when_where_cue}
        onChange={when_where_cue => onChange({ ...plan, when_where_cue })} />
      <TextField label="Fallback for a busy day" required value={plan.fallback} onChange={fallback => onChange({ ...plan, fallback })} />
    </>
  )
}

export function ActionPlanner({ service, insight, records }: {
  service: CaptureService; insight: InsightRead; records: CaptureRecords
}) {
  const [plan, setPlan] = useState<PlanFields>(empty)
  const [suggested, setSuggested] = useState(false)
  const actions = newestFirst(records.actions.data?.filter(action => action.insight_id === insight.id) ?? [])
  const suggestion = useSubmission()
  const form = useSubmission()

  /** Shows the confirmed write at once, then reads the server's own event history. */
  function keep(saved: Saved<'confirmAction'>) {
    records.actions.change(all => {
      const events = all.find(entry => entry.id === saved.id)?.events ?? []
      return upsert(all, { ...saved, events }, entry => entry)
    })
    void records.actions.reload()
  }

  async function suggest() {
    const proposal = await suggestion.send(submit => submit({ insight_id: insight.id }, (idempotency_key, data) =>
      service.proposeAction({ idempotency_key, data })), 'Suggestion added below. It is not saved.')
    if (!proposal) return
    const { what, when_where_cue, fallback } = proposal.data
    setPlan({ what, when_where_cue, fallback })
    setSuggested(true)
  }
  async function confirm() {
    const input = actionInput({ goal_id: insight.goal_id, insight_id: insight.id }, plan)
    if (!input.ok) return form.reject(input.message)
    const saved = await form.send(submit => submit(input.value, (idempotency_key, data) =>
      service.confirmAction({ idempotency_key, data: { ...data, confirmed: true } })), 'Action confirmed.')
    if (!saved) return
    keep(saved.data)
    setPlan(empty)
    setSuggested(false)
  }

  return (
    <section aria-label="Actions">
      <h4>Put it into practice</h4>
      <button type="button" disabled={suggestion.busy} onClick={() => void suggest()}>Suggest an action</button>
      <NoticeLine notice={suggestion.notice} />
      <form aria-label="Plan an action" onSubmit={event => { event.preventDefault(); void confirm() }}>
        {suggested && <p>This is a suggestion, not the author’s advice. Edit it before you confirm.</p>}
        <PlanFieldset plan={plan} onChange={setPlan} />
        <button type="submit" disabled={form.busy}>Confirm action</button>
        <NoticeLine notice={form.notice} />
      </form>
      <ul>
        {actions.map(action => (
          <li key={action.id}>
            <ActionCard action={action} service={service} onChanged={keep} onReload={() => void records.actions.reload()} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function ActionCard({ action, service, onChanged, onReload }: {
  action: ActionRead; service: CaptureService
  onChanged: (action: Saved<'confirmAction'>) => void; onReload: () => void
}) {
  const { what, when_where_cue, fallback } = action
  const draft = useDraft<PlanFields, number>({ what, when_where_cue, fallback }, action.revision)
  const [event] = useState(() => createDraft())
  const form = useSubmission()
  const open = action.status !== 'complete' && action.status !== 'cancelled'

  async function record(event_kind: EventKind) {
    const { id, at } = event.stamp(event_kind)
    const input = { action_id: action.id, client_event_id: id, occurred_at: at, event_kind, revision: action.revision }
    const saved = await form.send(submit => submit(input, (idempotency_key, { revision, ...data }) =>
      service.recordAction({ idempotency_key, expected_revision: revision, data })), eventText[event_kind])
    if (!saved) return
    event.clear()
    onChanged(saved.data)
  }
  async function save() {
    if (draft.stale) return form.reject(chooseFirst)
    const input = actionInput(action, draft.value)
    if (!input.ok) return form.reject(input.message)
    const edit = { ...input.value, action_id: action.id, revision: draft.base }
    const saved = await form.send(submit => submit(edit, (idempotency_key, { revision, ...data }) =>
      service.editAction({ idempotency_key, expected_revision: revision, data })), 'Plan updated.')
    if (!saved) return
    onChanged(saved.data)
    draft.clear()
  }

  return (
    <article aria-label={`Action: ${action.what}`}>
      <p>{action.what}</p>
      <p>When and where: {action.when_where_cue}</p>
      <p>Fallback: {action.fallback}</p>
      <p>{statusText[action.status]}</p>
      {open && !draft.editing && (
        <p>
          <button type="button" disabled={form.busy} onClick={() => void record('completed')}>I did it</button>
          <button type="button" disabled={form.busy} onClick={() => void record('missed')}>I missed it</button>
          <button type="button" disabled={form.busy} onClick={() => draft.set(draft.value)}>Change plan</button>
          <button type="button" disabled={form.busy} onClick={() => void record('cancelled')}>Cancel action</button>
        </p>
      )}
      {draft.editing && (
        <form aria-label="Change plan" onSubmit={submitted => { submitted.preventDefault(); void save() }}>
          <PlanFieldset plan={draft.value} onChange={draft.set} />
          {draft.stale && (
            <VersionChoice latest={`${statusText[action.status]}. ${what}. ${when_where_cue}. ${fallback}`}
              onMine={() => { draft.rebase(); form.clear() }} onLatest={() => { draft.clear(); form.clear() }} />
          )}
          <button type="submit" disabled={form.busy}>Save plan</button>
          <button type="button" onClick={draft.clear}>Keep current plan</button>
        </form>
      )}
      <NoticeLine notice={form.notice} />
      <LoadLatest show={form.conflict && !draft.stale} onLoad={onReload} />
      {action.events.length > 0 && (
        <ol aria-label="Action history">
          {action.events.map(entry => (
            <li key={entry.client_event_id}>{entry.occurred_at.slice(0, 10)}. {historyText[entry.event_kind]}</li>
          ))}
        </ol>
      )}
    </article>
  )
}
