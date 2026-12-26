import { z } from 'zod'
import { sourceRef, type ProgressRead, type SourceRef } from '../../shared/contracts.ts'
import type { Chunk, Passage } from './service.ts'

export type Paragraph = { source: Passage; text: string }
/** `label` is null when the text has no heading, so the screen never invents a chapter. */
export type Section = { label: string | null; paragraphs: Paragraph[] }
export type Spot = { section: number; paragraph: number }

const gap = /(?:\r?\n[^\S\n]*){2,}/g
/** A chapter number alone on a line, then a title in capitals, and nothing else. */
const heading = /^([IVXLCDM]+|\d+)\r?\n([^\na-z]*[A-Z][^\na-z]*)$/

const uuid = z.uuid()
/**
 * A stored anchor keeps the letter case it was sent with, while the database returns its own IDs in
 * lowercase. Use this only to compare. The stored and sent IDs are never rewritten.
 */
export function sameId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase() && uuid.safeParse(a).success && uuid.safeParse(b).success
}

/** The same chunk of the same version of the same book's text. */
export function sameChunk(a: Passage, b: Passage): boolean {
  return a.document_version === b.document_version &&
    sameId(a.library_item_id, b.library_item_id) && sameId(a.document_id, b.document_id) && sameId(a.chunk_id, b.chunk_id)
}

export function samePassage(a: Passage, b: Passage): boolean {
  return a.start_offset === b.start_offset && a.end_offset === b.end_offset && sameChunk(a, b)
}

/** Splits a chunk at blank lines. Each paragraph keeps the exact offsets of its own text. */
function split({ source, text }: Chunk): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let start = 0
  const add = (end: number) => {
    const raw = text.slice(start, end)
    const clean = raw.trim()
    if (!clean) return
    const from = source.start_offset + start + raw.indexOf(clean)
    paragraphs.push({ text: clean, source: { ...source, start_offset: from, end_offset: from + clean.length } })
  }
  for (const match of text.matchAll(gap)) {
    add(match.index)
    start = match.index + match[0].length
  }
  add(text.length)
  return paragraphs
}

/** Returns null when any anchor is wrong. A partly trusted text would give false sources. */
export function toSections(chunks: Chunk[], bookId: string, documentId: string): Section[] | null {
  const seen = new Set<string>()
  const sections: Section[] = []
  for (const chunk of chunks) {
    const { source, text } = chunk
    if (!sourceRef.safeParse(source).success || seen.has(source.chunk_id.toLowerCase()) ||
      source.library_item_id !== bookId || source.document_id !== documentId ||
      source.document_version !== chunks[0]!.source.document_version ||
      source.end_offset - source.start_offset !== text.length) return null
    seen.add(source.chunk_id.toLowerCase())
    let current = sections.at(-1)
    if (!current?.label) current = undefined
    for (const paragraph of split(chunk)) {
      const title = heading.exec(paragraph.text)
      if (title || !current) {
        current = { label: title && `${title[1]}. ${title[2]!.trim()}`, paragraphs: [] }
        sections.push(current)
      }
      if (!title) current.paragraphs.push(paragraph)
    }
  }
  return sections
}

/** Finds a saved place in this version of the text. Any other place is not guessed. */
export function locate(sections: Section[], source: SourceRef): Spot | null {
  if (source.ref_kind !== 'verified_in_app') return null
  for (const [section, { paragraphs }] of sections.entries()) {
    const paragraph = paragraphs.findIndex(({ source: own }) =>
      own.start_offset <= source.start_offset && source.start_offset < own.end_offset && sameChunk(own, source))
    if (paragraph >= 0) return { section, paragraph }
  }
  return null
}

/** A reply that arrives late must not hide a newer place that was already loaded. */
export function latestPlace(shown: ProgressRead, saved: NonNullable<ProgressRead>): NonNullable<ProgressRead> {
  return shown && shown.revision > saved.revision ? shown : saved
}
