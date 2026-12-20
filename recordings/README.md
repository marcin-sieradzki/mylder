# Recordings

What the tracker and the screen tests replay, one folder each, frozen by `npm run recordings` from the plans in `src/tracker/recording/plans.ts`; edit the plans and the fixtures in `scripts/timetable/fixtures/`, not the files. `docs/testing-seams.md` describes the format and the switches that read them.

## The timetable source's runs

`timetable-source/`, `timetable-crowded/` and `timetable-ending/` are each the tracker's run on the timetable source, which makes no call, saved from its plan: `ON_TIMETABLE` for screen and map tests, `CROWDED_TIMETABLE` for a stop with six trains standing, on the hand-made `gtfs-crowded` fixture, and `ENDING_TIMETABLE` for the timetable's last week. Each holds its `timetable/`, `clock.json` with the moment `MYLDER_TIMETABLE_FROM=<folder>` starts the timetable source at, `snapshots/` with the tracker's snapshot of each minute, which screen tests use, and `answers/` with the stop answers its plan saves beside them. `npm run recordings` rewrites each folder whole.

## SIRI-ET

`siri-et/` is 56 minutes of Rejseplanen's real SIRI-ET messages from Dataudveksleren, the four datasets that cover Copenhagen, on Saturday 31 October 2026, cut to the journeys that call round the transit box, beside its service day's timetable and a `clock.json`, replayed with `MYLDER_UPDATES=recording:siri-et`. Its own `README.md` says how it was recorded and cut, and what it holds. `npm run recordings` saves only its `snapshots/` and `answers/`, the timetable source's run with those updates, and leaves the messages, timetable and clock as recorded. The SIRI-ET reader's tests (`src/siri-et/`) replay samples of it, nine journeys cut by `scripts/siri-et/sample-siri-et.mjs`, and `scripts/siri-et/replay-siri-et.ts` replays the whole of it for the update table's figures in `docs/live-data.md`.

## Aircraft

`weekday/` holds the aircraft feed's answers, replayed with `MYLDER_AIRCRAFT_SOURCE=recording:weekday` (`docs/aircraft.md`): `aircraft/`, one answer per 10 s call in call order, which `npm run recordings` keeps as it is, with its own `clock.json`, and `answers/aircraft/`, the aircraft snapshot of each call, which it saves from them. They are three minutes of real adsb.lol answers over Copenhagen, recorded on 26 October 2026 from 19:53:13 Copenhagen time, one every 10 s, each cut to the aircraft round the transit box and three outside it, with every other field kept (`docs/aircraft.md`, "Recordings"). The demo bundles whatever `weekday/aircraft/` holds and replays it in a loop (`docs/aircraft.md`, "The demo"). They are adsb.lol's data, © adsb.lol contributors under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and stay open here under the same licence.
