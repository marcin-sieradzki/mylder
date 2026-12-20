// Rejseplanen's disruption messages as a stop's or a trip's answer carries them (docs/screens.md,
// "Stop panel", "Vehicle detail"): each message as received, with the kind its fields say, the
// modes it concerns and its validity as moments. The kind a card names and whether it is active or
// Later depend on the clock, so the browser reads them with `src/domain/disruption.ts`. Plain
// functions. No message is asked for on its own: the Disruptions screen lists SIRI-ET's
// cancellations instead.
import 'server-only'
import type { DisruptionFacts, DisruptionKind } from '../domain/disruption.ts'
import { MODES, type Mode } from '../timetable/format.ts'
import type { Stops } from '../timetable/stops.ts'
import { clockMoment } from '../timetable/time.ts'
import type { Message } from './rejseplanen/answers.ts'

/**
 * The one table that reads a message's kind from its fields, first match wins. Empty until the
 * first real answers show what each `category` and `priority` mean (no answer sends an icon
 * field we decode yet); until then every message's fields say Service notice.
 */
const KIND_RULES: readonly {
  readonly category?: string
  readonly priority?: number
  readonly kind: DisruptionKind
}[] = []

/** One message as Rejseplanen sent it, with its fields' kind, its modes and its validity. */
export interface Disruption extends DisruptionFacts {
  /** The modes it concerns, from its products, in the timetable's order. */
  readonly modes: readonly Mode[]
  readonly message: Message
}

/** The messages that name a stop, as the stop answers read them. */
export interface DisruptionList {
  readonly messages: readonly Disruption[]
}

/** The stops a message names: those it affects and where its stretch starts and ends. */
export const namedStops = (message: Message) => [
  ...(message.affectedStops?.StopLocation ?? []),
  ...(message.validFromStop ? [message.validFromStop] : []),
  ...(message.validToStop ? [message.validToStop] : []),
]

/** Whether a message names a stop, by the Stop's id, through any of its platforms. */
export const namesStop = (message: Message, stops: Stops, stopId: string): boolean =>
  namedStops(message).some(({ extId }) => stops.stopForPlatform(extId)?.id === stopId)

/** A message's kind from its structured fields only: what the table says, else a service notice. */
function fieldsKindOf(message: Message): DisruptionKind {
  const rule = KIND_RULES.find(
    ({ category, priority }) =>
      (category === undefined || category === message.category) &&
      (priority === undefined || priority === message.priority),
  )
  return rule?.kind ?? 'service-notice'
}

/**
 * Each mode's product classes (docs/live-data.md, "Products"): every train class is Train, and
 * express, night and harbour buses are Bus.
 */
const MODE_PRODUCTS: Readonly<Record<Mode, number>> = {
  bus: 32 | 64 | 128 | 512,
  metro: 1024,
  's-tog': 16,
  train: 1 | 2 | 4 | 8,
  'light-rail': 2048,
}

/** The modes a message's products concern, in the timetable's order: none when it gives none. */
export const modesOf = (products: number | undefined): Mode[] =>
  products === undefined ? [] : MODES.filter((mode) => (products & MODE_PRODUCTS[mode]) !== 0)

/** A message with its fields' kind, its modes and its validity, read in the timetable's zone. */
export function disruptionOf(message: Message, timezone: string): Disruption {
  const from = clockMoment(message.sDate, message.sTime, timezone)
  const to = clockMoment(message.eDate, message.eTime, timezone)
  return {
    fieldsKind: fieldsKindOf(message),
    modes: modesOf(message.products),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(message.act === undefined ? {} : { act: message.act }),
    message,
  }
}
