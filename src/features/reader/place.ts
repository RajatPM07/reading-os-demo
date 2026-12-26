import type { ProgressRead } from '../../shared/contracts.ts'
import { useSubmission } from '../form.tsx'
import type { Passage, ReaderService } from './service.ts'

/** A server list as `useRemote` returns it. */
export type List<T> = { data: T | null; error: string | null; reload: () => Promise<void>; change: (update: (data: T) => T) => void }
export type Place = { progress: ProgressRead; onSaved: (progress: NonNullable<ProgressRead>) => void; reload: () => void }

/** One place is kept per book, for reading and listening together. */
export function useSavePlace(service: ReaderService, { progress, onSaved, reload }: Place) {
  const form = useSubmission()
  async function save(position: { source: Passage; segment_id: string | null; position_ms: number | null }, success = 'Place saved.') {
    const input = { position, revision: progress?.revision ?? null }
    const saved = await form.send(submit => submit(input, (idempotency_key, data) => data.revision === null
      ? service.createProgress({ idempotency_key, data: data.position })
      : service.setProgress({ idempotency_key, expected_revision: data.revision, data: data.position })), success)
    if (!saved) return
    const { source, segment_id, position_ms, updated_at } = saved.data
    onSaved({ source, segment_id, position_ms, updated_at, revision: saved.revision })
  }
  return { form, save, loadLatest: () => { form.clear(); reload() } }
}
