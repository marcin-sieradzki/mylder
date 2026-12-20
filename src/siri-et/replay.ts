// A SIRI-ET recording's messages (recordings/siri-et/README.md) read from a stream of its gzipped
// `messages.jsonl.gz` as a clock reaches them, with no file system: the demo's worker fetches the
// recording beside its script (ADR 0013, as ADR 0020 amends it). Each line is unzipped only when
// its turn comes, so the 114 MB of XML is never held whole, only the gzipped bytes the stream
// comes from.
import type { SiriEtMessage } from './reader.ts'

/** One line of a recording as its message. */
export function messageOf(line: string): SiriEtMessage {
  const { dataset, receivedAt, body } = JSON.parse(line) as Record<string, string>
  return { dataset, receivedAt: Date.parse(receivedAt), body }
}

/** A recording's messages as a clock reaches them. */
export interface StreamedReplay {
  /**
   * The messages received up to `now` that no earlier call gave, in order. Calls take their turn,
   * so one made before another has finished gives what that one left.
   */
  readonly due: (now: number) => Promise<SiriEtMessage[]>
  /** When its last message was received, once every message has been given; undefined before. */
  readonly ended: () => number | undefined
}

/** The non-empty lines of a gzipped stream, unzipped as they are read. */
async function* linesOf(gzipped: ReadableStream<BufferSource>): AsyncGenerator<string> {
  const text = gzipped
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(new TextDecoderStream())
    .getReader()
  let held = ''
  for (let read = await text.read(); !read.done; read = await text.read()) {
    held += read.value
    let from = 0
    for (let end = held.indexOf('\n'); end >= 0; end = held.indexOf('\n', from)) {
      if (end > from) yield held.slice(from, end)
      from = end + 1
    }
    held = held.slice(from)
  }
  if (held.length > 0) yield held
}

/** The messages of the gzipped recording `open` gives, read as a clock reaches them. */
export function streamedReplay(
  open: () => ReadableStream<BufferSource> | Promise<ReadableStream<BufferSource>>,
): StreamedReplay {
  let lines: AsyncGenerator<string> | undefined
  let pending: SiriEtMessage | undefined
  let last: number | undefined
  let done = false
  const next = async (): Promise<SiriEtMessage | undefined> => {
    lines ??= linesOf(await open())
    const line = await lines.next()
    if (line.done) {
      done = true
      return undefined
    }
    const message = messageOf(line.value)
    last = message.receivedAt
    return message
  }
  let turn: Promise<unknown> = Promise.resolve()
  return {
    due(now) {
      const run = turn.then(async () => {
        const due: SiriEtMessage[] = []
        if (done) return due
        for (pending ??= await next(); pending && pending.receivedAt <= now; ) {
          due.push(pending)
          pending = await next()
        }
        return due
      })
      turn = run.catch(() => undefined)
      return run
    },
    ended: () => (done ? last : undefined),
  }
}
