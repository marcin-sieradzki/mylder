# Language and About

The page reads in English at `/en` and Danish at `/da`; the language switch keeps the rest of the address (map view, filters, open panel). The About dialog holds the sources and licences, the three data states a vehicle can be in (Estimated, Timetable only, No signal, never Live or Ageing), the page's status and the keys.

## Sub-features

- `lang-switch` moves between `/en` and `/da` and keeps the query.
- `lang-root` sends `/` to the browser's language.
- `about-open` opens About from the top bar's button or the corner credit, and Esc closes it.
- `about-timetable` names the timetable as the source on the timetable source, and credits it.
- `about-delays` with SIRI-ET's delays: About names them as a source with their latest update and credits Rejsekort & Rejseplan A/S, as the corner credit does.

## How to get to it (user POV)

- Choose Dansk or English in the top bar.
- Choose the About button (ⓘ) or the Rejseplanen link in the corner credit.
- The same, on the baseline launch with SIRI-ET's delays, or on a launch on the timetable source alone (`launch.sh <run-id> <port> timetable`).

## Driving it with drive.ts

Preconditions:

- Baseline.

- **Switch.** `page.goto('/en?line=5C')`, `page.getByRole('navigation', { name: 'Language' }).getByRole('link', { name: 'Dansk' }).click()`; the address is `/da?line=5C` and `html[lang]` is `da`; back with the `Sprog` navigation's `English` link.
- **About.** `page.getByRole('button', { name: 'About Mylder' }).click()` (`Om Mylder` in Danish) opens `getByRole('dialog', { name: 'About Mylder' })` with the data states and the keys; the list of states has three items, `Estimated`, `Timetable only` and `No signal` (`Beregnet`, `Kun køreplan`, `Intet signal`), and the dialog says nothing of Live, Ageing or positions computed by Rejseplanen; Esc closes it.
- **About on the timetable source alone.** On a launch with `timetable` as the third argument, open About: the `Source` fact reads "Rejseplanen's timetable, no live positions yet", the dialog says "The positions on this page are the timetable's plan, not reports from the vehicles." and not "not real", credits "Timetable data: Rejseplanen, under CC BY 4.0. Timetable of <date>." with the deployed timetable's prepared date (`/api/snapshot`'s `status.timetable.prepared`), and adds no "live positions aren't connected yet" line under the data states. Its This page facts are `Source`, `Poll` "Every 60 s" and `Server store` "Available", with no `Delays` fact on a launch without delays (never "—" or "Unknown"). In Danish (`Om Mylder`): `Kilde` "Rejseplanens køreplan, endnu ingen livepositioner", `Forespørgsel` "Hvert 60. sekund", `Serverlager` "Tilgængeligt", "Positionerne på denne side er køreplanens plan, ikke meldinger fra køretøjerne." and "Køreplansdata: Rejseplanen, under CC BY 4.0. Køreplan fra <date>.".
- **About with SIRI-ET's delays.** On the baseline launch, wait a minute for the table to fill: the corner credit reads "Transit data: Rejseplanen (CC BY 4.0) · Delays: Rejsekort & Rejseplan A/S · © OpenStreetMap contributors · …", the company unlinked. Open About: its `Delays` fact reads "Rejseplanen's SIRI-ET, updated HH:MM:SS", `/api/snapshot`'s `updates.lastMessage` on Copenhagen's clock, and the credits say "Delays and cancellations: Rejsekort & Rejseplan A/S, through Rejseplanen's SIRI-ET.", with no licence named. In Danish: `Forsinkelser` "Rejseplanens SIRI-ET, opdateret HH:MM:SS", "Forsinkelser og aflysninger: Rejsekort & Rejseplan A/S, via Rejseplanens SIRI-ET." and the credit's "Forsinkelser: Rejsekort & Rejseplan A/S". On a launch without delays, none of these. With `--phone` the same, the credit wrapping above the sheet's peek.
- **From the credit.** With `--phone`, `page.getByRole('link', { name: 'Rejseplanen' }).click()` opens the same dialog.

## Gotchas

- `/` redirects by the browser's `Accept-Language`; set the context's locale to test it.
