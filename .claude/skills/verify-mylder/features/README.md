# Mylder verification map

The maintained source for verifying what a rider sees in Mylder. Read this index before driving, then use the matching feature file as the recipe. Launch, Doctor, Drive and Cleanup are in [`../SKILL.md`](../SKILL.md).

## Baseline preconditions

- A run launched with `launch.sh <run-id>`, on the default `updates:siri-et`: the timetable source with SIRI-ET's delays and cancellations from their recording, as production runs, from 09:00:03 on Saturday 31 October 2026, with the weekday recording's planes. `doctor.sh <run-id>` healthy, and under 55 minutes since launch. A recipe that names another launch runs on its own, as [`../SKILL.md`](../SKILL.md)'s Launch says; the rest of this baseline is the default's.
- Its table fills as the messages come (timings in [`../SKILL.md`](../SKILL.md), Launch, "SIRI-ET's delays"), so wait a minute after launch before a recipe that needs a delay. Trips with an update are Estimated, the rest and every Metro and Light rail trip Timetable only; none is Live or Ageing. The counts are whatever `/api/snapshot` says at that minute, some 550 trips in the first minutes, and the snapshot's `source` is `{"kind":"timetable"}`. Read trips, stops and positions from `/api/snapshot` at drive time; a stop's id and position are in the recording's timetable (`recordings/siri-et/timetable/`, its `stops.json` and the platforms beside them).
- English at `/en`, Danish at `/da`; no source banner, and "Planes: recorded adsb.lol data." in a notice of its own.
- A recipe on the timetable source with no delays runs on a launch of its own with `timetable` as the third argument, at the real time, or `timetable:<folder>` on a saved folder's timetable and moment (`timetable-ending` for the timetable's last week): every vehicle is Timetable only, the snapshot's source is `timetable`, and the counts are whatever the deployed timetable plans at that moment; it shows no source banner and no Paused notice. A recipe on a quiet SIRI-ET feed runs on `updates:siri-et/quiet`; when it goes quiet, and the time of its last message, are in the same section.
- A recipe that needs Rejseplanen's answers names its recording (`weekday`, `crowded`, `empty`) and runs on a launch of its own with that name as the third argument; those go with the API (spec #263). On `weekday`, the first minute has 17 vehicles, 3 disruption messages, and the source banner reads "Recorded data from 16 June 2026.".

## Driving conventions

- Start each journey from `/en` with nothing open, unless its preconditions say otherwise.
- Find things by ARIA role and accessible name; the names are the rider's words, in the page's language.
- The canvas has no handles inside it: centre the map on the thing with `?map=15.00/<lat>/<lon>` and tap the viewport's middle, retrying inside `expect(...).toPass()`, as the feature files show.
- A desktop journey runs at Desktop Chrome's size; a phone journey adds `--phone`, where the sheet is a bottom sheet and panels open from the bottom.

## Proof

- A `step()` before and after every action that changes what is shown.
- Assert the visible words and the address; a panel's `?trip=`, `?stop=` or `?aircraft=` is part of the proof.
- Name the feature id and the entry point in the verdict for every journey; an entry point not driven is not verified.

## Feature entry contract

Each feature file starts with an H1 and one paragraph on what the rider sees, then exactly four H2s in this order: `Sub-features` (short ids, one line each), `How to get to it (user POV)` (every entry point), `Driving it with drive.ts` (starting with `Preconditions:`, then labelled bullets pairing an action with its code and the result to see) and `Gotchas`. The map holds rider paths, handles, required state and proof, and leaves implementation out.

## Features

- [The moving map](./moving-map.md): dots, the hover card, the legend, the controls, the mode filters, the banner and the credit, SIRI-ET's Estimated dots, and the 3D view that tilts and turns it.
- [Vehicle detail](./vehicle-detail.md): one trip's panel, from a dot or a Vehicles list row, with Follow and Show whole line, and SIRI-ET's delays and skipped stops.
- [Stop panel](./stop-panel.md): a stop's panel with the trips standing at its platforms, and its departures and arrivals as two tabs, with SIRI-ET's expected times and cancellations.
- [The overview sheet](./overview-sheet.md): City pulse and the Vehicles list.
- [Disruptions](./disruptions.md): the messages, Show on map and the highlight chip.
- [Latest right now](./latest-right-now.md): the Latest now pill in the top bar, naming the trip running latest, the Latest right now panel it opens with the next latest a tap away, the flight to a trip and its spotlight, and its calm, quiet and off states.
- [Planes](./planes.md): the aircraft, their card and the Planes filter.
- [Language and About](./language-and-about.md): the language switch, `/da`, and the About dialog.
