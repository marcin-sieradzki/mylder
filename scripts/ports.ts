// Every port Mylder's own servers listen on, in one place, so a new server takes a free one and
// two never meet: Playwright's servers, the demo's, and the verifier's. The table in
// docs/testing-seams.md lists them, and ports.test.ts checks that they stay apart and that the
// table, the verifier's launch script and the factory's skill agree with this file.

/** Playwright's servers on the production build (playwright.config.ts). */
export const E2E_PORTS = {
  /**
   * The timetable source with SIRI-ET's updates from the SIRI-ET recording
   * (`MYLDER_UPDATES=recording:siri-et`), as production runs, with the weekday recording's
   * aircraft; the tests' base URL.
   */
  recording: 4173,
  /**
   * `MYLDER_SOURCE` unset, so the default source, the timetable, with the aircraft off: proves the
   * default source starts.
   */
  default: 4174,
  /**
   * API only: the weekday recording, for the snapshot route's tests of it alone, which count its
   * calls. Goes with the Rejseplanen API (spec #263).
   */
  snapshot: 4176,
  /**
   * API only: the crowded recording, for the tests that open a stop with more trains than it
   * lists. Goes with the Rejseplanen API (spec #263).
   */
  crowded: 4177,
  /**
   * API only: the simulation, chosen with `MYLDER_SOURCE=simulated`, with the aircraft off. Goes
   * with the Rejseplanen API (spec #263).
   */
  simulated: 4178,
  /**
   * The timetable source with SIRI-ET's updates from the SIRI-ET recording, at its clock, with the
   * aircraft off, for the delays' tests, which start its clock themselves.
   */
  updates: 4179,
  /**
   * API only: the weekday recording of Rejseplanen's answers, with its aircraft, for the journeys
   * that need its disruption messages or its banner. Goes with the Rejseplanen API (spec #263).
   */
  weekday: 4180,
} as const

/** The GitHub Pages demo, served from out/ (`npm run demo:serve`, playwright.demo.config.ts). */
export const DEMO_PORT = 4175

/**
 * `verify-mylder`'s launch.sh, run by hand: its default port, and the one its skill gives a
 * second run of main beside the branch.
 */
export const VERIFY_PORTS = { branch: 4300, main: 4301 } as const

/**
 * The factory's verifier in round `round` (from 1) of a ticket, as the factory's skill gives
 * them: main and the branch on the SIRI-ET recording, and a run on another recording, the
 * branch's and then main's on the same port.
 */
export const factoryVerifierPorts = (round: number) => ({
  main: 4300 + 2 * round,
  branch: 4301 + 2 * round,
  otherRecording: 4400 + round,
})
