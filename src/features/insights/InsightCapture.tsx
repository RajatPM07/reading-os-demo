import { useState } from 'react'
import type { InsightRead, LibraryItem } from '../../shared/contracts.ts'
import { NoticeLine, TextField, useSubmission } from '../form.tsx'
import { manualRef, type Place } from '../library/book.ts'
import { PlaceFields } from '../library/PlaceFields.tsx'
import type { CaptureService } from '../request.ts'

export function InsightCapture({ service, goalId, book, onSaved }: {
  service: CaptureService; goalId: string; book: Pick<LibraryItem, 'id' | 'manual_title'>
  onSaved: (insight: InsightRead) => void
}) {
  const [note, setNote] = useState('')
  const [place, setPlace] = useState<Place>({})
  const form = useSubmission()

  async function save() {
    const own_note = note.trim()
    if (!own_note) return form.reject('Write your takeaway first.')
    const input = { goal_id: goalId, source: manualRef(book, place), own_note }
    const saved = await form.send(submit => submit(input, (idempotency_key, data) =>
      service.createInsight({ idempotency_key, data })), 'Insight saved.')
    if (!saved) return
    onSaved({ ...saved.data, schedule: null })
    setNote('')
    setPlace({})
  }

  return (
    <form aria-label={`Save an insight from ${book.manual_title ?? 'this book'}`}
      onSubmit={event => { event.preventDefault(); void save() }}>
      <TextField label="Your takeaway" required multiline value={note} onChange={setNote} />
      <details>
        <summary>Add where you read it (optional)</summary>
        <PlaceFields place={place} onChange={setPlace} />
      </details>
      <button type="submit" disabled={form.busy}>Save insight</button>
      <NoticeLine notice={form.notice} />
    </form>
  )
}
