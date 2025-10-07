const { makeLookupUnwind } = require("../../helpers/mongo-utils");

const {
  calcGameInBracketNumber,
  calcParentGameInBracketNumbers,
  calcParentGames,
  makeNameForGame,
  makeNameFromBracketLocationOrOverrides,
} = require("./bracketUtils");

/**
 * Add various fields related to the bracket and round that this game is in.
 *
 * This adds `parentNumbers` and `game.teams` (if placeholders need to be set
 * up).
 *
 * @param games {any[]} The games to process. May be GameModel,
 * ScheduledGamesModel, or anything similar. Expected to have `game.bracket`
 * set for each entry that needs processing.
 * @param deleteBracketFieldAfterwards If true, `game.bracket` is
 * deleted once it has been processed, except for `game.bracket.name`.
 * @param abbreviatedName {boolean} If true, the shorter placeholder team
 * names are used (so "Winner #1" vs "Winner of game 1").
 */
async function addBracketFieldsToGames(
  games,
  {
    deleteBracketFieldAfterwards = false,
    abbreviatedName = false,
    forPotentialGames = false,
    newNameFormat = false,
    getAllGameEventsScreen = false,
  }
) {
  for (const game of games) {
    const { bracket, roundId, groupId } = game;
    const bracketSize = bracket?.settings?.size;
    if (!bracketSize) {
      continue;
    }
    const group = groupId
      ? bracket.groups.find((g) => g._id.toString() === groupId.toString())
      : undefined;
    const round = roundId
      ? bracket.rounds.find((r) => r._id.toString() === roundId.toString())
      : undefined;
    let parentGames;
    let gameInRoundNumber;
    let roundNumber;
    if (group && round) {
      if (!game.groupNumber) {
        game.groupNumber = group.number;
      }
      if (!game.roundNumber) {
        game.roundNumber = round.number;
      }
      const { groupNumber = 1 } = game;
      roundNumber = game.roundNumber;
      gameInRoundNumber = game.gameInRoundNumber || game.number;
      const gameInBracketNumber = calcGameInBracketNumber(
        bracket,
        group,
        roundNumber,
        gameInRoundNumber
      );
      game.gameInBracketNumber = gameInBracketNumber;
      game.parentNumbers = calcParentGameInBracketNumbers(
        bracket,
        groupNumber,
        roundNumber,
        gameInRoundNumber
      );
      parentGames = calcParentGames(
        bracket,
        groupNumber,
        roundNumber,
        gameInRoundNumber
      );
      const roundCount = bracket.rounds.filter(
        (r) => r.groupId.toString() === groupId.toString()
      ).length;
      game.roundCount = roundCount;
      if (!game.teams) {
        game.teams = [];
      }
      if (!game.tournamentName) {
        game.tournamentName =
          game.placeholderName ||
          makeNameForGame(
            bracket,
            groupNumber,
            roundNumber,
            gameInRoundNumber,
            gameInBracketNumber,
            roundCount,
            false
          );
      }
    } else {
      // Placeholder games will not have a group or round, but we still
      // want to put the names in place.  Set tournamentName here, and
      // add enough fake data so that the game.teams population below
      // goes through.  As long as the placeholderNameTeam[01] are set,
      // the values below won't matter.

      // If neither `tournamentName` nor `matchName` (newly added)
      // are provided, use `placeholderName` as a default for `tournamentName`.
      // Otherwise, if `matchName` exists in `gameModelData.meta`,
      // assign it to `tournamentName`.
      if (!game.tournamentName && !game.gameModelData?.meta?.matchName) {
        game.tournamentName = game.placeholderName;
      } else if (game.gameModelData?.meta?.matchName) {
        game.tournamentName = game.gameModelData.meta.matchName;
      }
      parentGames = [];
      roundNumber = 1;
      gameInRoundNumber = 1;
    }
    let modifiedName = "";
    for (let i = 0; i < 2; i++) {
      const placeholder = { home: i === 0 };
      if (game.scheduleId) {
        placeholder.scheduleId = game.scheduleId;
      }
      if (game.teams.length < i) {
        game.teams.push(placeholder);
      } else if (!game.teams[i]) {
        game.teams[i] = placeholder;
      }
      if (!game.teams[i]?.name) {
        // eslint-disable-next-line no-inner-declarations
        function makeName(isAbbreviated) {
          return makeNameFromBracketLocationOrOverrides(
            bracket,
            game,
            i,
            parentGames,
            gameInRoundNumber,
            roundNumber,
            i === 0 ? game.opponent1 : game.opponent2,
            isAbbreviated
          );
        }

        game.teams[i].name = makeName(abbreviatedName);
        if (abbreviatedName) {
          game.teams[i].longName = makeName(false);
        }
        if (newNameFormat && !game.teams[i]._id) {
          modifiedName =
            modifiedName ||
            `${forPotentialGames ? "" : "Potential Game: "}${
              game.bracket.name
            }: ${game.tournamentName}`;
          game.teams[i].name = modifiedName;
          if (getAllGameEventsScreen) {
            game.tournamentName = modifiedName;
          }
        }
        if (!game.teams[i]._id) {
          game.teams[i].isPlaceholder = true;
        }
      }
      if (deleteBracketFieldAfterwards) {
        const bracketName = game.bracket.name;
        game.bracket = {
          name: bracketName,
        };
      }
    }

    /** if(only one team is placeholder team in array) if the a placeholder team was at position 0,
     * but due to lookup we will get only one team which was causing reversal of positions
     * so we are reversing again to fix the positions of teams in array
     */
    if (!game.teams[0].isPlaceholder && !game.teams[0].home) {
      game.teams.reverse();
      game.teams[0].home = true;
    }
  }
}

const lookupBracketStages = makeLookupUnwind(
  "brackets",
  "bracketId",
  "_id",
  "bracket",
  { preserveNullAndEmptyArrays: true }
);

module.exports = {
  addBracketFieldsToGames,
  lookupBracketStages,
};
