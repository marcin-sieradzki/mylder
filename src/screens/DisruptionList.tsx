'use client'

import { LineBadge, Section, Text } from '@mylder/perron'
import { DisruptionCard } from '@mylder/perron/patterns'
import { useId, useMemo, type ReactNode } from 'react'
import type { DataCard } from '../domain/data-cards'
import type { ClientDictionary } from '../i18n/dictionary'
import { intlLocale, type Lang } from '../i18n/lang'
import { useI18n } from '../i18n/useI18n'
import { useDataCards } from '../map/disruptions'
import { useSnapshot } from '../map/live'
import { timezoneOf, useNetwork } from '../map/timetable'
import { useHiddenModes } from '../map/view'
import type { Mode } from '../timetable/format'
import type { Network } from '../timetable/network'
import { clockTime } from '../timetable/time'
import type { SnapshotTrip } from '../tracker/index'
import { cancellationsOf, type SkippedCalls } from './cancellations'
import { badgeLine } from './departureRow'
import styles from './DisruptionList.module.css'
import { OpenTrip } from './OpenTrip'
import { stopName } from './patternStops'
import { fill } from './vehicleLabel'
import { dayOf } from './wording'

type Words = ClientDictionary['disruptions']

/** A data card's sentence, with its time on the timetable's clock or its date in the language. */
function sentenceOf(card: DataCard, words: Words['dataCards'], lang: Lang, timezone: string) {
  const at = (moment: number) => clockTime(moment, timezone)
  switch (card.kind) {
    case 'paused':
      return card.resumes === undefined
        ? words.pausedNoDate
        : words.paused.replace('{date}', dayOf(card.resumes, lang))
    case 'no-answer':
      return words.noAnswer.replace('{time}', at(card.since))
    case 'mode-quiet':
      // The snapshot's modes are the timetable's.
      return words.modeQuiet[card.mode as Mode].replace('{time}', at(card.since))
    case 'updates-stale':
      return card.since === undefined
        ? words.updatesNever
        : words.updatesStale.replace('{time}', at(card.since))
  }
}

/**
 * Mylder's own data cards (docs/screens.md, "Disruptions"), first in the list and marked as
 * Mylder's: each a data feed card whose title says what is missing and since when.
 */
function DataCards({ timezone }: { timezone: string }) {
  const { lang, dictionary } = useI18n()
  const words = dictionary.disruptions.dataCards
  const cards = useDataCards()
  if (cards.length === 0) return null
  return (
    <ul aria-label={words.title} className={styles.cards}>
      {cards.map((card) => (
        <DisruptionCard
          key={card.kind === 'mode-quiet' ? `${card.kind}-${card.mode}` : card.kind}
          render={<li />}
          severity="data"
          title={sentenceOf(card, words, lang, timezone)}
        >
          <Text variant="caption" emphasis="secondary" render={<p />}>
            {words.mine}
          </Text>
        </DisruptionCard>
      ))}
    </ul>
  )
}

interface RowProps {
  readonly trip: SnapshotTrip
  readonly network: Network
  /** The line under the destination, and the button's name, which says what the row says. */
  readonly detail: string
  readonly label: string
}

/**
 * A cancellation's row: its line badge and its destination over what is cancelled, a tap away from
 * its trip.
 */
function Row({ trip, network, detail, label }: RowProps) {
  const pattern = network.patterns.patterns[trip.pattern]
  const colour = (pattern && network.patterns.lines[pattern.line]?.colour) ?? ''
  return (
    <li className={styles.row}>
      <OpenTrip
        departure={{ trip: trip.key, mode: trip.mode, line: trip.line, headsign: trip.headsign }}
        label={label}
      />
      <LineBadge line={badgeLine(colour, trip.mode)}>{trip.line}</LineBadge>
      <span className={styles.rowWords}>
        <Text variant="body-sm" render={<span />}>
          {trip.headsign}
        </Text>
        <Text variant="caption" emphasis="secondary" render={<span />}>
          {detail}
        </Text>
      </span>
    </li>
  )
}

interface ListProps {
  readonly title: string
  readonly children: ReactNode
}

/** A titled list of rows, named by its heading. */
function Rows({ title, children }: ListProps) {
  const heading = useId()
  return (
    <Section title={title} slotProps={{ title: { id: heading } }} className={styles.section}>
      <ul aria-labelledby={heading} className={styles.rows}>
        {children}
      </ul>
    </Section>
  )
}

/**
 * The Disruptions tab (docs/screens.md, "Disruptions"): Mylder's own data cards, then SIRI-ET's
 * cancellations from the snapshot, after the filters: the trips cancelled whole, then the trips
 * that skip stops ahead of them, each row opening its trip, and a source line with when SIRI-ET's
 * last message came. With the delays off, which bring the cancellations, one sentence says so.
 */
export function DisruptionList() {
  const { lang, dictionary } = useI18n()
  const words = dictionary.disruptions
  const snapshot = useSnapshot()
  const network = useNetwork(snapshot?.timetableVersion)
  const timezone = timezoneOf(network)
  const hidden = useHiddenModes()
  const cancellations = useMemo(
    () => (snapshot ? cancellationsOf(snapshot.trips, hidden) : undefined),
    [snapshot, hidden],
  )
  const stops = useMemo(
    () => new Intl.ListFormat(intlLocale(lang), { type: 'conjunction' }),
    [lang],
  )

  const sentence = (text: string) => (
    <Text variant="body-sm" emphasis="secondary" render={<p />} className={styles.sentence}>
      {text}
    </Text>
  )

  if (!snapshot || !network || !cancellations) {
    return (
      <div className={styles.list}>
        <DataCards timezone={timezone} />
        {sentence(words.loading)}
      </div>
    )
  }

  const { updates } = snapshot
  const titleOf = (trip: SnapshotTrip) =>
    fill(dictionary.vehicle.title, {
      mode: dictionary.modes[trip.mode],
      line: trip.line,
      headsign: trip.headsign,
    })
  const skipped = ({ trip, skipped: calls }: SkippedCalls) =>
    stops.format(calls.map((index) => stopName(network, trip.pattern, index)))
  const due = (trip: SnapshotTrip) => {
    const next = trip.next[0]
    return next
      ? fill(words.tripDue, {
          stop: stopName(network, trip.pattern, next.index),
          time: clockTime(next.time, timezone),
        })
      : ''
  }
  const none = cancellations.trips.length + cancellations.calls.length === 0

  return (
    <div className={styles.list}>
      <DataCards timezone={timezone} />
      {updates.kind === 'off' ? sentence(words.off) : none ? sentence(words.none) : null}
      {cancellations.trips.length > 0 ? (
        <Rows title={words.trips}>
          {cancellations.trips.map((trip) => (
            <Row
              key={trip.key}
              trip={trip}
              network={network}
              detail={due(trip)}
              label={fill(words.tripLabel, { title: titleOf(trip) })}
            />
          ))}
        </Rows>
      ) : null}
      {cancellations.calls.length > 0 ? (
        <Rows title={words.calls}>
          {cancellations.calls.map((each) => (
            <Row
              key={each.trip.key}
              trip={each.trip}
              network={network}
              detail={fill(words.skips, { stops: skipped(each) })}
              label={fill(words.callsLabel, { title: titleOf(each.trip), stops: skipped(each) })}
            />
          ))}
        </Rows>
      ) : null}
      {updates.kind !== 'off' && updates.lastMessage !== undefined ? (
        <div className={styles.footer}>
          <Text variant="caption" emphasis="secondary" render={<p />}>
            {fill(words.source, { time: clockTime(updates.lastMessage, timezone) })}
          </Text>
        </div>
      ) : null}
    </div>
  )
}
