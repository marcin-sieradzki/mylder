// What the Disruptions tab reads besides the snapshot's trips: Mylder's own data cards.
import 'client-only'
import { dataCards, type DataCard } from '../domain/data-cards.ts'
import { usePollMoment, useSnapshot } from './live.ts'

/**
 * Mylder's own data cards (src/domain/data-cards.ts), read from the live snapshot at the server's
 * clock when the latest poll landed, so a card appears and clears with the polls; before the
 * first poll, at the snapshot's own moment. None before a snapshot has landed.
 */
export function useDataCards(): readonly DataCard[] {
  const snapshot = useSnapshot()
  const polled = usePollMoment()
  return snapshot ? dataCards(snapshot, polled ?? snapshot.fetched) : []
}
