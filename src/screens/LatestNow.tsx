'use client'

import { usePhone, useTouchTargets } from './usePhone'
import { Button, Delay, LineBadge, Surface, Text } from '@mylder/perron'
import { useId } from 'react'
import type { CSSProperties, ReactNode, Ref } from 'react'
import type { ClientDictionary } from '../i18n/dictionary'
import { useI18n } from '../i18n/useI18n'
import { useSnapshot } from '../map/live'
import { useNetwork } from '../map/timetable'
import { spotlightLatest } from '../map/spotlight'
import { whereOf, type Where } from '../map/where'
import type { Network } from '../timetable/network'
import type { Snapshot } from '../tracker/index'
import { badgeLine } from './departureRow'
import { wholeMinutes, type Latest, type RankedTrip } from './latest'
import styles from './LatestNow.module.css'
import { stopName } from './patternStops'
import { fill } from './vehicleLabel'

type Words = ClientDictionary['latest']

/** Where the pill sits: in the top bar's tools, or on a row of its own under the bar. */
export type LatestPlace = 'bar' | 'row'

/** How the pill is laid out and reached: what the top bar measures it by (./latestPlace.ts). */
interface PillProps {
  /** The pill's widest, in px, in the bar's tools; none to take its words' width. */
  readonly room?: number
  /** The pill's own element, the button or the line of words, for the top bar to measure. */
  readonly pillRef?: Ref<HTMLElement>
}

/**
 * Where the trip was when the snapshot placed it, as its panel says it: at a stop, or between the
 * stop it last passed and its next; a Waiting trip is at its first stop.
 */
function whereAt({ trip, state }: RankedTrip, snapshot: Snapshot, network: Network): Where {
  return whereOf({
    trip,
    state,
    fetched: snapshot.fetched,
    path: network.pathOf(trip.pattern),
    now: snapshot.fetched,
  })
}

/** A delay as the pill writes it, "+2 min", in whole minutes. */
const signed = (delay: number, words: Words) => {
  const minutes = wholeMinutes(delay)
  return `${minutes > 0 ? '+' : ''}${fill(words.minutes, { minutes })}`
}

interface StandoutProps extends PillProps {
  touch: boolean
  ranked: RankedTrip
  snapshot: Snapshot
  network: Network
  words: Words
}

/**
 * The most delayed trip, "Most delayed [5C] +11 min at Nørrebros Runddel", the stop it is at or last
 * passed, heard with the stops it is between; a press opens the Most delayed right now panel on it,
 * flies the map to its dot and rings it with the spotlight.
 */
function Standout({ ranked, snapshot, network, words, room, pillRef, touch }: StandoutProps) {
  const { trip, delay } = ranked
  const pattern = network.patterns.patterns[trip.pattern]
  const where = whereAt(ranked, snapshot, network)
  const name = (index: number) => stopName(network, trip.pattern, index)
  const shown = where.kind === 'between' ? where.from : where.kind === 'waiting' ? 0 : where.stop
  const heard =
    where.kind === 'between'
      ? fill(words.labelBetween, { from: name(where.from), to: name(where.to) })
      : fill(words.labelAt, { stop: name(shown) })
  const colour = network.patterns.lines[pattern.line]?.colour ?? ''
  const [before, after] = words.at.split('{stop}')
  // Named by what it shows, "Most delayed 950R 77 min late at Slotspavillonen St." (WCAG 2.5.3), and
  // described by what it can't show, the headsign and the next stop.
  const detailId = useId()
  return (
    <>
      <Button
        touch={touch}
        ref={pillRef as Ref<HTMLButtonElement>}
        variant="outline"
        size="small"
        className={styles.pill}
        style={roomStyle(room)}
        aria-describedby={detailId}
        onClick={() => spotlightLatest(trip.key)}
      >
        {/* The spaces keep the words apart in the name; a flex row draws none of them. */}
        <span className={styles.content}>
          <span>{words.now}</span>{' '}
          <LineBadge line={badgeLine(colour, trip.mode)}>{trip.line}</LineBadge>{' '}
          <Delay minutes={delay / 60} />{' '}
          <span className={styles.where} data-latest-where="">
            {before}
            <span data-latest-stop="">{name(shown)}</span>
            {after}
          </span>
        </span>
      </Button>
      <span id={detailId} className={styles.detail}>
        {fill(words.detail, { line: trip.line, headsign: trip.headsign, where: heard })}
      </span>
    </>
  )
}

/** The pill's room as the style its CSS reads it by; none leaves it its words' width. */
const roomStyle = (room: number | undefined): CSSProperties | undefined =>
  room === undefined ? undefined : ({ '--latest-room': `${room}px` } as CSSProperties)

export interface LatestNowProps extends PillProps {
  /** The page's outcome now (./useLatest.ts); none with the delays off. */
  readonly latest: Latest | undefined
  readonly place: LatestPlace
}

/**
 * The Most delayed pill (docs/screens.md, "Most delayed"): the trip furthest behind its timetable right
 * now, or, naming no trip, that none is 3 min late or that no trip on the map sends them. Naming a
 * trip or none 3 min late, a press opens the Most delayed right now panel (./LatestPanel.tsx). None with
 * the delays off, while they have stopped coming or not come yet, or before the timetable has
 * loaded.
 * In the top bar's tools, or alone on a row of its own at the start under the bar; the top
 * bar chooses (./latestPlace.ts).
 */
export function LatestNow({ latest, place, room, pillRef }: LatestNowProps) {
  const { dictionary } = useI18n()
  const touch = useTouchTargets()
  const phone = usePhone()
  const words = dictionary.latest
  const snapshot = useSnapshot()
  const network = useNetwork(snapshot?.timetableVersion)
  // Delays that have stopped coming, or not come yet, take no pill in the bar: the Most delayed right now
  // panel says so when a rider opens it from a link.
  if (!latest || latest.kind === 'quiet' || !snapshot || !network) return null
  // The timetable before the snapshot's, still shown while it loads, may lack the trip's pattern.
  if (latest.kind === 'standout' && !network.patterns.patterns[latest.trips[0].trip.pattern])
    return null
  const pill = pillOf(latest, snapshot, network, words, touch, { room, pillRef })
  return place === 'bar' ? (
    pill
  ) : (
    <Surface variant={phone ? 'opaque' : 'glass'} className={styles.row}>
      {pill}
    </Surface>
  )
}

/** The pill for each outcome. */
function pillOf(
  latest: Latest,
  snapshot: Snapshot,
  network: Network,
  words: Words,
  touch: boolean,
  { room, pillRef }: PillProps,
): ReactNode {
  const line = (children: ReactNode) => (
    <Text
      ref={pillRef as Ref<HTMLParagraphElement>}
      variant="label"
      render={<p />}
      className={styles.line}
      style={roomStyle(room)}
    >
      {children}
    </Text>
  )
  switch (latest.kind) {
    case 'standout':
      return (
        <Standout
          touch={touch}
          ranked={latest.trips[0]}
          snapshot={snapshot}
          network={network}
          words={words}
          room={room}
          pillRef={pillRef}
        />
      )
    case 'calm':
      // Pressed, it opens the Most delayed right now panel on the latest trips, picking none.
      return (
        <Button
          touch={touch}
          ref={pillRef as Ref<HTMLButtonElement>}
          variant="outline"
          size="small"
          className={styles.pill}
          style={roomStyle(room)}
          onClick={() => spotlightLatest(undefined)}
        >
          {`${words.now} ${fill(words.atMost, { delay: signed(latest.delay, words) })}`}
        </Button>
      )
    case 'quiet':
      return null
    case 'none':
      return line(
        <>
          {words.now} <Delay minutes={null} /> · {words.noDelays}
        </>,
      )
  }
}
