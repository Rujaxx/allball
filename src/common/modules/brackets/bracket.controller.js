const PopulateFrom = require("./PopulateFrom");

const EventRegistrationModel =
  require("../../../v7/modules/eventRegistration/eventRegistration.model").default;

const mongoose = require("mongoose");

const {
  deleteScheduleMatchHelper,
} = require("../../../v7/helpers/deleteScheduleMatch.helper");

const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const EventModel = require("../../../v7/modules/event/event.model").default;
const GameModel = require("../../../v7/modules/game/game.model").default;
const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const TeamModel = require("../../../v7/modules/teams/team.model").default;
const PoolModel = require("../pools/pool.model");

const { getPublishedGames } = require("../game/scheduleGame.helper");
const {
  sendPNOnPublishedGame,
} = require("../../../v7/helpers/publishGames.helper");
const { isFeatureEnabled } = require("../../organizations/feature-flags");
const {
  createPracticeGameInvitations,
} = require("../../../v7/helpers/createGameInvitations");

const {
  changeTeamInTournamentGame,
  clearAllTournamentGameScores,
  getUnscheduledTournamentGames,
  handleLoserRoundGame,
} = require("./bracketGames");
const {
  createBracketAndPopulate,
  calculatePotentialGamesForBracket,
  updatePotentitialGamesForBracket,
} = require("./bracketManagement");
const BracketModel = require("./bracket.model");
const BracketPlacement = require("./BracketPlacement");
const {
  calcTeamsForBracket,
  createBracketPositions,
  calcPoolStandings,
  calcDivisionStandings,
} = require("./bracketSeeding");

const logger = require("../../../../app-config/utills/winston.util");
const manager = require("./bracketManagerSingleton");

/**
 * Create bracket
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.createBracket = async (req, res, next) => {
  const { eventId, ...bracketOptions } = req.validated;
  // Available as an option at the brackets-manager level, but hardcoded
  // for us right now.
  const gameGuarantee = 1;
  const bracketPlacement = BracketPlacement.Balanced;

  const userId = req?.user?.id;

  try {
    const event = await EventModel.findById(eventId);
    if (!event) {
      return sendResponse(res, false, 404, "Event not found");
    }

    if (
      bracketOptions.seedType === PopulateFrom.PoolStandings &&
      bracketOptions?.poolSeedSelection
    ) {
      const updatedPoolSeedSelection = {};
      for (const poolName in bracketOptions.poolSeedSelection) {
        const pool = await PoolModel.findOne({
          eventId,
          divisionId: bracketOptions.divisionId,
          poolName: poolName,
        }).lean();
        if (pool) {
          updatedPoolSeedSelection[pool._id] =
            bracketOptions.poolSeedSelection[poolName];
        } else {
          return sendResponse(res, true, 200, "Pool not found", {});
        }
      }
      bracketOptions.poolSeedSelection = updatedPoolSeedSelection;
    } else if (
      bracketOptions.seedType === PopulateFrom.DivisionStandings &&
      bracketOptions.seedCount > bracketOptions?.divisionSeedSelection?.length
    ) {
      // fill custom seeds if seedCount is greater than custom seeds
      bracketOptions.divisionSeedSelection =
        bracketOptions.divisionSeedSelection.concat(
          Array(
            bracketOptions.seedCount -
              bracketOptions.divisionSeedSelection.length
          ).fill(null)
        );
    }

    // this is to avoid duplicate bracket names in the same division of the same event
    const regexName = new RegExp(`^${bracketOptions.name}( - #\\d+)?$`, "i");
    const bracketNameExists = await BracketModel.find({
      eventId,
      name: regexName,
      divisionId: bracketOptions.divisionId,
    });

    if (bracketNameExists.length > 0) {
      bracketOptions.name =
        bracketOptions.name + ` - #${bracketNameExists.length + 1}`;
    }

    const bracket = await createBracketAndPopulate({
      userId,
      eventId,
      bracketPlacement,
      gameGuarantee,
      ...bracketOptions,
    });

    // this is to save the byegames on the meta data field
    const allSavedGames = await GameModel.find({
      bracketId: mongoose.Types.ObjectId(bracket._id),
      roundId: bracket.rounds[0]._id,
    }).lean();

    const updates = allSavedGames.map((game) => {
      const metaUpdates = {};

      if (game.opponent1 === null) {
        metaUpdates.opponent1_from = { type: "bye" };
      }
      if (game.opponent2 === null) {
        metaUpdates.opponent2_from = { type: "bye" };
      }

      return {
        _id: game._id,
        update: { ...game.meta, ...metaUpdates },
      };
    });

    await GameModel.bulkWrite(
      updates.map((game) => ({
        updateOne: {
          filter: { _id: game._id },
          update: {
            $set: {
              meta: game.update,
            },
          },
        },
      }))
    );

    return sendResponse(
      res,
      true,
      200,
      "Bracket created successfully.",
      bracket
    );
  } catch (error) {
    logger.error("bracket.controller.createBracket: internal error", { error });
    next(error);
  }
};

exports.publish = async (req, res, next) => {
  return publishUnpublish(true, req, res, next);
};

exports.unpublish = async (req, res, next) => {
  return publishUnpublish(false, req, res, next);
};

exports.publishAll = async (req, res, next) => {
  const eventId = req.params.eventId;
  try {
    const bracketsUnpublished = await BracketModel.find({
      eventId,
      publishedOn: { $exists: false },
    });

    if (bracketsUnpublished.length == 0) {
      return sendResponse(res, false, 404, "Not Found");
    }

    const promises = bracketsUnpublished.map(async (bracket) => {
      return publishUnpublish(
        true,
        { ...req, all: true, params: { id: bracket._id, ...req.params } },
        res,
        next
      );
    });

    await Promise.all(promises);

    return res.status(204).send();
  } catch (error) {
    logger.error(`bracket.controller.publishAll: internal error`, { error });
    next(error);
  }
};

async function publishUnpublish(isPublish, req, res, next) {
  const bracketId = req.params.id;
  try {
    const bracket = await BracketModel.findById(bracketId).exec();
    if (!bracket) {
      return sendResponse(res, false, 404, "Not Found");
    }
    bracket.publishedOn = isPublish ? Date.now() : undefined;
    await bracket.save();
    if (!bracket.publishedOn) {
      await removePotentialGamesBracket(bracket.divisionId, bracketId);
    } else {
      await calculatePotentialGamesForBracket(
        bracketId,
        bracket.eventId,
        req.user.id
      );
    }
    // this is to validate if the request is from publish all brackets
    if (req.all) {
      return;
    }
    return res.status(204).send();
  } catch (error) {
    logger.error(`bracket.controller.publish(${bracketId}): internal error`, {
      error,
    });
    next(error);
  }
}

/**
 * Removes specified games from the `potentialGames` field for teams in a given division and bracket.
 *
 * @param {mongoose.Types.ObjectId} divisionId - The ID used to find event registrations for the division.
 * @param {mongoose.Types.ObjectId} bracketId - The ID of the bracket used to locate and remove games.
 *
 * This function removes games from `potentialGames` for teams in the specified division and bracket.
 */
async function removePotentialGamesBracket(divisionId, bracketId) {
  const bracketGames = (
    await ScheduleGamesModel.find({ bracketId: bracketId })
  ).map((game) => game._id);
  await EventRegistrationModel.updateMany(
    {
      division: divisionId,
    },
    {
      $pull: {
        potentialGames: { $in: bracketGames },
      },
    }
  );
}

exports.finalizeStructure = (req, res, next) => {
  return finalizeStructureOrFill(false, req, res, next);
};

exports.fill = (req, res, next) => {
  return finalizeStructureOrFill(true, req, res, next);
};

async function finalizeStructureOrFill(isSeedingReady, req, res, next) {
  const bracketId = req.params.id;
  try {
    const bracket = await BracketModel.findById(bracketId).exec();
    if (!bracket) {
      return sendResponse(res, false, 404, "Not Found");
    }
    const { seedCount, seedType, bracketPlacement } = bracket;

    const divisionPools =
      seedType === PopulateFrom.PoolStandings && isSeedingReady
        ? await PoolModel.countDocuments({
            eventId: bracket.eventId,
            divisionId: bracket.divisionId,
            isDeleted: false,
          })
        : 0;

    const adjustedSeedCount =
      seedType === PopulateFrom.PoolStandings && isSeedingReady
        ? Math.ceil(seedCount / divisionPools)
        : seedCount;

    const seedings = await calcTeamsForBracket(
      bracket,
      adjustedSeedCount,
      seedType,
      bracketPlacement,
      isSeedingReady,
      [],
      []
    );

    // this is to not calculate the loser bracket again
    const loserBracketGames =
      bracket.type === "double_elimination"
        ? await GameModel.find({
            bracketId: bracketId,
            groupId: bracket.groups[1]._id,
          }).lean()
        : [];
    bracket.settings.size = seedings.length;
    await createBracketPositions(bracket, seedings, isSeedingReady);

    // Custom seed map logic
    const customSeedGames = isSeedingReady
      ? await GameModel.find({
          bracketId: mongoose.Types.ObjectId(bracketId),
          meta: { $exists: true },
        }).lean()
      : [];

    if (customSeedGames.length > 0) {
      const [fullDivisionSeedings, fullPoolDivisionSeedings] =
        await Promise.all([
          calcDivisionStandings(bracket.eventId, bracket.divisionId, -1, true),
          calcPoolStandings(bracket.eventId, bracket.divisionId, -1, true),
        ]);

      const poolStandingsMap = new Map(
        fullPoolDivisionSeedings.map((pool) => [pool.poolId, pool.standings])
      );

      for (const game of customSeedGames) {
        const homeTeam = game?.meta?.opponent1_from
          ? getOpponentId(
              game.meta.opponent1_from,
              fullDivisionSeedings,
              poolStandingsMap
            )
          : game.opponent1;

        game.opponent1 = homeTeam;
        game.homeTeam = homeTeam?.id || null;

        const opponentTeam = game?.meta?.opponent2_from
          ? getOpponentId(
              game.meta.opponent2_from,
              fullDivisionSeedings,
              poolStandingsMap
            )
          : game.opponent2;
        game.opponent2 = opponentTeam;
        game.opponentTeam = opponentTeam?.id || null;

        await Promise.all([
          await ScheduleGamesModel.findOneAndUpdate(
            { gameId: game._id },
            {
              $set: {
                "teams.0.teamid": game?.opponent1?.id,
                "teams.1.teamid": game?.opponent2?.id,
              },
            }
          ),
          GameModel.findByIdAndUpdate(game._id, game),
        ]);
      }
      const allSavedGames = await GameModel.find({
        bracketId: mongoose.Types.ObjectId(bracketId),
        roundId: bracket.rounds[0]._id,
      }).lean();

      const allTeams = allSavedGames
        .map((game) => [game.opponent1?.id, game.opponent2?.id])
        .flat();

      const existingTeams = new Map();
      let hasRepeatedTeams = false;

      for (let team of allTeams) {
        if (team === null || team === undefined) {
          continue;
        }
        if (existingTeams.has(team)) {
          hasRepeatedTeams = true;
          break;
        }
        existingTeams.set(team, true);
      }

      if (hasRepeatedTeams) {
        await Promise.all([
          GameModel.updateMany(
            { bracketId, opponent1: { $ne: null } },
            {
              $set: {
                "opponent1.id": null,
              },
              $unset: {
                homeTeam: true,
              },
            }
          ),
          GameModel.updateMany(
            { bracketId, opponent2: { $ne: null } },
            {
              $set: {
                "opponent2.id": null,
              },
              $unset: {
                opponentTeam: true,
              },
            }
          ),
          BracketModel.findByIdAndUpdate(bracketId, { isFilled: false }),
          ScheduleGamesModel.updateMany(
            { bracketId },
            {
              $unset: {
                "teams.0.teamid": true,
                "teams.1.teamid": true,
              },
            }
          ),
        ]);
        return sendResponse(res, false, 422, "Teams are repeated in games");
      }
    }

    const byeGames = isSeedingReady
      ? await GameModel.find({
          bracketId: mongoose.Types.ObjectId(bracketId),
          roundId: bracket.rounds[0]._id,
          $or: [{ "opponent1.id": null }, { "opponent2.id": null }],
        }).lean()
      : [];

    if (customSeedGames.length > 0 && byeGames.length > 0 && isSeedingReady) {
      await GameModel.updateMany(
        {
          bracketId: mongoose.Types.ObjectId(bracketId),
          roundId: { $ne: bracket.rounds[0]._id },
          $and: [
            { "meta.opponent1_from.type": { $ne: "bye" } },
            { "meta.opponent2_from.type": { $ne: "bye" } },
          ],
        },
        {
          $set: {
            "opponent1.id": null,
            "opponent2.id": null,
            status: 1,
          },
        }
      );

      const byeGameUpdates = byeGames.map((byeGame) => {
        byeGame.status = 2;
        if (byeGame.opponent1 === null) {
          byeGame.opponent1 = { temp: true };
        } else if (byeGame.opponent2 === null) {
          byeGame.opponent2 = { temp: true };
        }
        return GameModel.findByIdAndUpdate(byeGame._id, byeGame);
      });

      await Promise.all(byeGameUpdates);

      for (const byeGame of byeGames) {
        const winner = byeGame.opponent1.id ? "opponent1" : "opponent2";

        await manager.update.match({
          id: byeGame._id.toString(),
          [winner]: {
            result: "win",
          },
        });

        await GameModel.findByIdAndUpdate(byeGame._id, {
          $set: {
            [`${winner}.result`]: "win",
          },
        });
      }

      const resetByeGames = byeGames.map((byeGame) => {
        const updateFields = {};

        if (byeGame?.opponent1?.temp) {
          updateFields["opponent1"] = null;
        }
        if (byeGame?.opponent2?.temp) {
          updateFields["opponent2"] = null;
        }

        if (Object.keys(updateFields).length > 0) {
          return GameModel.findByIdAndUpdate(byeGame._id, {
            $set: updateFields,
          });
        }
        return null;
      });

      await Promise.all(resetByeGames.filter(Boolean));
    }

    if (loserBracketGames.length > 0) {
      const bulkUpdate = loserBracketGames.map((game) => {
        return {
          updateOne: {
            filter: { _id: game._id },
            update: {
              status: 1,
              opponent1: game.opponent1,
              opponent2: game.opponent2,
            },
          },
        };
      });

      await GameModel.bulkWrite(bulkUpdate);
    }

    // Push notifications should be triggered when a team is assigned to a scheduled placeholder game, and the game is published
    const isBracketCall = true;
    const games = await getPublishedGames({
      bracketId: mongoose.Types.ObjectId(bracketId),
      status: "published",
      "teams.teamid": { $exists: true },
    });
    createPracticeGameInvitations(games);
    sendPNOnPublishedGame(games, isBracketCall, "");

    if (bracket.publishedOn && isSeedingReady) {
      calculatePotentialGamesForBracket(
        bracketId,
        bracket.eventId,
        req.user.id
      );
    }

    return res.status(204).send();
  } catch (error) {
    logger.error(
      `bracket.controller.finalizeStructureOrFill(${isSeedingReady}, ${bracketId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
}

exports.getDataToEditMatchup = async (req, res, next) => {
  const { bracketId, matchRoundId } = req.params;
  try {
    const bracket = await BracketModel.findById(bracketId).lean();
    if (!bracket) {
      return sendResponse(res, false, 404, "Bracket not found");
    }

    const firstRound = bracket.rounds[0];

    const isRound1 = firstRound._id.toString() === matchRoundId;

    const divisionPools = await PoolModel.find({
      eventId: bracket.eventId,
      divisionId: bracket.divisionId,
    });

    const [fullDivisionSeedings, fullPoolDivisionSeedings] = await Promise.all([
      calcDivisionStandings(bracket.eventId, bracket.divisionId, -1, true),
      divisionPools.length > 0
        ? calcPoolStandings(bracket.eventId, bracket.divisionId, -1, true)
        : [],
    ]);

    const fullDivisionSeedsWithoutNulls = fullDivisionSeedings.filter(
      (seed) => seed !== null
    );

    const poolWithNameMap = new Map(
      divisionPools.map((pool) => [pool._id.toString(), pool.poolName])
    );

    const poolWithNames = [];

    fullPoolDivisionSeedings.forEach((pool) => {
      const poolName = poolWithNameMap.get(pool.poolId);
      if (poolName) {
        poolWithNames.push({
          id: pool.poolId,
          maxSeed: pool.standings.length,
          name: poolName,
        });
      }
    });

    const resp = {
      divisionSeedings: fullDivisionSeedsWithoutNulls,
      poolSeedings: poolWithNames,
      firstRound: isRound1,
    };
    return sendResponse(res, true, 200, "OK", resp);
  } catch (error) {
    logger.error("bracket.controller.getDataToEditMatchup: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * Get bracket
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getBracket = async (req, res, next) => {
  try {
    const bracketId = req.params.id;
    const isAllowedToSeeDrafts = await isUserAllowedToSeeDrafts(req.user.id);
    const bracket = await BracketModel.findById(bracketId)
      .select("-__v")
      .lean();
    if (!bracket || (!isAllowedToSeeDrafts && !bracket.publishedOn)) {
      return sendResponse(res, false, 404, "Not Found");
    }
    // These two are the data that backs stageData.  We don't need them in the
    // response twice.  brackets-viewer expects a slightly different naming
    // than the one we have in Mongo (for no reason that I know of).
    delete bracket.groups;
    delete bracket.rounds;
    const [stageData, matchesWithMeta] = await Promise.all([
      manager.get.stageData(bracketId),
      GameModel.find({
        bracketId: mongoose.Types.ObjectId(bracketId),
        meta: { $exists: true },
      })
        .select("meta consolationGame")
        .lean(),
    ]);
    const matches = stageData.match;

    // Create a map of games with meta to avoid O(n^2) complexity
    const metaMap = new Map(
      matchesWithMeta.map((game) => [game._id.toString(), game])
    );

    for (const match of matches) {
      const matchMeta = metaMap.get(match.id);
      if (matchMeta) {
        match.meta = matchMeta?.meta;
        match.consolationGame = matchMeta?.consolationGame;
      }
    }

    const scheduleGames = await ScheduleGamesModel.find({
      gameId: { $in: matches.map((m) => mongoose.Types.ObjectId(m.id)) },
      status: { $ne: "publishedDraft" },
    }).exec();
    const scheduledGames = Object.fromEntries(
      scheduleGames.map((sched) => [sched.gameId, sched.id])
    );
    for (const game of matches) {
      if (scheduledGames[game.id]) {
        game.scheduleGame = scheduleGames.find(
          (x) => x._id.toString() === scheduledGames[game.id]
        );
      }
    }
    const resp = {
      ...bracket,
      ...stageData,
      scheduledGames,
    };
    return sendResponse(res, true, 200, "OK", resp);
  } catch (error) {
    logger.error("bracket.controller.getBracket: internal error", { error });
    next(error);
  }
};

exports.getBracketsByEvent = async (req, res, next) => {
  const eventId = mongoose.Types.ObjectId(req.params.eventId);
  try {
    const publishedFilter = await publishedFilterForUser(req.user.id);
    const brackets = await BracketModel.find({
      ...publishedFilter,
      eventId,
    })
      .populate("divisionId", [
        "gender",
        "minAge",
        "maxAge",
        "level",
        "divisionName",
      ])
      .select("-__v")
      .lean();
    for (let bracket of brackets) {
      const bracketId = bracket._id;
      const [stageData, matchesWithMeta] = await Promise.all([
        manager.get.stageData(bracketId),
        GameModel.find({
          bracketId: mongoose.Types.ObjectId(bracketId),
          meta: { $exists: true },
        })
          .select("meta consolationGame")
          .lean(),
      ]);
      const matches = stageData.match;

      // Create a map of games with meta to avoid O(n^2) complexity
      const metaMap = new Map(
        matchesWithMeta.map((game) => [game._id.toString(), game])
      );

      for (const match of matches) {
        const matchMeta = metaMap.get(match.id);
        if (matchMeta) {
          match.meta = matchMeta?.meta;
          match.consolationGame = matchMeta?.consolationGame;
        }
      }
      bracket.matches = matches;
    }
    const resp = brackets.map((b) => ({
      ...b,
      division: {
        gender: b.divisionId.gender,
        totalMinMaxAge:
          parseFloat(b.divisionId.minAge) + parseFloat(b.divisionId.maxAge),
        level: b.divisionId.level,
        divisionName: b.divisionId.divisionName,
      },
      divisionId: b.divisionId._id,
    }));
    resp.sort((a, b) => {
      const { gender: gA, totalMinMaxAge: aA, level: lA } = a.division;
      const { gender: gB, totalMinMaxAge: aB, level: lB } = b.division;
      if (gA !== gB) {
        return gA.localeCompare(gB);
      }
      if (aA !== aB) {
        return aA - aB;
      }
      if (lA !== lB) {
        return lA.localeCompare(lB);
      }
      return a.name.localeCompare(b.name);
    });
    return sendResponse(res, true, 200, "OK", resp);
  } catch (error) {
    logger.error("bracket.controller.getBracketsByEvent: internal error", {
      error,
    });
    next(error);
  }
};

exports.getBracketByDivision = async (req, res, next) => {
  const divisionId = mongoose.Types.ObjectId(req.params.divisionId);
  try {
    const publishedFilter = await publishedFilterForUser(req.user.id);
    const brackets = await BracketModel.find({
      ...publishedFilter,
      divisionId,
    })
      .populate("divisionId", ["divisionName"])
      .select("-__v")
      .lean();
    const resp = brackets.map((b) => ({
      ...b,
      divisionName: b.divisionId.divisionName,
      divisionId: b.divisionId._id,
    }));

    return sendResponse(res, true, 200, "OK", resp);
  } catch (error) {
    logger.error(
      `bracket.controller.getBracketByDivision(${divisionId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.deleteBracket = async (req, res, next) => {
  const id = req.params.id;
  try {
    const bracketId = mongoose.Types.ObjectId(id);
    await BracketModel.findByIdAndDelete(bracketId);
    await GameModel.deleteMany({
      bracketId,
    });
    const deleteGames = await ScheduleGamesModel.find({
      bracketId,
    }).lean();
    deleteScheduleMatchHelper(deleteGames);
    return res.status(204).send();
  } catch (error) {
    logger.error(`bracket.controller.deleteBracket(${id}): internal error`, {
      error,
    });
    next(error);
  }
};

exports.changeTeam = async (req, res, next) => {
  const { bracketId, matchId } = req.params;
  const { slot, isBye, teamId } = req.validated;
  try {
    const bracket = await BracketModel.findById(bracketId);
    if (!bracket) {
      return sendResponse(res, false, 404, "Bracket not found");
    }
    const team = teamId ? await TeamModel.findById(teamId) : undefined;
    if (!isBye && !team) {
      return sendResponse(res, false, 422, "Team not found");
    }
    const game = await GameModel.findById(matchId);
    if (!game) {
      return sendResponse(res, false, 404, "Match not found");
    }
    const teamToOverride = game[`opponent${slot + 1}`]?.id;
    const newGame = await changeTeamInTournamentGame(game, slot, teamId, isBye);
    // Calculate potential games logic
    if (bracket.publishedOn) {
      const bracketGamesIds = (
        await ScheduleGamesModel.find(
          { bracketId: bracketId },
          { _id: true },
          { lean: true }
        )
      ).map((match) => match._id);

      if (bracketGamesIds.length > 0) {
        /**
         * First, we remove the potential games for the team we are overriding using `updatePotentitialGamesForBracket`.
         * This ensures that any games associated with the team in the current bracket are removed before recalculating.
         *
         * After removing, we call `calculatePotentialGamesForBracket`, which recalculates the potential games for the bracket.
         * This step ensures that if the team still has potential games in the bracket, they will be re-added correctly.
         *
         * The purpose of this flow is to handle edge cases where the team might be removed from the bracket entirely.
         * If it's the team's last game, it gets removed; otherwise, remaining games will be recalculated and reassigned as necessary.
         */
        if (teamToOverride) {
          await updatePotentitialGamesForBracket(
            [],
            bracketGamesIds,
            teamToOverride,
            bracket.eventId
          );
        }

        calculatePotentialGamesForBracket(
          bracketId,
          bracket.eventId,
          req.user.id
        );
      }
    }
    return sendResponse(res, true, 200, "OK", newGame);
  } catch (error) {
    logger.error(
      `bracket.controller.changeTeam(${bracketId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.deleteMatch = async (req, res, next) => {
  const { bracketId, matchId } = req.params;
  try {
    const bracket = await BracketModel.findById(bracketId);
    if (!bracket) {
      return sendResponse(res, false, 404, "Bracket not found");
    }
    const game = await GameModel.findById(matchId);
    if (!game) {
      return sendResponse(res, false, 404, "Match not found");
    }

    await Promise.all([
      GameModel.findByIdAndDelete(matchId),
      ScheduleGamesModel.deleteMany({ gameId: matchId }),
    ]);

    // Calculate potential games after deletion
    if (bracket.publishedOn) {
      calculatePotentialGamesForBracket(
        bracketId,
        bracket.eventId,
        req.user.id
      );
    }
    return res.status(204).send();
  } catch (error) {
    logger.error(
      `bracket.controller.deleteMatch(${bracketId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.editMatchup = async (req, res, next) => {
  const { bracketId, matchId } = req.params;
  const { team1, team2, matchName } = req.validated;
  try {
    const bracket = await BracketModel.findById(bracketId);
    if (!bracket) {
      return sendResponse(res, false, 404, "Bracket not found");
    }

    const [team1Exists, team2Exists] = await Promise.all([
      team1.teamId ? TeamModel.findById(team1.teamId) : undefined,
      team2.teamId ? TeamModel.findById(team2.teamId) : undefined,
    ]);

    if (
      (team1.isBye != true && team1?.teamId && !team1Exists) ||
      (team2.isBye != true && team2?.teamId && !team2Exists)
    ) {
      return sendResponse(res, false, 422, "Team not found");
    }

    if (team1.isBye && team2.isBye) {
      return sendResponse(res, false, 422, "Both teams are byes");
    }

    const game = await GameModel.findById(matchId);
    if (!game) {
      return sendResponse(res, false, 404, "Match not found");
    }

    const teamWasBye = (team, opponent) =>
      game?.meta?.[team]?.type === "bye" || game?.[opponent] === null;

    const team1WasBye = teamWasBye("opponent1_from", "opponent1");
    const team2WasBye = teamWasBye("opponent2_from", "opponent2");

    const currentRound = bracket.rounds.find(
      (round) =>
        round._id.toString() === game.roundId.toString() &&
        game.groupId.toString() === round.groupId.toString()
    );

    const nextRound = currentRound
      ? bracket.rounds.find(
          (round) =>
            round.number === currentRound?.number + 1 &&
            game.groupId.toString() === round.groupId.toString()
        )
      : null;

    if (team1WasBye) {
      await GameModel.updateMany(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          groupId: game.groupId,
          "opponent1.id": game?.opponent2?.id,
        },
        {
          $set: {
            "opponent1.id": null,
          },
        }
      );

      await GameModel.updateMany(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          groupId: game.groupId,
          "opponent2.id": game?.opponent2?.id,
        },
        {
          $set: {
            "opponent2.id": null,
          },
        }
      );

      await ScheduleGamesModel.updateOne(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          "teams.0.teamid": game.opponent2.id,
        },
        {
          $set: {
            "teams.0.teamid": null,
          },
        }
      );
      await ScheduleGamesModel.updateOne(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          "teams.1.teamid": game.opponent2.id,
        },
        {
          $set: {
            "teams.1.teamid": null,
          },
        }
      );
    }

    if (team2WasBye) {
      await GameModel.updateMany(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          groupId: game.groupId,
          "opponent2.id": game?.opponent1?.id,
        },
        {
          $set: {
            "opponent2.id": null,
          },
        }
      );

      await GameModel.updateMany(
        {
          roundId: nextRound?._id || "",
          groupId: game.groupId,
          bracketId: bracket._id,
          "opponent1.id": game?.opponent1?.id,
        },
        {
          $set: {
            "opponent1.id": null,
          },
        }
      );

      await ScheduleGamesModel.updateOne(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          "teams.0.teamid": game.opponent1.id,
        },
        {
          $set: {
            "teams.0.teamid": null,
          },
        }
      );
      await ScheduleGamesModel.updateOne(
        {
          roundId: nextRound?._id || "",
          bracketId: bracket._id,
          "teams.1.teamid": game.opponent1.id,
        },
        {
          $set: {
            "teams.1.teamid": null,
          },
        }
      );
    }
    // handle remove of bye games on loser round games
    if (bracket.type === "double_elimination" && (team1WasBye || team2WasBye)) {
      await handleLoserRoundGame(bracket, game, bracketId, true);
    }

    // Determine the update order: assign `firstTeam` to the team that is not "isBye" (or "team1" if neither are "isBye").
    // This ensures that, if one team is marked as "isBye," it will be updated second. If neither team is "isBye,"
    // both teams are updated in their natural order, with "team1" updated first.
    const [firstTeam, firstIndex, firstOpponent] = team1.isBye
      ? [team2, 1, "opponent2"]
      : [team1, 0, "opponent1"];
    const [secondTeam, secondIndex, secondOpponent] = team1.isBye
      ? [team1, 0, "opponent1"]
      : [team2, 1, "opponent2"];

    // Update the teams in the determined order
    const firstTeamTempName = await handleTeamUpdate(
      firstTeam,
      firstIndex,
      game,
      bracket,
      bracketId,
      matchId,
      firstOpponent,
      req.user.id
    );

    const gameWithFirstMeta = await GameModel.findByIdAndUpdate(
      matchId,
      {
        status: 2,
      },
      { new: true }
    );

    // isBye handling
    // todo validate if there is already 2 teams in the game
    if (secondTeam.isBye && gameWithFirstMeta) {
      await GameModel.findByIdAndUpdate(matchId, { [secondOpponent]: {} });
      await manager.update.match({
        id: matchId,
        [`${firstOpponent}`]: {
          result: "win",
        },
      });
      await GameModel.findByIdAndUpdate(matchId, {
        [secondOpponent]: null,
        status: 0,
      });

      const pastRound = bracket.rounds.find(
        (round) =>
          round.number === currentRound.number - 1 &&
          game.groupId.toString() === round.groupId.toString()
      );

      // The bracket manager updates the status of prior games to 5.
      // This logic overwrites the status to 2 or 0, depending on whether the prior game is a "bye."
      if (pastRound && !bracket.isFilled) {
        await GameModel.updateMany(
          { roundId: pastRound._id, bracketId: bracketId },
          [
            {
              $set: {
                status: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ["$meta.opponent1_from.type", "bye"] },
                        { $eq: ["$meta.opponent2_from.type", "bye"] },
                      ],
                    },
                    0,
                    2,
                  ],
                },
              },
            },
          ]
        );
      }
    }

    const secondTeamTempName = await handleTeamUpdate(
      secondTeam,
      secondIndex,
      gameWithFirstMeta,
      bracket,
      bracketId,
      matchId,
      secondOpponent,
      req.user.id
    );

    // Map temp names back to the original team order
    const team1TempName =
      firstTeam === team1 ? firstTeamTempName : secondTeamTempName;
    const team2TempName =
      firstTeam === team1 ? secondTeamTempName : firstTeamTempName;

    // add temp names to game if they exist
    if (team1TempName || team2TempName) {
      const matchOverrideMap = new Map(
        bracket.matchOverride.map((match, i) => [
          match.matchId.toString(),
          { match, index: i },
        ])
      );

      const currentMatchToUpdate = matchOverrideMap.get(matchId);

      if (currentMatchToUpdate) {
        bracket.matchOverride[currentMatchToUpdate.index] = {
          matchId,
          ...bracket.matchOverride[currentMatchToUpdate.index],
          opponent1Name:
            team1TempName !== "" &&
            (team1.seedNumber !== undefined ||
              team1.poolId !== undefined ||
              team1.metaType === "loser" ||
              team1.metaType === "winner")
              ? team1TempName
              : bracket.matchOverride[currentMatchToUpdate.index].opponent1Name,
          opponent2Name:
            team2TempName !== "" &&
            (team2.seedNumber !== undefined ||
              team2.poolId !== undefined ||
              team2.metaType === "loser" ||
              team2.metaType === "winner")
              ? team2TempName
              : bracket.matchOverride[currentMatchToUpdate.index].opponent2Name,
        };
      } else {
        bracket.matchOverride.push({
          matchId,
          ...(team1TempName !== "" &&
          (team1.seedNumber !== undefined || team1.poolId !== undefined)
            ? { opponent1Name: team1TempName }
            : {}),
          ...(team2TempName !== "" &&
          (team2.seedNumber !== undefined || team2.poolId !== undefined)
            ? { opponent2Name: team2TempName }
            : {}),
        });
      }
      await BracketModel.findByIdAndUpdate(
        bracketId,
        { matchOverride: bracket.matchOverride },
        {
          new: true,
        }
      );
    }

    const removeTempNameTeam1 = team1.isBye == true;
    const removeTempNameTeam2 = team2.isBye == true;

    if (removeTempNameTeam1) {
      const matchOverrideMap = new Map(
        bracket.matchOverride.map((match, i) => [
          match.matchId.toString(),
          { match, index: i },
        ])
      );

      const currentMatchToUpdate = matchOverrideMap.get(matchId);

      if (currentMatchToUpdate) {
        bracket.matchOverride[currentMatchToUpdate.index].opponent1Name = null;
      }

      await BracketModel.findByIdAndUpdate(
        bracketId,
        { matchOverride: bracket.matchOverride },
        { new: true }
      );
    }

    if (removeTempNameTeam2) {
      const matchOverrideMap = new Map(
        bracket.matchOverride.map((match, i) => [
          match.matchId.toString(),
          { match, index: i },
        ])
      );

      const currentMatchToUpdate = matchOverrideMap.get(matchId);

      if (currentMatchToUpdate) {
        bracket.matchOverride[currentMatchToUpdate.index].opponent2Name = null;
      }

      await BracketModel.findByIdAndUpdate(
        bracketId,
        { matchOverride: bracket.matchOverride },
        { new: true }
      );
    }

    if (matchName) {
      await GameModel.findByIdAndUpdate(matchId, {
        "meta.matchName": matchName,
      });
    }
    // this is to bypass the manager.update.match validation
    if (secondTeam.isBye) {
      await GameModel.findByIdAndUpdate(matchId, { status: 0 });
      // set bye games on loser round games
      if (bracket.type === "double_elimination") {
        await handleLoserRoundGame(bracket, game, bracketId);
      }
    }

    // Calculate potential games after both updates
    if (bracket.publishedOn) {
      calculatePotentialGamesForBracket(
        bracketId,
        bracket.eventId,
        req.user.id
      );
    }

    return sendResponse(res, true, 200, "OK");
  } catch (error) {
    logger.error(
      `bracket.controller.changeTeam(${bracketId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.clearAllScores = async (req, res, next) => {
  const bracketId = req.params.id;
  try {
    await clearAllTournamentGameScores(bracketId);
    return res.status(204).send();
  } catch (error) {
    logger.error(
      `bracket.controller.clearAllScores(${bracketId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.getUnscheduledMatches = async (req, res, next) => {
  const { eventId } = req.params;

  try {
    const result = await getUnscheduledTournamentGames(eventId, req.validated);
    return sendResponse(res, true, 200, "OK", result);
  } catch (error) {
    logger.error(
      `bracket.controller.getUnscheduledMatches(${eventId}): internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.patchBracket = async (req, res, next) => {
  const id = req.params.id;
  try {
    const patch = {};
    for (const k in req.validated) {
      patch[k] = req.validated[k];
    }
    const userId = req?.user?.id;
    patch.updatedBy = userId;
    if (Object.keys(patch).length === 0) {
      return sendResponse(res, true, 422, "No fields to patch");
    }
    const model = await BracketModel.findByIdAndUpdate(id, patch, {
      new: true,
    });
    return sendResponse(res, true, 200, "OK", model);
  } catch (error) {
    logger.error(`patchPool(${id}): ${error}`);
    next(error);
  }
};

exports.postAddConsolationGame = async (req, res, next) => {
  const bracketId = req.params.id;
  try {
    const {
      matchName,
      opponentType1,
      matchOpponent1,
      temporalName1,
      opponentType2,
      matchOpponent2,
      temporalName2,
    } = req.body;
    const consolationMatch = {
      opponent1: {
        id: null,
      },
      opponent2: {
        id: null,
      },
      bracketId,
      meta: {
        matchName,
        opponent1_from: {
          type: opponentType1,
          of_match_id: matchOpponent1,
        },
        opponent2_from: {
          type: opponentType2,
          of_match_id: matchOpponent2,
        },
      },
      number: 1,
      consolationGame: true,
      homeTeam: null,
      opponentTeam: null,
      status: 0,
    };

    const storedConsolationMatch = await GameModel.create(consolationMatch);

    await BracketModel.findByIdAndUpdate(bracketId, {
      $push: {
        matchOverride: {
          matchId: storedConsolationMatch._id,
          opponent1Name: temporalName1,
          opponent2Name: temporalName2,
        },
      },
    });
    return sendResponse(res, true, 200, "OK", storedConsolationMatch);
  } catch (error) {
    logger.error(
      `bracket.controller.postAddConsolationGame(bracketId: ${bracketId}): internal error =>`,
      error
    );
    next(error);
  }
};

exports.patchConsolationGame = async (req, res, next) => {
  const { bracketId, matchId } = req.params;

  const {
    matchName,
    opponentType1,
    matchOpponent1,
    temporalName1,
    opponentType2,
    matchOpponent2,
    temporalName2,
  } = req.body;

  try {
    const game = await GameModel.findById(matchId);
    if (!game) {
      return sendResponse(res, false, 404, "Game not found");
    }
    const patch = {
      meta: {
        matchName,
        opponent1_from: {
          type: opponentType1,
          of_match_id: matchOpponent1,
        },
        opponent2_from: {
          type: opponentType2,
          of_match_id: matchOpponent2,
        },
      },
    };

    await Promise.all([
      BracketModel.updateOne(
        {
          _id: bracketId,
          "matchOverride.matchId": matchId,
        },
        {
          $set: {
            "matchOverride.$.opponent1Name": temporalName1,
            "matchOverride.$.opponent2Name": temporalName2,
          },
        }
      ),
      GameModel.findByIdAndUpdate(matchId, patch),
    ]);
    return sendResponse(res, true, 200, "OK");
  } catch (error) {
    logger.error(
      `bracket.controller.patchConsolationGame(matchId: ${matchId}): internal error =>`,
      error
    );
    next(error);
  }
};

async function publishedFilterForUser(userId) {
  const isAllowedToSeeDrafts = await isUserAllowedToSeeDrafts(userId);
  return isAllowedToSeeDrafts
    ? {}
    : {
        publishedOn: { $exists: true },
      };
}

async function isUserAllowedToSeeDrafts(userId) {
  return isFeatureEnabled("brackets", userId);
}

const updateGameMeta = async (team, slot, matchId, opponentKey) => {
  let meta;
  let poolName = "";
  if (team.metaType === "division_seed") {
    meta = {
      type: "division_seed",
      seed_number: team.seedNumber,
    };
  } else if (team.metaType === "pool_seed") {
    meta = {
      type: "pool_seed",
      pool_id: team.poolId,
      seed_number: team.seedNumber,
    };
    poolName = (await PoolModel.findById(team.poolId).select("poolName").lean())
      .poolName;
  } else {
    // winner or losser
    meta = {
      type: team.metaType,
      of_match_id: team.matchId,
    };
  }

  let positionLabel;
  switch (team.metaType) {
    case "division_seed":
      positionLabel = `Seed ${team.seedNumber}`;
      break;
    case "pool_seed":
      positionLabel = `${poolName} Seed ${team.seedNumber}`;
      break;
    case "winner":
      positionLabel = `${team.temporalName}`;
      break;
    case "loser":
      positionLabel = `${team.temporalName}`;
      break;
    default:
      positionLabel = "";
  }

  await GameModel.findByIdAndUpdate(matchId, {
    $set: {
      [opponentKey]: { id: null },
      [`meta.${opponentKey}_from`]: meta,
    },
  });
  return positionLabel;
};

const getOpponentId = (meta, divisionSeedings, poolMap) => {
  const { type } = meta;

  if (type === "division_seed") {
    const { seed_number } = meta;
    const team = divisionSeedings[seed_number - 1];
    return team ? { id: team } : null;
  } else if (type === "pool_seed") {
    const { pool_id, seed_number } = meta;
    const team = poolMap.get(pool_id)?.[seed_number - 1]?.id;
    return team ? { id: team } : null;
  } else if (type === "team") {
    return meta.id ? { id: meta.id } : null;
  } else if (type === "bye") {
    return null;
  }

  return null;
};

const handleTeamUpdate = async (
  team,
  slot,
  game,
  bracket,
  bracketId,
  matchId,
  opponentKey,
  userId
) => {
  let newTeamTempName = "";
  if (!team.metaType) {
    if (team.teamId === "" && team.isBye === false) {
      return newTeamTempName;
    }
    if (team.teamId === "") {
      team.teamId = null;
    }
    const teamToOverride = game[`opponent${slot + 1}`]?.id;
    await changeTeamInTournamentGame(game, slot, team.teamId, team.isBye);

    if (team.isBye) {
      await GameModel.findByIdAndUpdate(matchId, {
        $set: {
          [`meta.opponent${slot + 1}_from.type`]: "bye",
        },
      });
      const scheduleGame = await ScheduleGamesModel.findOne({
        gameId: matchId,
      }).lean();
      await deleteScheduleMatchHelper([scheduleGame]);
    } else {
      await GameModel.findByIdAndUpdate(matchId, {
        $set: {
          [`meta.opponent${slot + 1}_from.id`]: team.teamId,
          [`meta.opponent${slot + 1}_from.type`]: "team",
        },
      });
    }

    if (bracket.publishedOn) {
      const bracketGamesIds = (
        await ScheduleGamesModel.find(
          { bracketId: bracketId },
          { _id: true },
          { lean: true }
        )
      ).map((match) => match._id);

      if (bracketGamesIds.length > 0 && teamToOverride) {
        await updatePotentitialGamesForBracket(
          [],
          bracketGamesIds,
          teamToOverride,
          bracket.eventId
        );
      }

      calculatePotentialGamesForBracket(bracketId, bracket.eventId, userId);
    }
    // with this we validate if all the teams are assigned to the first round games
    // if that is the case we recalculate the potential games for the bracket
    // to avoid having potential games that are not possible for teams that are not in the bracket
    // and set the bracket as filled
    const firstRoundGames = await GameModel.find({
      bracketId: bracketId,
      roundId: bracket.rounds[0]._id,
    });

    const allTeamsAssigned = firstRoundGames.every(
      (game) => game?.opponent1?.id && game?.opponent2?.id
    );
    if (allTeamsAssigned) {
      await BracketModel.updateOne(
        {
          _id: bracketId,
        },
        {
          isFilled: true,
        }
      );
    }
  } else {
    const hasRequiredFields = (team) => {
      return (
        team.seedNumber !== undefined ||
        team.poolId !== undefined ||
        team.matchId !== undefined
      );
    };

    if (hasRequiredFields(team)) {
      newTeamTempName = await updateGameMeta(team, slot, matchId, opponentKey);
    }
  }
  return newTeamTempName;
};
