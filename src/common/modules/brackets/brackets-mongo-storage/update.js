const BracketModel = require("../bracket.model");
const GameModel = require("../../../../v7/modules/game/game.model").default;
const ScheduleGamesModel = require("../../../../v7/modules/schedulegames/schedulegames.model").default;
const {
  removeUndefinedValues,
} = require("../../../helpers/removeUndefinedValues.helper");

const logger = require("../../../../../app-config/utills/winston.util");

/**
 * @param storage {BracketsMongoStorage}
 * @param table {"stage"|"match"}
 * @param arg {string}
 * @param value {any}
 * @return {Promise<boolean>}
 */
async function update(storage, table, arg, value) {
  switch (table) {
    case "stage": {
      // Used to update the seed orderings
      const bracketId = arg;
      await BracketModel.findByIdAndUpdate(bracketId, { ...value });
      return true;
    }

    case "match": {
      const gameId = arg;

      storage.changeHistory.game.push(gameId);
      const opponent1 =
        value.opponent1 && removeUndefinedValues(value.opponent1);
      const opponent2 =
        value.opponent2 && removeUndefinedValues(value.opponent2);
      await GameModel.findByIdAndUpdate(gameId, {
        ...value,
        opponent1,
        opponent2,
        homeTeam: opponent1?.id,
        opponentTeam: opponent2?.id,
      });

      await updateScheduleGamesWithChange(storage, gameId, value);
      return true;
    }
  }
}

/**
 * Update the ScheduleGamesModel instances that correspond to the given
 * gameId.
 *
 * This keeps the ScheduleGames table in sync with what brackets-manager is
 * putting on the Game. (We probably would be better off not having this
 * info in two places, but that would be a bigger change.)
 */
async function updateScheduleGamesWithChange(storage, gameId, value) {
  const schedGames = await ScheduleGamesModel.find({
    gameId,
  }).exec();
  if (schedGames.length > 1) {
    logger.warn(
      `brackets-mongo-storage.update: Found ${schedGames.length} scheduled games for game ${gameId}. Updating all of them but was not expecting this!`
    );
  }
  for (const schedGame of schedGames) {
    const team0Id = value.opponent1.id;
    const team1Id = value.opponent2.id;
    if (team0Id !== undefined && schedGame.teams[0].teamid !== team0Id) {
      schedGame.teams[0].teamid = team0Id;
    }
    if (team1Id !== undefined && schedGame.teams[1].teamid !== team1Id) {
      schedGame.teams[1].teamid = team1Id;
    }
    await schedGame.save();
    storage.changeHistory.scheduleGame.push(schedGame._id.toString());
  }
}

module.exports = update;
