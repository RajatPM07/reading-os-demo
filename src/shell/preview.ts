import { previewRoadmaps, type RoadmapResult } from './previewRoadmaps.ts'
import { previewRecords, type DemoRecords, type DemoStorage } from './previewRecords.ts'
import type { GoalClient } from '../goals/draft.ts'
import { books, discover } from '../catalog/discovery.ts'
import type { ReadingServiceV1, Stage } from '../shared/services.ts'
import { z } from 'zod'
import { goal, ownRows, type Goal } from '../shared/contracts.ts'

// Local examples only. This module is loaded exclusively in demo mode.
const sample: Goal = {
  id: '00000000-0000-4000-8000-000000000011',
  owner_id: '00000000-0000-4000-8000-000000000012',
  revision: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  intent: 'Learn Python for data analysis', interpreted_outcome: 'Use Python to explore a dataset.',
  experience_level: null, time_budget_minutes: 15, language: 'English',
  budget_preference: 'free_only', status: 'active',
}

// Exercise the adapter with simulated publisher pages. No network or access grants.
function syntheticSource(scenario: string): typeof fetch {
  let partial = scenario === 'partial'
  return async (url, options) => {
    const book = books.find(b => b.url === String(url))
    if (!book) throw new Error('Unknown demo source')
    await new Promise(resolve => setTimeout(resolve, 400))
    options?.signal?.throwIfAborted()
    if (partial && book.url === 'https://automatetheboringstuff.com/') {
      partial = false
      throw new Error('Demo source unavailable')
    }
    return new Response([book.title, book.author, book.edition, ...book.evidence.map(marker =>
      marker.endsWith('.html') ? '<a href="' + marker + '">Chapter</a>' : marker)].join(' '))
  }
}

export type DemoSession = GoalClient & DemoRecords & Pick<ReadingServiceV1, 'exportAccount'> & {
  subject: string
  readSource: typeof fetch
  findBooks(goal: Goal, stages: Pick<Stage, 'id' | 'outcome'>[]): Promise<RoadmapResult>
  roadmaps: ReturnType<typeof previewRoadmaps>
}
type GoalResponse = Awaited<ReturnType<GoalClient['listGoals']>>
export function previewService(scenario: string, now = Date.now, storage?: DemoStorage): DemoSession {
  // Only fixed synthetic identities can be selected. Never infer identity from stored records.
  const subject = scenario === 'second' ? '00000000-0000-4000-8000-000000000022' : sample.owner_id
  const focus = scenario === 'second' ? { ...sample, owner_id: subject,
    id: '00000000-0000-4000-8000-000000000021', intent: 'Learn JavaScript',
    interpreted_outcome: 'Build a web page' } : scenario.startsWith('reader') ? { ...sample,
    intent: 'Read more thoughtfully', interpreted_outcome: 'Put one idea from each book into practice.' } : sample
  const key = 'reading-demo:goals:' + subject + ':' + scenario
  const stored = storage?.getItem(key)
  const initial = z.object({ revision: z.number().int().positive(), goals: ownRows(goal, subject),
    featured: z.uuid().nullable() }).parse(stored ? JSON.parse(stored) : {
    revision: 1, goals: scenario === 'empty' ? [] : [focus], featured: scenario === 'empty' ? null : focus.id,
  })
  let { revision, goals, featured } = initial
  const requests = new Map<string, { body: string; result: GoalResponse }>()
  function snapshot(): GoalResponse {
    return { status: 200, request_id: crypto.randomUUID(), revision,
      data: { goals, featured_goal_id: featured } }
  }
  function failure(code: 'conflict' | 'not_found' | 'unauthorized' | 'temp_failed') {
    return { request_id: crypto.randomUUID(), error: { code, retryable: code === 'temp_failed' } }
  }
  function mutate(input: { idempotency_key: string }, apply: () => GoalResponse): GoalResponse {
    const body = JSON.stringify(input)
    const cached = requests.get(input.idempotency_key)
    if (cached) return cached.body === body ? cached.result : failure('conflict')
    const previous = { revision, goals, featured }
    const result = apply()
    if (!('error' in result)) {
      try {
        storage?.setItem(key, JSON.stringify({ revision, goals, featured }))
      } catch {
        revision = previous.revision
        goals = previous.goals
        featured = previous.featured
        return failure('temp_failed')
      }
    }
    requests.set(input.idempotency_key, { body, result })
    return result
  }
  const { exportRecords, ...records } = previewRecords(scenario, focus, now, id => goals.some(g => g.id === id), storage)
  const readSource = syntheticSource(scenario)
  const roadmaps = previewRoadmaps(subject, scenario, records.libraryVersion, storage)
  return {
    subject, readSource,
    async findBooks(goal, stages) {
      const current = goals.find(g => g.id === goal.id)
      if (goal.owner_id !== subject || current?.revision !== goal.revision) throw new Error('Stale goal')
      const version = records.libraryVersion()
      const rows = await records.listLibrary()
      if ('error' in rows || rows.status !== 200) throw new Error('Library unavailable')
      const library = rows.data.map(row => row.item).filter(item => item.owner_id === subject)
      const owned = new Set(library.filter(item => item.ownership_state === 'owned').map(item => item.id))
      const found = await discover({ library, owner: subject, freeOnly: current.budget_preference === 'free_only',
        stages: stages.map(({ id, outcome }) => ({ id, outcome })) }, readSource)
      if (version !== records.libraryVersion() || !goals.includes(current)) throw new Error('Stale results')
      return { ...found, owned }
    },
    roadmaps, ...records,
    async exportAccount() {
      try {
        const active = storage?.getItem('reading-demo:scenario')
        if (scenario === 'signedout' || scenario === 'expired' || (active != null && active !== scenario)) {
          return failure('unauthorized')
        }
        if (scenario === 'error' || scenario === 'pending') return failure('temp_failed')
        const data = exportRecords({ goals, featured, steps: roadmaps.savedSteps })
        return { status: 200, request_id: crypto.randomUUID(), revision, data }
      } catch {
        return failure('temp_failed')
      }
    },
    async listGoals() {
      await new Promise(resolve => setTimeout(resolve, 250))
      if (scenario === 'expired') return failure('unauthorized')
      if (scenario === 'error') return failure('temp_failed')
      if (scenario === 'pending') return { request_id: crypto.randomUUID(), status: 202,
        revision, data: { job_id: crypto.randomUUID() } }
      return snapshot()
    },
    async createGoal(input) {
      return mutate(input, () => {
        const now = new Date().toISOString()
        goals = [...goals, { ...input.data, status: 'active', revision: 1, id: crypto.randomUUID(),
          owner_id: focus.owner_id, created_at: now, updated_at: now }]
        revision++
        return snapshot()
      })
    },
    async updateGoal(input) {
      return mutate(input, () => {
        const target = goals.find(goal => goal.id === input.data.goal_id)
        if (!target) return failure('not_found')
        if (target.revision !== input.expected_revision) return failure('conflict')
        goals = goals.map(goal => goal === target ? { ...goal, ...input.data.changes,
          revision: goal.revision + 1, updated_at: new Date().toISOString() } : goal)
        revision++
        return snapshot()
      })
    },
    async featureGoal(input) {
      return mutate(input, () => {
        const id = input.data.goal_id
        if (id !== null && !goals.some(goal => goal.id === id)) return failure('not_found')
        if (revision !== input.expected_revision) return failure('conflict')
        featured = id
        revision++
        return snapshot()
      })
    },
  }
}
