import { useSyncExternalStore, type ReactNode } from 'react'
import type { Interpreter, Ready } from './interpreter.ts'
import type { Ask, AudioAsk } from './service.ts'

/** The button, progress and errors for one paid request. `children` shows the result. */
export function Requested<A extends Ask | AudioAsk>({ interpreter, ask, label, what, children }: {
  interpreter: Interpreter; ask: A; label: string; what: string; children: (ready: Ready<A>) => ReactNode
}) {
  const answer = useSyncExternalStore(interpreter.subscribe, () => interpreter.get(ask), () => interpreter.get(ask))
  const again = answer.kind === 'failed' ? answer.next : null
  return (
    <div>
      {(answer.kind === 'idle' || again) && (
        <button type="button" onClick={() => void interpreter.ask(ask)}>
          {again === 'retry' ? `Try again: ${label}` : again === 'check' ? `Check again: ${label}` : label}
        </button>
      )}
      <p role="status">
        {answer.kind === 'working' && (answer.slow ? 'Still working. This is slower than usual. You can keep reading.' : 'Working…')}
        {answer.kind === 'ready' && `${what} is ready.`}
      </p>
      <p role="alert">{answer.kind === 'failed' ? answer.message : ''}</p>
      {answer.kind === 'ready' && children(answer)}
    </div>
  )
}
