import '@mylder/perron/tokens.css'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveAircraft } from '../map/aircraft'
import { liveSnapshot } from '../map/live'
import type { AircraftSnapshot } from '../tracker/aircraft/index'
import type { Snapshot } from '../tracker/index'
import { MapScreen } from './MapScreen'
import { Providers } from './Providers'

/** A saved snapshot of the timetable source's run. */
const saved = (name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', 'timetable-source', 'snapshots', name), 'utf8'),
  ) as Snapshot

/**
 * Lands a saved snapshot with the server's clock 20 s past its fetch, as when the poll has just
 * brought it.
 */
const land = (name: string) => {
  const snapshot = saved(name)
  act(() => liveSnapshot.update({ snapshot, clockOffset: snapshot.fetched + 20_000 - Date.now() }))
}

const renderScreen = (lang: Lang) =>
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <MapScreen />
    </Providers>,
  )

const sheet = () => screen.getByRole('dialog')
const tabs = (name: string) => within(sheet()).getByRole('tablist', { name })

beforeEach(() => {
  window.history.replaceState(null, '', '/en')
  // jsdom has no server: the timetable stays on its way.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})

afterEach(() => {
  liveSnapshot.update({ snapshot: undefined, lastGoodPoll: undefined, clockOffset: 0 })
  liveAircraft.update({ snapshot: undefined })
  vi.unstubAllGlobals()
})

describe('the sheet beside the map', () => {
  it('holds City pulse, the Vehicles list and Disruptions as tabs, City pulse open', () => {
    land('0006.json')
    renderScreen('en')
    expect(sheet()).toHaveAccessibleName('Overview')
    const list = tabs('Overview')
    expect(
      within(list)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['City pulse', 'Vehicles 18', 'Disruptions'])
    expect(within(list).getByRole('tab', { name: 'City pulse' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(within(sheet()).getByRole('tabpanel')).toHaveAccessibleName('City pulse')
  })

  it('names its tabs in Danish', () => {
    land('0006.json')
    renderScreen('da')
    expect(sheet()).toHaveAccessibleName('Overblik')
    expect(
      within(tabs('Overblik'))
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Byens puls', 'Køretøjer 18', 'Driftsforstyrrelser'])
  })

  it('keeps the open tab in the address, so a reload or the language switch keeps it', () => {
    renderScreen('en')
    fireEvent.click(within(tabs('Overview')).getByRole('tab', { name: /^Vehicles/ }))
    expect(window.location.search).toBe('?tab=vehicles')
    fireEvent.click(within(tabs('Overview')).getByRole('tab', { name: 'City pulse' }))
    expect(window.location.search).toBe('')
  })

  it('opens the tab the address names, in Danish', () => {
    window.history.replaceState(null, '', '/da?tab=disruptions&hide=bus')
    renderScreen('da')
    expect(
      within(tabs('Overblik')).getByRole('tab', { name: 'Driftsforstyrrelser' }),
    ).toHaveAttribute('aria-selected', 'true')
  })

  it('stays open when Esc closes something elsewhere, and closes on Esc from inside it', () => {
    renderScreen('en')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(sheet()).toBeInTheDocument()
    const tab = within(tabs('Overview')).getByRole('tab', { name: 'City pulse' })
    tab.focus()
    fireEvent.keyDown(tab, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('can be closed and opened again', () => {
    renderScreen('en')
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(sheet()).toBeInTheDocument()
  })
})

describe('the planes beside the sheet', () => {
  it('leave City pulse and the Vehicles list the same with the Planes filter on and off', () => {
    land('0006.json')
    // 9 aircraft over Copenhagen at the same time.
    const aircraft = JSON.parse(
      readFileSync(
        join(process.cwd(), 'recordings', 'weekday', 'answers', 'aircraft', '0006.json'),
        'utf8',
      ),
    ) as AircraftSnapshot
    // On the aircraft server's clock 2 s after the fetch, so the map draws every one.
    act(() =>
      liveAircraft.update({
        snapshot: aircraft,
        clockOffset: aircraft.fetched + 2_000 - Date.now(),
      }),
    )
    renderScreen('en')
    const figures = () => {
      fireEvent.click(within(tabs('Overview')).getByRole('tab', { name: 'City pulse' }))
      const pulse = within(sheet()).getByRole('tabpanel', { name: 'City pulse' }).textContent
      const vehicles = within(tabs('Overview')).getByRole('tab', { name: /^Vehicles/ })
      fireEvent.click(vehicles)
      const table = within(sheet()).getByRole('table')
      return {
        pulse,
        vehicles: vehicles.textContent,
        rows: within(table).getAllByRole('link').length,
        list: table.textContent,
      }
    }
    const planes = within(screen.getByRole('banner')).getByRole('button', { name: 'Planes 9' })
    const on = figures()
    expect(on.vehicles).toBe('Vehicles 18')
    expect(on.rows).toBe(18)
    fireEvent.click(planes)
    expect(planes).toHaveAttribute('aria-pressed', 'false')
    expect(figures()).toEqual(on)
  })
})

describe("City pulse's first figure", () => {
  // The sixth minute: 6 buses underway and a seventh waiting at its first stop, 4 Metro trains,
  // 6 S-trains and 1 regional train, so 17 on the move of the 18 in service.
  it('counts the trips on the move of those in service', () => {
    land('0006.json')
    renderScreen('en')
    const pulse = within(sheet()).getByRole('tabpanel', { name: 'City pulse' })
    const figure = within(pulse).getByRole('group', { name: 'On the move' })
    expect(figure).toHaveTextContent('17')
    expect(figure).toHaveTextContent('of 18 in service')
  })

  it('says it in Danish', () => {
    land('0006.json')
    renderScreen('da')
    const figure = within(sheet()).getByRole('group', { name: 'I bevægelse' })
    expect(figure).toHaveTextContent('17')
    expect(figure).toHaveTextContent('af 18 i drift')
  })

  it('follows the mode filters, with the whole kept in view', () => {
    land('0006.json')
    renderScreen('en')
    const modes = screen.getByRole('banner')
    const figure = () => within(sheet()).getByRole('group', { name: 'On the move' })
    // The timetable hasn't loaded, so the chips are not drawn: the address filters instead.
    expect(modes).toBeInTheDocument()
    act(() => {
      window.history.replaceState(null, '', '/en?hide=bus')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    // The 6 buses underway leave the figure; the whole stays the city's.
    expect(figure()).toHaveTextContent('11')
    expect(figure()).toHaveTextContent('of 18 in service')
    expect(within(tabs('Overview')).getByRole('tab', { name: /^Vehicles/ })).toHaveTextContent(
      'Vehicles 11',
    )
  })

  it('leaves out a trip once it is No signal by the clock, with no poll', () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    try {
      // The SIRI-ET recording's minute of 09:21:00, whose feed falls quiet 293.6 s after it.
      const snapshot = JSON.parse(
        readFileSync(
          join(process.cwd(), 'recordings', 'siri-et', 'snapshots', '0001.json'),
          'utf8',
        ),
      ) as Snapshot
      vi.setSystemTime(snapshot.fetched + 20_000)
      act(() => liveSnapshot.update({ snapshot, clockOffset: 0 }))
      renderScreen('en')
      const figure = () => within(sheet()).getByRole('group', { name: 'On the move' })
      expect(figure()).toHaveTextContent(/^On the move530of 593 in service$/)
      // The trips SIRI-ET's updates placed, 399 of them underway, fall silent with the feed; the
      // whole stays 593.
      act(() => vi.advanceTimersByTime(255_000))
      expect(figure()).toHaveTextContent(/^On the move530of 593 in service$/)
      act(() => vi.advanceTimersByTime(20_000))
      expect(figure()).toHaveTextContent(/^On the move131of 593 in service$/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('holds its place with a Skeleton before the first snapshot lands', () => {
    renderScreen('en')
    const label = within(sheet()).getByText('On the move')
    const figure = label.closest('.pn-Stat')!
    expect(figure.querySelector('.pn-Skeleton')).toHaveAttribute('aria-hidden', 'true')
    expect(figure).not.toHaveTextContent('in service')
  })

  it('groups thousands with a space, as the screens write numbers', async () => {
    const { grouped } = await import('./numbers')
    expect(grouped(1046)).toBe('1 046')
    expect(grouped(312)).toBe('312')
  })
})

describe('the Disruptions tab’s count with SIRI-ET’s delays', () => {
  // The SIRI-ET recording's minute of 09:22:00 on the timetable source: two buses cancelled, and 13
  // trips skipping stops ahead, one of them the A train, the rest buses.
  const withDelays = JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', 'siri-et', 'snapshots', '0002.json'), 'utf8'),
  ) as Snapshot
  /** Lands it with the latest poll at `moment` on the server's clock. */
  const landAt = (moment: number) =>
    act(() =>
      liveSnapshot.update({
        snapshot: withDelays,
        lastGoodPoll: Date.now(),
        clockOffset: moment - Date.now(),
      }),
    )
  const disruptionsTab = () => within(tabs('Overview')).getAllByRole('tab')[2]

  it('counts the cancellations while the feed is fresh', () => {
    landAt(withDelays.fetched + 20_000)
    renderScreen('en')
    expect(disruptionsTab()).toHaveTextContent(/^Disruptions ?15$/)
  })

  it('counts the quiet feed’s card beside them', () => {
    landAt(withDelays.updates.lastMessage! + 6 * 60_000)
    renderScreen('en')
    expect(disruptionsTab()).toHaveTextContent(/^Disruptions ?16$/)
  })

  it('counts only the cancellations the filters show', () => {
    window.history.replaceState(null, '', '/en?hide=bus')
    landAt(withDelays.fetched + 20_000)
    renderScreen('en')
    expect(disruptionsTab()).toHaveTextContent(/^Disruptions ?1$/)
  })
})
