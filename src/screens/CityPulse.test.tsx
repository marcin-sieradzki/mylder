import '@mylder/perron/tokens.css'
import { act, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveSnapshot } from '../map/live'
import type { Snapshot } from '../tracker/index'
import { CityPulse } from './CityPulse'
import { Providers } from './Providers'

/** A saved snapshot of a recording: the weekday's unless another is named. */
const saved = (name: string, recording = 'weekday'): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

// The SIRI-ET recording's minute of 09:21:00, on the timetable source: 593 trips, 402 Estimated
// from an update (401 with a delay, averaging 1.04 min) and 191 Timetable only. Its feed's last
// message came 6.4 s before the fetch, so it falls quiet 293.6 s after it.
const withDelays = saved('0001.json', 'siri-et')

// Rejseplanen's positions, on the weekday recording: the sixth minute, an answer at 07:25:00 in
// Copenhagen. Its positions name trips and place none, so every trip is Timetable only and none
// carries a delay.
const MINUTE_6 = '0006.json'

/** `snapshot` as answers that carry no delay would make it. */
const withoutDelays = (snapshot: Snapshot): Snapshot => ({
  ...snapshot,
  trips: snapshot.trips.map((trip) => ({ ...trip, delay: undefined })),
})

/** Lands `snapshot` with the server's clock `seconds` past its fetch, and renders City pulse. */
function renderPulse(lang: Lang, snapshot: Snapshot, seconds = 20) {
  vi.setSystemTime(snapshot.fetched + seconds * 1000)
  act(() => liveSnapshot.update({ snapshot, clockOffset: 0 }))
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <CityPulse />
    </Providers>,
  )
}

/** A key figure, by its label. */
const figure = (name: string) => screen.getByRole('group', { name })

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false })
  window.history.replaceState(null, '', '/en')
})

afterEach(() => {
  liveSnapshot.update({ snapshot: undefined })
  vi.useRealTimers()
})

describe('the key figures', () => {
  /** The key figures' labels, in their order. */
  const figures = () =>
    screen
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-labelledby'))
      .map((id) => document.getElementById(id!)?.textContent)

  it.each([
    ['with SIRI-ET’s delays', 'en', withDelays, ['On the move', 'Average delay']],
    ['with SIRI-ET’s delays', 'da', withDelays, ['I bevægelse', 'Gennemsnitlig forsinkelse']],
    ['on the timetable alone', 'en', saved('0006.json', 'timetable-source'), ['On the move']],
    ['on Rejseplanen’s positions', 'en', saved(MINUTE_6), ['On the move']],
  ] as const)('count no vehicle reporting live %s, in %s', (_, lang, snapshot, labels) => {
    renderPulse(lang, snapshot)
    expect(figures()).toEqual(labels)
    expect(
      screen.queryByText(/Reported this minute|Reporting live|Meldt i dette minut|Melder live/),
    ).toBeNull()
    expect(screen.queryByRole('region', { name: /Reporting live|Melder live/ })).toBeNull()
  })
})

describe('the third figure', () => {
  /** A smaller city than the recording's: the minute's first 13 trips with a delay, and the rest. */
  const smaller = (snapshot: Snapshot): Snapshot => {
    const delayed = snapshot.trips.filter((trip) => trip.delay !== undefined)
    const kept = new Set(delayed.slice(0, 13).map((trip) => trip.key))
    return {
      ...snapshot,
      trips: snapshot.trips.filter((trip) => trip.delay === undefined || kept.has(trip.key)),
    }
  }

  it('is Average delay, "—", while under 20 vehicles carry a delay', () => {
    renderPulse('en', smaller(withDelays))
    expect(screen.queryByRole('group', { name: 'Reporting live' })).not.toBeInTheDocument()
    expect(figure('Average delay')).toHaveTextContent(
      /^Average delay—Unknown\s*Too few vehicles with a known delay$/,
    )
  })

  it('says it in Danish', () => {
    renderPulse('da', smaller(withDelays))
    expect(figure('Gennemsnitlig forsinkelse')).toHaveTextContent(
      'For få køretøjer med kendt forsinkelse',
    )
  })

  it('stays Average delay when a filter leaves no vehicle with a delay', () => {
    // The Metro and the light rail are all that is left, and SIRI-ET's delays never reach them.
    window.history.replaceState(null, '', '/en?hide=bus,s-tog,train')
    renderPulse('en', withDelays)
    expect(figure('Average delay')).toHaveTextContent('Too few vehicles with a known delay')
  })

  it('is the average delay once 20 or more vehicles carry one, the Metro left out', () => {
    // The minute's 401 trips with a delay, whose mean is 62.2 s.
    renderPulse('en', withDelays)
    expect(figure('Average delay')).toHaveTextContent(
      /^Average delay\+1\.0min, vehicles with a known delay, Metro left out$/,
    )
  })

  it('writes the delay as Danish does', () => {
    const early = {
      ...withDelays,
      trips: withDelays.trips.map((trip) =>
        trip.delay === undefined ? trip : { ...trip, delay: -90 },
      ),
    }
    renderPulse('da', early)
    expect(figure('Gennemsnitlig forsinkelse')).toHaveTextContent('−1,5')
  })

  it('shows "—" for the average delay while positions are paused', () => {
    // Rejseplanen's minute with a delay on every trip on the map, and the month spent.
    const snapshot = saved(MINUTE_6)
    const late = { ...snapshot, trips: snapshot.trips.map((trip) => ({ ...trip, delay: 60 })) }
    renderPulse('en', { ...late, budget: { level: 'spent', calls: 50_000 } })
    expect(figure('Average delay')).toHaveTextContent(
      /^Average delay—Unknown\s*Positions are paused$/,
    )
  })

  it('is none when the answers carry no delay', () => {
    renderPulse('en', withoutDelays(saved(MINUTE_6)))
    expect(screen.queryByRole('group', { name: 'Average delay' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('group')).toHaveLength(1)
  })
})

describe('How sure are we?', () => {
  it("counts the trips on the map in each state, each with Mylder's sentence", () => {
    renderPulse('en', withDelays)
    const key = screen.getByRole('list', { name: 'How sure are we?' })
    const items = within(key).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Estimated 402 Worked out from passed stops and the timetable; not GPS.',
      'Timetable only 191 No live positions yet; placed from the timetable.',
      'No signal 0 Had realtime, missing for 5 min; moving on the timetable and its last delay.',
    ])
  })

  it('ages its counts with the dots, with no poll', () => {
    renderPulse('en', withDelays)
    const key = () => screen.getByRole('list', { name: 'How sure are we?' })
    const count = (state: string) =>
      within(key())
        .getAllByRole('listitem')
        .find((item) => item.textContent?.startsWith(state))
        ?.textContent?.match(/^\D+ (\d+) /)?.[1]
    expect(count('Estimated')).toBe('402')
    // The feed falls quiet 293.6 s after the fetch: every trip its updates placed turns No signal.
    act(() => vi.advanceTimersByTime(270_000))
    expect(count('Estimated')).toBe('402')
    act(() => vi.advanceTimersByTime(5_000))
    expect(count('Estimated')).toBe('0')
    expect(count('No signal')).toBe('402')
    expect(count('Timetable only')).toBe('191')
  })

  it('says it in Danish', () => {
    renderPulse('da', withDelays)
    const key = screen.getByRole('list', { name: 'Hvor sikre er vi?' })
    // A trip placed from the timetable is "placeret efter køreplanen", as everywhere in Danish.
    expect(key).toHaveTextContent('Ingen livepositioner endnu; placeret efter køreplanen.')
    expect(key).toHaveTextContent('Regnet ud fra passerede stop og køreplanen; ikke GPS.')
    expect(within(key).getAllByRole('listitem')).toHaveLength(3)
    expect(key).not.toHaveTextContent('placeret ud fra')
  })
})

describe('the strip of states', () => {
  it('counts the three states a vehicle can be in, and no Live or Ageing', () => {
    renderPulse('en', withDelays)
    const strip = screen.getByRole('list', { name: 'On the map now' })
    expect(
      within(strip)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Estimated 402', 'Timetable only 191', 'No signal 0'])
  })
})

describe('the budget line', () => {
  it('heads City pulse when the poll has stretched', () => {
    renderPulse('en', {
      ...saved(MINUTE_6),
      pollInterval: 90,
      budget: { level: 'stretched', calls: 30_000 },
    })
    expect(
      screen.getByText('Updating every 90 s to stay within the data budget.'),
    ).toBeInTheDocument()
  })

  it('says minutes in Danish from 2 min', () => {
    renderPulse('da', {
      ...saved(MINUTE_6),
      pollInterval: 120,
      budget: { level: 'tight', calls: 40_000 },
    })
    expect(
      screen.getByText('Kortet opdateres hvert 2. minut for at overholde databudgettet.'),
    ).toBeInTheDocument()
  })

  it('is absent while the budget is normal', () => {
    renderPulse('en', saved(MINUTE_6))
    expect(screen.queryByText(/data budget/)).not.toBeInTheDocument()
  })
})

describe('City pulse before the first snapshot', () => {
  it('holds the key figures with Skeletons and says it is loading once', () => {
    render(
      <Providers lang="en" dictionary={en}>
        <CityPulse />
      </Providers>,
    )
    expect(screen.getByRole('status')).toHaveTextContent("Loading the city's pulse…")
    expect(screen.getByRole('status').closest('[aria-busy="true"]')).not.toBeNull()
    for (const label of ['On the move', 'Average delay'])
      expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.queryByText('Reported this minute')).not.toBeInTheDocument()
    // Two Skeletons hold each figure and its line, and one the strip; none is heard.
    const held = document.querySelectorAll('.pn-Skeleton')
    expect(held).toHaveLength(5)
    for (const each of held) expect(each).toHaveAttribute('aria-hidden', 'true')
  })
})
