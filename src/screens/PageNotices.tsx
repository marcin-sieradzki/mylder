'use client'

import { usePhone } from './usePhone'
import { Alert, type AlertProps } from '@mylder/perron'
import type { ClientDictionary } from '../i18n/dictionary'
import type { Lang } from '../i18n/lang'
import { useI18n } from '../i18n/useI18n'
import { useAircraftProvider } from '../map/aircraft'
import { useSnapshot } from '../map/live'
import { usePageNotices, type PageNotice } from '../map/notices'
import { timezoneOf, useNetwork } from '../map/timetable'
import { clockTime } from '../timetable/time'
import styles from './PageNotices.module.css'
import { dayOf } from './wording'

/** One notice's sentences. */
function wordsOf(
  notice: PageNotice,
  { dictionary, lang }: { dictionary: ClientDictionary; lang: Lang },
  timezone: string,
): string {
  const words = dictionary.notices
  switch (notice.kind) {
    case 'disconnected': {
      const since = clockTime(notice.since, timezone)
      return notice.lastData === undefined
        ? words.disconnectedNoData.replace('{since}', since)
        : words.disconnected
            .replace('{since}', since)
            .replace('{data}', clockTime(notice.lastData, timezone, { seconds: true }))
    }
    case 'timetable':
      return (notice.ended ? words.timetableEnded : words.timetableEnds).replace(
        '{date}',
        dayOf(notice.last, lang),
      )
  }
}

/** Each notice's intent: what the page can't do is a warning. */
const COLOURS: Record<PageNotice['kind'], AlertProps['color']> = {
  disconnected: 'warning',
  timetable: 'warning',
}

/**
 * The page notices (docs/screens.md, "Page notices"), as alerts at the top of the map, above
 * every panel: Disconnected, then the timetable notice, and a banner for planes replayed from a
 * recording, as in the demo, which says so.
 */
export function PageNotices() {
  const compact = usePhone()
  const i18n = useI18n()
  const list = usePageNotices()
  const recorded = useAircraftProvider() === 'recording'
  // Every time reads on the timetable's clock, as the top bar's does.
  const timezone = timezoneOf(useNetwork(useSnapshot()?.timetableVersion))
  if (list.length === 0 && !recorded) return null
  return (
    <div className={styles.notices}>
      {list.map((notice) => (
        <Alert
          compact={compact}
          key={notice.kind}
          color={COLOURS[notice.kind]}
          className={styles.notice}
        >
          {wordsOf(notice, i18n, timezone)}
        </Alert>
      ))}
      {recorded ? (
        <Alert compact={compact} key="aircraft" color="info" className={styles.notice}>
          {i18n.dictionary.notices.aircraftRecorded}
        </Alert>
      ) : null}
    </div>
  )
}
