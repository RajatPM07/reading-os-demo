import type { LibraryItem } from '../shared/contracts.ts'
import type { Candidate, Stage } from '../shared/services.ts'

// Closed nonfiction index. Only reviewed publisher/author pages are fetched.
// A source URL identifies its web edition when no print edition is asserted.
function entry(n: number, title: string, author: string, edition: string | null,
  url: string, topics: string[], level: string, evidence: string[],
  access: 'link_only' | 'free_full_text' | 'paid' | 'preview' = 'free_full_text') {
  return Object.freeze({
    id: 'ad9d3712-cc94-4c4b-8536-' + String(n).padStart(12, '0'),
    title, author, edition, url, topics: Object.freeze(topics), level, evidence: Object.freeze(evidence), access,
    markers: Object.freeze([...author.split(', '), ...(edition ? [edition] : [])]),
  })
}
// The first edition keeps its original identity for existing readers. Neither
// its chapter links nor its historical credits establish access to the new book.
const d2lTopics = ['deep learning', 'pytorch', 'neural networks', 'applied ai']
const firstAuthors = 'Aston Zhang, Zachary C. Lipton, Mu Li, Alexander J. Smola'
const firstD2l = entry(6, 'Dive into Deep Learning', firstAuthors, '1.0.3', 'https://en-v2.d2l.ai/',
  d2lTopics, 'intermediate', ['Authors', firstAuthors, 'Vol.2 Chapter Authors'], 'link_only')
const d2l = entry(12, 'Dive into Deep Learning', 'Alexander J. Smola', '2nd edition · 2026.12.02',
  'https://d2l.ai/', d2lTopics, 'intermediate', ['Second edition preview available to read'], 'preview')

export const books = Object.freeze([
  entry(1, 'Atomic Habits', 'James Clear', null, 'https://jamesclear.com/atomic-habits',
    ['reading habit', 'habits', 'habit formation'], 'beginner', [], 'link_only'),
  entry(2, 'An Introduction to Statistical Learning', 'Gareth James, Daniela Witten, Trevor Hastie, Rob Tibshirani',
    '2nd Edition', 'https://www.statlearning.com/',
    ['statistics', 'data splitting', 'model evaluation', 'statistical learning', 'regression'],
    'intermediate', ['https://hastie.su.domains/ISLR2/ISLRv2_corrected_June_2023.pdf.download.html'], 'link_only'),
  entry(3, 'R for Data Science', 'Hadley Wickham, Mine Çetinkaya-Rundel, Garrett Grolemund', '2nd edition',
    'https://r4ds.hadley.nz/', ['visualization in R', 'R for data science', 'data visualization'], 'beginner', ['reading the book for free', 'quarto-formats.html']),
  entry(4, 'Python for Data Analysis', 'Wes McKinney', '3rd edition', 'https://wesmckinney.com/book/',
    ['pandas', 'python', 'data analysis', 'data wrangling', 'numpy'], 'intermediate', ['About the Open Edition', 'data-analysis-examples.html']),
  entry(5, 'Deep Learning', 'Ian Goodfellow, Yoshua Bengio, Aaron Courville', null, 'https://www.deeplearningbook.org/',
    ['deep learning theory', 'deep learning', 'neural networks'], 'advanced', ['available online for free', 'contents/generative_models.html']),
  d2l, firstD2l,
  entry(7, 'Automate the Boring Stuff with Python', 'Al Sweigart', '3rd Edition', 'https://automatetheboringstuff.com/',
    ['python automation', 'python', 'automation'], 'beginner', ['Free to read', '/3e/chapter24.html']),
  entry(8, 'Eloquent JavaScript', 'Marijn Haverbeke', '4th edition', 'https://eloquentjavascript.net/',
    ['javascript', 'web programming'], 'beginner', ['01_values.html', 'read it online here']),
  entry(9, 'Interpretable Machine Learning', 'Christoph Molnar', '3rd edition',
    'https://christophm.github.io/interpretable-ml-book/', ['model interpretability', 'explainable ai', 'shap', 'shapley values'],
    'advanced', ['web version of the book', 'shapley.html', './references.html']),
  entry(10, 'Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow', 'Aurélien Géron', '3rd Edition',
    'https://www.oreilly.com/library/view/hands-on-machine-learning/9781098125967/',
    ['scikit-learn', 'tensorflow', 'deep learning', 'machine learning', 'applied ai'], 'intermediate', ['Buy on Amazon'], 'paid'),
  entry(11, 'How to Live on 24 Hours a Day', 'Arnold Bennett', null,
    'https://www.gutenberg.org/ebooks/2274', ['time management', 'time budgeting'], 'beginner', [], 'link_only'),
])

type Book = typeof books[number]
const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Some publishers put their purchase options in Book JSON-LD only.
// Never use script contents to infer free reading or processing rights.
function hasPurchaseAction(page: string, book: Book) {
  const metadata = /<script\b[^>]*\stype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const [, json] of page.matchAll(metadata)) {
    if (!json) continue
    try {
      const data = JSON.parse(json)
      if (data?.['@type'] === 'Book' && typeof data.name === 'string' &&
        normalize(data.name).startsWith(normalize(book.title)) && Array.isArray(data.potentialAction) &&
        data.potentialAction.some((a: { '@type'?: string }) => a?.['@type'] === 'BuyAction')) return true
    } catch {
      // Malformed provider metadata supplies no evidence.
    }
  }
  return false
}

function archiveRoster(html: string) {
  // Only the book's Authors section can establish credit. Do not borrow names
  // from history, chapter credits or another heading to complete the roster.
  const visible = (part: string) => normalize(part.replace(/<[^>]*>/g, ' '))
  if (!html.includes('<')) {
    const header = normalize([firstD2l.title, firstD2l.author, firstD2l.edition].join(' '))
    const text = normalize(html)
    if (!text.startsWith(header + ' authors ')) return ''
    return text.slice(header.length).match(/^ authors (.+?) vol 2 chapter authors$/)?.[1] ?? ''
  }
  const title = html.match(/<(title|h1)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2]
  if (!title || !/\bdive into deep learning (?:version )?1 0 3\b/.test(visible(title))) return ''
  let section: { level: number, start: number } | undefined
  for (const heading of html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const level = Number(heading[1])
    const label = visible(heading[2]!)
    if (!section) {
      if (label === 'authors') section = { level, start: heading.index + heading[0].length }
      continue
    }
    // Individual authors are linked subheadings. Only a sibling or higher
    // section ends the roster, which must be followed by the chapter credits.
    if (level > section.level) continue
    return label === 'vol 2 chapter authors' ? visible(html.slice(section.start, heading.index)) : ''
  }
  return ''
}

function hasArchiveAuthors(html: string) {
  const roster = archiveRoster(html)
  return /\baston zhang\b/.test(roster) && /\b(?:zack|zachary) (?:c )?lipton\b/.test(roster) &&
    /\bmu li\b/.test(roster) && /\balex(?:ander)? (?:j )?smola\b/.test(roster)
}

function matchesIdentity(book: Book, text: string) {
  if (book === d2l) {
    // Bind the current author to the heading, before the introduction and
    // historical credits. The compact form covers a direct edition byline.
    const title = normalize(book.title)
    const byline = title + ' ' + normalize(book.author)
    const dated = byline + ' 2026 12 03 ' + title + ' version 2026 12 02'
    const compact = byline + ' ' + normalize(book.edition!)
    const page = ' ' + text + ' '
    return [dated, compact].some(header => page.includes(' ' + header + ' '))
  }
  return [book.title, ...book.markers].every(marker => text.includes(normalize(marker)))
}

export async function verify(book: Book, read = fetch, signal?: AbortSignal): Promise<Candidate | null> {
  if (!books.includes(book)) return null
  const response = await read(book.url, { redirect: 'error', credentials: 'omit', signal: signal ?? null })
  if (!response.ok) throw new Error('Catalogue source unavailable')
  if (response.redirected || (response.url && response.url !== book.url)) return null
  const page = (await response.text()).replace(/<!--[\s\S]*?-->/g, ' ')
  const html = page.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  const text = normalize(html.replace(/<[^>]*>/g, ' '))
  if (book !== firstD2l && !matchesIdentity(book, text)) return null

  // A filename in a snippet or cached script is not a chapter link.
  const links = new Set<string>()
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)) {
    if (href && URL.canParse(href, book.url)) links.add(new URL(href, book.url).href)
  }
  const evidence = book === firstD2l ? hasArchiveAuthors(html) : book.evidence.every(marker => marker.endsWith('.html')
    ? links.has(new URL(marker, book.url).href)
    : text.includes(normalize(marker)))
  if (book.access === 'link_only' && !evidence) return null
  let access: Candidate['access'] = evidence ? book.access : 'unknown'
  if (book.access === 'paid' && !evidence && hasPurchaseAction(page, book)) access = 'paid'
  if (book.access === 'preview') {
    // A byline is metadata only. An explicit denial overrides any preview offer.
    const denied = /\b(unavailable|inaccessible|expired|withdrawn|removed|blocked|locked|no longer|not available)\b/
    const missing = /\bno (?:accessible |readable |public |open |free )?(?:sections?|preview|chapters?|text|access)\b/
    if (!book.evidence.length || denied.test(text) || missing.test(text)) access = 'unknown'
  }
  if (book.access === 'free_full_text') {
    // Course trailers can appear on the same page as an open book.
    const bookText = text.replace(/\bpreview (the first \d+ )?(course videos?|video lessons?)\b/g, '')
    if (/\b(preview|sample chapters? only)\b/.test(bookText)) access = 'preview'
    // Normalization splits "isn't" into "isn t" and leaves entity names or codes between them.
    const offerText = text.replace(/\bisn (?:(?:apos|rsquo|0*39|0*8217|x0*27|x0*2019) )?t\b/g, 'is not')
    const denied = /\b(?:not|no longer) (?:currently )?free to read\b/.test(offerText)
    if (denied || /\b(borrow|lending|loan|expired|unavailable|availability unknown|no longer available|not available|free trial)\b/.test(text)) {
      access = 'unknown'
    }
  }
  return {
    resource_id: book.id, title: book.title, author: book.author, edition: book.edition,
    classification: 'nonfiction', provider: new URL(book.url).hostname, provider_id: book.url,
    source_url: book.url, verified_at: new Date().toISOString(), access,
  }
}

type Request = {
  owner: string
  library: readonly LibraryItem[]
  stages: readonly Pick<Stage, 'id' | 'outcome'>[]
  freeOnly?: boolean
  alternativesRequested?: boolean
  progress?: (status: 'pending' | 'ready' | 'retryable') => void
  timeoutMs?: number
}

function libraryRank(item?: LibraryItem, access?: Candidate['access']) {
  if (item?.ownership_state === 'owned') return 3
  if (item?.learning_status !== 'saved') return 0
  return access === 'free_full_text' ? 2 : 1
}

function match(book: Book, request: Request) {
  return request.library.filter(item => {
    if (item.owner_id !== request.owner || ['stopped', 'replaced', 'completed'].includes(item.learning_status)) return false
    // The index uses lowercase UUIDs. Keep the original library record intact.
    if (item.catalog_resource_id) return item.catalog_resource_id.toLowerCase() === book.id
    // No ISBN-to-edition mapping is available in this index.
    return !item.isbn && (!item.edition || item.edition === book.edition) &&
      normalize(item.manual_title ?? '') === normalize(book.title) &&
      normalize(item.manual_author ?? '') === normalize(book.author)
  }).sort((a, b) => libraryRank(b) - libraryRank(a))[0]
}

// Map phrases to existing concepts so spelling variants count once in fit estimates.
const aliases: Record<string, string[]> = {
  'reading habit': ['reading routine', 'read consistently', 'daily reading'],
  'time management': ['manage my time', 'manage time'],
  'data splitting': ['train test split', 'train validation split'],
  'model evaluation': ['cross validation', 'evaluate models'],
  'visualization in R': ['visualisation in R', 'ggplot2'],
  'data visualization': ['data visualisation'],
  'automation': ['automate files', 'automate tasks'],
  'scikit-learn': ['sklearn'],
  'model interpretability': ['interpretable machine learning', 'machine learning interpretability'],
  'explainable ai': ['explainable machine learning'],
}
const concepts = [...new Set(books.flatMap(b => b.topics))].map(topic => ({
  topic, phrases: [topic, ...(aliases[topic] ?? [])].map(term => ' ' + normalize(term) + ' '),
}))

function topics(outcome: string) {
  const phrase = ' ' + normalize(outcome) + ' '
  const matched = concepts.filter(c => c.phrases.some(term => phrase.includes(term))).map(c => c.topic)
  // In an interpretability goal, "machine learning" alone does not establish fit.
  // Keep explicit frameworks and evaluate other stages independently.
  const interpretability = matched.some(t =>
    ['model interpretability', 'explainable ai', 'shap', 'shapley values'].includes(t))
  return interpretability ? matched.filter(t => t !== 'machine learning') : matched
}

function rank(stage: Request['stages'][number], ordinal: number, request: Request,
  verified: Map<Book, Candidate>): Stage {
  const desired = topics(stage.outcome)
  // A generic language match is useful for comparison, but is not a substitute
  // for a specific task, even if the reader owns it or a better source is down.
  const pythonTask = desired.some(t => ['automation', 'pandas', 'numpy', 'data analysis', 'data wrangling'].includes(t))
  const suitable = (fits: string[]) => fits.some(t => !pythonTask || t !== 'python')
  // Keep a failed lookup for an owned/saved fit from prompting a purchase
  // on this stage. Other stages can still use their verified sources.
  const missingFit = books.some(book =>
    !verified.has(book) && suitable(desired.filter(t => book.topics.includes(t))) && libraryRank(match(book, request)))
  const matches = Array.from(verified, ([book, resource]) => {
    const item = match(book, request)
    const fits = desired.filter(t => book.topics.includes(t))
    // Ownership belongs to the library item. Never rewrite publisher access.
    const owned = item?.ownership_state === 'owned'
    const accessible = owned || resource.access === 'free_full_text'
    const priority = suitable(fits) ? libraryRank(item, resource.access) : -1
    return { book, resource, item, fits, owned, accessible, priority }
  }).filter(c => c.fits.length && (!request.freeOnly || c.accessible))

  // Check all fitting library items before selecting even the primary choice.
  const suppressPurchases = !request.alternativesRequested &&
    (missingFit || matches.some(c => c.priority >= 2))
  const ranked = matches
    .filter(c => !suppressPurchases || c.owned || c.resource.access !== 'paid')
    .sort((a, b) => b.priority - a.priority || b.fits.length - a.fits.length ||
      Number(a.resource.access === 'paid') - Number(b.resource.access === 'paid'))
  const first = ranked.find(c => suitable(c.fits))
  const base = { ...stage, ordinal, estimated_effort: 'Estimate: one chapter to start', level: first?.book.level ?? 'unknown' }
  if (!first) return { ...base, status: 'no_match', choices: [] }
  const choice = ({ resource, item, book, fits }: typeof first, kind: 'primary' | 'alternative') => {
    const compare = kind === 'primary' ? desired : first.book.topics
    const gaps = compare.filter(t => !book.topics.includes(t))
    return {
      resource, kind, library_item_id: item?.id ?? null, gaps,
      rationale: (item?.ownership_state === 'owned' ? 'Owned' : item?.learning_status === 'saved' ? 'Saved' : 'Source') + ' covers ' + fits.join(', '),
      estimates: {
        fit: 'Estimate: ' + fits.length + '/' + desired.length + ' goal topics',
        difficulty: 'Estimate: ' + book.level, overlap: 'Estimate: ' + (compare.length - gaps.length) + '/' + compare.length + ' indexed topics'
      }
    }
  }
  const alternatives = ranked.slice(1)
  return { ...base, status: 'ready', choices: [choice(first, 'primary'), ...alternatives.map(c => choice(c, 'alternative'))] }
}

// The authenticated caller provides the ordered goal stages and owner.
// Provider traffic contains only fixed public URLs. This adapter performs no writes.
export async function discover(request: Request, read = fetch) {
  request.progress?.('pending')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.min(59000, request.timeoutMs ?? 59000))
  const desired = request.stages.flatMap(s => topics(s.outcome))
  // Fetch the archived edition only to match an active copy in this library.
  const candidates = books.filter(b => b.topics.some(t => desired.includes(t)) &&
    (b !== firstD2l || match(b, request)))
  try {
    const timeout = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new Error('Timeout')), { once: true })
    })
    const results = await Promise.race([timeout, Promise.allSettled(candidates.map(b => verify(b, read, controller.signal)))])
    const verified = new Map<Book, Candidate>()
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && r.value) verified.set(candidates[i]!, r.value)
    })
    const stages = request.stages.map((stage, i) => rank(stage, i + 1, request, verified))
    const status = verified.size < candidates.length ? 'retryable' as const : 'ready' as const
    request.progress?.(status)
    return { status, stages }
  } catch {
    request.progress?.('retryable')
    return { status: 'retryable' as const, stages: [] as Stage[] }
  } finally {
    clearTimeout(timer)
  }
}
