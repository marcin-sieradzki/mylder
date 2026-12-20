import { describe, expect, it } from 'vitest'
import { readSource, savedFolderOf, updatesFor } from './source'
import { readUpdates } from './updates'

describe('the source switch, MYLDER_SOURCE', () => {
  it('reads timetable, unset, empty and blank as the timetable source, the only one', () => {
    for (const setting of ['timetable', ' timetable ', undefined, '', '  ']) {
      expect(readSource(setting)).toBe('timetable')
    }
  })

  it('stops on any other setting, such as a source Mylder no longer has', () => {
    for (const setting of ['simulated', 'recording:weekday', 'rejseplanen', 'timetable:weekday']) {
      expect(() => readSource(setting)).toThrow(
        new RegExp(`MYLDER_SOURCE="${setting}" is not timetable, the only source`),
      )
    }
  })
})

describe('the saved folder the timetable source runs on', () => {
  it('is MYLDER_TIMETABLE_FROM, else the recording the updates replay, else none', () => {
    expect(savedFolderOf('timetable-ending')).toBe('timetable-ending')
    expect(savedFolderOf(undefined, readUpdates('recording:siri-et'))).toBe('siri-et')
    expect(savedFolderOf(' ', readUpdates('siri'))).toBeUndefined()
    expect(savedFolderOf(undefined)).toBeUndefined()
  })
})

describe('the update switch beside the timetable', () => {
  it('runs the live feed as set, on the deployed timetable or a saved folder', () => {
    expect(updatesFor(readUpdates('siri'))).toEqual({ updates: { kind: 'siri' } })
    expect(updatesFor(readUpdates('siri'), 'timetable-ending')).toEqual({
      updates: { kind: 'siri' },
    })
  })

  it('replays a recording, which then runs at that recording’s clock', () => {
    expect(updatesFor(readUpdates('recording:siri-et'))).toEqual({
      updates: { kind: 'recording', folder: 'siri-et' },
    })
  })

  it('is turned off, and says so, where the timetable runs at another folder’s clock', () => {
    // A recording's messages are due by its own clock: at another, all of them would be due at
    // once, or none, and the table would be stale or empty with nothing to say why.
    const { updates, warning } = updatesFor(readUpdates('recording:siri-et'), 'timetable-ending')
    expect(updates).toEqual({ kind: 'off' })
    expect(warning).toMatch(/MYLDER_UPDATES=recording:siri-et is ignored/)
    expect(warning).toMatch(/under MYLDER_TIMETABLE_FROM=timetable-ending/)
    expect(warning).toMatch(/runs at its own clock, not recordings\/siri-et's/)
  })
})
