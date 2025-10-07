const ScheduleGameModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;

const { getPotentialTournamentGames } = require("./bracketGames");
const GameModel = require("../../../v7/modules/game/game.model").default;
const EventRegistrationModel =
  require("../../../v7/modules/eventRegistration/eventRegistration.model").default;
const { findDependentConsolationMatches } = require("./bracketUtils");
const mongoose = require("mongoose");

const BracketType = require("./bracketType");
const BracketModel = require("./bracket.model");
const PopulateFrom = require("./PopulateFrom");

const {
  calcTeamsForBracket,
  createBracketPositions,
  calcDivisionStandings,
  calcPoolStandings,
} = require("./bracketSeeding");

const logger = require("../../../../app-config/utills/winston.util");

/**
 * @param {string} eventId
 * @param {string} divisionId
 * @param {string} name
 * @param {number} seedCount
 * @param {BracketType} bracketType
 * @param {GrandFinalType} grandFinal
 * @param {PopulateFrom} seedType
 * @param {"standard"|"balanced"} bracketPlacement
 * @param {"auto"|"manual"} [autofillBracket]
 * @param {boolean} [isBracketSizeReady]
 * @param {boolean} [isSeedingReady]
 * @param {boolean} [consolationFinal] Enables a consolation final (3rd/4th
 * place game).
 * @return {Promise<BracketModel>}
 */
async function createBracketAndPopulate({
  userId,
  eventId,
  divisionId,
  name,
  seedCount,
  bracketType,
  grandFinalType,
  seedType,
  bracketPlacement,
  autofillBracket,
  isBracketSizeReady,
  isSeedingReady,
  consolationFinal,
  divisionSeedSelection,
  poolSeedSelection,
}) {
  // For per-pool seeding we do the ordering ourselves, since brackets-manager
  // does not support what we need.  For division-based seeding we have it
  // do the ordering, because that way we get the seed numbers set correctly.
  const seedOrdering =
    seedType === PopulateFrom.PoolStandings ? ["natural"] : ["inner_outer"];
  const gameGuarantee = bracketType === BracketType.double_elimination ? 2 : 1;

  /**
   * @type {import('brackets-model').InputStage}
   */
  const input = {
    name,
    eventId,
    divisionId,
    type: bracketType,
    bracketPlacement,
    seedType,
    seedCount,
    settings: {
      gameGuarantee,
      ...(bracketType === BracketType.double_elimination
        ? { grandFinal: grandFinalType }
        : {}),
      seedOrdering,
      autofillBracket,
      consolationFinal,
    },
    createdBy: userId,
  };

  const bracket = new BracketModel(input);
  if (isBracketSizeReady || isSeedingReady) {
    const seedingSelections = new Map();

    if (
      seedType === PopulateFrom.DivisionStandings &&
      divisionSeedSelection !== undefined
    ) {
      const fullDivisionStandings = await calcDivisionStandings(
        eventId,
        divisionId,
        -1,
        true
      );

      divisionSeedSelection.forEach((seed) => {
        seedingSelections.set(fullDivisionStandings[seed - 1], {
          type: "division_seed",
          seed_number: seed,
        });
      });
    } else if (
      seedType === PopulateFrom.PoolStandings &&
      poolSeedSelection !== undefined
    ) {
      const fullPoolStandings = await calcPoolStandings(
        eventId,
        divisionId,
        -1,
        false
      );

      Object.entries(poolSeedSelection).forEach(([poolId, seeds]) => {
        const poolData = fullPoolStandings.find(
          (pool) => pool.poolId.toString() === poolId
        );
        const seedsArray = [];
        seeds.forEach((seed) => {
          seedsArray.push(poolData.standings[seed - 1]);
        });
        seedingSelections.set(poolId, {
          poolId,
          standings: seedsArray,
        });
      });
    }

    const poolSeeding =
      seedType === PopulateFrom.PoolStandings
        ? Array.from(seedingSelections, ([, value]) => ({
            ...value,
          }))
        : [];

    const divisionSeeding =
      seedType === PopulateFrom.DivisionStandings
        ? Array.from(seedingSelections.keys())
        : [];

    const seedings = await calcTeamsForBracket(
      bracket,
      seedCount,
      seedType,
      bracketPlacement,
      isSeedingReady,
      poolSeeding,
      divisionSeeding
    );
    bracket.settings.size = seedings.length;
    await bracket.save();
    try {
      await createBracketPositions(
        bracket,
        seedings,
        isSeedingReady,
        poolSeeding,
        seedingSelections
      );
    } catch (e) {
      logger.error(
        "bracket.controller.createBracket: failed to save seedings, rolling back",
        { error: e }
      );
      await bracket.delete();
      throw e;
    }
  } else {
    await bracket.save();
  }
  return BracketModel.findById(bracket._id);
}

async function calculatePotentialGamesForBracket(bracketId, eventId, userId) {
  const [gamesOfBracket, consolationGames, bracket] = await Promise.all([
    ScheduleGameModel.find(
      { bracketId },
      { teams: true, gameId: true },
      { lean: true }
    ),
    GameModel.find(
      {
        bracketId,
        consolationGame: true,
      },
      { meta: true, _id: true },
      { lean: true }
    ),
    BracketModel.findById(
      bracketId,
      { _id: true, isFilled: true, publishedOn: true, divisionId: true },
      { lean: true }
    ),
  ]);
  // Was throwing error if schedule game didn't have bracket
  if (!bracket?.publishedOn) {
    return;
  }
  const consolationGamesWithScheduleGameId = consolationGames.map(
    (consolationGame) => {
      const scheduleGameId = gamesOfBracket.find(
        (sg) => sg.gameId.toString() === consolationGame._id.toString()
      );

      return {
        ...consolationGame,
        scheduleGameId: scheduleGameId ? scheduleGameId._id : null,
      };
    }
  );

  let uniqueTeamIds = new Set();
  const currentGames = [];
  let gamesWithTeams = new Set();

  gamesOfBracket.forEach((doc) => {
    currentGames.push(doc._id.toString());
    let teamsInMatch = 0;
    doc.teams.forEach((team) => {
      if (team.teamid) {
        uniqueTeamIds.add(team.teamid.toString());
        teamsInMatch++;
      }
    });
    if (teamsInMatch === 2) {
      gamesWithTeams.add(doc._id.toString());
    }
  });

  uniqueTeamIds = [...uniqueTeamIds];
  if (!bracket.isFilled) {
    // Add potential games for all the teams that are not in the uniqueTeamIds
    const gamesWithoutTeams = gamesOfBracket.filter(
      (game) => !gamesWithTeams.has(game._id.toString())
    );
    const allTeams = await EventRegistrationModel.find(
      { event: eventId, division: bracket.divisionId },
      { team: true },
      { lean: true }
    );

    const allTeamsIds = allTeams.map((team) => team.team.toString());
    const teamsNotInBracket = allTeamsIds.filter(
      (teamId) => !uniqueTeamIds.includes(teamId)
    );

    // I need to add all schedulegames ids to the potential games of all the teams that are not in the bracket
    const promisesForTeamsNotInBracket = teamsNotInBracket.map(
      async (teamId) => {
        return updatePotentitialGamesForBracket(
          [...gamesWithoutTeams],
          currentGames,
          teamId,
          eventId
        );
      }
    );

    await Promise.all(promisesForTeamsNotInBracket);
  } else {
    // this is for when the bracket is filled and I need to clean the potential games of all the teams
    // to avoid having potential games that are not possible anymore for teams that are not in the bracket
    const teamsByDivision = await EventRegistrationModel.find(
      { event: eventId, division: bracket.divisionId },
      { team: true },
      { lean: true }
    );

    const teamsByDivisionIds = teamsByDivision.map((team) =>
      team.team.toString()
    );
    const teamsNotInBracket = teamsByDivisionIds.filter(
      (teamId) => !uniqueTeamIds.includes(teamId)
    );

    const promisesForTeamsNotInBracket = teamsNotInBracket.map(
      async (teamId) => {
        return updatePotentitialGamesForBracket(
          [],
          currentGames,
          teamId,
          eventId
        );
      }
    );
    await Promise.all(promisesForTeamsNotInBracket);
  }

  const promises = uniqueTeamIds.map(async (teamId) => {
    const potentialGames = await getPotentialTournamentGames(
      { teamIds: teamId.toString(), eventId: eventId },
      userId,
      bracketId
    );

    const currentGameOfTeam = await GameModel.findOne({
      bracketId,
      $or: [{ "opponent1.id": teamId }, { "opponent2.id": teamId }],
      status: { $in: [0, 1, 2] },
    }).lean();

    const consolationMatchesForGames = findDependentConsolationMatches(
      consolationGamesWithScheduleGameId,
      potentialGames,
      currentGameOfTeam
    );

    return updatePotentitialGamesForBracket(
      [
        ...potentialGames.map((match) => mongoose.Types.ObjectId(match._id)),
        ...consolationMatchesForGames,
      ],
      currentGames,
      teamId,
      eventId
    );
  });

  await Promise.all(promises);
}

/**
 * Updates the EventRegistration with new potential games for a specific team in an event.
 *
 * @param {Array.<Object>} newPotentialGames - An array of objects, each containing a MongoDB ObjectId for the potential games.
 * @param {Array.<string>} bracketGames - An array of game IDs (strings) representing the current games in the bracket.
 * @param {string} teamId - A string representing the ID of the team.
 * @param {string} eventId - A string representing the ID of the event.
 */
async function updatePotentitialGamesForBracket(
  newPotentialGames,
  bracketGames,
  teamId,
  eventId
) {
  try {
    const bracketGamesSet = new Set(bracketGames.map((id) => id.toString()));

    // remove old potential games of the bracket
    await EventRegistrationModel.findOneAndUpdate(
      { team: teamId, event: eventId },
      {
        $pull: { potentialGames: { $in: [...bracketGamesSet] } },
      },
      { new: true }
    );

    // add new potential games of the bracket
    await EventRegistrationModel.findOneAndUpdate(
      { team: teamId, event: eventId },
      {
        $addToSet: { potentialGames: { $each: newPotentialGames } },
      },
      { new: true }
    );

    logger.info(
      `Potential games updated for team: ${teamId} on event: ${eventId}`
    );
  } catch (error) {
    logger.error(
      "updatePotentitialGamesForBracket: failed to update pma score",
      { eventId, teamId, error }
    );
  }
}

module.exports = {
  createBracketAndPopulate,
  calculatePotentialGamesForBracket,
  updatePotentitialGamesForBracket,
};
