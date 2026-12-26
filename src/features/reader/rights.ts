import { readableDocument, type ReadableDocument } from '../../shared/contracts.ts'
import type { Chunk } from './service.ts'

export type Rights = { partial: boolean; explain: boolean; translate: boolean; audio: boolean }

/**
 * What the library record says about the text on screen. Null means the text must not be shown: the
 * record is missing, malformed, or describes another document or version. This only decides what to
 * offer. The server checks every request itself.
 */
export function rightsFor(document: ReadableDocument | null | undefined, documentId: string, chunks: Chunk[]): Rights | null {
  const record = readableDocument.safeParse(document)
  if (!record.success || record.data.document_id !== documentId) return null
  const { document_version, status, permissions } = record.data
  // Every chunk counts, including one that holds only a heading.
  if (chunks.some(({ source }) => source.document_version !== document_version)) return null
  return {
    partial: status === 'partial',
    explain: permissions.allow_process, translate: permissions.allow_translate, audio: permissions.allow_audio,
  }
}
