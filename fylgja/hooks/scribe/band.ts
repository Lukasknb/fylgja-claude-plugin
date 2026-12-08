/**
 * What Scribe has to show above the prompt, and the rules that keep it
 * quiet. Silence is the usual state: each rule here is a limit the code
 * holds, whatever the model proposed.
 *
 * One thing shows at a time. A question comes before a tell and a tell
 * before a receipt; a question never shows while Claude is working, and
 * nothing new comes up while the developer is typing.
 *
 * A question is one of six: why a decision was taken, whether a new
 * decision replaces a recorded one, whether a recorded decision still
 * holds now that its code has changed, whether a choice an agent's report
 * says it made is to be kept, what to do with a plan, and whether what a
 * pasted report showed is expected behaviour to keep. The first three are
 * held to the same limits; each of the others has its own, and never stands
 * in the way of another.
 */

import type { Basis } from '../skuld/statement'
import type { Request } from '../reader/reply'
import type { Anchor, Draft, Fact, PlanProposal, Written } from './types'

/**
 * How a record came to be told: anchored to a file the session opened (and
 * which one), picked by the model for the turn's work, a decision whose code
 * changed since it was last confirmed, or on files an agent was given. A
 * record that only matched the words of a prompt is never told for that
 * alone; `prompt` names that way in what is reported.
 */
export type Route = { by: 'anchor'; path: string } | { by: 'judge' } | { by: 'doubted' } | { by: 'brief' }

/** A recorded decision or gotcha about the code in hand, offered to the developer. */
export type Tell = {
  kind: 'tell'
  /** The record; for the records on an agent's brief, the first of them. */
  fact: Fact
  route: Route
  /** Set when it holds the records on files an agent's brief names, to be told to that agent. */
  brief?: Brief
  /** Whether its reason, alternatives and anchors are shown; for a brief's records, each of them. */
  isOpen: boolean
  isTouched: boolean
}

/**
 * The records on files the briefs of agents of the session name, offered
 * as the agents start: told to them, by the developer's key, while they work.
 */
export type Brief = {
  facts: Fact[]
  /**
   * Each brief, as the call of the Agent tool gave it (what finds its agent),
   * with the files it named, as paths from their repository's root: each
   * agent is told the records on its own files.
   */
  briefs: { prompt: string; paths: string[] }[]
}

/** Why a decision was taken, asked of the developer about a record just written without a reason. */
export type ReasonQuestion = {
  kind: 'question'
  form: 'reason'
  /** The written record the answer is saved to. */
  id: string
  content: string
  /** Two or three reasons the model thought likely, to pick from. */
  options: string[]
  isTouched: boolean
}

/** Whether a new decision replaces a recorded one; the new one is written once this is answered. */
export type ReversalQuestion = {
  kind: 'question'
  form: 'reversal'
  draft: Draft
  prior: Fact
  options: string[]
  isTouched: boolean
}

/**
 * Whether a recorded decision still holds, asked about one whose code a
 * commit changed after it was last confirmed. Nothing waits for the answer:
 * unanswered, the record stays marked as it is.
 */
export type HoldsQuestion = {
  kind: 'question'
  form: 'holds'
  fact: Fact
  /** The repository the record is filed under: where it is confirmed again. */
  repo: string
  /**
   * What came of the answer, once it is given and the card has one line to
   * say about it: the record was given up for this session, the
   * confirmation did not go through, or Fylgja no longer returns the record.
   */
  said?: 'given-up' | 'unconfirmed' | 'gone' | 'unchecked'
  isTouched: boolean
}

/**
 * Whether a choice an agent of the session made, as its report says, is to
 * be kept. Nothing is written unless the developer keeps it. It has its own
 * share, one a turn, and takes nothing from the other questions' limits.
 */
export type ReportQuestion = {
  kind: 'question'
  form: 'report'
  /** What would be written, as the look proposed it. */
  draft: Draft
  isTouched: boolean
}

/**
 * Whether to withdraw a plan the developer settled against, with its planned
 * decisions, or to mark a plan's work done. Nothing is done unless the
 * developer says yes. Unanswered, it lapses, shown or still waiting: at the
 * developer's next prompt, a compaction or the session's end. It has its
 * own share, one a session for each plan, and takes nothing from the other
 * questions' limits.
 */
export type PlanQuestion = {
  kind: 'question'
  form: 'plan'
  proposal: PlanProposal
  /** What the plan is called, or how many records it is, as the card says it. */
  title: string
  /** The planned decisions it would withdraw, as Fylgja holds them now; the first few are shown. */
  planned: string[]
  /** How many decisions of the plan are built, and are kept whatever is answered. */
  built: number
  isTouched: boolean
}

/**
 * Whether what a pasted image reported, now that its fix has landed, is
 * expected behaviour to keep: one sentence, kept as a decision the team can
 * read, or said to be no requirement. Unanswered, the reading stays as it is.
 * It has its own share (`offerRequirement`) and takes nothing from the
 * other questions' limits.
 */
export type RequirementQuestion = {
  kind: 'question'
  form: 'requirement'
  /** The reading it is about, by its key. */
  reading: string
  /** What the report asked for: a defect is asked about as a fix, a feature request as what was added. */
  intent: Request
  /** The sentence that would be kept, and where its words come from. */
  content: string
  basis: Basis
  /** What the reading says the image showed: one line of the card. */
  observed: string
  /** The words in the image, while the plugin still holds them: never logged. */
  quote?: string
  /** The repository the fix landed in, and its product files: where the record is filed and what it points at. */
  repo: string
  anchors: Anchor[]
  /** Whether it was typed past once already and is shown this once more. */
  isAgain?: true
  isTouched: boolean
}

export type Question = ReasonQuestion | ReversalQuestion | HoldsQuestion | ReportQuestion | PlanQuestion | RequirementQuestion
export type Item = Tell | Question

/** One line saying what Scribe just wrote. It waits for nobody and nothing waits for it. */
export type Receipt = {
  records: Written[]
  /** Whether the records are listed, each with its own keys. */
  isOpen: boolean
  /** Counts the receipts shown, so a timer set for an earlier one clears nothing. */
  serial: number
}

/** The one-line field the band holds: a record's sentence being put right, a reason being typed, or a requirement's sentence being worded. */
export type Editing = { what: 'fix'; id: string; value: string } | { what: 'reason' } | { what: 'wording'; value: string }

/** What is kept across sessions on this machine. Ids and counters only. */
export type Kept = {
  /** Records the developer said they knew; never offered again. */
  known: string[]
  /** How many offers in a row were typed past. */
  typedPast: number
  /** How many coming offers are let go unseen for it. */
  skip: number
  /** Whether Scribe has ever shown anything on this machine. */
  hasShown: boolean
}

/** A key that undoes or settles something for good, pressed once: it acts when pressed again in time. */
export type Armed = { key: string; until: number }

export type Band = {
  current: Item | null
  queue: Item[]
  receipt: Receipt | null
  /** What was written and is not on show yet: it waits for the developer to stop typing. */
  held: Written[]
  /** Items pushed out of the line; a reversal among them still has its record to write. */
  overflow: Item[]
  armed: Armed | null
  editing: Editing | null
  isAboutOpen: boolean
  /** Whether the item on show is the first ever on this machine, and says what Scribe is. */
  offersAbout: boolean
  /** Records offered in this session; none is offered twice. */
  told: Set<string>
  /**
   * Records the developer said were not relevant in this session: none is
   * told again, nor asked about whether it still holds. Kept apart from
   * `told`, which holds every record merely offered.
   */
  rejected: Set<string>
  /** Decisions asked about in this session, by their sentence; none is asked about twice. */
  asked: Set<string>
  questions: number
  unanswered: number
  hasAskedThisTurn: boolean
  /** Questions about a choice an agent made, put in line in the turn in hand. */
  choicesThisTurn: number
  /** Questions whether a report is expected behaviour: put in line in the turn in hand, in the session, and typed past in a row. */
  requirementsThisTurn: number
  requirements: number
  requirementsTypedPast: number
  tellsThisTurn: number
  receipts: number
  isWorking: boolean
  /** Whether the prompt box holds text: the developer is typing. */
  isTyping: boolean
  kept: Kept
}

/** No more wait their turn than this; an older one is let go, never shown late. */
export const MAX_QUEUE = 5

/** No more questions than this in one session. */
export const MAX_QUESTIONS = 4

/** After this many questions went unanswered in a session, none follows. */
export const MAX_UNANSWERED = 2

export const MAX_TELLS_PER_TURN = 1

/** No more questions about a choice an agent made than this in one turn. */
export const MAX_CHOICES_PER_TURN = 1

/** No more questions whether a report is expected behaviour than this in one turn, and in one session. */
export const MAX_REQUIREMENTS_PER_TURN = 1
export const MAX_REQUIREMENTS = 2

/** After this many of them in a row were typed past, none follows in the session. */
export const MAX_REQUIREMENTS_TYPED_PAST = 2

/** No more ids of known records are kept than this; the oldest go first. */
export const MAX_KNOWN = 500

/** The longest run of offers let go after being ignored. */
const MAX_SKIP = 16

/** A receipt lists no more records than this. */
const MAX_RECEIPT = 7

export function freshKept(): Kept {
  return { known: [], typedPast: 0, skip: 0, hasShown: false }
}

export function create(): Band {
  return {
    current: null,
    queue: [],
    receipt: null,
    held: [],
    overflow: [],
    armed: null,
    editing: null,
    isAboutOpen: false,
    offersAbout: false,
    told: new Set(),
    rejected: new Set(),
    asked: new Set(),
    questions: 0,
    unanswered: 0,
    hasAskedThisTurn: false,
    choicesThisTurn: 0,
    requirementsThisTurn: 0,
    requirements: 0,
    requirementsTypedPast: 0,
    tellsThisTurn: 0,
    receipts: 0,
    isWorking: false,
    isTyping: false,
    kept: freshKept(),
  }
}

/**
 * How many coming offers are let go after `typedPast` in a row were ignored:
 * the first two cost nothing, then 1, 2, 4, 8 and at most 16.
 */
function skipsAfter(typedPast: number): number {
  return typedPast <= 2 ? 0 : Math.min(MAX_SKIP, 2 ** (typedPast - 3))
}

function enqueue(band: Band, item: Item): void {
  const line = [...band.queue, item]

  band.overflow.push(...line.slice(0, -MAX_QUEUE))
  band.queue = line.slice(-MAX_QUEUE)
}

/**
 * Puts a record in line to be told, unless a rule says no: it was offered
 * in this session, the developer knows it, or this turn has had its tell.
 */
export function offerTell(band: Band, fact: Fact, route: Route): boolean {
  if (
    band.told.has(fact.id) ||
    band.rejected.has(fact.id) ||
    band.kept.known.includes(fact.id) ||
    band.tellsThisTurn >= MAX_TELLS_PER_TURN ||
    [band.current, ...band.queue].some(item => item !== null && subjectOf(item) === fact.id)
  ) {
    return false
  }

  band.told.add(fact.id)
  band.tellsThisTurn += 1
  enqueue(band, { kind: 'tell', fact, route, isOpen: false, isTouched: false })

  return true
}

/**
 * Puts the records on files an agent's brief names in line, as one tell,
 * unless a rule says no: each record was offered in this session or the
 * developer knows it, or this turn has had its tell.
 */
export function offerBrief(band: Band, facts: readonly Fact[], briefs: Brief['briefs']): boolean {
  const fresh = facts.filter(
    (fact, at) =>
      !band.told.has(fact.id) &&
      !band.rejected.has(fact.id) &&
      !band.kept.known.includes(fact.id) &&
      facts.findIndex(one => one.id === fact.id) === at,
  )
  const first = fresh[0]

  if (first === undefined || band.tellsThisTurn >= MAX_TELLS_PER_TURN) {
    return false
  }

  for (const fact of fresh) {
    band.told.add(fact.id)
  }

  band.tellsThisTurn += 1
  enqueue(band, {
    kind: 'tell',
    fact: first,
    route: { by: 'brief' },
    brief: { facts: fresh, briefs: [...briefs] },
    isOpen: false,
    isTouched: false,
  })

  return true
}

/**
 * Puts a question in line, unless a rule says no: one was asked at this
 * turn's end, this decision was asked about before, the session has had its
 * share, or two went unanswered.
 *
 * @param about the decision's sentence
 */
export function offerQuestion(band: Band, question: Question, about: string): boolean {
  const key = about.toLowerCase()

  if (band.hasAskedThisTurn || band.asked.has(key) || band.questions >= MAX_QUESTIONS || band.unanswered >= MAX_UNANSWERED) {
    return false
  }

  band.asked.add(key)
  band.questions += 1
  band.hasAskedThisTurn = true
  enqueue(band, question)

  // A record the question is about is not told beside it as well: the question shows it.
  const subject = subjectOf(question)

  if (subject !== undefined) {
    band.queue = band.queue.filter(item => item.kind !== 'tell' || item.brief !== undefined || item.fact.id !== subject)

    if (band.current?.kind === 'tell' && band.current.brief === undefined && !band.current.isTouched && band.current.fact.id === subject) {
      clear(band)
    }
  }

  return true
}

/** The id of the recorded record a question is about, or a tell tells; undefined for a question about a new one. */
function subjectOf(item: Item): string | undefined {
  if (item.kind === 'tell') {
    return item.brief === undefined ? item.fact.id : undefined
  }

  return item.form === 'reversal' ? item.prior.id : item.form === 'holds' ? item.fact.id : undefined
}

/**
 * Puts the question whether a choice an agent made is to be kept in line,
 * unless the turn has had its one. It is counted apart: it takes nothing
 * from the session's share of questions, and the turn may still ask one.
 */
export function offerChoice(band: Band, question: ReportQuestion): boolean {
  if (band.choicesThisTurn >= MAX_CHOICES_PER_TURN) {
    return false
  }

  band.choicesThisTurn += 1
  enqueue(band, question)

  return true
}

/**
 * Puts the question whether a report is expected behaviour in line, unless a
 * rule says no: its reading has no turns left (`turnsLeft`, the question's
 * one lifetime), the turn has had its one, the session its two, or two in a
 * row were typed past. These caps are a rate only. One typed past once comes
 * up once more (`isAgain`), and is not counted against the session twice.
 * Counted apart, like the question about an agent's choice.
 */
export function offerRequirement(band: Band, turnsLeft: number, question: RequirementQuestion): boolean {
  if (
    turnsLeft <= 0 ||
    band.requirementsThisTurn >= MAX_REQUIREMENTS_PER_TURN ||
    band.requirementsTypedPast >= MAX_REQUIREMENTS_TYPED_PAST ||
    (question.isAgain !== true && band.requirements >= MAX_REQUIREMENTS) ||
    [band.current, ...band.queue].some(item => item?.kind === 'question' && item.form === 'requirement' && item.reading === question.reading)
  ) {
    return false
  }

  band.requirementsThisTurn += 1
  band.requirements += question.isAgain === true ? 0 : 1
  enqueue(band, question)

  return true
}

/**
 * A question about a report was let go unseen (the line was full): it was
 * never put, so its place in the session's share is given back. One shown
 * once more was never counted.
 */
export function droppedRequirement(band: Band, question: RequirementQuestion): void {
  if (question.isAgain !== true) {
    band.requirements = Math.max(0, band.requirements - 1)
  }
}

/** What a plan question is asked under: the package, or the records, it is about, and what it would do. */
export function planKey(proposal: PlanProposal): string {
  return `plan:${proposal.action}:${'workPackageId' in proposal ? proposal.workPackageId : [...proposal.atomIds].sort().join(',')}`
}

/**
 * Puts the question what to do to a plan in line, unless the session asked
 * it already. It is counted apart, like the question about an agent's choice.
 */
export function offerPlan(band: Band, question: PlanQuestion): boolean {
  const key = planKey(question.proposal)

  if (band.asked.has(key)) {
    return false
  }

  band.asked.add(key)
  enqueue(band, question)

  return true
}

/** Lets go every plan question, on show or waiting: nobody answered it before the conversation moved past it. */
export function lapsePlans(band: Band): void {
  band.queue = band.queue.filter(item => !(item.kind === 'question' && item.form === 'plan'))

  if (band.current?.kind === 'question' && band.current.form === 'plan') {
    clear(band)
  }
}

/**
 * Takes down the question about why the record `id` was decided: its reason
 * has turned up, or the record is gone. One that was never shown gives its
 * place among the session's questions back.
 */
export function withdrawQuestion(band: Band, id: string): void {
  const isAbout = (item: Item): boolean => item.kind === 'question' && item.form === 'reason' && item.id === id
  const waiting = band.queue.filter(isAbout).length

  band.queue = band.queue.filter(item => !isAbout(item))
  band.questions = Math.max(0, band.questions - waiting)

  if (band.current !== null && isAbout(band.current)) {
    band.current = null
    band.editing = band.editing?.what === 'reason' ? null : band.editing
  }
}

/**
 * Notes what was just written, to be shown as a receipt once nothing stands
 * in the way (`settle`). The newest are kept when there are more than a
 * line can list.
 */
export function receive(band: Band, records: readonly Written[]): void {
  const again = new Set(records.map(record => record.id))

  // A later word on a record takes the place of the earlier one.
  band.held = [...band.held.filter(record => !again.has(record.id)), ...records].slice(-MAX_RECEIPT)
}

/** A key that needs a second press acts within this long of the first. */
export const ARM_MS = 5000

/**
 * What a key is armed under. A receipt's Remove is armed for the record it
 * removes, not for its place in the list, which another record coming in
 * could shift between the two presses.
 */
export function armOf(band: Band, key: string): string {
  const record = key.startsWith('remove:') ? band.receipt?.records[Number(key.slice(7))] : undefined

  return record === undefined ? key : `remove:${record.id}`
}

/** What holds a key that waits for its second press: the band, or the window of what was kept. */
export type Arming = { armed: Armed | null }

/**
 * Whether the key armed as `arm`, one that writes to Fylgja or settles
 * something for good, may act now: only on its second press in a row, within
 * `ARM_MS` of the first. The first press changes nothing but how the key
 * is drawn. A digit typed alone into an empty prompt box presses a key of the
 * band, and a question comes up just when a developer may be answering
 * Claude with "1": so no single press may ever write, replace, remove or
 * silence.
 */
export function confirmedIn(holder: Arming, arm: string, now: number): boolean {
  const isSecond = holder.armed?.key === arm && now <= holder.armed.until

  holder.armed = isSecond ? null : { key: arm, until: now + ARM_MS }

  return isSecond
}

/** Whether `key` of the band may act now; see `confirmedIn`. */
export function confirmed(band: Band, key: string, now: number): boolean {
  return confirmedIn(band, armOf(band, key), now)
}

export type Tally = Pick<Band, 'told' | 'rejected' | 'asked' | 'questions' | 'unanswered'>

export function tallyOf(band: Band): Tally {
  return { told: band.told, rejected: band.rejected, asked: band.asked, questions: band.questions, unanswered: band.unanswered }
}

/** The developer said the record told is not relevant: it is neither told again in this session nor asked about. */
export function reject(band: Band, id: string): void {
  band.rejected.add(id)
  band.told.add(id)
}

/** What `settle` did, for the caller to carry out what follows from it. */
export type Settled = {
  /** Whether what the band shows may have changed. */
  isChanged: boolean
  /** Whether what is kept on this machine changed. */
  isKeptChanged: boolean
  /** Items let go unseen. A reversal among them still has its record to write. */
  dropped: Item[]
  /** The serial of a receipt that came up just now, for its time to start. */
  receipt: number | undefined
}

/**
 * Brings the next waiting item up, when nothing is up and the developer is
 * not typing. A question waits while Claude works. Each item coming up is
 * one offer: while offers are being let go for having been ignored, it is
 * dropped unseen and counted off.
 */
export function settle(band: Band, isStale: (question: RequirementQuestion) => boolean = () => false): Settled {
  const isStaleItem = (item: Item): boolean => item.kind === 'question' && item.form === 'requirement' && isStale(item)
  const settled: Settled = {
    isChanged: false,
    isKeptChanged: false,
    // A question about a report whose reading is no longer fresh never comes up: it is let go as one the line had no room for.
    dropped: [...band.overflow, ...band.queue.filter(isStaleItem)],
    receipt: undefined,
  }

  band.overflow = []
  band.queue = band.queue.filter(item => !isStaleItem(item))

  // What was written comes up as a receipt once the developer is not typing.
  if (band.held.length > 0 && !band.isTyping) {
    band.receipts += 1
    band.receipt = {
      records: [
        ...(band.receipt?.records ?? []).filter(shown => !band.held.some(held => held.id === shown.id)),
        ...band.held,
      ].slice(-MAX_RECEIPT),
      isOpen: false,
      serial: band.receipts,
    }
    band.held = []
    settled.receipt = band.receipts
    settled.isChanged = true
  }
  const shown = band.current

  // A question comes before a tell: a tell nobody has touched yet steps
  // back for it, and comes up again after.
  if (shown?.kind === 'tell' && !shown.isTouched && !band.isTyping && !band.isWorking && band.editing === null) {
    const question = band.queue.find(item => item.kind === 'question')

    if (question !== undefined) {
      band.queue = [question, shown, ...band.queue.filter(item => item !== question)].slice(0, MAX_QUEUE)
      band.current = null
    }
  }

  while (band.current === null && !band.isTyping) {
    // A question comes before a tell; while Claude works, only a tell may come up.
    // A question about an agent's choice, or about a report, comes after any other.
    const other = band.queue.findIndex(item => item.kind === 'question' && item.form !== 'report' && item.form !== 'requirement')
    const asks = band.isWorking ? -1 : other !== -1 ? other : band.queue.findIndex(item => item.kind === 'question')
    const at = asks === -1 ? band.queue.findIndex(item => item.kind === 'tell') : asks

    if (at === -1) {
      break
    }

    const item = band.queue[at] as Item

    band.queue = band.queue.filter((_, index) => index !== at)

    // Offers held back for having been ignored never take a question about a report: it is counted apart.
    if (band.kept.skip > 0 && !(item.kind === 'question' && item.form === 'requirement')) {
      band.kept.skip -= 1
      settled.isKeptChanged = true
      settled.dropped.push(item)
      continue
    }

    band.current = item
    settled.isChanged = true
  }

  // The first thing ever shown on a machine says what Scribe is.
  if (!band.kept.hasShown && (band.current !== null || band.receipt !== null)) {
    band.kept.hasShown = true
    band.offersAbout = true
    settled.isKeptChanged = true
  }

  return settled
}

/** A key was pressed on what is shown: the developer is paying attention, so no offer is held back. */
export function touch(band: Band): boolean {
  const isKeptChanged = band.kept.typedPast !== 0 || band.kept.skip !== 0

  band.kept.typedPast = 0
  band.kept.skip = 0

  if (band.current !== null) {
    band.current.isTouched = true
  }

  return isKeptChanged
}

/** Takes down the item on show and whatever was open over it. */
export function clear(band: Band): void {
  band.current = null
  band.editing = null
  band.isAboutOpen = false
  band.offersAbout = false
}

/**
 * The developer sent a prompt. Whatever is on show is taken down, unless
 * they are typing into its field; an offer they never touched counts as
 * ignored. The receipt goes, shown or not yet, and the turn that begins
 * has its own tell.
 *
 * @returns the item taken down, when there was one
 */
export function submitted(band: Band): Item | undefined {
  const item = band.editing === null ? band.current : null

  if (item !== null) {
    // A question about a report has its own share: typing past it holds back none of the other offers.
    if (!item.isTouched && !(item.kind === 'question' && item.form === 'requirement')) {
      band.kept.typedPast += 1
      band.kept.skip = skipsAfter(band.kept.typedPast)
    }

    if (!item.isTouched) {
      // One about an agent's choice, a plan or a report is counted apart, and not here.
      band.unanswered += item.kind === 'question' && item.form !== 'report' && item.form !== 'plan' && item.form !== 'requirement' ? 1 : 0
      band.requirementsTypedPast += item.kind === 'question' && item.form === 'requirement' ? 1 : 0
    }

    clear(band)
  }

  band.receipt = null
  band.held = []
  band.armed = null
  // What was asked about a plan lapses with the prompt, shown or still waiting: the developer moved on without a yes.
  lapsePlans(band)
  band.tellsThisTurn = 0
  band.requirementsThisTurn = 0
  band.isTyping = false
  band.isWorking = true

  return item ?? undefined
}

/** Marks a record as known for good: it is never offered on this machine again. */
export function know(band: Band, id: string): void {
  band.kept.known = [...band.kept.known.filter(known => known !== id), id].slice(-MAX_KNOWN)
}
