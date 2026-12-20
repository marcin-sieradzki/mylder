# Demo

Runs in a Web Worker in the browser, in the GitHub Pages demo only (ADR 0013, as ADR 0020 amends it). The server's tracker on the timetable source with the SIRI-ET reader over the `siri-et` recording's messages, on that recording's timetable and at its clock, and the aircraft source on the weekday recording's planes, each in a loop, answering the routes the page asks for.

- `routes.ts`: the demo's routes, which build the tracker and the aircraft source at the first ask and answer a route's path as `app/api/` does. The tracker runs in passes: each starts at the recording's start (its `clock.json`), on a fresh store and reader that read its messages as the clock reaches them, and a pass that has read the last message gives way to a new one at the first ask a minute (`PASS_TAIL`) after it, well before the feed would read as quiet. The page sees the snapshot's time go back to 09:00:03 then, and every dot jump back with it. The planes replay a recording's aircraft answers in a loop of their own (`docs/aircraft.md`, "The demo").
- `worker.ts`: the worker's entry, which fetches the recording's timetable and `messages.jsonl.gz` (about 4.6 MB, fetched once and unzipped a line at a time as each pass reads it, `src/siri-et/replay.ts`) from `siri-et/` beside its script, bundles the weekday recording's aircraft answers, and answers the page's messages; `protocol.ts` is what they say, which `src/map/routes.ts` sends from the page.
- `shims/`: the stand-ins for the Node built-ins the tracker's modules import, which `scripts/demo/worker.config.ts` puts in their place.

The worker imports the tracker through `src/tracker/layer.ts`, `route-answers.ts` and `source-kind.ts`, which build no source's client, so it bundles none but the timetable source's: no simulated Rejseplanen (`scripts/demo/worker.test.ts`). Nothing but the aircraft folder and the recording's `clock.json` is bundled into it.

The snapshot names the timetable source with recorded updates, so no banner names the transit's source, as on production; the planes' banner says they are recorded.

`npm run demo` builds the demo into `out/` (`scripts/demo/build.ts`), copying the recording into `out/siri-et/` in place of the deployed timetable, `npm run demo:serve` serves it as Pages will, at http://localhost:4175/mylder/, and `npm run test:e2e:demo` runs its end-to-end tests against that.
