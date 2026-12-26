// Public-domain excerpt with prewritten demo responses.
import type { ReaderService } from '../features/index.ts'
import type { LibraryItem, ReadableDocument, SourceRef } from '../shared/contracts.ts'

// Arnold Bennett, How to Live on 24 Hours a Day, chapter XI. See README for provenance.
const paragraphs = [
  {
    text: 'The second suggestion is to think as well as to read. I know people who read and read, and for all the good it does them they might just as well cut bread-and-butter. They take to reading as better men take to drink. They fly through the shires of literature on a motor-car, their sole object being motion. They will tell you how many books they have read in a year.',
    en: 'Prewritten demo · Counting books measures speed. Bennett asks what you stopped to think about and what changed as a result.',
    hi: 'Prewritten demo · बेनेट का कहना है कि किताबों की गिनती से समझ का पता नहीं चलता। थोड़ा रुककर सोचिए कि पढ़ी हुई बात से आपकी सोच कैसे बदली।',
    translation: 'Prewritten demo · दूसरा सुझाव है कि पढ़ने के साथ-साथ सोचें भी। मैं ऐसे लोगों को जानता हूँ जो पढ़ते ही रहते हैं, पर उससे उन्हें इतना कम लाभ होता है कि वे उतनी ही देर मक्खन लगी रोटी काटते तो भी कोई फ़र्क़ न पड़ता। वे पढ़ने की लत में वैसे ही पड़ते हैं जैसे उनसे बेहतर लोग शराब की लत में। वे मोटरगाड़ी में साहित्य के प्रदेशों से तेज़ी से गुज़रते हैं। उनका एकमात्र उद्देश्य चलते रहना है। वे आपको बताएँगे कि एक साल में उन्होंने कितनी किताबें पढ़ीं।',
  },
]

export function readerExample(scenario: string, owner: string) {
  const limited = scenario === 'reader-limited'
  const enabled = limited || scenario === 'reader' || scenario === 'reader-error'
  const id = '60000000-0000-4000-8000-000000000001'
  const book = { id, manual_title: 'How to Live on 24 Hours a Day', manual_author: 'Arnold Bennett',
    format: 'web', ownership_state: 'unowned', learning_status: 'reading' } as const
  const document: ReadableDocument = {
    document_id: '60000000-0000-4000-8000-000000000002',
    document_version: 1, offset_unit: 'utf16', status: limited ? 'partial' : 'ready',
    permissions: { allow_read: true, allow_process: true, allow_translate: !limited, allow_audio: false },
  }
  // Only the service supplies a mapping. Neither presentation fields nor stored access flags grant rights.
  function mapping(item?: LibraryItem) {
    return enabled && item?.owner_id === owner && item.id === id ? document : null
  }
  const content = paragraphs.slice(0, limited ? 1 : paragraphs.length).map((paragraph, index) => ({
    ...paragraph,
    source: {
      ref_kind: 'verified_in_app' as const, library_item_id: id, document_id: document.document_id,
      document_version: document.document_version, chunk_id: '60000000-0000-4000-8000-00000000001' + index,
      start_offset: 0, end_offset: paragraph.text.length,
    },
  }))
  function passage(source: SourceRef) {
    if (source.ref_kind !== 'verified_in_app' || !enabled) return
    return content.find(({ source: s }) => s.library_item_id === source.library_item_id &&
      s.document_id === source.document_id && s.document_version === source.document_version &&
      s.chunk_id === source.chunk_id && s.start_offset === source.start_offset && s.end_offset === source.end_offset)
  }
  function answer({ source, operation, language }: Parameters<ReaderService['interpret']>[0]['data']) {
    const entry = passage(source)
    if (!entry || !document.permissions.allow_process) return
    if (operation === 'translate') return document.permissions.allow_translate && language === 'hi' ? entry.translation : undefined
    if (operation === 'explain' && (language === 'en' || language === 'hi')) return entry[language]
  }
  return { book: enabled ? book : undefined, mapping, passage, answer,
    chunks: content.map(({ source, text }) => ({ source, text })) }
}
