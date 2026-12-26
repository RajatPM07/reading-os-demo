import type { ProgressRead } from '../../shared/contracts.ts'
import type { AudioAsk, Passage } from './service.ts'
import { sameChunk, sameId, type Paragraph, type Section } from './text.ts'

/** One recording covers one chunk, so a part is the run of paragraphs that share a chunk. */
export type Part = { chunkId: string; first: number; last: number; start: Paragraph }

export function partsOf({ paragraphs }: Section): Part[] {
  const parts: Part[] = []
  for (const [index, paragraph] of paragraphs.entries()) {
    const part = parts.at(-1)
    if (part?.chunkId === paragraph.source.chunk_id) part.last = index
    else parts.push({ chunkId: paragraph.source.chunk_id, first: index, last: index, start: paragraph })
  }
  return parts
}

/** One fixed voice, so asking again finds the same recording. Not yet checked against the provider account. */
const voice = { model: 'bulbul:v4-flash', speaker: 'shubh_enhi_ads', language: 'en' }
export const audioAsk = (chunk_id: string, codec: AudioAsk['codec']): AudioAsk => ({ operation: 'audio', chunk_id, codec, ...voice })

export function chooseCodec(canPlay: (type: string) => string): AudioAsk['codec'] | null {
  if (canPlay('audio/mpeg')) return 'mp3'
  return canPlay('audio/ogg; codecs=opus') ? 'opus' : null
}

/** Only an encrypted link or a file already in this browser. */
export function isPlayable(url: string): boolean {
  return URL.canParse(url) && ['https:', 'blob:'].includes(new URL(url).protocol)
}

/** Whether the saved place is in the chunk that holds `start`. */
export function savedIn(progress: ProgressRead, start: Passage): boolean {
  return progress?.source.ref_kind === 'verified_in_app' && sameChunk(progress.source, start)
}

/** A saved time means nothing in another recording or text. `kept` is where this visit stopped. */
export function startFrom(progress: ProgressRead, start: Passage, segmentId: string, kept?: number): number {
  if (kept !== undefined) return kept
  return progress?.segment_id && sameId(progress.segment_id, segmentId) && savedIn(progress, start) ? progress.position_ms ?? 0 : 0
}

export function clockText(ms: number): string {
  const seconds = Number.isFinite(ms) ? Math.floor(ms / 1000) : 0
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
