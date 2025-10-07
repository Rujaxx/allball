const { helpers } = require("brackets-manager");

/**
 * Returns the bracket type required to satisfy the game guarantee.
 *
 * @param {number} gameGuarantee Minimum of games guaranteed to play for any participant.
 * @returns {import('brackets-model').StageType}
 */
function getBracketTypeFromGameGuarantee(gameGuarantee) {
  return gameGuarantee > 1 ? "double_elimination" : "single_elimination";
}

/**
 * @param {number} participantCount Number of participant in the bracket.
 * @returns {number}
 */
function getMaximumPossibleGameGuarantee(participantCount) {
  // Enabling a game guarantee greater than this would mean that the winner
  // of the bracket also has consolation games.
  return helpers.getUpperBracketRoundCount(participantCount);
}

function getConsolationGamesCountForEliminatedParticipant(match) {}

module.exports = {
  getBracketTypeFromGameGuarantee,
  getMaximumPossibleGameGuarantee,
  getConsolationGamesCountForEliminatedParticipant,
};
