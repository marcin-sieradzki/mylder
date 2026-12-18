'use client'

import { Button } from '@mylder/perron'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { preconnect, preload } from 'react-dom'
import { useI18n } from '../i18n/useI18n'
import { pollAircraft } from '../map/aircraft'
import { pollSnapshot } from '../map/live'
import { timetables } from '../map/timetable'
import { useAircraftHidden, usePanel } from '../map/view'
import { AboutDialog } from './AboutDialog'
import { AircraftCard } from './AircraftCard'
import { CitySheet } from './CitySheet'
import { DetailPanels } from './DetailPanels'
import { MapFoot } from './MapFoot'
import { MapHighlight } from './MapHighlight'
import styles from './MapScreen.module.css'
import { PageNotices } from './PageNotices'
import { TopBar } from './TopBar'
import { VehicleCard } from './VehicleCard'

// MapLibre needs the browser's window, so the map loads on the client only.
const BaseMap = dynamic(() => import('../map/BaseMap'), { ssr: false })

/** The basemap's host (src/map/style/positron.json), whose style, sprite and tiles the map asks for first. */
const TILES = 'https://tiles.openfreemap.org'

/**
 * The page's data, asked for as the page hydrates rather than once the map's chunk, MapLibre and
 * deck.gl, has loaded and run: the snapshot's poll, the current timetable and, while the Planes
 * filter shows them, the aircraft's poll. The sheet, the top bar and the legend fill from them
 * while the chunk is still on its way, and the map draws its dots as soon as it attaches; the
 * polls are the page's own (src/map/poll.ts, pagePoll), so the map's later ask joins them.
 */
function usePageData() {
  // The basemap's first ask, which names its tiles, is on its way while the map's chunk loads.
  preconnect(TILES, { crossOrigin: 'anonymous' })
  preload(`${TILES}/planet`, { as: 'fetch', crossOrigin: 'anonymous' })
  useEffect(() => pollSnapshot(), [])
  useEffect(() => {
    timetables.current().catch(() => {
      // The map asks again when it attaches, and says so if it still fails.
    })
  }, [])
  const aircraftHidden = useAircraftHidden()
  useEffect(() => (aircraftHidden ? undefined : pollAircraft()), [aircraftHidden])
}

/**
 * The moving map (docs/screens.md): the map fills the window, with the top bar over it, the
 * legend, the controls and the credit at its foot, the sheet beside it, the highlight chip, the
 * picked dot's card, a vehicle's or a plane's, the open panel and the About dialog. The sheet
 * starts open; closed, a button at the foot opens it again.
 */
export function MapScreen() {
  const { dictionary } = useI18n()
  usePageData()
  const [sheet, setSheet] = useState<'open' | 'closed' | 'reopened'>('open')
  const opener = useRef<HTMLButtonElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const open = sheet !== 'closed'
  const panel = usePanel()
  const panelOpen = panel !== undefined
  return (
    <div className={styles.screen}>
      <main className={styles.map}>
        {/* The page's one heading, for screen readers: the map has no visible title. */}
        <h1 className={styles.title}>Mylder</h1>
        <BaseMap label={dictionary.map.label} className={styles.canvas} top={top} foot={legend} />
      </main>
      <div ref={top} className={styles.top}>
        <TopBar />
        <PageNotices />
      </div>
      <MapFoot
        legendRef={legend}
        besideSheet={open}
        besidePanel={panelOpen}
        opener={
          open ? null : (
            <Button ref={opener} onClick={() => setSheet('reopened')}>
              {dictionary.sheet.title}
            </Button>
          )
        }
      />
      <CitySheet
        open={open}
        onClose={() => setSheet('closed')}
        asked={sheet === 'reopened'}
        opener={opener}
        behindPanel={panelOpen}
      />
      <MapHighlight below={top} />
      <VehicleCard />
      <AircraftCard />
      <DetailPanels />
      <AboutDialog />
    </div>
  )
}
