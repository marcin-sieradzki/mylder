# Data states

The rules that turn the timetable and Rejseplanen's SIRI-ET updates into each trip's position on the map and one of the three data states a vehicle can be in: Estimated, Timetable only or No signal. The words are defined in [`GLOSSARY.md`](../GLOSSARY.md).

## What realtime is

Rejseplanen's SIRI-ET feed is the only realtime source ([ADR 0019](adr/0019-siri-et-brings-delays-and-cancellations-through-one-always-on-listener.md), [ADR 0020](adr/0020-mylder-drops-the-rejseplanen-api.md)). Browsers never read it; they poll Mylder, which reads the listener's update table once a run while anyone is watching.

- **Delays and cancellations** come with `MYLDER_UPDATES` on: the update table, joined to the trips. A journey's expected times, cancelled calls or cancellation are an update for its trip, received when its latest message was. SIRI-ET carries no positions and no Metro, so a trip is Estimated or Timetable only, and No signal once its updates stop.

An update's **age** is counted from the time its SIRI-ET message was received. Ages run on by the clock between snapshots, on the server and in the browser alike, so the browser counts from the server's clock rather than trusting its own.

The **poll interval** is the time between snapshots: a fixed 60 s. Every snapshot says when the next one is due.

## The states

| Data state     | When                                                                                                       | Label                                         | Map glyph         |
| -------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------- |
| Estimated      | The trip has an update this service day, and updates are current; placed from its timetable plus its delay | "Estimated from stops and timetable, not GPS" | Hollow dot        |
| Timetable only | No realtime for the trip this service day; placed from the timetable. Every Metro trip                     | "Timetable only"                              | Dashed hollow dot |
| No signal      | The trip had an update, and updates stopped being current: SIRI-ET's feed quiet for 5 min                  | "No signal since 10:42"                       | Grey dot, cut     |

No trip is Live or Ageing (ADR 0020): no source Mylder reads gives a vehicle's own position, so none can say where the vehicle itself is. Those two states are the aircraft's (Aircraft, below), and the legend, About and City pulse list only the three above for vehicles.

## Choosing the state

Check in this order and take the first that holds (`dataState`, `src/domain/data-state.ts`).

1. The trip has an expected time, platform or cancellation from an update this service day, and the updates are current: **Estimated**. Mylder works out the position from the timetable plus the trip's delay. Updates are current while SIRI-ET's feed is fresh: the last message the tracker has read, from a listener's table built under 10 min ago, is under 5 min old. A run that gets no table, such as one whose fetch failed, keeps the time of the last message it knew, so one missed table changes nothing and a listener gone for good leaves the feed quiet 5 min after its last message. A trip with an update from SIRI-ET this service day stays Estimated while the feed is fresh, however long ago its own journey was last sent, since SIRI-ET sends a journey only when something changes. _On the timetable source with SIRI-ET on, a bus whose journey last came 20 min ago, 4 min late, is Estimated and drawn 4 min behind its timetable while the feed's last message is 30 s old; a bus with no journey in the table is Timetable only, and every Metro and Light rail trip, which SIRI-ET doesn't carry, stays so._
2. The trip has had no update this service day: **Timetable only**. _Every Metro trip. A bus on a line with no realtime at all._
3. Otherwise: **No signal**, since the feed's last message, when its update stopped being current, or its own update where no message is known (`noSignalSince`, `src/domain/data-state.ts`). The trip had realtime, and it stopped. _When SIRI-ET's messages stop at 09:56:07, every trip with an update this service day is No signal at 10:01:07, "No signal since 09:56", the bus whose own journey last came at 09:14 too, still moving on its timetable plus its last delays; every trip without one stays Timetable only. The first message after the gap makes them all Estimated again._

Silence is never judged per trip: SIRI-ET sends a journey only when something changes, so a trip is never No signal because nobody asked about it.

A cancelled trip has no data state on the map: it is not drawn. Its departures show Cancelled.

A departure shows its trip's data state: the expected time marked "~" when Estimated, and the scheduled time with the delay unknown, "—", when Timetable only or No signal. A Metro departure shows an interval instead (see The Metro).

## Thresholds

| Threshold    | Rule                                                              | Value  |
| ------------ | ----------------------------------------------------------------- | ------ |
| Quiet delays | 5 min since SIRI-ET's last message, for every trip it updated     | 5 min  |
| Old table    | A listener's table built over 10 min ago is no table for that run | 10 min |
| Waiting      | From 5 min before the trip's first departure                      | 5 min  |

Perron's `vehicle-dot.live-threshold` and `vehicle-dot.ageing-threshold` tokens are for Live and Ageing, which no vehicle is; the aircraft use their own (Aircraft, below). The glyphs themselves are Perron's, as its data-states page draws them: No signal is the grey dot cut by a diagonal slash.

## Times for each call

- A call's expected time comes from the latest update that gives one. A SIRI-ET message gives the calls it lists.
- Where an update gives expected times for some calls but not later ones, the gaps take the scheduled time plus the latest delay.
- A trip with no realtime uses scheduled times throughout.
- A trip's delay is kept for the rest of its service day: a No signal trip keeps its last known delay. A trip SIRI-ET updated keeps its last update's delay steps, so once the table no longer brings it, it moves on them call by call, as it did.

## Where a trip is drawn

- A position is always a point on the trip's pattern path.
- **Estimated and Timetable only:** placed between the call it last left and the next one, interpolated by time along the path, using the call times above.
- **Estimated with a passed call:** a trip whose SIRI-ET update has a passed call (GLOSSARY.md) is never drawn before that call's stop. Past it, it moves on its times as above, also past stops no message has recorded yet: RecordedCalls often come minutes late or not at all, and a trip held at the next call until one came was drawn standing while its bus drove on, then leapt a kilometre when the message caught up. Its Next stop is never a call up to its passed one, so its panel's where-line and Next stop agree. The rule holds only while the trip is Estimated from its times: a trip with no passed call or a No signal one is placed as above. It sharpens Estimated and makes no new state. _Bus 68 last passed stop 1295 at 09:33; at 09:39 its times have it past 30090 (09:38), where it is drawn, though no message records stop 10842 (09:36) until 09:43._
- **No signal:** keeps moving along its path on the timetable plus its last known delay, drawn in the No signal style. It isn't frozen where its last update put it, so a quiet feed doesn't look like the city stopped.
- Between snapshots the browser moves every dot along its path on these times, and when the next snapshot lands it speeds each dot up or slows it down along its path until it reaches its new timeline, rather than jumping it there (`docs/live-data.md`, "Moving between polls").

## Which trips are on the map

- **Waiting:** from 5 min before its first departure, a trip stands at its first stop, labelled "Departs 10:42". It is Timetable only or Estimated, and the label never says the vehicle is there.
- **Underway:** from its first departure until it arrives at its last stop, using expected times when it has them. Follow ends when the trip reaches its last stop.
- **Cancelled trip:** not drawn. Its departures stay in stop lists, marked Cancelled. Mylder learns a cancellation only from an update that names the trip, so a cancelled trip can stay on the map as Timetable only or Estimated until an update names it.
- **Cancelled calls:** a trip that skips some stops is drawn, and those calls are marked Cancelled.
- **Extra trip:** a SIRI-ET journey the timetable lacks. No trip fits it, so it is counted as unmatched and not drawn.
- **Inside the box only:** the timetable is cut to one box around Greater Copenhagen (`docs/live-data.md`, "The box"). A trip whose path leaves the box leaves the map at its edge.

## The Metro

The timetable lists the Metro as single trips with clock times, but the Metro runs to intervals, not to those times: about every 2 to 4 min at rush hour and 3 to 6 min otherwise. SIRI-ET carries no Metro journey, so the Metro is an **interval line**:

- **On the map:** every planned Metro trip is drawn as Timetable only, placed from its planned times. The dots show the line's rhythm at the right rate; none of them claims to be a particular train. _At Nørreport at rush hour, M1 and M2 dots pass every 2 to 4 min as planned; each is labelled Timetable only._
- **In departures:** a Metro platform shows an interval, "every 3 min", not countdowns or clock times. The interval is the typical gap between the planned departures in the current hour, in that direction: the middle half of the gaps, so one short or long gap does not widen it. When the ends of that middle half round to different minutes, it shows a range, "every 3 to 4 min". It never says "Timetable only" beside a time it knows the train won't keep.
- **In vehicle detail:** a Metro train's calls are listed without times, with the interval instead. Follow works as for any dot.
- **In City pulse:** Metro trips count among the vehicles on the map, as Timetable only. They are left out of the average delay, which covers Estimated trips. In the With delays meters, the Metro's says "No realtime from the Metro; placed from the timetable" rather than a percentage.

Should an update ever carry a Metro trip, its line gets the normal states and departures, and leaves the interval-line rule.

## Aircraft

The aircraft over Copenhagen (`docs/aircraft.md`) carry the same words, but never Timetable only: an aircraft has no timetable. Each one arrives with its own position's age and how the position was found, so its state needs no history, and one pure rule, `aircraftState` in `src/domain/aircraft-state.ts`, decides it on the server at fetch time and again in the browser by the clock. Its thresholds hold against the feed as recorded on 26 October 2026 (`docs/aircraft.md`, "Measured"): a tenth of broadcast positions were over 20 s old, and none over readsb's own 60 s.

| Data state | When                                                                       | Label                                | Map glyph           |
| ---------- | -------------------------------------------------------------------------- | ------------------------------------ | ------------------- |
| Live       | A broadcast position younger than the Live limit: two poll intervals, 20 s | "Reported 4 s ago"                   | Solid dot           |
| Ageing     | A broadcast position from 20 to 60 s old                                   | "Last seen 40 s ago"                 | Faint dot, outlined |
| Estimated  | A position from multilateration, TIS-B or any other way, under 60 s old    | "Placed by ground receivers 6 s ago" | Hollow dot          |
| No signal  | A position 60 s old or more, or the feed has failed for over 60 s          | "No signal since 15:42"              | Grey dot, cut       |

A **broadcast** position is one the aircraft sent itself: ADS-B, ADS-R or ADS-C (`adsb_icao`, `adsb_other`, `adsr_icao`, `adsr_other`, `adsc`). A position the ground network worked out by multilateration (`mlat`), relayed as TIS-B (`tisb_icao`, `tisb_other`, `tisb_trackfile`) or found any other way (`other`, `mode_s`) is never Live, however fresh, as a computed position never is (ADR 0005). Check in this order and take the first that holds:

1. The position is 5 min old: the aircraft is dropped, from the snapshot and from the map.
2. The feed has failed for over 60 s, or the position is 60 s old: **No signal**, drawn at its last fix.
3. The position was not broadcast: **Estimated**.
4. It is younger than two poll intervals: **Live**; otherwise **Ageing**.

A position's age is the feed's own (`seen_pos`) at the snapshot's fetch, counted on by the clock, so a stale answer from the CDN and a browser whose polls stop both age truly. _A plane that broadcast its position 12 s before a fetch is Live, turns Ageing 8 s later without a poll, No signal at 60 s, and leaves the map at 5 min. When adsb.lol and adsb.fi both stop answering, each plane keeps the state its age gives it for 60 s, and then every plane is No signal where it was last placed._

## When the data stops

Two conditions sit above the data states. Disconnected is a notice on the page; a quiet SIRI-ET feed is a data card in Disruptions.

**Disconnected** is when the browser's own polls of Mylder fail: a tunnel, a dead network, Mylder itself down. The notice shows at once, "Connection lost, reconnecting", because the browser knows at once. Dots keep moving on what the browser has, and states age by the clock under the same rules the server runs, so the browser needs nothing new to be honest.

- _A tunnel for 2 min at 60 s polls:_ the notice, nothing else; the next good poll clears it and the dots ease into fresh positions.
- _A tunnel for 8 min:_ every trip that had realtime turns No signal 5 min after SIRI-ET's last message the browser knows of, labelled "No signal since" that message's time. Timetable only dots are unchanged. Back online, one snapshot restores everything.

**A quiet SIRI-ET feed** is when SIRI-ET's feed is on (`MYLDER_UPDATES`) and no message has come for 5 min, or none has come at all. Every trip with an update this service day is No signal since the last message (rule 3), still moving on its timetable plus its last delays, Timetable only trips are unchanged, and Mylder's data card `updates-stale` heads Disruptions: "Delays from Rejseplanen not updated since 09:56", or "not received yet" before any message. The next message clears the card and makes every such trip Estimated again at once.

- _The listener's connection drops for 10 min:_ the table it serves keeps its last message's time, or the tracker's fetch fails and keeps the time it last read; 5 min after that message the card shows and the trips turn No signal; when the backlog arrives, they are Estimated again at the next run.
