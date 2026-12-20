import { act, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveSnapshot } from '../map/live'
import type { Snapshot } from '../tracker/index'
import { aboutDialog } from './about'
import { AboutDialog } from './AboutDialog'
import { MapLegend } from './MapLegend'
import { PageNotices } from './PageNotices'
import { Providers } from './Providers'

// What each screen says of the page's source, in English and Danish, on every saved snapshot the
// screens are tested with: no source banner, no legend note, and the About dialog's source, note
// and credit, the timetable's in every one.

const saved = (recording: string, name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

/** What a rider reads of the source, in each language. */
const READS = {
  en: {
    about: 'About Mylder',
    sourceFact: 'Source',
    source: "Rejseplanen's timetable, no live positions yet",
    note: "The positions on this page are the timetable's plan, not reports from the vehicles.",
    credit: 'Timetable data: Rejseplanen, under CC BY 4.0.',
    legendNote: "Every vehicle is Timetable only for now: live positions aren't connected yet.",
  },
  da: {
    about: 'Om Mylder',
    sourceFact: 'Kilde',
    source: 'Rejseplanens køreplan, endnu ingen livepositioner',
    note: 'Positionerne på denne side er køreplanens plan, ikke meldinger fra køretøjerne.',
    credit: 'Køreplansdata: Rejseplanen, under CC BY 4.0.',
    legendNote: 'Alle køretøjer er Kun køreplan indtil videre: der er endnu ingen livepositioner.',
  },
} satisfies Record<Lang, unknown>

const CASES: [string, Snapshot][] = [
  ['timetable-source', saved('timetable-source', '0006.json')],
  ['timetable-ending', saved('timetable-ending', '0001.json')],
  ['siri-et', saved('siri-et', '0001.json')],
]

/** A fact of About's status list, by its name. */
const fact = (dialog: HTMLElement, name: string) =>
  within(dialog).getByText(name, { selector: 'dt' }).nextElementSibling?.textContent

// The timetable never loads here, so times read on Copenhagen's clock, every timetable's.
beforeEach(() => {
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})

afterEach(() => {
  act(() => aboutDialog.close())
  liveSnapshot.update({ snapshot: undefined })
  vi.unstubAllGlobals()
})

describe('what the screens say of the source', () => {
  it.each(
    CASES.flatMap(([name, snapshot]) => [
      [name, 'en', snapshot] as const,
      [name, 'da', snapshot] as const,
    ]),
  )('on %s, in %s', (_, lang, snapshot) => {
    const reads = READS[lang]
    liveSnapshot.update({ snapshot, clockOffset: 0 })
    render(
      <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
        <PageNotices />
        <MapLegend />
        <AboutDialog />
      </Providers>,
    )
    // No banner says the vehicles are recorded or made up: the timetable's running out may show.
    for (const status of screen.queryAllByRole('status')) {
      expect(status).not.toHaveTextContent(/Recorded|Simulated|Optagne|Simulerede/)
    }
    expect(screen.queryAllByText(reads.legendNote)).toEqual([])

    act(() => aboutDialog.open())
    const dialog = screen.getByRole('dialog', { name: reads.about })
    expect(fact(dialog, reads.sourceFact)).toBe(reads.source)
    expect(within(dialog).getByText(reads.note)).toBeInTheDocument()
    expect(dialog).toHaveTextContent(reads.credit)
  })
})
