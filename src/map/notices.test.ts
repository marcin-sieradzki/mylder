import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../tracker/index.ts'
import { snapshotStore } from './live.ts'
import { pageNoticesStore } from './notices.ts'

// The notices store's own promise, which the screen tests can't see: its subscribers hear each
// change of the live snapshot, the notices keep the same list until one changes, and the clock
// alone changes nothing.

const saved = (name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', 'siri-et', 'snapshots', name), 'utf8'),
  ) as Snapshot

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the page notices, from the live snapshot', () => {
  it('change with the live snapshot, not with the clock', () => {
    const snapshot = saved('0001.json')
    vi.setSystemTime(snapshot.fetched)
    const live = snapshotStore()
    live.update({ snapshot, clockOffset: 0 })
    const store = pageNoticesStore(live)
    const changes = vi.fn<() => void>()
    store.subscribe(changes)
    changes.mockClear()
    const before = store.get()
    expect(before).toEqual([])
    // The browser's poll fails: its subscribers hear Disconnected, from the last snapshot built.
    const failingSince = snapshot.fetched + 61_000
    vi.setSystemTime(failingSince)
    live.update({ failingSince })
    expect(store.get()).toEqual([
      { kind: 'disconnected', since: failingSince, lastData: snapshot.fetched },
    ])
    expect(changes).toHaveBeenCalledTimes(1)
    // The clock alone changes nothing they hear.
    const disconnected = store.get()
    vi.advanceTimersByTime(60_000)
    expect(store.get()).toBe(disconnected)
    expect(changes).toHaveBeenCalledTimes(1)
    // A change of the live snapshot that brings no new notice keeps the same list.
    live.update({ lastGoodPoll: failingSince })
    expect(store.get()).toBe(disconnected)
  })
})
