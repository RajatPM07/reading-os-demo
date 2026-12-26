import { TextField } from '../form.tsx'
import type { Place } from './book.ts'

export function PlaceFields({ place, onChange }: { place: Place; onChange: (place: Place) => void }) {
  return (
    <>
      <TextField label="Chapter (optional)" value={place.chapter ?? ''} onChange={chapter => onChange({ ...place, chapter })} />
      <TextField label="Page (optional)" value={place.page ?? ''} onChange={page => onChange({ ...place, page })} />
      <TextField label="Location (optional)" value={place.location ?? ''} onChange={location => onChange({ ...place, location })} />
    </>
  )
}
