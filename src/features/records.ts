import { useCallback } from 'react'
import { useRemote } from './form.tsx'
import { settle, type CaptureService } from './request.ts'
import { ownedBy } from './state.ts'

/** The contract promises no order, so the screen sorts and a reload does not move anything. */
export function newestFirst<T extends { created_at: string }>(rows: T[]): T[] {
  return rows.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

/** Loads insights and actions once and shares them, instead of once per book. */
export function useCaptureRecords(service: CaptureService, subject: string) {
  const insights = useRemote(useCallback(async () =>
    ownedBy(await settle(() => service.listInsights()), subject, row => row.owner_id), [service, subject]))
  const actions = useRemote(useCallback(async () =>
    ownedBy(await settle(() => service.listActions()), subject, row => row.owner_id), [service, subject]))
  return { insights, actions }
}
export type CaptureRecords = ReturnType<typeof useCaptureRecords>
