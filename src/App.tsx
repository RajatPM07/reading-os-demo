import { useEffect, useRef, useState } from 'react'
import { AccountExport } from './shell/AccountExport'
import { goalState, primary, routeFor, titles, type GoalState } from './shell/model'
import { Icon } from './shell/Icon'
import { Pages } from './shell/Pages'
import type { DemoSession } from './shell/preview'
import { Goals } from './goals/Goals'

const demoEnabled = import.meta.env.MODE === 'demo'
const scenarioKey = 'reading-demo:scenario'

// Keep the heading and review labels on the same local day, including after sleep.
function useLocalDate() {
  const [date, setDate] = useState(() => new Date())
  useEffect(() => {
    let timer: number
    function refresh() {
      const now = new Date()
      setDate(now)
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime())
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return date
}

function initialScenario() {
  if (demoEnabled) {
    try { return sessionStorage.getItem(scenarioKey) ?? 'sample' }
    catch { return 'signedout' }
  }
  return 'signedout'
}

export function App() {
  const date = useLocalDate()
  const [route, setRoute] = useState(() => routeFor(location.hash))
  const [online, setOnline] = useState(navigator.onLine)
  const [scenario, setScenario] = useState(initialScenario)
  const [preview, setPreview] = useState<DemoSession>()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<GoalState>({ kind: scenario !== 'signedout' ? 'loading' : 'unavailable' })
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const navigate = () => setRoute(routeFor(location.hash))
    const connect = () => setOnline(navigator.onLine)
    window.addEventListener('hashchange', navigate)
    window.addEventListener('online', connect)
    window.addEventListener('offline', connect)
    return () => {
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', connect)
    }
  }, [])

  useEffect(() => {
    if (!demoEnabled || scenario === 'signedout') return
    let active = true
    async function load() {
      try {
        const demo = await import('./shell/preview')
        if (!active) return
        const service = demo.previewService(scenario, Date.now, sessionStorage)
        const result = await service.listGoals()
        const next = goalState(result)
        if (active) {
          setPreview(next.kind === 'ready' ? service : undefined)
          setState(next)
        }
      } catch {
        if (active) setState({ kind: 'error', retryable: true })
      }
    }
    void load()
    return () => { active = false }
  }, [scenario, attempt])

  function changeScenario(value: string) {
    if (!demoEnabled) return
    try {
      if (value === 'signedout') {
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith('reading-demo:')) sessionStorage.removeItem(key)
        }
      }
      sessionStorage.setItem(scenarioKey, value)
    } catch {
      setPreview(undefined)
      setState({ kind: 'error', retryable: true })
      return
    }
    setState({ kind: value === 'signedout' ? 'unavailable' : 'loading' })
    setPreview(undefined)
    setScenario(value)
    setAttempt(n => n + 1)
    location.hash = '/today'
  }

  useEffect(() => {
    document.title = titles[route] + ' · Reading OS'
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [route])

  return <>
    <button className="skip" onClick={() => heading.current?.focus()}>Skip to content</button>
    <header>
      <a className="brand" href="#/today"><img src="/mark.svg" alt="" width="34" height="34" />Reading OS</a>
      <nav aria-label="Main">
        {primary.map(key => <a key={key} href={'#/' + key}
          onClick={() => { if (route === key) heading.current?.focus() }}
          aria-current={route === key ? 'page' : undefined}>
          <Icon name={key} />{titles[key]}
        </a>)}
      </nav>
      <a className="settings" href="#/settings" aria-label="Settings"
        aria-current={route === 'settings' ? 'page' : undefined}><Icon name="settings" /><span>Settings</span></a>
    </header>
    <main>
      <div className="bar">
        <a href="#/settings" className="badge">{demoEnabled && scenario !== 'signedout' ? 'Demo · Synthetic data' : 'Preview · Signed out'}</a>
        <a href="#/goals" className="inline"><Icon name="goals" />Goals</a>
      </div>
      {!online && <p role="status" className="warning">You’re offline. Changes won’t sync.</p>}
      <div className="heading">
        <h1 ref={heading} tabIndex={-1}>{titles[route]}</h1>
        {route === 'today' && <span>{date.toLocaleDateString('en-US', {
          weekday: 'long', month: 'short', day: 'numeric',
        })}</span>}
      </div>
      {route === 'settings' ? <section className="panel">
        <h2>Account</h2><p>Sign-in and cloud sync are unavailable in this preview.</p>
        {preview ? <button className="button" onClick={() => changeScenario('signedout')}>Sign out of demo</button> :
          <p>Choose a demo scenario below to begin.</p>}
        {demoEnabled && <label>Demo scenario
          <select value={scenario} onChange={e => changeScenario(e.target.value)}>
            <option value="sample">Account A · Python</option>
            <option value="reader">Reader · Sample text</option>
            <option value="reader-limited">Reader · Partial text, no translation</option>
            <option value="reader-error">Reader · Temporary error</option>
            <option value="second">Account B · JavaScript</option>
            <option value="partial">Catalogue interruption</option>
            <option value="conflict">Concurrent insight edit</option>
            <option value="signedout">Signed out</option>
            <option value="idle">Eight days without progress</option>
            <option value="empty">New account</option>
            <option value="error">Temporary error</option>
            <option value="pending">Pending sync</option>
            <option value="expired">Expired session</option>
          </select>
          <small>Use synthetic data only. Each scenario saves changes in this tab until you sign out.</small>
        </label>}
        {demoEnabled && preview && state.kind === 'ready' && <AccountExport service={preview} />}
        <h2>Install Reading OS</h2>
        <p>On iPhone or iPad, open this site in Safari, tap Share and choose Add to Home Screen.</p>
      </section> : route === 'goals' && preview && state.kind === 'ready' ?
        <Goals service={preview} state={state} onChange={setState} /> :
        <Pages route={route} state={state} session={preview} date={date}
          retry={() => changeScenario(scenario === 'error' ? 'sample' : scenario)} />}
    </main>
  </>
}
