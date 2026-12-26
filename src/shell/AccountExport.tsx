import { useLayoutEffect, useRef, useState } from 'react'
import type { ReadingServiceV1 } from '../shared/services'

type ExportState = 'idle' | 'preparing' | 'sent' | 'failed' | 'denied'

function download(file: Blob) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(file)
  try {
    link.href = url
    link.download = 'reading-os-demo-' + new Date().toISOString().slice(0, 10) + '.json'
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    // Let the browser consume the download before releasing the object URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function AccountExport({ service }: { service: Pick<ReadingServiceV1, 'exportAccount'> }) {
  const [state, setState] = useState<ExportState>('idle')
  const request = useRef(0)
  useLayoutEffect(() => {
    setState('idle')
    return () => { request.current++ }
  }, [service])

  async function start() {
    const current = ++request.current
    setState('preparing')
    try {
      const result = await service.exportAccount()
      // Closing Settings, signing out or switching accounts cancels the download.
      if (current !== request.current) return
      if ('error' in result) {
        const denied = result.error.code === 'unauthorized' || result.error.code === 'forbidden'
        setState(denied ? 'denied' : 'failed')
        return
      }
      if (result.status !== 200 || !(result.data instanceof Blob) ||
          result.data.type !== 'application/json' || !result.data.size) {
        setState('failed')
        return
      }
      download(result.data)
      setState('sent')
    } catch {
      if (current === request.current) setState('failed')
    }
  }

  return <section aria-labelledby="export-heading" style={{ marginBlock: '1.6rem' }}>
    <h2 id="export-heading">Your data</h2>
    <p id="export-description">Download this demo account’s goals, reading progress, notes, reviews and actions
      as JSON. The file excludes book text and audio. It doesn’t replace an encrypted backup.</p>
    {state === 'denied' ? <p role="alert">This account can’t export data. Sign in again to continue.</p> :
      <button className="button" aria-describedby="export-description" disabled={state === 'preparing'} onClick={start}>
        {state === 'preparing' ? 'Preparing export…' : state === 'failed' ? 'Try again' : 'Export my data'}
      </button>}
    {state === 'failed' && <p role="alert">Couldn’t start the download. Try again.</p>}
    {state === 'sent' && <p role="status">Download requested. Check your browser’s downloads.</p>}
  </section>
}
