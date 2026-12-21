// Mylder's own data cards, as docs/screens.md ("Disruptions") gives them: data gaps reported in
// the Disruptions list like any other disruption, first and marked as Mylder's. Read from the
// snapshot at a moment, so a card appears and clears by the clock between polls. Times are
// milliseconds since the epoch.
import { feedFresh } from './data-state.ts'

/** One of Mylder's own cards, as codes and times; the screen writes the words. */
export type DataCard =
  /** SIRI-ET's delays, since the feed's last message, or with no time when none has come. */
  { readonly kind: 'updates-stale'; readonly since?: number }

/** What the cards read of a snapshot: SIRI-ET's update feed, where it comes from and its last message. */
export interface DataCardFacts {
  readonly updates?: {
    readonly kind: 'off' | 'siri' | 'recording'
    readonly lastMessage?: number
  }
}

/**
 * The cards at a moment: the delays' card while SIRI-ET's feed is on and quiet, no message for
 * 5 min or none yet (docs/data-states.md, rule 3); none otherwise.
 */
export function dataCards({ updates }: DataCardFacts, now: number): DataCard[] {
  if (!updates || updates.kind === 'off' || feedFresh(updates.lastMessage, now)) return []
  const since = updates.lastMessage
  return [{ kind: 'updates-stale', ...(since === undefined ? {} : { since }) }]
}
