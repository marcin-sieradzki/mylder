import { act, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveAircraft } from '../map/aircraft'
import { liveSnapshot } from '../map/live'
import { mapView } from '../map/view'
import type { AircraftSnapshot } from '../tracker/aircraft/index'
import type { Snapshot } from '../tracker/index'
import { MapLegend } from './MapLegend'
import { Providers } from './Providers'

const saved = (recording: string, name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

// SIRI-ET's 09:22 minute on the timetable source, as production runs.
const minute = saved('siri-et', '0002.json')

function show(lang: Lang, snapshot?: Snapshot) {
  liveSnapshot.update({ snapshot, clockOffset: 0 })
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <MapLegend />
    </Providers>,
  )
}

/** The weekday recording's first aircraft snapshot, as the aircraft route answers it. */
const aircraft = JSON.parse(
  readFileSync(
    join(process.cwd(), 'recordings', 'weekday', 'answers', 'aircraft', '0001.json'),
    'utf8',
  ),
) as AircraftSnapshot

/** 15:42 in Copenhagen, summer time, when the feed last answered. */
const LAST_ANSWER = Date.UTC(2026, 5, 16, 13, 42, 10)

/** The aircraft feed failing since a minute after its last answer. */
const failing: AircraftSnapshot = {
  ...aircraft,
  fetched: LAST_ANSWER + 90_000,
  nextDue: LAST_ANSWER + 100_000,
  health: { status: 'error', kind: 'timeout', since: LAST_ANSWER + 10_000 },
  lastAnswer: LAST_ANSWER,
}

afterEach(() => {
  liveSnapshot.update({ snapshot: undefined })
  liveAircraft.update({ snapshot: undefined })
  mapView.update({ aircraftHidden: false })
})

describe("the map's legend", () => {
  it('names the three data states a vehicle can be in, in their order, in English', () => {
    show('en', minute)
    const legend = screen.getByRole('list', { name: 'Data states' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Estimated', 'Timetable only', 'No signal'])
  })

  it('names them in Danish', () => {
    show('da', minute)
    const legend = screen.getByRole('list', { name: 'Datatilstande' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Beregnet', 'Kun køreplan', 'Intet signal'])
  })

  it('names the planes after the three states while the planes are on the map, in English', () => {
    liveAircraft.update({ snapshot: aircraft })
    show('en', minute)
    const legend = screen.getByRole('list', { name: 'Data states' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Estimated', 'Timetable only', 'No signal', 'Planes'])
  })

  it('names them in Danish', () => {
    liveAircraft.update({ snapshot: aircraft })
    show('da', minute)
    const legend = screen.getByRole('list', { name: 'Datatilstande' })
    expect(within(legend).getAllByRole('listitem').at(-1)).toHaveTextContent('Fly')
  })

  it('leaves the planes out before their feed answers, and while the Planes filter hides them', () => {
    show('en', minute)
    const legend = screen.getByRole('list', { name: 'Data states' })
    expect(within(legend).queryByText('Planes')).not.toBeInTheDocument()
    act(() => liveAircraft.update({ snapshot: aircraft }))
    expect(within(legend).getByText('Planes')).toBeInTheDocument()
    act(() => mapView.update({ aircraftHidden: true }))
    expect(within(legend).queryByText('Planes')).not.toBeInTheDocument()
  })

  describe('on the timetable source', () => {
    const NOT_CONNECTED = /live positions aren't connected yet|der er endnu ingen livepositioner/

    it.each([
      ['without delays', 'en', saved('timetable-source', '0006.json')],
      ['without delays', 'da', saved('timetable-source', '0006.json')],
      ['with SIRI-ET’s delays', 'en', saved('siri-et', '0002.json')],
      ['with SIRI-ET’s delays', 'da', saved('siri-et', '0002.json')],
    ] as const)('adds no note on the source %s, in %s', (_, lang, snapshot) => {
      show(lang, snapshot)
      expect(screen.queryByText(NOT_CONNECTED)).not.toBeInTheDocument()
      // Nor any other note: the legend is its list alone.
      expect(screen.queryByRole('paragraph')).not.toBeInTheDocument()
    })
  })

  it("says since when the planes' feed has had no data while it fails, in English", () => {
    liveAircraft.update({ snapshot: failing })
    show('en', minute)
    expect(screen.getByText('Planes: no data since 15:42')).toBeInTheDocument()
    act(() =>
      liveAircraft.update({
        snapshot: { ...aircraft, health: { status: 'ok', since: LAST_ANSWER + 100_000 } },
      }),
    )
    expect(screen.queryByText(/no data since/)).not.toBeInTheDocument()
  })

  it('says it in Danish', () => {
    liveAircraft.update({ snapshot: failing })
    show('da', minute)
    expect(screen.getByText('Fly: ingen data siden 15:42')).toBeInTheDocument()
  })

  it('counts from the first failure when the feed has never answered', () => {
    const { lastAnswer: _, ...never } = failing
    liveAircraft.update({ snapshot: never })
    show('en', minute)
    expect(screen.getByText('Planes: no data since 15:42')).toBeInTheDocument()
  })

  it('says nothing of the planes while their feed answers, they are off, or hidden', () => {
    show('en', minute)
    expect(screen.queryByText(/Planes:/)).not.toBeInTheDocument()
    act(() => liveAircraft.update({ snapshot: aircraft }))
    expect(screen.queryByText(/Planes:/)).not.toBeInTheDocument()
    act(() => {
      liveAircraft.update({ snapshot: failing })
      mapView.update({ aircraftHidden: true })
    })
    expect(screen.queryByText(/Planes:/)).not.toBeInTheDocument()
  })
})
