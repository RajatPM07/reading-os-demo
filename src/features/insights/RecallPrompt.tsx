import { useState } from 'react'
import type { InsightRead, RecallRead } from '../../shared/contracts.ts'
import { NoticeLine, TextField, useSubmission } from '../form.tsx'
import { createDraft, failureText, settle, type CaptureService, type Saved } from '../request.ts'
import { canAssist, feedbackLabel, hintFrom, modeFor, modes, recallStep, startRecall } from './recall.ts'

const prompt = 'What was the main idea, in your own words?'

export function RecallPrompt({ service, insight, active, onActive }: {
  service: Pick<CaptureService, 'recall' | 'listRecallAttempts'>; insight: InsightRead
  /** While active, the parent hides the note so a first attempt is genuinely unaided. */
  active: boolean; onActive: (active: boolean) => void
}) {
  const [stage, setStage] = useState(startRecall)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Saved<'recall'> | null>(null)
  const [draft] = useState(() => createDraft())
  const form = useSubmission()

  async function record(skip: boolean) {
    const text = answer.trim()
    if (!skip && !text) return form.reject('Write what you remember, or skip.')
    const mode = skip ? 'skipped' : modeFor(stage)
    const event = { insight_id: insight.id, prompt, attempted_at: draft.stamp(`${mode}:${text}`).at }
    const data = mode === 'skipped' ? { ...event, mode, answer: null } : { ...event, mode, answer: text }
    const saved = await form.send(submit => submit(data, (idempotency_key, value) =>
      service.recall({ idempotency_key, data: value })), skip ? 'Skipped.' : 'Attempt saved.')
    if (!saved) return
    draft.clear()
    setStage(recallStep(stage, skip ? 'skip' : 'attempt'))
    if (skip) onActive(false)
    else setResult(saved.data)
  }

  return (
    <section aria-label="Recall">
      <h4>Recall (optional)</h4>
      {!active && stage !== 'skipped' && (
        <button type="button" onClick={() => onActive(true)}>{stage === 'open' ? 'Test my recall' : 'Try recall again'}</button>
      )}
      {stage === 'open' && (
        <button type="button" disabled={form.busy} onClick={() => void record(true)}>Skip</button>
      )}
      {active && stage === 'open' && (
        // Works without a connection, so a failed save cannot keep the text hidden. Nothing is recorded.
        <button type="button" disabled={form.busy} onClick={() => { setAnswer(''); form.clear(); onActive(false) }}>Not now</button>
      )}
      {active && (
        <>
          <form aria-label="Recall answer" onSubmit={event => { event.preventDefault(); void record(false) }}>
            {stage === 'open' && <p>Your note is hidden while you try.</p>}
            <TextField label={prompt} multiline value={answer} onChange={setAnswer} />
            <button type="submit" disabled={form.busy}>{stage === 'open' ? 'Check my recall' : 'Try again with help'}</button>
          </form>
          {canAssist(stage) && stage !== 'revealed' && (
            <p>
              {stage !== 'hinted' && (
                <button type="button" disabled={form.busy} onClick={() => setStage(recallStep(stage, 'hint'))}>Show a hint</button>
              )}
              <button type="button" disabled={form.busy} onClick={() => setStage(recallStep(stage, 'reveal'))}>Show my note</button>
            </p>
          )}
          {stage === 'hinted' && <p>Your note starts: {hintFrom(insight.own_note)}</p>}
          {stage === 'revealed' && <blockquote>{insight.own_note}</blockquote>}
          {result && (
            <div>
              <p>{result.feedback ?? 'No feedback is available.'}</p>
              {result.feedback && <small>{feedbackLabel(result.basis)}</small>}
            </div>
          )}
          {canAssist(stage) && (
            <button type="button" onClick={() => {
              // Closing shows the full note, so any later answer in this visit counts as assisted.
              setStage(recallStep(stage, 'reveal'))
              setAnswer('')
              onActive(false)
            }}>Finish recall</button>
          )}
        </>
      )}
      <NoticeLine notice={form.notice} />
      {!active && <PastAttempts key={form.notice?.text ?? ''} service={service} insightId={insight.id} />}
    </section>
  )
}

/** Loaded on request, so opening the insight list does not send one request per insight. */
function PastAttempts({ service, insightId }: { service: Pick<CaptureService, 'listRecallAttempts'>; insightId: string }) {
  const [attempts, setAttempts] = useState<RecallRead[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const outcome = await settle(() => service.listRecallAttempts(insightId))
    if (outcome.kind === 'saved') setAttempts(outcome.data)
    setError(outcome.kind === 'failed' ? failureText(outcome.code) : null)
  }
  if (!attempts) {
    return (
      <>
        <button type="button" onClick={() => void load()}>Show past attempts</button>
        <p role="alert">{error}</p>
      </>
    )
  }
  if (attempts.length === 0) return <p>No past attempts.</p>
  return (
    <ul aria-label="Past attempts">
      {attempts.map(attempt => (
        <li key={attempt.id}>
          {attempt.attempted_at.slice(0, 10)}. {modes[attempt.mode]}.{attempt.answer && ` You wrote: ${attempt.answer}`}
        </li>
      ))}
    </ul>
  )
}
