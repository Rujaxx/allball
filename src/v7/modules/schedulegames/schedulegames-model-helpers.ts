/**
 * All the fields on ScheduleGamesModel that are for tournaments.
 *
 * These are just passed through to the frontend unchanged in a number of
 * places, so they're worth calling out as a set.
 *
 * @type {string[]}
 */
export const scheduleGamesModelTournamentsFields = Object.freeze([
  "bracketId",
  "groupId",
  "roundId",
  "groupNumber",
  "roundCount",
  "roundNumber",
  "gameId",
  "gameInBracketNumber",
  "gameInRoundNumber",
]);

/**
 * All the fields on ScheduleGamesModel that are for putting placeholders
 * in the schedule.
 *
 * @type {string[]}
 */
export const scheduleGamesModelPlaceholderFields = Object.freeze([
  "isPlaceholder",
  "placeholderName",
  "placeholderNameTeam0",
  "placeholderNameTeam1",
]);

/**
 * All the fields on ScheduleGamesModel that are for exhibition games.
 *
 * @type {string[]}
 */
export const scheduleGamesModelExhibitionFields = Object.freeze([
  "isHomeExhibition",
  "isAwayExhibition",
]);
