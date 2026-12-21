# Testing seams

Where Mylder's tests cut in, what each cut replays or fakes, and what a good test looks like. Fewer seams, placed higher, mean more of the real code runs in every test. There are three seams: the aircraft feed's recorded `HttpClient` layer, the tracker's clock, and the SIRI-ET message stream below the listener's AMQP connection. Switches in the environment set them for a running build (`MYLDER_SOURCE` and `MYLDER_TIMETABLE_FROM` for the transit's timetable, `MYLDER_UPDATES` for SIRI-ET, `MYLDER_AIRCRAFT_SOURCE` for the aircraft).

The tracker has one source, the timetable ([ADR 0020](adr/0020-mylder-drops-the-rejseplanen-api.md)): it calls no transit API, so its transit needs no seam of its own, only a timetable and a clock.

## The seams

### 1. The aircraft feed: a recorded `HttpClient` layer

The aircraft feed (`docs/aircraft.md`) reaches adsb.lol and adsb.fi through Effect's `HttpClient` service. Live, that is `FetchHttpClient.layer`. In tests it is `RecordedHttpClient.layer(RECORDED_AIRCRAFT, dir)`, built with `HttpClient.make` through the tracker's one door to Effect's HTTP module, `src/tracker/http.ts`: for each request it asks the API's description which folder the URL calls, takes the next file of that folder in call order (`aircraft/0001.json`, `0002.json`, ...), and returns it with `HttpClientResponse.fromWeb`. A file may also describe a failure instead of a 200's body (`{ "status": 503 }`, `{ "status": 429, "headers": { "retry-after": "120" } }`, or `{ "timeout": true }`, which hangs past any client timeout and then answers 504), and a folder with no files left repeats its last answer. `RECORDED_AIRCRAFT`, in `src/tracker/aircraft/source.ts`, has one folder, `aircraft/`, for adsb.lol's and adsb.fi's circle queries in call order, so a failure of adsb.lol's is followed by adsb.fi's answer to the same call, and a 404 for any other call; its answers decode with `src/tracker/aircraft/answers.ts`. An API whose rule names a folder it doesn't list, or a folder that is there but can't be read, fails the replay instead of answering as if it had no calls. Nothing above the HTTP layer is faked: the schemas, the fallback, the timeout and the data-state rules all run as in production. The demo's worker, which has no file system, replays the same folder bundled into its script (`bundledFiles`), and starts it again from the first once none are left (`whenDone: 'loop'`), so its planes never stop (`docs/aircraft.md`, "The demo").

### 2. Time: Effect's `Clock`

Every time check in the tracker reads `Clock.currentTimeMillis`, never `Date.now()`. In Vitest, `@effect/vitest`'s `it.effect` provides `TestClock`, so `TestClock.adjust('5 minutes')` moves the tracker's clock without waiting. On a saved folder in a production build, the runtime provides a clock that starts at its `clock.json`'s moment and advances in real time, so the recorded day is "today" for the timetable and the snapshot's ages are the recorded ones. The offset is taken once per process for each start, so runtimes that start at the same moment, built at different first requests, read the same time; the aircraft's starts at its folder's own `clock.json` when it has one, and the browser keeps the two servers' clocks apart. The browser's clock in Playwright is set with `page.clock.install({ time })` to the same moment.

A run's CPU time comes the same way, from the tracker's `CpuClock` (`src/tracker/report.ts`), never from `process.cpuUsage()` directly: the server provides the process's own, frozen recordings `stoppedCpu` so their snapshots come out the same every time, and a test whatever clock its figure needs.

### 3. The SIRI-ET message stream

SIRI-ET's delays and cancellations (ADR 0019) reach Mylder as messages pushed over AMQP to an always-on listener, which no test connects to. Below that connection, each message is a dataset, the moment it was received and its SIRI XML body, and the SIRI-ET reader (`src/siri-et/reader.ts`) takes them one by one and gives the update table at any moment. Tests replay recorded messages into it in order and ask for the table at chosen moments. The listener's own tests (`src/listener/*.test.ts`) replay them into its core and ask its route, as the tracker and strangers would; its loop runs on a fake link in place of the AMQP shell, with Entra ID and the app as a stub `fetch` and Vitest's fake timers as the clock. `recordings/siri-et/` holds 56 real minutes of all four datasets as `messages.jsonl.gz`, one message a line; the reader's tests replay samples of it kept beside them, eight journeys in `src/siri-et/fixtures/sample.jsonl.gz` and bus 118's round trip in `round-trip.jsonl.gz`, each cut by `scripts/siri-et/sample-siri-et.mjs`, since the whole recording, 114 MB of XML, takes seconds to replay; `scripts/siri-et/replay-siri-et.ts` replays the whole for the table's figures. Expected delays are read off the messages by hand, each call's expected time minus its aimed time. A malformed message or a cap is shown by changing a recorded message, never by a hand-written feed.

### Recordings

A recording is one folder in `recordings/`. `npm run recordings` (or `npm run recordings -- <name>`) freezes each plan in `src/tracker/recording/plans.ts` by running the tracker over it on `TestClock`, and a test runs each plan again and expects what was saved, so a change to the tracker's output fails until the recordings are frozen again:

- **`timetable-source`** (`ON_TIMETABLE`): the timetable source over the real fixture (`scripts/timetable/fixtures/gtfs`) for ten minutes from 07:20 on Tuesday 16 June 2026, the 991 Waiting at Orientkaj St. from 07:25: its `timetable/`, `clock.json` (`{ "start": "2026-06-16T05:20:00.000Z" }`), `snapshots/` with the tracker's snapshot of each minute, and `answers/` with the stop, arrivals and trip answers of 07:21 the screen and map tests read (`answers/stops/`, `answers/arrivals/`, `answers/trips/`).
- **`timetable-crowded`** (`CROWDED_TIMETABLE`): five minutes from 07:20 over `gtfs-crowded`, six of the fixture's trains with their times moved by hand so they stand at København H at once from 07:20 to 07:24, more than the stop panel lists before "Show all", with København H's stop answer of 07:22. Its timetable's version is named by its files' hash, so it never shares one with the real fixture's.
- **`timetable-ending`** (`ENDING_TIMETABLE`): one minute from 07:20 on Tuesday 25 August 2026, the fixture's last week, so the timetable notice shows.
- **`siri-et`** (`ON_SIRI_ET`): 56 real minutes of SIRI-ET's messages, its timetable and clock as recorded (seam 3), and the snapshots of 09:21 and 09:22 of the timetable source with those updates, with the stop, arrivals and trip answers of 09:22.
- **`weekday`**: the aircraft alone. Its `aircraft/` folder is never frozen: it is recorded from the feed, three minutes of real adsb.lol answers from 26 October 2026 with their own `clock.json`, and `npm run recordings` keeps it and saves the aircraft source's snapshot of each of its calls, one every 10 s from that moment, in `answers/aircraft/`, which a test replays the same way and the planes' screen tests and journeys read. The cases a real recording doesn't show, such as a PIA-flagged aircraft or a rough position, are hand-made answers in the aircraft route's tests.

Each timetable folder's `clock.json` is the moment `MYLDER_TIMETABLE_FROM` runs the timetable source from.

## The switches

Each is read at request time, so one `next build` serves CI's Playwright run, previews and production.

### The source: `MYLDER_SOURCE` and `MYLDER_TIMETABLE_FROM`

`MYLDER_SOURCE` names the tracker's one source (`src/tracker/source.ts`): `timetable`, or unset or empty, which read the same, so `npm run dev` with nothing set, and a deployment that forgets the variable, show the honest map. Any other value, such as a source Mylder no longer has, stops the tracker with an error that names the variable. The tracker builds every run from the timetable and SIRI-ET's updates, every trip without an update Timetable only, and answers its opened stops and trips from the timetable and the snapshot; the snapshot names the source `timetable`.

| Setting                          | Clock                                                     | Timetable                                            |
| -------------------------------- | --------------------------------------------------------- | ---------------------------------------------------- |
| Neither set                      | The runtime's: real time, `TestClock` in tests            | The deployed one                                     |
| `MYLDER_TIMETABLE_FROM=<folder>` | Starts at the folder's `clock.json`, runs on in real time | The folder's `timetable/`, served to the browser too |

`MYLDER_TIMETABLE_FROM` runs the timetable source on a saved folder in `recordings/`, such as `timetable-ending`. It is for the verifier and the tests, to drive a moment such as the timetable's last week again; production never sets it. The GitHub Pages demo's worker runs the timetable source with the SIRI-ET reader over the `siri-et` recording's messages, which it fetches from beside its script, at that recording's clock, starting again from its start a minute after its last message (`src/demo/README.md`).

`src/domain/source.ts` names the modes SIRI-ET's delays never reach, `NOT_IN_SIRI_ET` (the Metro and the light rail), which the tracker's join leaves alone and City pulse's shares with an update read as "—".

### The aircraft's switch: `MYLDER_AIRCRAFT_SOURCE`

The aircraft have a switch of their own, independent of the transit's and read the same way (`src/tracker/aircraft/source.ts`): `adsblol` (the default, the real feed), `recording:<folder>` (the recorded layer over the folder's `aircraft/`, on its own `clock.json`'s clock or else the recording's) or `off` (the route answers 404 and the page shows no aircraft). Playwright's base server sets `recording:weekday`, and every other server it starts `off`, so no test calls adsb.lol.

### The update switch: `MYLDER_UPDATES`

Where the tracker's SIRI-ET updates come from (`src/tracker/updates.ts`), read the same way:

| Value                         | Updates                                                                                                                                            | Clock and timetable                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `off`, empty, unset           | None. The default, so local runs and tests need no listener.                                                                                       | The timetable source's                                                                  |
| `siri`                        | The listener's update table, fetched once a run from `MYLDER_UPDATES_URL` with `MYLDER_UPDATES_TOKEN` as its bearer token                          | The timetable source's                                                                  |
| `recording:<folder>`          | The SIRI-ET reader inside the tracker, fed the folder's `messages.jsonl.gz` as the clock reaches each message, its box from the folder's timetable | Without `MYLDER_TIMETABLE_FROM`, the folder's `timetable/` and `clock.json`             |
| `recording:<folder>/<moment>` | The same, over the same messages                                                                                                                   | The same, but the clock starts at the saved moment's own `<folder>/<moment>/clock.json` |

Production sets `siri`. `recording:<folder>` is ignored, with a warning, wherever the runtime's clock isn't the folder's: with `MYLDER_TIMETABLE_FROM` naming another folder, its messages would all be due at once or none would. The snapshot's `updates` block names the kind, the last message's time, whether the feed is fresh, and the trips with an update and the journeys that joined no trip, by mode; it reads `off` with nothing counted when the switch is. Tracker tests replay `recordings/siri-et` with `updates: { kind: 'recording', folder: 'siri-et' }` on that folder's timetable. They prove the `siri` path against the listener's own route: the recording's messages replayed into the listener, its server started on a port of the test's machine, and the tracker fetching from it, which must give the same trips as the reader inside the tracker. Its failures (a timeout, a failed or refused fetch, a stale table, a table of another version) come from a hand-made `HttpClient` in the listener's place, given to `trackerLayer` as `updatesHttp`. A quiet feed is shown both ways (`src/tracker/tracker-quiet-feed.test.ts`): over the recording past its last message, at 09:56:07, and from a hand-made listener fed the recording's messages with some held back, then delivered, as a subscription keeps them. A saved moment is a folder of the recording with a `clock.json` of its own, for the verifier: `recordings/siri-et/quiet/` starts at 09:55:00, so the feed is fresh at launch and quiet 6 minutes in. `npm run recordings` saves the snapshots of 09:21 and 09:22 of the timetable source with those updates into `recordings/siri-et/snapshots/` for screen tests, leaving the folder's messages, timetable and clock as recorded.

The store needs no switch: `SnapshotStore` is in memory whenever no Redis URL is set, which is also how local development runs. Its keys carry the source's prefix, `mylder:timetable`.

Screens are tested with real snapshots (saved from the tracker's output over a plan), the map's loop with real patterns, and nothing in the browser is mocked.

## What each kind of test looks like

Every test asserts external behaviour: what the route returns, what the snapshot says, what a person sees. None asserts that a function was called.

- **Domain** (`src/domain/*.test.ts`): plain Vitest, tables of inputs and expected states. "A trip with an update is Estimated while SIRI-ET's feed is fresh." "A trip with no update is Timetable only, whatever the feed." These are the same functions the browser runs, so a table proven here holds on both sides.
- **SIRI-ET reader** (`src/siri-et/*.test.ts`, plain Vitest): replay recorded messages up to a moment and assert on the update table at another. A good one: "IC 50118's message of 09:06:52 carries eight calls; the journey keeps the two the 09:03:41 one set and lists its delays as steps." "Bus 68 leaves the table 10 minutes after it reached Kigkurren at 09:43." "A truncated message is counted as malformed and the next is read."
- **Tracker** (`src/tracker/*.test.ts`, `it.effect`): build `trackerLayer` on a fixture timetable with the in-memory store, and SIRI-ET's updates from the recording or a hand-made listener where a test needs them, then play requests against `Tracker.getSnapshot` with `TestClock.adjust` between them, and assert on the snapshot. A good one: "Two requests 10 s apart make one run." "A bus whose update came 20 min ago stays Estimated while the feed is fresh." "A table that fails its schema is logged and the trips keep their updates until the feed is quiet."
- **Screens** (`src/screens/*.test.tsx`, jsdom, Testing Library): render with a saved snapshot and assert text and roles in English and Danish. The snapshots and route answers are the ones production's path gives: the timetable source's minutes (`timetable-source`, `timetable-crowded`) and SIRI-ET's (`siri-et`); a delay or a state none of them shows is made by changing a saved trip or row, as an update would. The map's tests (`src/map/*.test.ts`) read the same folders. "A No signal vehicle's detail says 'No signal since 10:42'." "Metro departures read 'every 3 min'."
- **End to end** (`e2e/*.spec.ts`, Playwright on the production build on the timetable source with `MYLDER_UPDATES=recording:siri-et`, as production runs, with the `weekday` recording's aircraft, every page's clock installed at the SIRI-ET recording's moment by `e2e/recording.ts`): a few journeys that prove the wiring, not the time rules. The server's clock runs on from its first request, so a journey that needs a dot or a standing trip where it put it serves the recording's saved minute of 09:22 (`serveSavedMinute`) and, where it opens one, the stop, arrivals or trip answer saved with it, and moves the page's clock there. The map shows as many vehicles as the snapshot it was served, and as many aircraft as the aircraft snapshot; open a vehicle and follow it; a stop's departures, arrivals and the trips standing at it; `/da`; the page's notice when its own polls fail (block the route with `page.route`). The 5-minute rules are proven in the tracker tests, where the clock is free. A second server on the same build has `MYLDER_SOURCE` and `MYLDER_UPDATES` unset, to prove the default source starts: it draws vehicles at the real time, and its snapshot names the timetable source. A third, the first's twin with the aircraft off, serves the delays' tests, which start its clock and read its table as it fills: Estimated dots, a delayed bus's card and panels, and the Most delayed pill. A fourth runs on `MYLDER_TIMETABLE_FROM=timetable-crowded` with the aircraft off, for the tests that open a stop with more trains standing than its panel lists before "Show all".

## Ports

Every server the tests, the demo and the verifier start has a port of its own, all in `scripts/ports.ts`, which the Playwright configs and the demo's server import. A new server takes a free port there and a row here; `scripts/ports.test.ts` fails when two meet or when this table, `verify-mylder`'s `launch.sh` or the factory's skill disagrees with the file.

| Port      | Server                                                                                                                               | Started by                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 3000      | `npm run dev`, Next.js's default                                                                                                     | The maintainer                                    |
| 4173      | Production build on the timetable source with SIRI-ET's updates from `siri-et`, with the `weekday` aircraft; the e2e tests' base URL | `playwright.config.ts`                            |
| 4174      | The same build with `MYLDER_SOURCE` and `MYLDER_UPDATES` unset, so on the timetable alone, aircraft off                              | `playwright.config.ts`                            |
| 4175      | The GitHub Pages demo, from `out/`                                                                                                   | `npm run demo:serve`, `playwright.demo.config.ts` |
| 4177      | The same build on the timetable source on `timetable-crowded`, aircraft off                                                          | `playwright.config.ts`                            |
| 4179      | The same build on the timetable source with SIRI-ET's updates from `siri-et`, aircraft off                                           | `playwright.config.ts`                            |
| 4300      | `verify-mylder`'s run of a checkout, by hand (`launch.sh`'s default)                                                                 | The maintainer or an agent                        |
| 4301      | `verify-mylder`'s run of main beside it                                                                                              | The maintainer or an agent                        |
| 4300 + 2r | The factory verifier's run of main in round r, from 1 (4302, 4304, ...)                                                              | `/factory`                                        |
| 4301 + 2r | The factory verifier's run of the branch in round r (4303, 4305, ...)                                                                | `/factory`                                        |
| 4400 + r  | The factory verifier's run on another recording in round r (4401, 4402, ...)                                                         | `/factory`                                        |

Playwright reuses a server already on its port outside CI, so a stray server there, such as the demo's on an e2e port, answers the tests in its place.

## Rules

- Recordings carry no key, no personal data and no more than a case needs; prefer a hand-made fixture to a full-city hour where the case allows. A real recording keeps the minutes the tests and the demo use and is cut to a box a little wider than theirs: the `weekday` aircraft to 55.40 to 56.10 N and 12.00 to 12.75 E, plus three aircraft outside it, with every field of each answer kept so the answers stay the shape of the feed's contract.
- A test never reads `Date.now()` on the server side and never sleeps.
- A change to the snapshot schema regenerates the saved snapshots the screen tests use, from the plans, with one script, `npm run recordings`.
- CI needs no secrets, because no test calls a feed: not adsb.lol, adsb.fi or Dataudveksleren.
