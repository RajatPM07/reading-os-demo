import { useEffect, useMemo, useRef, useState } from 'react'
import { LoadLatest, NoticeLine, SelectField } from '../form.tsx'
import { audioAsk, chooseCodec, clockText, partsOf, savedIn, startFrom, type Part } from './audio.ts'
import { denied, type Interpreter, type Ready } from './interpreter.ts'
import { useSavePlace, type Place } from './place.ts'
import { Requested } from './Requested.tsx'
import type { AudioAsk, ReaderService } from './service.ts'
import { sameId, type Section } from './text.ts'

/** Where each recording stopped during this visit, by segment ID. */
export type Heard = Map<string, number>
const speeds = { '0.75': '0.75×', '1': 'Normal', '1.25': '1.25×', '1.5': '1.5×', '2': '2×' }
type Speed = keyof typeof speeds
const label = 'Listen to this part'

/** Nothing is generated until the user asks, and only for the part they chose. */
export function Listen({ service, interpreter, section, place, heard, allowed, testAudio }: {
  service: ReaderService; interpreter: Interpreter; section: Section; place: Place; heard: Heard
  allowed: boolean; testAudio: boolean
}) {
  const parts = useMemo(() => partsOf(section), [section])
  const [chosen, setChosen] = useState<number | null>(null)
  /**
   * The request made on this visit to this part. Leaving the part clears it, so a player only appears
   * after a new request. 'unsupported' means this browser plays neither format.
   */
  const [asked, setAsked] = useState<AudioAsk | 'unsupported' | null>(null)
  const [speed, setSpeed] = useState<Speed>('1')
  const saved = parts.findIndex(({ start: first }) => savedIn(place.progress, first.source))
  const at = chosen ?? Math.max(saved, 0)
  const part = parts[at]
  if (!part) return null
  if (!allowed) return <p>{denied({ operation: 'audio' })}</p>
  const nameOf = ({ first, last }: Part) => first === last ? `Paragraph ${first + 1}` : `Paragraphs ${first + 1} to ${last + 1}`

  function start(chunkId: string) {
    const codec = chooseCodec(type => document.createElement('audio').canPlayType(type))
    setChosen(at)
    if (!codec) return setAsked('unsupported')
    const ask = audioAsk(chunkId, codec)
    setAsked(ask)
    void interpreter.ask(ask)
  }
  return (
    <section aria-label="Listen">
      {parts.length > 1 && (
        <SelectField label="Part to hear" value={String(at)} onChange={value => { setChosen(Number(value)); setAsked(null) }}
          options={Object.fromEntries(parts.map((entry, index) => [String(index), nameOf(entry)]))} />
      )}
      {!asked && <button type="button" onClick={() => start(part.chunkId)}>{label}</button>}
      {asked === 'unsupported' && <p role="alert">This browser cannot play MP3 or Opus audio. You can still read the text.</p>}
      {asked && asked !== 'unsupported' && (
        <Requested interpreter={interpreter} ask={asked} label={label} what={testAudio ? 'Test tone' : 'Generated audio'}>
          {ready => (
            <Player key={ready.url} {...{ service, part, place, heard, speed, ready, testAudio }} name={nameOf(part)} onSpeed={setSpeed}
              onAgain={() => void interpreter.ask(asked)} />
          )}
        </Requested>
      )}
    </section>
  )
}

export function Player({ service, part, name, place, heard, speed, onSpeed, ready, onAgain, testAudio = false }: {
  service: ReaderService; part: Part; name: string; place: Place; heard: Heard
  speed: Speed; onSpeed: (speed: Speed) => void; ready: Ready<AudioAsk>; onAgain: () => void
  testAudio?: boolean
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [broken, setBroken] = useState(false)
  const { form, save, loadLatest } = useSavePlace(service, place)
  const { url, segmentId } = ready
  const { progress } = place
  useEffect(() => { if (audio.current) audio.current.playbackRate = Number(speed) }, [speed])
  // Leaving the text, the section or the right to listen also stops the sound.
  useEffect(() => {
    const element = audio.current
    return () => element?.pause()
  }, [])

  function begin(element: HTMLAudioElement) {
    element.playbackRate = Number(speed)
    const seconds = startFrom(progress, part.start.source, segmentId, heard.get(segmentId)) / 1000
    if (seconds > 0 && seconds < element.duration) element.currentTime = seconds
  }
  /** A recording that is reloading or has failed reports time 0, which is not where the user stopped. */
  function keep(element: HTMLAudioElement) {
    if (element.readyState > 0) heard.set(segmentId, Math.floor(element.currentTime * 1000))
  }
  const otherRecording = progress?.segment_id && !sameId(progress.segment_id, segmentId) && savedIn(progress, part.start.source)
  return (
    <div>
      <p>{testAudio ? `${name}. This is a test tone, not speech. No voice was generated.`
        : `${name}, read by a generated voice. It can misread words. The text below is the original.`}</p>
      {broken ? (
        <div role="alert">
          <p>The audio stopped loading. Its link may have expired. The text is still here.</p>
          <button type="button" onClick={onAgain}>Load the audio again</button>
        </div>
      ) : (
        <audio ref={audio} controls controlsList="nodownload" preload="metadata" src={url} aria-label={`Audio: ${name}`}
          onLoadedMetadata={event => begin(event.currentTarget)}
          onTimeUpdate={event => keep(event.currentTarget)}
          onEnded={() => heard.set(segmentId, 0)} onError={() => setBroken(true)} />
      )}
      {otherRecording && <p>Your saved listening time was for another recording, so it was not used here.</p>}
      <SelectField label="Speed" value={speed} options={speeds} onChange={onSpeed} />
      <button type="button" disabled={form.busy} onClick={() => {
        const position_ms = heard.get(segmentId) ?? startFrom(progress, part.start.source, segmentId)
        void save({ source: part.start.source, segment_id: segmentId, position_ms }, `Listening place saved at ${clockText(position_ms)}.`)
      }}>Save my listening place</button>
      <NoticeLine notice={form.notice} />
      <LoadLatest show={form.conflict} onLoad={loadLatest} />
    </div>
  )
}
