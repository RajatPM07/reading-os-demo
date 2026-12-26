import { z } from 'zod'
import type { ReadableDocument, SourceRef } from '../shared/contracts.ts'

// JSON anchors can retain mixed case while their parent UUIDs are returned in lowercase.
// Validate both originals before comparing, without rewriting stored or exported IDs.
const uuid = z.uuid()
export function sameSourceId(left: string, right: string) {
  return uuid.safeParse(left).success && uuid.safeParse(right).success && left.toLowerCase() === right.toLowerCase()
}

export function positionLabel(itemId: string | undefined, source?: SourceRef,
  document?: Pick<ReadableDocument, 'document_id' | 'document_version'>) {
  const fallback = document ? 'Open in Reader' : 'No saved position'
  if (!itemId || !source || !sameSourceId(source.library_item_id, itemId)) return fallback
  if (source.ref_kind === 'manual_reported') {
    return [source.chapter && 'Chapter ' + source.chapter, source.page && 'Page ' + source.page, source.location]
      .filter(Boolean).join(', ') || fallback
  }
  return document && sameSourceId(source.document_id, document.document_id) &&
    source.document_version === document.document_version ? 'Place saved in Reader' : fallback
}
