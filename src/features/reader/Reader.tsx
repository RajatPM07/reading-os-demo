import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { LoadError, SelectField, useRemote } from '../form.tsx'
import { describePlace } from '../library/book.ts'
import { settle } from '../request.ts'
import { ownedBy } from '../state.ts'
import { createAccess } from './access.ts'
import { clockText } from './audio.ts'
import { createDrafts } from './drafts.ts'
import { createInterpreter } from './interpreter.ts'
import { Listen, type Heard } from './Listen.tsx'
import { PassageTools } from './PassageTools.tsx'
import type { ReaderService } from './service.ts'
import { locate, type Section, type Spot } from './text.ts'

type Props = {
  service: ReaderService
  /** Verified ID of the signed-in user. The shell must unmount this component on sign-out. */
  subject: string
  goalId: string
  book: { id: string; title: string }
  documentId: string
  /** Set this whenever the service returns test tones, so they are never described as speech. */
  testAudio?: boolean
}
/** The key removes text, answers and drafts at once when the user, goal or document changes. */
export function Reader(props: Props) {
  return <OpenReader key={JSON.stringify([props.subject, props.goalId, props.book.id, props.documentId])} {...props} />
}

/** Where the reader is. It outlives a permission check, so the user returns to the same paragraph. */
type Position = {
  section: number; open: number | null
  /** Where keyboard focus goes next. A null paragraph means the heading. */
  focus: { paragraph: number | null } | null
}

function OpenReader({ service, subject, goalId, book, documentId, testAudio = false }: Props) {
  const { access, drafts } = useMemo(() => {
    const drafts = createDrafts()
    return { drafts, access: createAccess(service, { subject, bookId: book.id, documentId, drafts }) }
  }, [service, subject, book.id, documentId])
  const state = useSyncExternalStore(access.subscribe, access.get, access.get)
  const [position, setPosition] = useState<Position>({ section: 0, open: null, focus: null })
  const [heard] = useState<Heard>(() => new Map())
  const [reason, setReason] = useState<string | null>(null)
  useEffect(() => {
    void access.check()
    return () => access.stop()
  }, [access])
  const recheck = useCallback((why: string | null = null) => {
    setReason(why)
    setPosition(at => ({ ...at, focus: { paragraph: at.open } }))
    void access.check()
  }, [access])
  const insights = useRemote(useCallback(async () =>
    ownedBy(await settle(() => service.listInsights()), subject, row => row.owner_id), [service, subject]))
  const interpreter = useMemo(() => createInterpreter(service, { subject, onRefused: recheck }), [service, subject, recheck])
  const readable = state.kind === 'open'
  const getNotice = () => drafts.notice(state)
  const draftNotice = useSyncExternalStore(drafts.subscribe, getNotice, getNotice)
  // Losing the text closes the interpreter in the same update, so no answer outlives the right to read.
  useLayoutEffect(() => {
    if (!readable) return
    interpreter.open()
    return () => interpreter.close()
  }, [interpreter, readable])

  return (
    <section aria-label="Reader">
      <h2>{book.title}</h2>
      {reason && <p role="alert">{reason}</p>}
      {draftNotice && <p role="status">{draftNotice}</p>}
      {state.kind === 'checking' && <p role="status">Checking your permission and loading the text…</p>}
      {state.kind === 'failed' && <LoadError what="The text" error={state.message} onRetry={() => recheck()} />}
      {state.kind === 'closed' && (
        <div role="alert">
          <p>{state.message}</p>
          <button type="button" onClick={() => recheck()}>Check again</button>
        </div>
      )}
      {state.kind === 'open' && (state.sections.length === 0 ? <p>This text is empty.</p> : (
        <Pages {...{ service, goalId, insights, interpreter, drafts, testAudio, position, heard }} sections={state.sections} rights={state.rights}
          place={{ progress: state.progress, onSaved: access.savePlace, reload: () => recheck() }} onMove={setPosition} />
      ))}
    </section>
  )
}

type Tools = Omit<Parameters<typeof PassageTools>[0], 'passage' | 'practising' | 'onPractise'>

export function Pages({ sections, testAudio = false, position, onMove, heard, ...tools }: Tools & {
  sections: Section[]; testAudio?: boolean; position: Position; onMove: (position: Position) => void; heard: Heard
}) {
  const [practising, setPractising] = useState(false)
  const { focus: target } = position
  const targetRef = useRef<HTMLElement | null>(null)
  useEffect(() => { if (target) targetRef.current?.focus() }, [target])

  const at = Math.min(position.section, sections.length - 1)
  const open = at === position.section ? position.open : null
  const section = sections[at]!
  const { progress } = tools.place
  const saved = progress && locate(sections, progress.source)
  const nameOf = (entry: number) => sections[entry]!.label ?? `Part ${entry + 1} of ${sections.length}`

  function go({ section: next, paragraph }: { section: number; paragraph: Spot['paragraph'] | null }) {
    onMove({ section: next, open: null, focus: { paragraph } })
  }

  return (
    <>
      <div hidden={practising}>
        {tools.rights.partial && <p>Only part of this text is available. Missing parts are not shown.</p>}
        {progress && (saved ? (
          <p>
            <span>Your place: {nameOf(saved.section)}, paragraph {saved.paragraph + 1}{progress.segment_id && `, listening at ${clockText(progress.position_ms ?? 0)}`}. </span>
            <button type="button" onClick={() => go(saved)}>Continue from my place</button>
          </p>
        ) : (
          <p>{progress.source.ref_kind === 'manual_reported' ? `The position you entered: ${describePlace(progress.source)}.`
            : 'Your saved place is in another version of this text.'}</p>
        ))}
        {sections.length > 1 && (
          // Not a nav element: the shell pins those to the bottom of a phone screen for its own menu.
          <div role="navigation" aria-label="Sections">
            <SelectField label="Section" value={String(at)} onChange={value => go({ section: Number(value), paragraph: null })}
              options={Object.fromEntries(sections.map((_, entry) => [String(entry), nameOf(entry)]))} />
            <button type="button" disabled={at === 0} onClick={() => go({ section: at - 1, paragraph: null })}>Previous section</button>
            <button type="button" disabled={at === sections.length - 1} onClick={() => go({ section: at + 1, paragraph: null })}>Next section</button>
          </div>
        )}
      </div>
      <article aria-label={practising ? 'Practice' : nameOf(at)}>
        {practising ? (
          <p tabIndex={-1} ref={node => { targetRef.current = node }}>The text is hidden while you practise.</p>
        ) : (
          <h3 tabIndex={-1} ref={target?.paragraph === null ? node => { targetRef.current = node } : null}>{nameOf(at)}</h3>
        )}
        {/* Removed while practising: hearing the text would answer for the user. */}
        {!practising && <Listen key={at} service={tools.service} interpreter={tools.interpreter} place={tools.place} {...{ section, heard, testAudio }} allowed={tools.rights.audio} />}
        {section.paragraphs.map((passage, number) => {
          const isOpen = open === number
          if (practising && !isOpen) return null
          return (
            <div key={`${passage.source.chunk_id}:${passage.source.start_offset}`}>
              {!practising && (
                <>
                  <p tabIndex={-1} ref={target?.paragraph === number ? node => { targetRef.current = node } : null}>{passage.text}</p>
                  <button type="button" aria-expanded={isOpen} onClick={() => onMove({ section: at, open: isOpen ? null : number, focus: null })}>
                    Paragraph {number + 1} tools
                  </button>
                </>
              )}
              {isOpen && <PassageTools {...tools} passage={passage} practising={practising}
                onPractise={active => { setPractising(active); onMove({ section: at, open: number, focus: { paragraph: number } }) }} />}
            </div>
          )
        })}
      </article>
    </>
  )
}
