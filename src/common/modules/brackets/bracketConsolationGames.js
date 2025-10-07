/* eslint-disable no-console */

const { Status } = require("brackets-model");

const GameModel = require("../../../v7/modules/game/game.model").default;

const manager = require("./bracketManagerSingleton");

/*
 Note: the code here is not used at present, because we don't support
 double-elimination tournaments or consolation games.

 This was written a while ago and is untested.  It is parked here for when
 we decide to add this feature.
 */

const createConsolationGameForParticipantIfNecessary = async (
  bracket,
  game,
  participantId
) => {
  const nextMatches = await manager.find.nextMatches(game.id, participantId);

  if (nextMatches.length > 0) {
    console.log(
      `Participant ${participantId} in game ${game.id} still has matches to play.`
    );
    return;
  }

  const playedGamesCount = await GameModel.count({
    bracketId: game.bracketId,
    $or: [
      {
        "opponent1.id": participantId,
        opponent2: { $ne: null }, // Not a BYE
      },
      {
        opponent1: { $ne: null }, // Not a BYE
        "opponent2.id": participantId,
      },
    ],
  });

  if (playedGamesCount >= bracket.settings.gameGuarantee) {
    console.log(
      `Participant ${participantId} in game ${game.id} was eliminated, without the need for consolation games.`
    );
    return;
  }

  const availableConsolationGames = await GameModel.find({
    bracketId: game.bracketId,
    consolationGame: true,
    $or: [
      { "opponent1.id": null }, // To be determined (TBD)
      { "opponent2.id": null }, // or TBD
    ],
  }).select(["opponent1", "opponent2"]);

  if (availableConsolationGames.length === 0) {
    // Create a new consolation game with this participant
    await GameModel.create({
      bracketId: game.bracketId,
      status: Status.Waiting,
      opponent1: {
        id: participantId,
      },
      opponent2: {
        id: null, // TBD
      },
      consolationGame: true,
    });

    console.log(
      `Participant ${participantId} in game ${game.id} was eliminated, with the need of a new consolation game.`
    );
    return;
  }

  // Use the first available slot in the first available consolation game
  const [firstAvailableConsolationGame] = availableConsolationGames;
  const { opponent1, opponent2 } = firstAvailableConsolationGame;

  if (opponent1.id === null && opponent2.id === null) {
    await GameModel.findOneAndUpdate(
      { _id: firstAvailableConsolationGame.id },
      {
        status: Status.Waiting,
        opponent1: { id: participantId },
      }
    );
  }

  const side = opponent1.id === null ? "opponent1" : "opponent2";

  await GameModel.findOneAndUpdate(
    { _id: firstAvailableConsolationGame.id },
    {
      status: Status.Ready, // One participant was already there.
      [side]: { id: participantId },
    }
  );

  console.log(
    `Participant ${participantId} in game ${game.id} was eliminated, and put into an existing consolation game.`
  );
};

module.exports = {
  createConsolationGameForParticipantIfNecessary,
};
