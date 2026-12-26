import { useState, useSyncExternalStore } from 'react'
import type { InsightRead } from '../../shared/contracts.ts'
import { LoadError, LoadLatest, NoticeLine, SelectField, TextField } from '../form.tsx'
import { RecallPrompt } from '../insights/RecallPrompt.tsx'
import { describePlace } from '../library/book.ts'
import { newestFirst } from '../records.ts'
import { upsert } from '../state.ts'
import { written, type Drafts } from './drafts.ts'
import { denied, type Interpreter } from './interpreter.ts'
import { useSavePlace, type List, type Place } from './place.ts'
import { Requested } from './Requested.tsx'
import type { Rights } from './rights.ts'
import type { Ask, ReaderService } from './service.ts'
import { samePassage, type Paragraph } from './text.ts'

const languages = { en: 'English', hi: 'Hindi' }
type Language = keyof typeof languages

export function PassageTools({ service, interpreter, goalId, passage, place, insights, rights, drafts, practising, onPractise }: {
  service: ReaderService; interpreter: Interpreter; goalId: string; passage: Paragraph
  place: Place; insights: List<InsightRead[]>; rights: Rights; drafts: Drafts
  /** While practising, the parent hides the text so recall is unaided. */
  practising: boolean; onPractise: (active: boolean) => void
}) {
  const [tool, setTool] = useState<'explain' | 'practice' | null>(() => written(drafts.get(passage.source)) ? 'practice' : null)
  return (
    <div role="group" aria-label="Paragraph tools">
      {!practising && (
        <>
          <SavePlace service={service} passage={passage} place={place} />
          <button type="button" aria-expanded={tool === 'explain'} onClick={() => setTool(tool === 'explain' ? null : 'explain')}>Explain</button>
          <button type="button" aria-expanded={tool === 'practice'} onClick={() => setTool(tool === 'practice' ? null : 'practice')}>Practice</button>
        </>
      )}
      {tool === 'explain' && <Explain interpreter={interpreter} passage={passage} rights={rights} />}
      {tool === 'practice' && (
        <Practice service={service} goalId={goalId} passage={passage} insights={insights} drafts={drafts}
          practising={practising} onPractise={onPractise} />
      )}
    </div>
  )
}

function SavePlace({ service, passage, place }: { service: ReaderService; passage: Paragraph; place: Place }) {
  const { form, save, loadLatest } = useSavePlace(service, place)
  const { progress } = place
  const here = progress?.source.ref_kind === 'verified_in_app' && !progress.segment_id && samePassage(progress.source, passage.source)

  return (
    <div>
      {here ? <p>Your place is saved here.</p> : (
        <button type="button" disabled={form.busy} onClick={() => void save({ source: passage.source, segment_id: null, position_ms: null })}>Save my place here</button>
      )}
      {progress?.source.ref_kind === 'manual_reported' && (
        <small>This replaces the position you entered: {describePlace(progress.source)}.</small>
      )}
      <NoticeLine notice={form.notice} />
      <LoadLatest show={form.conflict} onLoad={loadLatest} />
    </div>
  )
}

export function Explain({ interpreter, passage, rights }: { interpreter: Interpreter; passage: Paragraph; rights: Rights }) {
  const [language, setLanguage] = useState<Language>('en')
  return (
    <section aria-label="Explain">
      {rights.explain ? (
        <>
          <SelectField label="Explain in" value={language} options={languages} onChange={setLanguage} />
          <Generated interpreter={interpreter} label="Explain this paragraph" what="Generated explanation"
            ask={{ source: passage.source, operation: 'explain', language }} />
        </>
      ) : <p>{denied({ operation: 'explain' })}</p>}
      {rights.translate ? (
        <Generated interpreter={interpreter} label="Translate to Hindi" what="Generated translation"
          ask={{ source: passage.source, operation: 'translate', language: 'hi' }} />
      ) : <p>{denied({ operation: 'translate' })}</p>}
    </section>
  )
}

/** Generated text is always labelled, and the original paragraph stays on screen above it. */
function Generated({ interpreter, ask, label, what }: { interpreter: Interpreter; ask: Ask; label: string; what: string }) {
  return (
    <Requested interpreter={interpreter} ask={ask} label={label} what={what}>
      {({ text }) => (
        <figure>
          <figcaption>{what} of this paragraph. It can be wrong, so check it against the original.</figcaption>
          <blockquote lang={ask.language}>{text}</blockquote>
        </figure>
      )}
    </Requested>
  )
}

function Practice({ service, goalId, passage, insights, drafts, practising, onPractise }: {
  service: ReaderService; goalId: string; passage: Paragraph; insights: List<InsightRead[]>; drafts: Drafts
  practising: boolean; onPractise: (active: boolean) => void
}) {
  const getDraft = () => drafts.get(passage.source)
  const draft = useSyncExternalStore(drafts.subscribe, getDraft, getDraft)
  if (!insights.data) {
    return insights.error ? <LoadError what="Your notes" error={insights.error} onRetry={() => void insights.reload()} />
      : <p role="status">Loading your notes…</p>
  }
  const insight = newestFirst(insights.data.filter(row => row.goal_id === goalId &&
    row.source.ref_kind === 'verified_in_app' && samePassage(row.source, passage.source)))[0]
  // An older save can finish after newer text was typed. The newer text is never hidden or dropped for it.
  if (insight && !written(draft)) return <RecallPrompt key={insight.id} service={service} insight={insight} active={practising} onActive={onPractise} />

  async function save() {
    const saved = await drafts.save(passage.source, (submit, own_note, source) =>
      submit({ goal_id: goalId, source, own_note }, (idempotency_key, data) => service.createInsight({ idempotency_key, data })))
    if (saved) insights.change(rows => upsert(rows, { ...saved, schedule: null }, row => row))
  }
  return (
    <form aria-label="Practice note" onSubmit={event => { event.preventDefault(); void save() }}>
      {insight ? <p>You already saved a note for this paragraph: {insight.own_note} Your newer text below is not saved.</p>
        : <p>Practice is optional. Save the idea you want to remember first. The text is then hidden while you recall it.</p>}
      <fieldset disabled={draft !== null && draft.state !== 'editing'}>
        <TextField label="Your idea, in your own words" multiline value={draft?.note ?? ''} onChange={value => drafts.write(passage.source, value)} />
        <button type="submit">{insight ? 'Save as another note' : 'Save note to practise'}</button>
        {insight && <button type="button" onClick={() => drafts.discard(passage.source)}>Discard this text</button>}
      </fieldset>
      <NoticeLine notice={draft?.notice ?? null} />
      {draft?.state === 'unclear' && (
        <>
          <button type="button" onClick={() => void save()}>Save the same note again</button>
          <button type="button" onClick={() => drafts.editAnyway(passage.source)}>Change it anyway</button>
        </>
      )}
    </form>
  )
}
