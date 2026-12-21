# Disruptions

The Disruptions tab lists Mylder's own data cards first, then SIRI-ET's cancellations from the snapshot, after the mode filters: "Cancelled trips", each row a trip cancelled whole with the stop and time it was due at, then "Trips skipping stops", each row a trip that runs but skips stops ahead with those stops named, then a source line with when SIRI-ET's last message came. A row opens its trip. No message from Rejseplanen is listed.

## Sub-features

- `dis-cancelled` lists every cancelled trip in the snapshot: line badge, destination and "Was due at <stop> at HH:MM".
- `dis-skipping` lists every trip with a cancelled call ahead: line badge, destination and "Doesn't stop at <stops>", the stops joined as the language joins a list.
- `dis-open` opens a row's trip in vehicle detail, its button named "<mode> <line> to <destination>, cancelled" or "…, doesn't stop at <stops>".
- `dis-filters` lists and counts only the modes the filters show.
- `dis-source` ends the tab with "Rejseplanen's cancellations · updated HH:MM", SIRI-ET's last message.
- `dis-none` says "No trip or stop is cancelled now." once when nothing is cancelled.
- `dis-off` on the timetable source with no delays says "Cancellations come with Rejseplanen's delays, which are off on this map.", with no list and no source line, and the tab no count.
- `dis-updates-stale`, with SIRI-ET's delays on, heads the tab with Mylder's card once the feed has sent no message for 5 minutes, on any source, and the tab counts it; the next message takes it away.

## How to get to it (user POV)

- Choose the Disruptions tab in the overview sheet, on the baseline launch.
- Open a shared link with `?tab=disruptions`.
- On a launch on the timetable source alone (`launch.sh <run-id> <port> timetable`), the same.
- On a quiet SIRI-ET feed (`launch.sh <run-id> <port> updates:siri-et/quiet`), the same.

## Driving it with drive.ts

Preconditions:

- Baseline, a minute after launch for the table to fill. What is cancelled is whatever `/api/snapshot` says at drive time: its trips with `cancelled: true`, and those with `cancelledCalls` at or after their first `next` call's `index`. From 09:22 on the server's clock (about 22 minutes after launch) these include the two 102A buses, to Herfølge Holmebækskolen and to Køge St., and the A train to Køge St. skipping seven stations, the busiest row; the e2e journeys serve the saved minute of 09:22 for the same.

- **List.** In `getByRole('dialog', { name: 'Overview' })`, `getByRole('list', { name: 'Cancelled trips' })` holds one row per cancelled trip, and `getByRole('list', { name: 'Trips skipping stops' })` one per trip skipping stops ahead, trains before buses. The tab reads `Disruptions <n>`, `n` the rows of both lists plus any data card.
- **Open.** A row's button, such as `getByRole('button', { name: 'Bus 102A to Herfølge Holmebækskolen, cancelled' })`: the address gains `?trip=<key>` and the vehicle panel for that trip opens.
- **Filters.** `/en?tab=disruptions&hide=bus`: only trains and S-trains are listed, the tab's count drops to match, and "Cancelled trips" is gone when only buses were cancelled.
- **Source.** "Rejseplanen's cancellations · updated HH:MM" ends the tab, HH:MM the minute of `updates.lastMessage`.
- **Danish.** `/da?tab=disruptions`: the sheet is `Overblik`, the lists `Aflyste ture` and `Ture der springer stop over`, a row "Skulle have været ved <stop> kl. HH:MM" or "Stopper ikke ved … og …", its button "<mode> <line> mod <destination>, aflyst", and the source line "Rejseplanens aflysninger · opdateret HH:MM". With `--phone`, and at 360 and 412 px, the A train's seven stations wrap inside the sheet with no sideways scroll.
- **Delays off.** On a launch with `timetable` as the third argument, `page.goto('/en?tab=disruptions')`: the tab panel's whole text is "Cancellations come with Rejseplanen's delays, which are off on this map.", with no `list` in it, no "From Mylder", "No answer from Rejseplanen" or "No bus positions since", and the tab reads `Disruptions` with no count. In Danish: "Aflysninger kommer med Rejseplanens forsinkelser, som er slået fra på dette kort." About lists no `Disruptions` fact.
- **A quiet SIRI-ET feed.** On its own launch (`updates:siri-et/quiet` as the third argument), `page.goto('/en?tab=disruptions')` at once: no `getByRole('list', { name: 'From Mylder' })`. Then wait for the feed to go quiet (when, and the minute of its last message, `HH:MM` below, are in [`../SKILL.md`](../SKILL.md), Launch, "SIRI-ET's delays"), with a long enough `timeout` on `expect(...).toContainText(...)` and no reload: the list `From Mylder` appears above the cancellations with one card, "Delays from Rejseplanen not updated since HH:MM", captioned "From Mylder, about its own data", and the tab's count grows by one. No `getByRole('status')` says Rejseplanen hasn't answered or that live data is paused. In `/api/snapshot`, every trip with `updated` is `no-signal`, and a bus's panel (`/en?trip=<key>`) says "No signal since HH:MM; moving on the timetable and its last delay." At `/da?tab=disruptions` the card reads "Forsinkelser fra Rejseplanen ikke opdateret siden HH:MM" in `Fra Mylder`. The recording has no message after the gap, so the card's going is proven in the tracker and screen tests, not here.

## Gotchas

- The rows are read from the snapshot, so they change as it lands each minute; read what is cancelled from `/api/snapshot` at the same minute as the screenshot.
- A call the trip has already passed is not listed, so a trip whose only cancelled calls are behind it has no row.
- The A train to Køge St. lists Køge St. among the stops it skips, its own destination: that is SIRI-ET's data, not a bug.
