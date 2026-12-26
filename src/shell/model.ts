import type { ReadingServiceV1 } from '../shared/services.ts'
import type { Goal } from '../shared/contracts.ts'

export const primary = ['today', 'roadmap', 'library', 'insights', 'actions'] as const
export const titles = {
  today: 'Today', roadmap: 'Roadmap', library: 'Library', insights: 'Insights',
  actions: 'Actions', settings: 'Settings', goals: 'Goals', reader: 'Reader',
  'sign-in': 'Sign in', missing: 'Page not found',
}
export type Route = keyof typeof titles

export function routeFor(hash: string): Route {
  if (!hash || hash === '#/') return 'today'
  const key = hash.slice(2)
  return hash.startsWith('#/') && Object.hasOwn(titles, key) ? key as Route : 'missing'
}

type GoalResponse = Awaited<ReturnType<ReadingServiceV1['listGoals']>>
export type GoalState =
  | { kind: 'loading' | 'pending' | 'expired' | 'unavailable' }
  | { kind: 'error'; retryable: boolean }
  | { kind: 'ready'; revision: number; goals: Goal[]; focus: Goal | undefined }

export function goalState(result: GoalResponse): GoalState {
  if ('error' in result) {
    if (result.error.code === 'unauthorized') return { kind: 'expired' }
    return { kind: 'error', retryable: result.error.retryable }
  }
  if (result.status === 202) return { kind: 'pending' }
  const { goals, featured_goal_id } = result.data
  return { kind: 'ready', revision: result.revision, goals, focus: goals.find(goal => goal.id === featured_goal_id) }
}
