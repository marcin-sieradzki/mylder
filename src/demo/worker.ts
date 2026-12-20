/// <reference types="vite/types/importMeta.d.ts" />
// The GitHub Pages demo's tracker (ADR 0013, as ADR 0020 amends it), in a Web Worker: the demo's
// routes, reading the SIRI-ET recording's timetable and messages from the folder the demo serves
// beside this script, and the planes from the weekday recording's aircraft answers, bundled into
// this script, answering the page's asks.
import './shims/process.ts'
import clock from '../../recordings/siri-et/clock.json'
import { remember } from '../tracker/remember.ts'
import { unavailable } from '../tracker/cdn-answer.ts'
import { bundledFiles } from '../tracker/recording/layer.ts'
import type { RouteAnswer, RouteAsk } from './protocol.ts'
import { demoRoutes } from './routes.ts'

/** The SIRI-ET recording's folder, which `scripts/demo/build.ts` copies beside this script. */
const RECORDING = 'siri-et'

const beside = async (path: string) => {
  const response = await fetch(new URL(`${RECORDING}/${path}`, self.location.href))
  if (!response.ok) throw new Error(`${response.status} for the ${RECORDING} recording's ${path}`)
  return response
}

// The messages' gzipped bytes, about 4.6 MB, fetched once and unzipped afresh for each pass.
const messages = remember(() => beside('messages.jsonl.gz').then((response) => response.blob()))

const route = demoRoutes({
  read: async (file) => (await beside(`timetable/${file}`)).text(),
  updates: {
    folder: RECORDING,
    start: Date.parse(clock.start),
    messages: async () => (await messages()).stream(),
  },
  // Whatever the folder holds when the demo is built: a few minutes of answers, small enough
  // compressed to ride in this script rather than be fetched beside it.
  aircraft: {
    dir: '../../recordings/weekday',
    files: bundledFiles(
      import.meta.glob('../../recordings/weekday/aircraft/*.json', {
        eager: true,
        import: 'default',
      }),
    ),
  },
})

self.addEventListener('message', async (event: MessageEvent<RouteAsk>) => {
  const { id, path } = event.data
  let response: Response
  try {
    response = await route(path)
  } catch (error) {
    // Every route answers its own failures; this is for one that slipped through.
    response = unavailable(error, `route ${path}`)
  }
  const answer: RouteAnswer = {
    id,
    status: response.status,
    headers: [...response.headers],
    body: await response.text(),
  }
  self.postMessage(answer)
})
