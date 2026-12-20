import { act, cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveSnapshot } from '../map/live'
import { pickedVehicle } from '../map/picking'
import type { Snapshot } from '../tracker/index'
import { Providers } from './Providers'
import { VehicleCard } from './VehicleCard'

const saved = (recording: string, name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

// The timetable source's sixth minute, fetched at 07:25:00 in Copenhagen: every trip Timetable
// only.
const minute6 = saved('timetable-source', '0006.json')
const A_TRAIN = 's-tog.A.0bc307e3eb.20260616.0707'
const M1_TIMETABLE = 'metro.M1.7f21f99145.20260616.0703'
/** Waiting at its first stop, Timetable only, leaving at 07:30. */
const BUS_WAITING = 'bus.991.7ce514fd98.20260616.0730'
// The SIRI-ET recording's minute of 09:21:00: bus 2A to Refshaleøen, Estimated from its update's
// delay.
const withDelays = saved('siri-et', '0001.json')
const BUS_ESTIMATED = 'bus.2A.643c65fb6f.20261031.0857'
// Rejseplanen's reported positions: the weekday recording's sixth minute, also fetched at 07:25:00,
// reports every other poll of 60 s, so a report keeps a trip Live for 240 s and Ageing until 300 s.
const reported = saved('weekday', '0006.json')
const A_LIVE = 's-tog.A.0bc307e3eb.20260616.0707'

/**
 * Opens the card on `key`, as a hover does, with the server's clock `seconds` after the fetch of
 * `snapshot`.
 */
function openCard(lang: Lang, key: string, seconds: number, snapshot = minute6) {
  vi.setSystemTime(snapshot.fetched + seconds * 1000)
  liveSnapshot.update({ snapshot, clockOffset: 0 })
  pickedVehicle.pick({ kind: 'trip', key, point: [200, 200] })
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <VehicleCard />
    </Providers>,
  )
}

const card = () => screen.getByRole('tooltip')

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false })
  // jsdom has no server: the timetable stays on its way, so the card reads Copenhagen's clock.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})

afterEach(() => {
  pickedVehicle.clear()
  liveSnapshot.update({ snapshot: undefined })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("a dot's card", () => {
  it('says an Estimated trip is estimated from the schedule', () => {
    openCard('en', BUS_ESTIMATED, 20, withDelays)
    expect(card()).toHaveTextContent('Bus 2A to Refshaleøen')
    expect(card()).toHaveTextContent('Estimated')
    expect(card()).toHaveTextContent('Estimated from stops and timetable, not GPS')
  })

  it('says a Timetable only trip is timetable only, once', () => {
    openCard('en', M1_TIMETABLE, 20)
    expect(card()).toHaveTextContent('Metro M1 to Vestamager St. (Metro)')
    expect(card().textContent?.match(/Timetable only/g)).toHaveLength(1)
  })

  it('gives a Waiting trip its departure time, never that it is there', () => {
    openCard('en', BUS_WAITING, 20)
    expect(card()).toHaveTextContent('Bus 991 to Teglholmen')
    expect(card()).toHaveTextContent('Timetable only')
    expect(card()).toHaveTextContent('Departs 07:30')
  })

  it('reads every other state in Danish', () => {
    openCard('da', BUS_ESTIMATED, 20, withDelays)
    expect(card()).toHaveTextContent('Bus 2A mod Refshaleøen')
    expect(card()).toHaveTextContent('Beregnet ud fra stop og køreplan, ikke GPS')
    cleanup()
    openCard('da', BUS_WAITING, 20)
    expect(card()).toHaveTextContent('Kun køreplan')
    expect(card()).toHaveTextContent('Afgår 07:30')
  })

  it('lets the pointer through to the map, so it never hides its dot', () => {
    openCard('en', A_TRAIN, 20)
    // The card opens 8 px from its dot, and a dot is picked from 12 px: over the card, the pointer
    // must still be over the map, or the map hears it leave and the card closes, and a tap must
    // still reach the dot to open its detail.
    expect(getComputedStyle(card()).pointerEvents).toBe('none')
  })

  it('opens on no aircraft, whose card is its own', () => {
    openCard('en', A_TRAIN, 20)
    act(() => pickedVehicle.pick({ kind: 'aircraft', key: A_TRAIN, point: [200, 200] }))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('closes on Esc', () => {
    openCard('en', A_TRAIN, 20)
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})

describe("a reported dot's card", () => {
  it("names the line and where it is going, and how long ago a Live trip's vehicle reported", () => {
    openCard('en', A_LIVE, 20, reported)
    expect(card()).toHaveTextContent('S-tog A to Hillerød St.')
    expect(card()).toHaveTextContent('Live')
    expect(card()).toHaveTextContent('Reported 20 s ago')
  })

  it('ages its label by the clock, with no poll', () => {
    openCard('en', A_LIVE, 20, reported)
    act(() => vi.advanceTimersByTime(5_000))
    expect(card()).toHaveTextContent('Reported 25 s ago')
    act(() => vi.advanceTimersByTime(225_000))
    expect(card()).toHaveTextContent('Ageing')
    expect(card()).toHaveTextContent('Last seen 4 min ago')
    act(() => vi.advanceTimersByTime(60_000))
    expect(card()).toHaveTextContent('No signal')
    expect(card()).toHaveTextContent('No signal since 07:25')
  })

  it('says the same in Danish', () => {
    openCard('da', A_LIVE, 20, reported)
    expect(card()).toHaveTextContent('S-tog A mod Hillerød St.')
    expect(card()).toHaveTextContent('Meldt for 20 s siden')
    act(() => vi.advanceTimersByTime(230_000))
    expect(card()).toHaveTextContent('Ældre')
    expect(card()).toHaveTextContent('Sidst set for 4 min siden')
    act(() => vi.advanceTimersByTime(60_000))
    expect(card()).toHaveTextContent('Intet signal siden 07:25')
  })
})

describe("a dot's card when SIRI-ET's delays have gone quiet", () => {
  // The SIRI-ET recording's saved minute of 09:22:00, whose feed's last message came at 09:21:52.
  const quiet = saved('siri-et', '0002.json')
  const lastMessage = quiet.updates.lastMessage!
  /** Bus 500S of 07:40 to Ørestad St., 8 min late by its own update of 09:14:01. */
  const BUS_500S = 'bus.500S.601b096611.20261031.0740'

  const openQuiet = (lang: Lang) => {
    vi.setSystemTime(lastMessage + 5 * 60_000)
    liveSnapshot.update({ snapshot: quiet, clockOffset: 0 })
    pickedVehicle.pick({ kind: 'trip', key: BUS_500S, point: [200, 200] })
    render(
      <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
        <VehicleCard />
      </Providers>,
    )
  }

  it('says No signal since the feed’s last message, not since its own older update', () => {
    openQuiet('en')
    expect(card()).toHaveTextContent('No signal')
    expect(card()).toHaveTextContent('No signal since 09:21')
  })

  it('says so in Danish', () => {
    openQuiet('da')
    expect(card()).toHaveTextContent('Intet signal siden 09:21')
  })
})
