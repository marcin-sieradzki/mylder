'use client'

import { useSyncExternalStore } from 'react'
import { PHONE_QUERY } from '../map/highlight'

/** One shared MediaQueryList per layout choice. The server renders the desktop default. */
function mediaQuery(query: string) {
  let list: MediaQueryList | undefined
  const get = () => (list ??= typeof matchMedia === 'function' ? matchMedia(query) : undefined)
  const subscribe = (changed: () => void) => {
    const media = get()
    media?.addEventListener('change', changed)
    return () => media?.removeEventListener('change', changed)
  }
  const matches = () => get()?.matches ?? false
  return function useMatches() {
    return useSyncExternalStore(subscribe, matches, () => false)
  }
}

export const usePhone = mediaQuery(PHONE_QUERY)
/** Preserve the table's outer insets and the map scale at the smallest phone widths. */
export const useNarrowPhone = mediaQuery('(max-width: 359.98px)')
/** A wide touchscreen needs the same target sizes as a phone. */
export const useTouchTargets = mediaQuery(`${PHONE_QUERY}, (pointer: coarse)`)
