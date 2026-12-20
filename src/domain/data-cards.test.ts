import { describe, expect, it } from 'vitest'
import { dataCards, type DataCardFacts } from './data-cards'

// 08:14 in Copenhagen on Monday 2026-10-26.
const NOW = Date.UTC(2026, 9, 26, 7, 14)
const MINUTE = 60_000

describe('Mylder’s card for a quiet SIRI-ET feed', () => {
  // SIRI-ET's update feed: quiet once its last message is 5 min old, or before one has come.
  const feed = (lastMessage?: number): DataCardFacts => ({
    updates: { kind: 'siri', ...(lastMessage === undefined ? {} : { lastMessage }) },
  })

  it.each<[string, DataCardFacts, unknown[]]>([
    ['with its last message 4 min 59 s ago', feed(NOW - 299_000), []],
    [
      'with its last message 5 min ago',
      feed(NOW - 5 * MINUTE),
      [{ kind: 'updates-stale', since: NOW - 5 * MINUTE }],
    ],
    [
      'with its last message an hour ago',
      feed(NOW - 60 * MINUTE),
      [{ kind: 'updates-stale', since: NOW - 60 * MINUTE }],
    ],
    ['before any message has come', feed(), [{ kind: 'updates-stale' }]],
    [
      'replayed from a recording that has stopped',
      { updates: { kind: 'recording', lastMessage: NOW - 6 * MINUTE } },
      [{ kind: 'updates-stale', since: NOW - 6 * MINUTE }],
    ],
    ['with updates off', { updates: { kind: 'off' } }, []],
    ['with no updates block', {}, []],
  ])('shows %s', (_, facts, cards) => {
    expect(dataCards(facts, NOW)).toEqual(cards)
  })

  it('shows only while the feed is quiet, and goes at the next message', () => {
    const quietFrom = NOW - 5 * MINUTE
    expect(dataCards(feed(quietFrom), NOW - 1)).toEqual([])
    expect(dataCards(feed(quietFrom), NOW)).toEqual([{ kind: 'updates-stale', since: quietFrom }])
    expect(dataCards(feed(NOW - 10_000), NOW)).toEqual([])
  })
})
