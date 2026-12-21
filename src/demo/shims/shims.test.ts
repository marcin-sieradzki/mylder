import { describe, expect, it } from 'vitest'
import { join } from './path.ts'

describe("the worker's stand-ins for Node", () => {
  it('join path segments with one slash between them', () => {
    expect(join('/', 'public', 'timetable')).toBe('/public/timetable')
    expect(join('timetable/', '/manifest.json')).toBe('timetable/manifest.json')
  })
})
