import { useState } from 'react'
import { ManualCapture } from '../features/index'
import { Icon } from './Icon'
import { Roadmap } from './Roadmap'
import { ReadingSummary } from './ReadingSummary'
import type { GoalState, Route } from './model'
import type { Goal } from '../shared/contracts'
import type { DemoSession } from './preview'

type Props = { state: GoalState; route: Route; session: DemoSession | undefined; date: Date; retry: () => void }

export function Pages({ state, route, session, date, retry }: Props) {
  if (route === 'missing') return <a className="button" href="#/today">Return to Today</a>
  if (route === 'sign-in') return <section className="panel">
    <h2>Demo accounts</h2>
    <p>Choose a synthetic account in Settings to try the demo.</p>
    <p>Account access is unavailable in this preview. No credentials are collected.</p>
    <a href="#/settings" className="button">Choose a demo scenario</a>
  </section>
  if (state.kind === 'expired') return <section className="panel">
    <p role="alert">Simulated session expiry. Choose a demo scenario to continue.</p>
    <a href="#/settings" className="button">Choose demo scenario</a>
  </section>
  if (state.kind === 'loading' || state.kind === 'pending') return <p role="status">
    {state.kind === 'loading' ? 'Loading your reading plan…' : 'Sync pending. Your plan isn’t ready yet.'}
  </p>
  if (state.kind === 'error') return <section className="panel">
    <p role="alert">We couldn’t load your reading plan.</p>
    {state.retryable && <button className="button" onClick={retry}>Try again</button>}
  </section>

  const focus = state.kind === 'ready' ? state.focus : undefined
  const signedIn = session && focus && focus.owner_id === session.subject
  const key = signedIn ? session.subject + focus.id : ''
  if (route === 'today') {
    return <>
      <section className="hero">
        <div className="kicker"><Icon name="goals" />{focus ? 'Featured goal' : 'Reading goal'}</div>
        <h2>{focus?.intent ?? 'What would you like to learn?'}</h2>
        <a href={focus ? '#/roadmap' : '#/goals'} className="button">
          {focus ? 'View roadmap' : state.kind === 'ready' && !state.goals.length ? 'Create a goal' : 'Explore goals'}<Icon name="arrow" />
        </a>
      </section>
      {signedIn && <ReadingSummary key={'today:' + key} session={session} goalId={focus.id} date={date} />}
    </>
  }
  if (!signedIn || route === 'goals') {
    return <section className="panel">
      {session ? <><h2>Choose a goal first</h2>
        <p>Feature a goal to connect your books, insights and actions.</p>
        <a href="#/goals" className="button">View goals</a></> :
        <><h2>Choose a demo account</h2>
          <p>Sign-in is unavailable in this preview.</p>
          <a href="#/settings" className="button">Choose demo scenario</a></>}
    </section>
  }
  if (route === 'roadmap') return <Roadmap key={key + focus.revision} goal={focus} session={session} />
  if (route === 'reader') return <ReadingSummary key={'reader:' + key} session={session} goalId={focus.id} date={date} reader />
  return <CaptureRoutes key={key} route={route} session={session} focus={focus} />
}

function CaptureRoutes({ route, session, focus }: {
  route: Route; session: DemoSession; focus: Goal
}) {
  const [adding, setAdding] = useState(false)
  return <div className={'capture ' + route + (adding ? ' adding' : '')}>
    <div className="context">
      <strong>{focus.intent}</strong>
      {route === 'library' && <button aria-expanded={adding} onClick={() => setAdding(!adding)}>
        {adding ? 'Hide form' : 'Add a book'}
      </button>}
      {route === 'library' && <a href="#/reader" className="inline"><Icon name="book" />Open Reader</a>}
      <a href={route === 'library' ? '#/insights' : '#/library'} className="inline">
        {route === 'library' ? 'View insights' : 'Add an insight'} <Icon name="arrow" />
      </a>
    </div>
    <ManualCapture subject={session.subject} service={session} goalId={focus.id} />
  </div>
}
