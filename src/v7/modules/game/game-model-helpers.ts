/**
 * All the fields on GameModel that are for basic behavior that we'd expect
 * to be in any response.
 *
 * @type {string[]}
 */
export const gameModelBaseFields = Object.freeze([
  "eventId",
  "divisionId",
  "venueId",
  "courtId",
  "staffId",
  "homeTeam",
  "opponentTeam",
  "gameschedule",
  "paid",
]);

/**
 * All the fields on GameModel that are for tournaments.
 *
 * These are just passed through to the frontend unchanged in a number of
 * places, so they're worth calling out as a set.
 *
 * @type {string[]}
 */
export const gameModelTournamentsFields = Object.freeze([
  "bracketId",
  "groupId",
  "roundId",
  "number",
  "opponent1",
  "opponent2",
  // Not fully implemented yet.
  // "consolationGame",
]);

