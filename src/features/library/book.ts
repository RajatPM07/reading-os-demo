import type { LibraryItem, SourceRef } from '../../shared/contracts.ts'
import type { CaptureService, Checked } from '../request.ts'

type BookInput = Parameters<CaptureService['registerBook']>[0]['data']
type StatusChange = Parameters<CaptureService['changeBookStatus']>[0]['data']
export type ManualRef = Extract<SourceRef, { ref_kind: 'manual_reported' }>
export type Place = { chapter?: string; page?: string; location?: string }
export type Status = LibraryItem['learning_status']
type Titled = Pick<LibraryItem, 'id'> & { manual_title?: string | null | undefined }

export const formats: Record<LibraryItem['format'], string> = {
  physical: 'Physical book', kindle: 'Kindle', pdf: 'PDF', web: 'Web', other: 'Other',
}
export const ownership: Record<LibraryItem['ownership_state'], string> = {
  unknown: 'Not sure', owned: 'I own it', unowned: 'I do not own it',
}
export const statuses: Record<Status, string> = {
  saved: 'Saved', reading: 'Reading', selected_parts: 'Reading selected parts',
  stopped: 'Stopped', completed: 'Completed', replaced: 'Replaced by another book',
}

export function bookInput(fields: {
  title: string; author: string; format: LibraryItem['format']; ownership: LibraryItem['ownership_state']
}): Checked<BookInput> {
  const title = fields.title.trim()
  const author = fields.author.trim()
  if (!title) return { ok: false, message: 'Enter the book title.' }
  return { ok: true, value: {
    manual_title: title, ...(author && { manual_author: author }),
    format: fields.format, ownership_state: fields.ownership,
  } }
}

/** A user-reported reference. It never claims a document, passage or verified page. */
export function manualRef(book: Titled, place: Place, catalogueTitle = 'Untitled book'): ManualRef {
  const chapter = place.chapter?.trim()
  const page = place.page?.trim()
  const location = place.location?.trim()
  return {
    ref_kind: 'manual_reported', library_item_id: book.id,
    title_snapshot: book.manual_title ?? catalogueTitle,
    ...(chapter && { chapter }), ...(page && { page }), ...(location && { location }),
  }
}

export function positionRef(book: Titled, place: Place, catalogueTitle?: string): Checked<ManualRef> {
  const value = manualRef(book, place, catalogueTitle)
  if (value.chapter || value.page || value.location) return { ok: true, value }
  return { ok: false, message: 'Enter a chapter, page or location.' }
}

export function savedStatus(item: LibraryItem) {
  return {
    status: item.learning_status,
    replacement: item.learning_status === 'replaced' ? item.replaced_by_id ?? '' : '',
  }
}

export function statusChange(book: Pick<LibraryItem, 'id'>, status: Status, replacedBy?: string): Checked<StatusChange> {
  const value = { library_item_id: book.id, learning_status: status }
  if (status !== 'replaced') return { ok: true, value }
  if (!replacedBy || replacedBy === book.id) return { ok: false, message: 'Choose the book that replaces this one.' }
  return { ok: true, value: { ...value, replaced_by_id: replacedBy } }
}

export function describePlace(source: SourceRef): string {
  if (source.ref_kind === 'verified_in_app') return 'Saved passage'
  const places = [source.chapter && `Chapter ${source.chapter}`, source.page && `Page ${source.page}`, source.location]
  return places.filter(Boolean).join(', ') || 'No place given'
}
