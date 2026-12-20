# Mylder

Mylder shows Copenhagen's public transport moving on one map, and says how fresh each position is. These are the words it uses for that.

## Network

**Mode**:
The kind of transport a line belongs to: Bus, Metro, S-tog, Train or Light rail. Harbour buses count as Bus; regional, intercity and Øresund trains count as Train.
_Avoid_: Transport type, product

**Line**:
A service known to passengers by one public name, such as 5C, M2, A or Re.
_Avoid_: Route, service

**Interval line**:
A line that runs to an interval rather than to its clock times, such as the Metro. Its timetable's trips show the planned rhythm, not real trains.
_Avoid_: Headway line, frequency-based line, headway trip, turn-up-and-go

**Interval**:
How often an interval line's trips leave a stop, worked out from its planned times for the hour, such as "every 3 min".
_Avoid_: Headway, frequency

**Pattern**:
One ordered sequence of stops that a line's trips follow in one direction, with the path between them.
_Avoid_: Route, variant, shape

**Stop**:
A place a passenger picks to board or leave, such as Nørreport. One stop can serve several modes.
_Avoid_: Station, stop place, stop point

**Platform**:
One spot within a stop where trips call, such as a metro platform or bus stand B.
_Avoid_: Quay, stand, stop point

**Operator**:
The company that runs a trip, such as Arriva, DSB or Metro Service.
_Avoid_: Agency, carrier

**Authority**:
The body that orders and brands a network, such as Movia, whose buses other operators run.
_Avoid_: Operator, agency

## Trips

**Trip**:
One run of a line along a pattern, from its first stop to its last, on one service day. The thing Mylder tracks.
_Avoid_: Journey (that is a feed's record of a trip), run, service journey

**Vehicle**:
A trip on the map, waiting or underway, as passengers see it. Its fleet number is known only when a source reports one.
_Avoid_: Bus (for the general case), unit

**Extra trip**:
A trip an update adds that the timetable doesn't have.
_Avoid_: Unplanned trip, added trip

**Cancelled trip**:
A trip an update has called off. A trip can also have single cancelled calls and still run.
_Avoid_: Removed trip, dropped trip

**Waiting**:
A trip standing at its first stop in the minutes before its first departure.
_Avoid_: Layover, parked

**Standing**:
A trip at one of a stop's platforms now, between its shown arrival and its shown departure there. A Waiting trip stands at its first stop, and a trip that ends at a stop stands there for 2 minutes after it arrives. The Metro is never listed as standing.
_Avoid_: Dwelling, at the platform, berthed

**Service day**:
The operating day a trip belongs to, which can run past midnight into the next calendar date.
_Avoid_: Operating day, date

**Call**:
One trip's visit to one stop, with its scheduled, expected and recorded times.
_Avoid_: Stop time, visit, passing

**Departure**:
A call seen from the stop's side as its trip leaves, as a stop's Departures list shows it.
_Avoid_: Next bus

**Arrival**:
A call seen from the stop's side as its trip comes in, as a stop's Arrivals list shows it: where the trip comes from, its platform or track, and when it arrives. A trip's first call has no arrival, and its last call has no departure.
_Avoid_: Incoming, inbound, next arrival

**Aircraft**:
A plane or helicopter on the map, from the aircraft feed; not a Vehicle or a Trip, and not a Mode. Its data state is Live, Ageing, Estimated or No signal, never Timetable only.
_Avoid_: Flight, plane (in code)

## Realtime

**Answer**:
One reply to one call Mylder makes, such as the listener's update table or the aircraft feed's planes.
_Avoid_: Response, feed, message (that is SIRI-ET's)

**Update**:
What revises a trip's calls: expected times, platforms or a cancellation. It comes from SIRI-ET, as journeys in SIRI-ET messages: a message carries only some of a journey's calls, so a trip's update is every message about its journey merged.
_Avoid_: Report, prediction, event

**SIRI-ET message**:
One delivery of Rejseplanen's SIRI-ET push feed from Dataudveksleren to the listener: one dataset's XML, received at a moment, carrying one or more journeys. Mylder never asks for it, so it is not an answer.
_Avoid_: Answer, event, push

**Journey**:
A feed's record of one trip, before the tracker joins it to a trip of the timetable: in SIRI-ET, an `EstimatedVehicleJourney`, named by its service day and `DatedVehicleJourneyRef`, with its line, first and last stops, train number and the calls its messages carried. A journey that joins no trip stays a journey.
_Avoid_: Trip (before the join), vehicle journey

**Update table**:
The journeys with an update from SIRI-ET that call inside Mylder's box and haven't finished, each with its delays, its cancelled calls and whether it is cancelled, as the listener keeps it for the tracker to read and join to its trips.
_Avoid_: Delay feed, delay cache

**Listener**:
The one always-on process, outside the app, that receives SIRI-ET messages, keeps the update table and serves it over HTTPS, behind a token, for the tracker to fetch on each run.
_Avoid_: Consumer, worker, daemon

**Delay**:
How far a trip runs behind its timetable: expected minus scheduled time, at its next call wherever Mylder shows one (an opened vehicle's panel, the Vehicles list, City pulse's average), which can differ from the delay it ends on. Negative when early. A trip with no next call, or off the map in the tracker's history, carries the delay at its latest updated call.
_Avoid_: Lateness, deviation

**Delay step**:
Where a trip's delay changes along its calls: the call it changes at and the delay from there on, taken from its update. A trip carries its steps so each call's expected time follows the update, not one delay for the whole trip.
_Avoid_: Delay profile, per-stop delay

**Expected trip**:
A trip's calls at the times Mylder expects them, worked out from its plan and what is known of it: an update's delay steps, its last Delay and its cancellations. The map, the stop panel, the trips standing at a stop and the vehicle panel all read a trip's times, its next call and its Delay from it.
_Avoid_: Shifted trip, timed calls, delayed times

**Next call**:
The first call of a trip that it still serves and hasn't yet left on its expected times: the departure, or the arrival at its last stop. A cancelled call is passed by, and a cancelled trip has none.
_Avoid_: Next stop (in code), upcoming call, current stop

**Passed call**:
The last call of a journey that SIRI-ET has sent as a `RecordedCall`: a stop its vehicle has already passed. A later `EstimatedCall` at the same stop and aimed time never undoes it. An Estimated trip with one is never drawn before it, and runs on its times past it.
_Avoid_: Last stop (that is a trip's final call), current stop, recorded stop

**Position**:
Where a trip is at a moment, as a point on its pattern's path.
_Avoid_: Location, coordinates

## Data states

**Data state**:
How much Mylder knows about a trip right now: Estimated, Timetable only or No signal. An aircraft's is Live, Ageing, Estimated or No signal. A departure shows its trip's data state.
_Avoid_: Status, freshness, quality

**Live**:
An aircraft's position is one it broadcast itself, younger than two of the aircraft feed's polls (20 s), so the aircraft itself said where it is. No trip is Live: no source Mylder reads reports a vehicle's position.
_Avoid_: Real-time, GPS

**Ageing**:
An aircraft's broadcast position is 20 to 60 s old, carried forward along its track. No trip is Ageing.
_Avoid_: Old, delayed

**Estimated**:
The position is worked out rather than sent: a trip's by Mylder, from its timetable and its update from SIRI-ET; an aircraft's by ground receivers.
_Avoid_: Predicted, calculated

**Timetable only**:
The trip has had no realtime this service day, so it is placed where its timetable says it should be. Every trip of an interval line is one.
_Avoid_: Scheduled, scheduled only, static

**No signal**:
The trip had realtime, and it stopped: SIRI-ET's feed has sent no message for five minutes. An aircraft is No signal when its position is 60 s old or its feed has failed for over 60 s.
_Avoid_: Stale, lost, offline

## Page conditions

**Disconnected**:
The browser's own polls of Mylder fail. The page says so at once, dots keep moving on what the browser has, and data states age by the clock. A condition of the page, not a data state.
_Avoid_: Offline, No signal (for the page), Paused

## Disruptions

**Data card**:
Mylder's own card in the Disruptions list for a gap in its data, such as no delays from SIRI-ET's feed for five minutes, shown first and marked as Mylder's.
_Avoid_: System alert, status card

## Retired

Words that left with the Rejseplanen API (ADR 0020). Don't use them for anything Mylder does now; code that still names them goes with the API's code.

**Live and Ageing (for a trip)**:
A trip's position reported by its vehicle, fresh or carried forward. Aircraft keep both words.

**Report**:
A trip's position as its vehicle sent it, from a `REPORT_ONLY` answer.

**Computed position**:
A position Rejseplanen worked out for a trip, from a `CALC_REPORT` answer or `journeyDetail`.

**Position mode**:
Which kind of `journeyPos` call the tracker made, `REPORT_ONLY` or `CALC_REPORT`.

**Budget**:
The free key's 50,000 calls a month, and the pacing that stretched the poll as it ran down (ADR 0009).

**On-demand call**:
A `departureBoard`, `multiDepartureBoard`, `multiArrivalBoard` or `journeyDetail` call made when a viewer opened a stop or a vehicle. Stop and trip panels answer from the timetable and SIRI-ET instead.

**Disruption message**:
One of Rejseplanen's messages about the network, as a stop's board or a trip's detail carries it. Mylder asks for none on its own: the Disruptions screen lists SIRI-ET's cancellations instead.

**Paused**:
The page condition for no answers from Rejseplanen, or a spent budget.
