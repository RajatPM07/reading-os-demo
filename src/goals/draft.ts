import type { ReadingServiceV1 } from '../shared/services.ts'

export type GoalClient = Pick<ReadingServiceV1, 'listGoals' | 'createGoal' | 'updateGoal' | 'featureGoal'>
export type GoalInput = Parameters<GoalClient['createGoal']>[0]['data']

export function inferDetails(intent: string) {
  const minutes = intent.match(/\b([1-9]\d{0,3})\s*(?:minutes?|mins?)\b/i)?.[1] ?? ''
  const paid = /\b(?:include paid|paid (?:books|options) (?:are )?ok)\b/i.test(intent)
  const excludesPaid = /\b(?:never|not|don’t|don't) (?:include )?paid\b/i.test(intent)
  const free = /\bfree[ -]only\b|\bonly free\b/i.test(intent)
  const language = intent.match(/\bin (English|Hindi|Spanish|French|German|Tamil)\b/i)?.[1] ?? ''
  const experience = /\bbeginner\b/i.test(intent) ? 'Beginner' : ''
  const topic = intent.trim().match(/^(?:i want to )?(?:learn|understand) (.+?)(?: as a beginner| in (?:English|Hindi|Spanish|French|German|Tamil)\b| for \d+ min|[.?!]?$)/i)?.[1]
  const outcome = topic ? 'I can explain the basics of ' + topic + ' in my own words.' : ''
  return { minutes, language, experience, outcome, paid: paid && !free && !excludesPaid, conflict: paid && free && !excludesPaid }
}
