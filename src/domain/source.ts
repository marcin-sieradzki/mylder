// The modes SIRI-ET's delays never reach (ADR 0019): the tracker's join leaves them alone, and City
// pulse's shares with an update read as "—" for them.

/**
 * The modes SIRI-ET carries no journeys of (ADR 0019): no dataset covers the Metro or the light
 * rail, so their trips are never joined to an update and their share of delays is unknown, not 0.
 */
export const NOT_IN_SIRI_ET: ReadonlySet<string> = new Set(['metro', 'light-rail'])
