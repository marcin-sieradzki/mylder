import { describe, expect, it } from 'vitest'
import da from './da.json'
import en from './en.json'

/** Every key path in a dictionary, such as `home.heading`, with its value. */
function entries(dictionary: object, prefix = ''): [string, unknown][] {
  return Object.entries(dictionary).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? entries(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]],
  )
}

describe('dictionaries', () => {
  it('give Danish every English key and no other', () => {
    const keys = (dictionary: object) =>
      entries(dictionary)
        .map(([key]) => key)
        .sort()
    expect(keys(da)).toEqual(keys(en))
  })

  it('say an Estimated position is not GPS, wherever they explain it', () => {
    // Mylder has no GPS until Rejseplanen's journeyPos arrives (#254): the Estimated label, its
    // line in the vehicle panel, its sentence in How sure are we? and in About say so.
    const estimated = (dictionary: typeof en) => [
      dictionary.vehicle.estimated,
      dictionary.trip.estimatedDelay,
      dictionary.pulse.states.estimated,
      dictionary.about.states.estimated,
    ]
    for (const words of estimated(en)) expect(words).toMatch(/not GPS|No GPS/)
    for (const words of estimated(da)) expect(words).toMatch(/ikke GPS|Ingen GPS/)
  })

  it('call the map live from timetables and delays, never a live position', () => {
    const page = (dictionary: typeof en) => [
      dictionary.meta.title,
      dictionary.meta.description,
      dictionary.map.label,
      dictionary.about.description,
    ]
    for (const words of [...page(en), ...page(da)]) {
      expect(words).not.toMatch(/live ?map|livekort|live positions?|livepositioner/i)
    }
    for (const words of [en.meta.description, en.about.description])
      expect(words).toMatch(/not GPS/)
    for (const words of [da.meta.description, da.about.description]) {
      expect(words).toMatch(/ikke GPS/)
    }
  })

  it('hold a non-empty string at every key', () => {
    const empty = [...entries(en), ...entries(da)]
      .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
      .map(([key]) => key)
    expect(empty).toEqual([])
  })
})
