'use client'

import { Attribution } from '@mylder/perron'
import type { MouseEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import { useAircraftOff, useAircraftProvider } from '../map/aircraft'
import { useAircraftHidden } from '../map/view'
import { useDelaysOn } from '../map/live'
import { aboutDialog } from './about'
import { compose } from './compose'
import styles from './MapCredit.module.css'
import {
  aircraftCredit,
  CC_BY,
  DELAYS_PUBLISHER,
  ODBL,
  OPENFREEMAP,
  OPENMAPTILES,
  OPENSTREETMAP,
  REJSEPLANEN,
} from './credits'

/**
 * The Rejseplanen link opens the About dialog, with the full terms, so a phone reader reaches them
 * in one tap; opened in a new tab or without a script, it still leads to Rejseplanen.
 */
const openAboutFromCredit = (event: MouseEvent<HTMLAnchorElement>) => {
  const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey
  if (event.defaultPrevented || !plain || event.altKey) return
  event.preventDefault()
  aboutDialog.open(event.currentTarget)
}

/** The provider the aircraft usually come from, whose credit holds the room until one answers. */
const USUAL = aircraftCredit('adsb.lol')

/**
 * The corner credit (docs/screens.md, "The moving map"): the transit data, SIRI-ET's delays when
 * they are on, the aircraft once the page has any, and the map, in place of MapLibre's own.
 */
export function MapCredit() {
  const { dictionary } = useI18n()
  const words = dictionary.credit
  const provider = useAircraftProvider()
  const aircraft = provider && aircraftCredit(provider)
  // Until the planes' first answer names their provider, the usual one's credit holds its room,
  // unseen, so the credit doesn't wrap to another line under the map's foot when it comes.
  const off = useAircraftOff()
  const hidden = useAircraftHidden()
  const awaited = !provider && !off && !hidden
  const delays = useDelaysOn()
  return (
    <Attribution>
      {words.transitData}:{' '}
      <a href={REJSEPLANEN} onClick={openAboutFromCredit} aria-haspopup="dialog">
        Rejseplanen
      </a>{' '}
      (<a href={CC_BY}>CC BY 4.0</a>){' · '}
      {delays ? (
        <>
          {words.delays}: {DELAYS_PUBLISHER}
          {' · '}
        </>
      ) : null}
      {awaited ? (
        <span
          className={styles.awaited}
          aria-hidden="true"
          data-room={`${words.aircraft
            .replace('{source}', `© ${words.contributors.replace('{name}', USUAL.name)}`)
            .replace('{licence}', 'ODbL')} · `}
        />
      ) : null}
      {aircraft ? (
        <>
          {aircraft.odbl
            ? compose(words.aircraft, {
                source: (
                  <a href={aircraft.href}>
                    © {words.contributors.replace('{name}', aircraft.name)}
                  </a>
                ),
                licence: <a href={ODBL}>ODbL</a>,
              })
            : compose(words.aircraftFrom, {
                source: <a href={aircraft.href}>© {aircraft.name}</a>,
              })}
          {' · '}
        </>
      ) : null}
      <a href={OPENSTREETMAP}>© {words.openStreetMap}</a>
      {' · '}
      <a href={OPENMAPTILES}>© OpenMapTiles</a>
      {' · '}
      <a href={OPENFREEMAP}>OpenFreeMap</a>
    </Attribution>
  )
}
