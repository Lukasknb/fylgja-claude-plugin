import { describe, expect, test } from 'claude-code/testing'

import { readingOf } from '../hooks/reader/reply'
import { ASK_MS, FIX_TURNS } from '../hooks/reader/reader'
import * as Band from '../hooks/scribe/band'
import { decision, pressTwice, send, shown, START, stepping, verdict } from './scribe-fixtures'
import type { Stage } from './scribe-fixtures'
import { EXPECTED, FIXED, OBSERVED, paste, PASTED, QUOTE, readingReply, reported, endTurn, edits, skuld, stepIn } from './skuld-fixtures'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const DEFECT_HEAD = 'did this change fix the reported problem?'
const FEATURE_HEAD = 'did this change add the requested behaviour?'

/** The coworker's to-do list as the fork reads it: a list of chores, with one item that sounds like the product. */
const CHORES = readingReply({
  intent: 'task_list',
  shows: 'coworker_chat',
  observed: 'A colleague lists what they need: the invoice export to stream its rows, plus a review of their open changes.',
})

/** The image turn without a fix, then a later turn whose step fixes it. */
async function fixedLater($: Engine, on: On, set: Stage, turnId = 'fix'): Promise<void> {
  await send($, 'fix it')
  await stepIn($, on, set, turnId, 0, [edits(FIXED)])
  await endTurn($, set, turnId)
}

describe('the card is worded by what the report asks for', () => {
  test('a defect: asked whether the change fixed it, with what was expected, reported, and in the image; once', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set)

    const card = await shown($)

    expect(card).toContain(DEFECT_HEAD)
    expect(card).toContain(`? Expected: ${EXPECTED}`)
    expect(card).toContain(`Reported: ${OBSERVED}`)
    expect(card).toContain(`In the image: “${QUOTE}”`)
    expect(card).toContain('[1 Keep] [2 Fix wording]')
    expect(card).toContain('[0 Not a requirement]')

    // What the plugin noted of its own working goes out with the next prompt.
    await send($, 'next')

    expect(set.events('image').filter(event => event.props.stage === 'ask')).toHaveLength(1)
  })

  test('a feature request: asked whether the change added it, with no line of what was reported', async ($, on) => {
    const set = skuld(on, {
      forks: () => ({ text: readingReply({ intent: 'feature_request' }) }),
    })

    await $.session.start(START)
    await reported($, on, set)

    const card = await shown($)

    expect(card).toContain(FEATURE_HEAD)
    expect(card).toContain(`? Requested: ${EXPECTED}`)
    expect(card).not.toContain('Reported:')
    expect(card).not.toContain(DEFECT_HEAD)
    expect(card).toContain(`In the image: “${QUOTE}”`)
  })

  for (const [name, more] of [
    ['a list of chores', { intent: 'task_list' }],
    ['anything else', { intent: 'other' }],
    ['no intent at all', { intent: undefined }],
    ['an intent nobody knows', { intent: 'urgent_bug' }],
  ] as const) {
    test(`${name}: never a card, and the reading is still sent with its intent`, async ($, on) => {
      const set = skuld(on, { forks: () => ({ text: readingReply(more) }) })

      await $.session.start(START)
      await reported($, on, set)
      await send($, 'and on')
      await endTurn($, set, 'turn-2')

      expect(await shown($)).not.toContain('Expected')
      expect(set.events('image').some(event => event.props.stage === 'ask')).toBe(false)
      expect(set.of('save_image_reading')).toEqual([
        expect.objectContaining({
          intent: more.intent === 'task_list' ? 'task_list' : 'other',
          work_state: 'brought_in',
        }),
      ])
    })
  }

  test('the coworker’s to-do list whose fix lands: no card, nothing kept', async ($, on) => {
    const set = skuld(on, { forks: () => ({ text: CHORES }) })

    await $.session.start(START)
    await reported($, on, set)

    expect(await shown($)).not.toContain(DEFECT_HEAD)
    expect(await shown($)).not.toContain('Expected')
    expect(set.of('remember')).toEqual([])
  })
})

describe('the reader’s reply names the intent', () => {
  test('read as written, any spelling; missing or unknown is other', () => {
    const intentOf = (more: Record<string, unknown>): unknown => {
      const came = readingOf(readingReply(more), PASTED, 1)

      return 'read' in came ? came.read.intent : came.refused
    }

    expect(intentOf({ intent: 'defect' })).toBe('defect')
    expect(intentOf({ intent: 'Feature request' })).toBe('feature_request')
    expect(intentOf({ intent: 'task-list' })).toBe('task_list')
    expect(intentOf({ intent: undefined })).toBe('other')
    expect(intentOf({ intent: 'bug' })).toBe('other')
    expect(intentOf({ intent: 3 })).toBe('other')
  })

  test('every upload carries the intent', async ($, on) => {
    const set = skuld(on, {
      forks: () => ({ text: readingReply({ intent: 'feature_request' }) }),
    })

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [])

    expect(set.of('save_image_reading')).toEqual([expect.objectContaining({ intent: 'feature_request' })])
  })
})

describe('the question is put only while the reading is fresh', () => {
  test(`no fix within its ${FIX_TURNS + 1} turns: no card, even when a product file is changed after`, async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [])

    for (let n = 1; n < FIX_TURNS + 1; n += 1) {
      await send($, `unrelated ${n}`)
      await endTurn($, set, `turn-${n}`)
    }

    await fixedLater($, on, set)

    expect(await shown($)).not.toContain('Expected')
    expect(set.events('image').some(event => event.props.stage === 'ask')).toBe(false)
  })

  test('a fix that lands within its turns, before the age cap: asked', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [])
    await set.clock.advance(ASK_MS - 60_000)
    await fixedLater($, on, set)

    expect(await shown($)).toContain(`? Expected: ${EXPECTED}`)
  })

  test('a fix that lands more than four hours after the prompt: no card', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [])
    await set.clock.advance(ASK_MS + 60_000)
    await fixedLater($, on, set)

    expect(await shown($)).not.toContain('Expected')
    expect(set.events('image').some(event => event.props.stage === 'ask')).toBe(false)
  })

  test('typed past: asked once more at most', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set)

    for (let n = 2; n <= FIX_TURNS + 2; n += 1) {
      await send($, `on ${n}`)
      await endTurn($, set, `turn-${n}`)
    }

    expect(set.events('image').filter(event => event.props.stage === 'ask')).toHaveLength(2)
  })

  test('typed past at its last turn: not asked once more, its turns are spent', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [])

    // The fix lands at the last turn of the window: the fifth after the image's own.
    for (let n = 1; n < FIX_TURNS; n += 1) {
      await send($, `unrelated ${n}`)
      await endTurn($, set, `turn-${n}`)
    }

    await fixedLater($, on, set)

    expect(await shown($)).toContain(`? Expected: ${EXPECTED}`)

    for (let n = 1; n <= 3; n += 1) {
      await send($, `past ${n}`)
      await endTurn($, set, `past-${n}`)
    }

    expect(
      set.events('image').filter(event => event.props.stage === 'ask'),
      'the first ask alone',
    ).toHaveLength(1)
  })

  test('a question about a report has no turns: the band does not take it, whatever its share', () => {
    const band = Band.create()
    const question: Band.RequirementQuestion = {
      kind: 'question',
      form: 'requirement',
      reading: `${'a'.repeat(64)}@2026-11-11T10:00:00.000Z`,
      intent: 'defect',
      content: EXPECTED,
      basis: 'transcribed',
      observed: OBSERVED,
      repo: 'acme/web',
      anchors: [{ path: FIXED }],
      isTouched: false,
    }

    expect(Band.offerRequirement(band, 0, question)).toBe(false)
    expect(Band.offerRequirement(band, 0, { ...question, isAgain: true })).toBe(false)
    expect(band.queue).toEqual([])
    expect(Band.offerRequirement(band, 1, question)).toBe(true)
  })
})

describe('a fix is what changed after the report came', () => {
  test('an edit of a step that was already out when the image came does not count as the fix', async ($, on) => {
    const set = skuld(on)

    await $.session.start(START)
    await send($, 'make the export stream rows')
    await set.clock.settle()

    // The step that edits the product file begins before the image is pasted and ends after.
    stepping(on, () => [edits(FIXED)], 60_000)

    const going = (async () => {
      const stream = $.turn.step({
        turnId: 'turn-a',
        index: 0,
        model: 'claude-opus',
        messageCount: 3,
      })

      for await (const chunk of stream) {
        void chunk
      }

      await stream.result
    })()

    await set.clock.advance(1000)
    await paste($)
    await set.clock.settle()
    await set.clock.advance(60_000)
    await going
    await stepIn($, on, set, 'turn-a', 1)
    await endTurn($, set, 'turn-a')

    expect(await shown($)).not.toContain('Expected')
    expect(set.of('save_image_reading')).toEqual([expect.objectContaining({ work_state: 'unknown' })])
  })
})

describe('the sentence rests on the turn the fix landed at', () => {
  test('worked out a turn later, it is still held against the answer of the fix’s turn', async ($, on) => {
    const said = 'When a user presses Export, the listed invoices download as a CSV file.'
    const landing = 'Fixed: pressing Export, the listed invoices download as a CSV file again.'
    const later = 'Renamed a variable in the settings page.'
    const set = skuld(on, {
      forks: () => ({
        text: readingReply({ expected: null, expected_basis: null }),
      }),
      statement: n =>
        n === 1
          ? undefined
          : JSON.stringify({
              statement: said,
              quote: 'the listed invoices download as a CSV file',
            }),
    })

    await $.session.start(START)
    await reported($, on, set, 'turn-img', [FIXED], landing)

    expect(await shown($)).not.toContain('Expected')

    await send($, 'rename that variable')
    await endTurn($, set, 'turn-2', later)

    expect(set.statements).toHaveLength(2)
    expect(set.statements[1]?.prompt).toContain(landing)
    expect(set.statements[1]?.prompt).not.toContain(later)
    expect(await shown($)).toContain(`? Expected: ${said}`)
  })
})

describe('a keep the server holds as no request', () => {
  test('is said once, not tried again, and the reading is not asked about again', async ($, on) => {
    const set = skuld(on, {
      tools: {
        remember: () => ({
          content: [
            {
              type: 'text',
              text: 'refused:reading_not_a_request — the reading is not a defect or a feature request; nothing was kept',
            },
          ],
          isError: true,
        }),
      },
    })

    await $.session.start(START)
    await reported($, on, set)
    await pressTwice($, 'keep')

    expect(set.toasts.some(text => text.includes('no bug and no feature request'))).toBe(true)

    for (let n = 2; n <= 4; n += 1) {
      await send($, `on ${n}`)
      await endTurn($, set, `turn-${n}`)
    }

    expect(set.of('remember')).toHaveLength(1)
    expect(await shown($)).not.toContain('Expected')
    expect(set.events('image').filter(event => event.props.stage === 'ask')).toHaveLength(1)
    expect(
      set.of('save_image_reading').every(args => !('verdict' in args)),
      'no verdict the developer did not give',
    ).toBe(true)
  })
})

describe('a card in line comes up only while its reading is fresh', () => {
  test('waiting behind Scribe’s own question when a new image comes: the old report’s card never comes up', async ($, on) => {
    const UNEXPLAINED = decision({
      content: 'Stream the export rows instead of building the file in memory.',
      detail: '',
      reason_status: 'not_stated',
      anchors: [{ path: FIXED }],
    })
    let looks = 0
    const set = skuld(on, {
      forks: n => ({ text: n === 1 ? readingReply() : readingReply({ echo: 'second report', intent: 'task_list' }) }),
      wake: () => {
        looks += 1

        return looks === 1
          ? verdict({ records: [UNEXPLAINED], question: { form: 'reason', record: 0, options: ['Large lists ran out of memory'] } })
          : '{"outcome":"nothing"}'
      },
    })

    await $.session.start(START)
    await reported($, on, set)

    expect(await shown($), 'Scribe’s question is up, the report’s waits').toContain('? Why: Stream the export rows')

    await paste($, 'second report [Image #1]')
    await set.clock.settle()
    await stepIn($, on, set, 'turn-2', 0)
    await stepIn($, on, set, 'turn-2', 1)
    await endTurn($, set, 'turn-2')

    expect(await shown($)).not.toContain('Expected')
    expect(
      set.events('image').filter(event => event.props.stage === 'ask'),
      'put in line once, never shown again',
    ).toHaveLength(1)
  })
})

describe('an agent’s edits are a fix only when the agent started after the image', () => {
  async function agentEdits($: Engine, on: On, set: Stage, agentId: string): Promise<void> {
    stepping(on, () => [edits(FIXED)])

    const stream = $.turn.step({ turnId: `${agentId}-turn`, index: 0, model: 'claude-opus', messageCount: 3, agentId })

    for await (const chunk of stream) {
      void chunk
    }

    await stream.result
    await set.clock.settle()
  }

  test('an agent started before the image was pasted: its edits are not the fix', async ($, on) => {
    const set = skuld(on)

    on('agent.spawn', () => ({ model: 'haiku', agentId: 'agent-early' }))
    await $.session.start(START)
    await send($, 'stream the export rows, use an agent')
    await stepIn($, on, set, 'turn-a', 0)
    await $.agent.spawn({ prompt: 'Stream the export rows.', description: 'stream rows' } as never)
    await endTurn($, set, 'turn-a')
    await paste($)
    await set.clock.settle()
    await stepIn($, on, set, 'turn-img', 0)
    await stepIn($, on, set, 'turn-img', 1)
    await agentEdits($, on, set, 'agent-early')
    await endTurn($, set, 'turn-img')

    expect(await shown($)).not.toContain('Expected')
    expect(set.of('save_image_reading')).toEqual([expect.objectContaining({ work_state: 'unknown' })])
  })

  test('an agent started after: its edits are the fix', async ($, on) => {
    const set = skuld(on)

    on('agent.spawn', () => ({ model: 'haiku', agentId: 'agent-late' }))
    await $.session.start(START)
    await paste($)
    await set.clock.settle()
    await stepIn($, on, set, 'turn-img', 0)
    await stepIn($, on, set, 'turn-img', 1)
    await $.agent.spawn({ prompt: 'Fix the export.', description: 'fix export' } as never)
    await agentEdits($, on, set, 'agent-late')
    await endTurn($, set, 'turn-img')

    expect(await shown($)).toContain(`? Expected: ${EXPECTED}`)
  })
})
