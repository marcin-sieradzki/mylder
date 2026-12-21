# Mylder drops the Rejseplanen API

Mylder runs on the Labs GTFS timetable (ADR 0010) and SIRI-ET's delays and cancellations through the listener (ADR 0019), and on nothing from Rejseplanen API 2.0. ADR 0018 kept the API's code waiting for the key (#23); the key is not coming. The requests to Labs in October and November 2026 and the escalation to Rejseplanen's support got no answer, and Labs opened its GTFS and stop data to everyone while API 2.0 still needs an approval nobody gives. So the API's code (the client and its answer schemas, the simulated Rejseplanen, the API recordings, the call budget, the API health, the position modes, the on-demand `departureBoard`, `multiDepartureBoard`, `multiArrivalBoard` and `journeyDetail` calls and their corrections, `himsearch`'s disruption messages) runs nowhere in production, while every test, journey, doc and screen still pays for it. Decided with Marcin on 20 December 2026 (spec #263).

This supersedes ADR 0002 (the API is the only realtime source), ADR 0009 (one call a minute while someone watches, under a monthly budget) and ADR 0018 (the API joins when the key arrives). It amends ADR 0005: no vehicle position is reported, so the rule that a computed position is never Live is moot for vehicles and kept as history; it still holds for aircraft, whose multilateration positions are never Live. It amends ADR 0013: the demo runs the tracker on the timetable source with the SIRI-ET reader over the `siri-et` recording's messages, looped, instead of the simulated Rejseplanen, and keeps looping the recorded aircraft. ADRs 0007, 0008, 0010 and 0019 stand.

## Considered Options

- **Keep the API's code waiting for the key (ADR 0018).** Costs nothing to decide, but every change keeps paying for code no rider reaches: screen tests and journeys on recorded API answers, docs and a legend that describe Live and Ageing dots nobody sees, and snapshot fields no screen should read. And the key has had no date for months.
- **Keep the API's code behind a switch that is off.** The same cost, with one more setting that turns on code nothing tests against the real API.
- **Drop the API, and with it the Disruptions screen and No signal.** Simpler still, but SIRI-ET's cancellations need a screen, and a quiet SIRI-ET feed needs No signal to stay honest. Both stay.

## Consequences

- A vehicle is Estimated, Timetable only or No signal (`docs/data-states.md`). Live and Ageing leave as vehicle states, and the legend, the About dialog and City pulse lose what only reported positions filled. Aircraft keep Live and Ageing: their positions are broadcast (ADR 0014).
- An opened stop and an opened trip answer from the timetable and the snapshot's SIRI-ET steps and cancellations, the same every time, with no call and no cache.
- The Disruptions screen lists SIRI-ET's cancelled trips and cancelled calls only, and Mylder's data cards.
- The tracker calls no Rejseplanen endpoint. `MYLDER_SOURCE` takes `timetable` (the default) or `timetable:<folder>`; `REJSEPLANEN_KEY` and `MYLDER_POSITION_MODE` go. The snapshot drops the position mode, the API health, the budget, the status's calls and the disruption messages' summary, and the poll interval is a fixed minute.
- Tests, e2e journeys, the demo and `verify-mylder` run on the timetable source with SIRI-ET's recorded messages. `recordings/` keeps `siri-et`, `timetable-source`, `timetable-ending` and the aircraft answers.
- The SIRI-ET listener and reader, the run lease and the store (#259), the motion code and the aircraft source are unchanged.
- Bringing reported positions back takes a new ADR and a new source, such as a Danish SIRI-VM or GTFS-Realtime feed, none of which exists for Copenhagen today; not the API's old code.

**Amended 20 December 2026:** a saved timetable is picked by `MYLDER_TIMETABLE_FROM=<folder>`, not by `MYLDER_SOURCE`, which takes `timetable` or is left empty (the default, the timetable source).
