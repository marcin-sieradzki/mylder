import type { Mode } from '../timetable/format'

/** Small wayfinding symbols paired with the localized mode names. */
const paths: Record<Mode, string> = {
  bus: 'M5 18V6Q5 3 8 3H16Q19 3 19 6V18ZM5 7H19M5 13H19M8 16H9M15 16H16M7 18V21M17 18V21M3 8V11M21 8V11',
  metro: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M7 16V8L12 14L17 8V16',
  's-tog': 'M12 1L23 12L12 23L1 12ZM15 8H11a2 2 0 0 0 0 4H13a2 2 0 0 1 0 4H9',
  train:
    'M5 14V7Q5 3 12 3T19 7V14Q19 18 15 18H9Q5 18 5 14ZM5 7H19M5 12H19M12 7V12M8 15H9M15 15H16M9 18L6 21M15 18L18 21',
  'light-rail':
    'M6 17V8Q6 6 8 6H16Q18 6 18 8V17ZM6 13H18M12 6L9 3L15 1M9 17L6 21M15 17L18 21M8 20H16',
}

export function ModeIcon({ mode }: { mode: Mode }) {
  return (
    <svg
      aria-hidden="true"
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[mode]} />
    </svg>
  )
}
