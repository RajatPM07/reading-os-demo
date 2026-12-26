import type { Outcome } from './request.ts'

/** Unsaved input, with the server version that was on screen when the user began. */
export type Draft<T, B> = { value: T; base: B } | null

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Later typing keeps the first base, so a refresh cannot turn a stale edit into a current one. */
export function editDraft<T, B>(draft: Draft<T, B>, value: T, current: B): Draft<T, B> {
  return { value, base: draft ? draft.base : current }
}
export function isStale<T, B>(draft: Draft<T, B>, current: B): boolean {
  return draft !== null && !same(draft.base, current)
}
/** Only for an explicit choice to replace the newer version the user has been shown. */
export function rebaseDraft<T, B>(draft: Draft<T, B>, shown: B): Draft<T, B> {
  return draft && { ...draft, base: shown }
}

/** Data belongs to the loader that fetched it. Another loader, such as another user's, never sees it. */
export type Remote<T> = { load: unknown; data: T | null; error: string | null }
export function remoteFor<T>(state: Remote<T>, load: unknown): Remote<T> {
  return state.load === load ? state : { load, data: null, error: null }
}

/** Adds a confirmed record once. A repeated or late reply cannot duplicate a row or replace a newer one. */
export function upsert<R>(rows: R[], row: R, versionOf: (row: R) => { id: string; revision: number }): R[] {
  const next = versionOf(row)
  const index = rows.findIndex(entry => versionOf(entry).id === next.id)
  if (index < 0) return [row, ...rows]
  return versionOf(rows[index]!).revision >= next.revision ? rows : rows.with(index, row)
}

/** Refuses a whole list if any row belongs to someone other than the signed-in user. */
export function ownedBy<R>(outcome: Outcome<R[]>, subject: string, ownerOf: (row: R) => string): Outcome<R[]> {
  return outcome.kind !== 'saved' || outcome.data.every(row => ownerOf(row) === subject) ? outcome
    : { kind: 'failed', code: 'unauthorized', retryable: false }
}
