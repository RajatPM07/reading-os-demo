import { useEffect, useRef, useState } from 'react'
import type { Goal } from '../shared/contracts'
import type { GoalState } from '../shell/model'
import { goalState } from '../shell/model'
import { Icon } from '../shell/Icon'
import { inferDetails, type GoalClient, type GoalInput } from './draft'

type Props = {
  service: GoalClient
  state: Extract<GoalState, { kind: 'ready' }>
  onChange: (state: GoalState) => void
}

export function Goals({ service, state, onChange }: Props) {
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const last = useRef({ body: '', key: '' })
  const listTitle = useRef<HTMLHeadingElement>(null)

  async function submit(change: { input: GoalInput } | { feature: string }) {
    if (busy) return
    setBusy(true)
    setMessage('')
    const body = JSON.stringify([change, editing, state.revision])
    if (last.current.body !== body) last.current = { body, key: crypto.randomUUID() }
    const idempotency_key = last.current.key
    try {
      const response = 'feature' in change
        ? await service.featureGoal({ idempotency_key, data: { goal_id: change.feature },
          expected_revision: state.revision })
        : editing && editing !== 'new'
          ? await service.updateGoal({ idempotency_key, expected_revision: editing.revision,
            data: { goal_id: editing.id, changes: change.input } })
          : await service.createGoal({ idempotency_key, data: change.input })
      if ('error' in response && response.error.code !== 'unauthorized') {
        setMessage(response.error.code === 'conflict' ? 'This goal changed elsewhere. Check the latest version before editing again.'
          : response.error.retryable ? 'Couldn’t save. Try again.' : 'This change isn’t available.')
        return
      }
      onChange(goalState(response))
      if (!('error' in response) && response.status === 200) {
        last.current.body = ''
        setEditing(null)
        setMessage('feature' in change ? 'Featured goal updated.' : 'Goal saved in this demo.')
        requestAnimationFrame(() => listTitle.current?.focus())
      }
    } catch {
      setMessage('Save not confirmed. Try again with the same details.')
    } finally {
      setBusy(false)
    }
  }
  function edit(goal: typeof editing) {
    setMessage('')
    setEditing(goal)
    if (!goal) requestAnimationFrame(() => listTitle.current?.focus())
  }
  if (editing) return <Editor goal={editing === 'new' ? null : editing} busy={busy}
    error={message} cancel={() => edit(null)} save={input => submit({ input })} />

  return <>
    <div className="heading">
      <h2 ref={listTitle} tabIndex={-1}>{state.goals.length ? 'Your learning goals' : 'No goals yet'}</h2>
      <button className="button" onClick={() => edit('new')} disabled={busy}>Create goal</button>
    </div>
    <p role="status">{message || 'Choose one goal to feature on Today. You can switch at any time.'}</p>
    {state.goals.map(goal => <section key={goal.id} className="panel goal">
      {goal === state.focus && <span className="kicker"><Icon name="goals" />Featured</span>}
      <h2>{goal.intent}</h2><p>{goal.interpreted_outcome}</p>
      <small>{[goal.experience_level, goal.time_budget_minutes && goal.time_budget_minutes + ' min',
        goal.budget_preference === 'free_only' ? 'Free only' : 'Paid options included',
        goal.language].filter(Boolean).join(' · ')}</small>
      <div className="controls">
        {goal !== state.focus ?
          <button disabled={busy} className="button" onClick={() => submit({ feature: goal.id })}>Make featured</button> :
          <a className="button" href="#/today">View Today</a>}
        <button disabled={busy} className="secondary" onClick={() => edit(goal)}>Edit goal</button>
      </div>
    </section>)}
  </>
}

type EditorProps = {
  goal: Goal | null; busy: boolean; error: string; cancel: () => void; save: (input: GoalInput) => void
}
function Editor({ goal, busy, error, cancel, save }: EditorProps) {
  const [intent, setIntent] = useState(goal?.intent ?? '')
  const [review, setReview] = useState(!!goal)
  const [outcome, setOutcome] = useState(goal?.interpreted_outcome ?? '')
  const [experience, setExperience] = useState(goal?.experience_level ?? '')
  const [minutes, setMinutes] = useState(goal?.time_budget_minutes?.toString() ?? '')
  const [language, setLanguage] = useState(goal?.language ?? 'English')
  const [budget, setBudget] = useState<string>(goal?.budget_preference ?? '')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [review])
  const details = inferDetails(intent)
  return <form className="panel editor" onSubmit={event => {
    event.preventDefault()
    if (!review) {
      setMinutes(minutes || details.minutes)
      setExperience(details.experience)
      if (details.language) setLanguage(details.language)
      if (!budget && !details.conflict) setBudget(details.paid ? 'include_paid' : 'free_only')
      if (!outcome) setOutcome(details.outcome)
      setReview(true)
      return
    }
    save({ intent: intent.trim(), interpreted_outcome: outcome.trim(),
      experience_level: experience.trim() || null, time_budget_minutes: Number(minutes) || null,
      language: language.trim(), budget_preference: budget === 'include_paid' ? budget : 'free_only' })
  }}>
    <h2 tabIndex={-1} ref={heading}>{goal ? 'Edit goal' : review ? 'Shape your plan' : 'Start with a goal'}</h2>
    <label>What would you like to learn?
      <input required pattern=".*\S.*" maxLength={180} value={intent} placeholder="Learn how to make better decisions"
        onChange={e => setIntent(e.target.value)} />
    </label>
    {review && <>
      <label>What will success look like?
        <input required pattern=".*\S.*" maxLength={300} value={outcome} onChange={e => setOutcome(e.target.value)} />
        <small>{!goal && !details.outcome ? 'No sample suggestion for this goal. Add your own outcome.' :
          'Review this wording and edit it in your own words.'}</small>
      </label>
      <label>Current experience (optional)
        <input maxLength={100} value={experience} placeholder="Just starting" onChange={e => setExperience(e.target.value)} />
      </label>
      <div className="pair">
        <label>Minutes per session
          <input type="number" min="1" max="1440" placeholder="Flexible" value={minutes}
            onChange={e => setMinutes(e.target.value)} />
        </label>
        <label>Book budget
          <select required value={budget} onChange={e => setBudget(e.target.value)}>
            <option value="">Choose a budget</option>
            <option value="free_only">Free only</option>
            <option value="include_paid">Include paid</option>
          </select>
        </label>
      </div>
      {details.conflict && <p className="warning">You mentioned both free and paid books. Your budget selection will decide which to include.</p>}
      <label>Reading language
        <input required pattern=".*\S.*" maxLength={60} value={language} onChange={e => setLanguage(e.target.value)} />
      </label>
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="controls">
      <button className="button" disabled={busy}>{busy ? 'Saving…' : review ? 'Save goal' : 'Continue'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
  </form>
}
