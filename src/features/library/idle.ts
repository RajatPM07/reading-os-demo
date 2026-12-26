import type { Saved } from '../request.ts'

type Entry = Pick<Saved<'listLibrary'>[number], 'item' | 'progress'>

export const idleAfter = 7 * 24 * 60 * 60 * 1000

/** The later of the last recorded progress and the last change to the book, such as choosing selected parts. */
export function idleSince({ item, progress }: Entry): number {
  return Math.max(Date.parse(item.updated_at), progress ? Date.parse(progress.updated_at) : 0)
}

/** Only suggests a choice. Nothing here changes a status or position. */
export function isIdle(entry: Entry, now: number): boolean {
  const { learning_status } = entry.item
  return (learning_status === 'reading' || learning_status === 'selected_parts') && now - idleSince(entry) >= idleAfter
}
