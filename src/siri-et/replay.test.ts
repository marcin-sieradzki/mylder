import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { streamedReplay } from './replay'

// A recording's messages read from a gzipped stream as a clock reaches them, as the demo's worker
// reads the SIRI-ET recording it fetches (src/demo/README.md).

const line = (dataset: string, receivedAt: string, body: string) =>
  JSON.stringify({ dataset, receivedAt, body })

const lines = [
  line('788', '2026-10-31T08:00:03.761Z', '<a/>'),
  line('801', '2026-10-31T08:00:05.000Z', '<b/>'),
  line('788', '2026-10-31T08:01:00.000Z', '<c/>'),
]

/** The lines gzipped, delivered a few bytes at a time, so a line spans several chunks. */
const gzipped =
  (text: string, chunk = 7) =>
  () => {
    const bytes = new Uint8Array(gzipSync(text))
    let at = 0
    return new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(controller) {
        if (at >= bytes.length) return controller.close()
        controller.enqueue(bytes.slice(at, (at += chunk)))
      },
    })
  }

describe('a replay of gzipped messages', () => {
  it('gives the messages received by each moment that no earlier call gave, in order', async () => {
    const replay = streamedReplay(gzipped(lines.join('\n') + '\n'))
    expect(await replay.due(Date.parse('2026-10-31T08:00:00Z'))).toEqual([])
    expect(await replay.due(Date.parse('2026-10-31T08:00:05Z'))).toEqual([
      { dataset: '788', receivedAt: Date.parse('2026-10-31T08:00:03.761Z'), body: '<a/>' },
      { dataset: '801', receivedAt: Date.parse('2026-10-31T08:00:05.000Z'), body: '<b/>' },
    ])
    expect(await replay.due(Date.parse('2026-10-31T08:00:59Z'))).toEqual([])
    expect(await replay.due(Date.parse('2026-10-31T09:00:00Z'))).toEqual([
      { dataset: '788', receivedAt: Date.parse('2026-10-31T08:01:00.000Z'), body: '<c/>' },
    ])
  })

  it('says when its last message was received once it has given them all, and not before', async () => {
    // No newline after the last line, and a blank line between, as a hand-cut file may have.
    const replay = streamedReplay(gzipped([lines[0], '', lines[1], lines[2]].join('\n')))
    await replay.due(Date.parse('2026-10-31T08:00:30Z'))
    expect(replay.ended()).toBeUndefined()
    expect(await replay.due(Date.parse('2026-10-31T08:01:00Z'))).toHaveLength(1)
    expect(replay.ended()).toBe(Date.parse('2026-10-31T08:01:00.000Z'))
    expect(await replay.due(Date.parse('2026-10-31T10:00:00Z'))).toEqual([])
  })

  it('gives each message once when asked again before an earlier ask has finished', async () => {
    const replay = streamedReplay(gzipped(lines.join('\n')))
    const now = Date.parse('2026-10-31T09:00:00Z')
    const [first, second] = await Promise.all([replay.due(now), replay.due(now)])
    expect([...first, ...second].map(({ body }) => body)).toEqual(['<a/>', '<b/>', '<c/>'])
  })
})
