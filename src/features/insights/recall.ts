import type { CaptureService, Saved } from '../request.ts'

export type RecallMode = Parameters<CaptureService['recall']>[0]['data']['mode']
export type RecallStage = 'open' | 'attempted' | 'hinted' | 'revealed' | 'skipped'
export type RecallStep = 'attempt' | 'hint' | 'reveal' | 'skip'

export const startRecall: RecallStage = 'open'

/** Help opens only after a first attempt. Once help is seen, later answers stay assisted. */
export function recallStep(stage: RecallStage, step: RecallStep): RecallStage {
  if (stage === 'open') return step === 'attempt' ? 'attempted' : step === 'skip' ? 'skipped' : stage
  if (stage === 'skipped' || stage === 'revealed') return stage
  if (step === 'reveal') return 'revealed'
  return step === 'hint' ? 'hinted' : stage
}

/** The mode for the next answer. Feedback on a first attempt is already assistance. */
export function modeFor(stage: RecallStage): RecallMode {
  if (stage === 'open') return 'unaided'
  return stage === 'attempted' ? 'hinted' : stage
}

export const canAssist = (stage: RecallStage) => stage !== 'open' && stage !== 'skipped'

export function feedbackLabel(basis: Saved<'recall'>['basis']): string {
  return basis === 'own_note'
    ? 'Compared with your own note, not checked against the book.'
    : 'Compared with the passage you saved.'
}

/** The first words of the user's own note, never the whole note. */
export function hintFrom(note: string): string {
  const words = note.trim().split(/\s+/)
  if (words.length === 1) return `${[...words[0]!][0] ?? ''}…`
  return `${words.slice(0, Math.min(3, words.length - 1)).join(' ')}…`
}

export const modes: Record<RecallMode, string> = {
  unaided: 'Without help', hinted: 'With help', revealed: 'After seeing your note', skipped: 'Skipped',
}
