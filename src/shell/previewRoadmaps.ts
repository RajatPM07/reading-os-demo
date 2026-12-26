import { z } from 'zod'
import type { discover } from '../catalog/discovery.ts'
import type { Goal } from '../shared/contracts.ts'
import type { DemoStorage } from './previewRecords.ts'

export type RoadmapResult = Awaited<ReturnType<typeof discover>> & { owned: Set<string> }
type Plan = { steps: string; result?: RoadmapResult; stale?: string }
const draft = z.object({
  subject: z.uuid(), goalId: z.uuid(), revision: z.int().positive(), steps: z.string(), searched: z.boolean(),
})

// Preserve search results within one demo session. Persist only the editable inputs,
// never publisher links or access claims that could be changed in tab storage.
export function previewRoadmaps(subject: string, scenario: string, libraryVersion: () => string, storage?: DemoStorage) {
  const results = new Map<string, { revision: number; version: string; plan: Plan }>()
  const key = (id: string) => 'reading-demo:roadmap:' + subject + ':' + scenario + ':' + id
  function stored(id: string) {
    const raw = storage?.getItem(key(id))
    return raw ? draft.parse(JSON.parse(raw)) : undefined
  }
  return {
    savedSteps(goal: Goal) {
      if (goal.owner_id !== subject) throw new Error('Wrong demo account')
      const cached = results.get(goal.id)
      if (cached?.revision === goal.revision) return z.string().parse(cached.plan.steps)
      const saved = stored(goal.id)
      return saved?.subject === subject && saved.goalId === goal.id && saved.revision === goal.revision
        ? saved.steps : null
    },
    read(goal: Goal): Plan {
      if (goal.owner_id !== subject) throw new Error('Wrong demo account')
      const cached = results.get(goal.id)
      if (cached && cached.revision === goal.revision) {
        if (!cached.plan.result || cached.version === libraryVersion()) return cached.plan
        return { steps: cached.plan.steps, stale: 'Your library changed. Refresh to check the choices again.' }
      }
      let saved: z.infer<typeof draft> | undefined
      try {
        saved = stored(goal.id)
      } catch {
        return { steps: goal.intent, stale: 'Couldn’t restore your steps. Check the topic and refresh.' }
      }
      if (saved && saved.subject === subject && saved.goalId === goal.id && saved.revision === goal.revision) {
        return saved.searched ? { steps: saved.steps, stale: 'Refresh to check sources for your saved steps.' }
          : { steps: saved.steps }
      }
      return cached || saved ? { steps: goal.intent, stale: 'Your goal changed. Review the steps and refresh.' }
        : { steps: goal.intent }
    },
    write(goal: Goal, plan: Plan) {
      if (goal.owner_id !== subject) throw new Error('Wrong demo account')
      results.set(goal.id, { revision: goal.revision, version: libraryVersion(), plan })
      storage?.setItem(key(goal.id), JSON.stringify({ subject, goalId: goal.id, revision: goal.revision,
        steps: plan.steps, searched: !!plan.result }))
    },
  }
}
