import type { SourceRef } from '../../shared/contracts.ts'
import type { ReadingServiceV1 } from '../../shared/services.ts'

export type ReaderService = Pick<ReadingServiceV1,
  'listLibrary' | 'chunks' | 'interpret' | 'audio' | 'getJob' | 'createProgress' | 'setProgress' |
  'listInsights' | 'createInsight' | 'recall' | 'listRecallAttempts'>
export type Passage = Extract<SourceRef, { ref_kind: 'verified_in_app' }>
export type Chunk = { source: Passage; text: string }
export type Ask = Parameters<ReaderService['interpret']>[0]['data']
export type AudioAsk = Parameters<ReaderService['audio']>[0]['data'] & { operation: 'audio' }
