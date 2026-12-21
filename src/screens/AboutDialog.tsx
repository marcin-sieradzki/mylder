'use client'

import { Dialog, FactList, Kbd, Link, Section, Text, VehicleDotLabel } from '@mylder/perron'
import type { ClientDictionary } from '../i18n/dictionary'
import { useI18n } from '../i18n/useI18n'
import { useAircraftProvider } from '../map/aircraft'
import { delaysOn, useSnapshot } from '../map/live'
import { timezoneOf, useNetwork } from '../map/timetable'
import { clockTime } from '../timetable/time'
import type { Snapshot } from '../tracker/index'
import { aboutDialog, useAboutOpen } from './about'
import styles from './AboutDialog.module.css'
import { compose } from './compose'
import {
  aircraftCredit,
  CC_BY,
  DELAYS_PUBLISHER,
  MAP_STYLE_LICENCE,
  ODBL,
  OPENFREEMAP,
  OPENMAPTILES,
  OPENSTREETMAP,
  RECORDINGS,
  REJSEPLANEN,
} from './credits'
import { dayOf } from './wording'

type Words = ClientDictionary['about']

/** The three data states a vehicle can be in, in their order, each with its sentence's key. */
const STATES = [
  ['estimated', 'estimated'],
  ['timetable-only', 'timetableOnly'],
  ['no-signal', 'noSignal'],
] as const

/**
 * SIRI-ET's delays as a source, with the moment their latest message came, when they are on;
 * none when they are off.
 */
function delaysOf(snapshot: Snapshot, timezone: string, dictionary: ClientDictionary) {
  if (!delaysOn(snapshot)) return undefined
  const words = dictionary.about.status
  const { lastMessage } = snapshot.updates
  return lastMessage === undefined
    ? words.delaysNotYet
    : words.delaysUpdated.replace('{time}', clockTime(lastMessage, timezone, { seconds: true }))
}

/** The page's status from the snapshot (docs/screens.md, "The About dialog"). */
function PageStatus({ snapshot }: { snapshot: Snapshot | undefined }) {
  const { dictionary } = useI18n()
  const timezone = timezoneOf(useNetwork(snapshot?.timetableVersion))
  const status = dictionary.about.status
  if (!snapshot) return <FactList items={[{ label: status.source }]} />
  const delays = delaysOf(snapshot, timezone, dictionary)
  return (
    <>
      <Text render={<p />}>{dictionary.onTimetable.note}</Text>
      <FactList
        items={[
          { label: status.source, value: dictionary.onTimetable.source },
          ...(delays ? [{ label: status.delays, value: delays }] : []),
          {
            label: status.updates,
            value: status.every.replace(
              '{interval}',
              dictionary.interval.seconds.replace('{n}', String(snapshot.pollInterval)),
            ),
          },
          {
            label: status.store,
            value: snapshot.store === 'ok' ? status.storeOk : status.storeUnavailable,
          },
        ]}
      />
    </>
  )
}

/** The aircraft's credit for the provider that answered, beside the map's; none without any. */
function AircraftCredit({ words }: { words: Words['credits'] }) {
  const { dictionary } = useI18n()
  const provider = useAircraftProvider()
  if (!provider) return null
  const credit = aircraftCredit(provider)
  const contributors = dictionary.credit.contributors.replace('{name}', credit.name)
  return (
    <Text render={<p />}>
      {credit.odbl
        ? compose(words.aircraft, {
            source: <Link href={credit.href}>{contributors}</Link>,
            licence: <Link href={ODBL}>ODbL</Link>,
          })
        : compose(words.aircraftFrom, {
            source: <Link href={credit.href}>{credit.name}</Link>,
          })}
    </Text>
  )
}

/**
 * For planes replayed from a recording, as in the demo: that they are recorded adsb.lol data, and
 * where the recording is open under the same licence.
 */
function RecordedAircraft({ words }: { words: Words['credits'] }) {
  if (useAircraftProvider() !== 'recording') return null
  return (
    <Text render={<p />}>
      {compose(words.recording, {
        recordings: <Link href={RECORDINGS}>{words.recordings}</Link>,
      })}
    </Text>
  )
}

/** On close, the focus goes back to what opened the dialog, the About button or the credit. */
const returnFocus = () => aboutDialog.opener() ?? true

/**
 * The About dialog (docs/screens.md, "The About dialog"), opened from the top bar's About button
 * and the corner credit's Rejseplanen link: what Mylder is, the full terms and credits, the data
 * states' sentences, the page's status and the keys.
 */
export function AboutDialog() {
  const { lang, dictionary } = useI18n()
  const open = useAboutOpen()
  const snapshot = useSnapshot()
  const words = dictionary.about
  const prepared = snapshot?.status.timetable.prepared
  const delays = delaysOn(snapshot)
  return (
    <Dialog
      title={words.title}
      description={words.description}
      open={open}
      onClose={() => aboutDialog.close()}
      finalFocus={returnFocus}
    >
      <div className={styles.body}>
        <Text render={<p />}>{words.honest}</Text>
        <Text render={<p />}>{words.nonCommercial}</Text>
        <Section title={words.credits.title}>
          <Text render={<p />}>
            {compose(dictionary.onTimetable.transit, {
              rejseplanen: <Link href={REJSEPLANEN}>Rejseplanen</Link>,
              licence: <Link href={CC_BY}>CC BY 4.0</Link>,
              date: prepared ? dayOf(prepared, lang) : '—',
            })}
          </Text>
          {delays ? (
            <Text render={<p />}>
              {words.credits.delays.replace('{company}', DELAYS_PUBLISHER)}
            </Text>
          ) : null}
          <Text render={<p />}>
            {compose(words.credits.map, {
              openStreetMap: <Link href={OPENSTREETMAP}>{dictionary.credit.openStreetMap}</Link>,
              odbl: <Link href={ODBL}>ODbL</Link>,
              openMapTiles: <Link href={OPENMAPTILES}>OpenMapTiles</Link>,
              openFreeMap: <Link href={OPENFREEMAP}>OpenFreeMap</Link>,
            })}
          </Text>
          <Text render={<p />}>{words.credits.buildings}</Text>
          <AircraftCredit words={words.credits} />
          <RecordedAircraft words={words.credits} />
          <Text render={<p />} emphasis="secondary">
            {compose(words.credits.style, {
              licence: <Link href={MAP_STYLE_LICENCE}>{words.credits.styleLicence}</Link>,
            })}
          </Text>
        </Section>
        <Section title={words.states.title}>
          <ul className={styles.states}>
            {STATES.map(([state, key]) => (
              <li key={state}>
                <VehicleDotLabel variant={state} /> <Text>{words.states[key]}</Text>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={words.status.title}>
          <PageStatus snapshot={snapshot} />
        </Section>
        <Section title={words.keys.title}>
          <ul className={styles.keys}>
            <li>
              <Text>{compose(words.keys.zoom, { plus: <Kbd>+</Kbd>, minus: <Kbd>−</Kbd> })}</Text>
            </li>
            <li>
              <Text>
                {compose(words.keys.pan, {
                  left: <Kbd>←</Kbd>,
                  right: <Kbd>→</Kbd>,
                  up: <Kbd>↑</Kbd>,
                  down: <Kbd>↓</Kbd>,
                })}
              </Text>
            </li>
            <li>
              <Text>
                {compose(words.keys.turn, {
                  shift: <Kbd>{words.keys.shift}</Kbd>,
                  left: <Kbd>←</Kbd>,
                  right: <Kbd>→</Kbd>,
                })}
              </Text>
            </li>
            <li>
              <Text>
                {compose(words.keys.tilt, {
                  shift: <Kbd>{words.keys.shift}</Kbd>,
                  up: <Kbd>↑</Kbd>,
                  down: <Kbd>↓</Kbd>,
                })}
              </Text>
            </li>
            <li>
              <Text>{compose(words.keys.close, { esc: <Kbd>Esc</Kbd> })}</Text>
            </li>
            <li>
              <Text>{words.keys.pause}</Text>
            </li>
          </ul>
        </Section>
      </div>
    </Dialog>
  )
}
