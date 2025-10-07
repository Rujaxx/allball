const mongoose = require("mongoose");
const BracketModel = require("../bracket.model");
const EventRegistration = require("../../../../v7/modules/eventRegistration/eventRegistration.model").default;
const GameModel = require("../../../../v7/modules/game/game.model").default;
const ScheduleGamesModel = require("../../../../v7/modules/schedulegames/schedulegames.model").default;
const { indexById } = require("../../../helpers/dict-utils");
const { makeSimpleProject } = require("../../../helpers/mongo-utils");
const {
  removeUndefinedValues,
} = require("../../../helpers/removeUndefinedValues.helper");

async function select(table, arg) {
  switch (table) {
    case "participant":
      if (typeof arg === "object") {
        const { tournament_id: divisionId } = arg;

        const registrations = await EventRegistration.aggregate([
          {
            $match: {
              division: mongoose.Types.ObjectId(divisionId),
            },
          },
          {
            $project: makeSimpleProject(["abbr", "registeredName", "team"]),
          },
          {
            $lookup: {
              from: "teams",
              pipeline: [
                {
                  $project: makeSimpleProject([
                    "name",
                    "primaryTeamColor",
                    "secondaryTeamColor",
                    "tertiaryTeamColor",
                  ]),
                },
              ],
              localField: "team",
              foreignField: "_id",
              as: "team",
            },
          },
          {
            $set: {
              team: {
                $arrayElemAt: ["$team", 0],
              },
            },
          },
        ]);

        return registrations?.map((reg) =>
          convertTeamToParticipant(reg, divisionId)
        );
      }
      break;

    case "stage":
      if (typeof arg === "object") {
        const { tournament_id: divisionId } = arg;

        const brackets = await BracketModel.find({ divisionId }).select([
          "_id",
          "name",
          "number",
          "settings",
          "type",
        ]);

        return brackets?.map((bracket) =>
          convertBracketToStage(bracket, divisionId)
        );
      } else {
        const bracketId = arg;
        const bracket = await BracketModel.findById(bracketId).select([
          "_id",
          "name",
          "number",
          "settings",
          "type",
          "divisionId", // tournament_id
        ]);

        return bracket && convertBracketToStage(bracket);
      }

    case "group":
      if (typeof arg === "object") {
        const { stage_id: bracketId, number } = arg;

        if (number === undefined) {
          const { groups } = await BracketModel.findById(bracketId).select([
            "groups",
          ]);

          return groups?.map((group) => convertGroup(group, bracketId));
        }

        const results = await BracketModel.aggregate([
          {
            $match: {
              _id: mongoose.Types.ObjectId(bracketId),
            },
          },
          {
            $project: {
              groups: {
                $filter: {
                  input: "$groups",
                  as: "item",
                  cond: {
                    $eq: ["$$item.number", number],
                  },
                },
              },
            },
          },
        ]);

        return results[0]?.groups?.map((group) =>
          convertGroup(group, bracketId)
        );
      } else {
        const groupId = arg;

        const results = await BracketModel.aggregate([
          [
            {
              $match: {
                "groups._id": mongoose.Types.ObjectId(groupId),
              },
            },
            {
              $project: {
                groups: {
                  $filter: {
                    input: "$groups",
                    as: "item",
                    cond: {
                      $and: [
                        {
                          $eq: ["$$item._id", mongoose.Types.ObjectId(groupId)],
                        },
                      ],
                    },
                  },
                },
              },
            },
          ],
        ]);

        const bracketId = results[0]?._id?.toString();
        const group = results[0]?.groups?.[0];
        return group && convertGroup(group, bracketId);
      }

    case "round":
      if (typeof arg === "object" && "stage_id" in arg) {
        const { stage_id: bracketId, number } = arg;

        if (number === undefined) {
          const { rounds } = await BracketModel.findById(bracketId).select([
            "rounds",
          ]);

          return rounds?.map((round) => convertRound(round, bracketId));
        }

        const results = await BracketModel.aggregate([
          [
            {
              $match: {
                _id: mongoose.Types.ObjectId(bracketId),
              },
            },
            {
              $project: {
                rounds: {
                  $filter: {
                    input: "$rounds",
                    as: "item",
                    cond: {
                      $and: [
                        {
                          $eq: ["$$item.number", number],
                        },
                      ],
                    },
                  },
                },
              },
            },
          ],
        ]);

        return results[0]?.rounds?.map((round) =>
          convertRound(round, bracketId)
        );
      } else if (typeof arg === "object" && "group_id" in arg) {
        const { group_id: groupIdStr, number } = arg;
        const groupId = mongoose.Types.ObjectId(groupIdStr);

        const results = await BracketModel.aggregate([
          [
            {
              $match: {
                "rounds.groupId": groupId,
              },
            },
            {
              $project: {
                rounds: {
                  $filter: {
                    input: "$rounds",
                    as: "item",
                    cond:
                      number === undefined
                        ? {
                            $eq: ["$$item.groupId", groupId],
                          }
                        : {
                            $and: [
                              {
                                $eq: ["$$item.groupId", groupId],
                              },
                              {
                                $eq: ["$$item.number", number],
                              },
                            ],
                          },
                  },
                },
              },
            },
          ],
        ]);

        const bracketId = results[0]?._id?.toString();

        return results[0]?.rounds?.map((round) =>
          convertRound(round, bracketId)
        );
      } else {
        const roundId = arg;

        const results = await BracketModel.aggregate([
          [
            {
              $match: {
                "rounds._id": mongoose.Types.ObjectId(roundId),
              },
            },
            {
              $project: {
                rounds: {
                  $filter: {
                    input: "$rounds",
                    as: "item",
                    cond: {
                      $and: [
                        {
                          $eq: ["$$item._id", mongoose.Types.ObjectId(roundId)],
                        },
                      ],
                    },
                  },
                },
              },
            },
          ],
        ]);

        const bracketId = results[0]?._id?.toString();
        const round = results[0]?.rounds?.[0];
        return round && convertRound(round, bracketId);
      }

    case "match":
      if (typeof arg === "object") {
        const {
          stage_id: bracketId,
          group_id: groupId,
          round_id: roundId,
          number,
        } = arg;

        const games = await GameModel.find({
          ...removeUndefinedValues({
            bracketId,
            groupId,
            roundId,
            number,
          }),
          isPlaceholder: { $ne: true },
        }).select([
          "bracketId", // stage_id
          "groupId",
          "roundId",
          "number",
          "status",
          "opponent1",
          "opponent2",
        ]);

        const gameIds = games.map((x) => x._id);
        const scheduleGames = await ScheduleGamesModel.find({
          gameId: { $in: gameIds },
        })
          .select(["-__v"])
          .lean();
        const scheduleGamesByGameId = indexById(scheduleGames, (x) => x.gameId);

        return games?.map((game) =>
          convertGameToMatch(game, scheduleGamesByGameId)
        );
      } else {
        const gameId = arg;

        const game = await GameModel.findById(gameId).select([
          "bracketId", // stage_id
          "groupId",
          "roundId",
          "number",
          "status",
          "opponent1",
          "opponent2",
        ]);

        const scheduleGames = await ScheduleGamesModel.find({
          gameId,
        })
          .select(["gameId", "publishedOn", "status"])
          .lean();
        const scheduleGamesByGameId = indexById(scheduleGames, (x) => x.gameId);

        return game && convertGameToMatch(game, scheduleGamesByGameId);
      }
  }
}

/**
 * @returns {import('brackets-model').Participant}
 */
const convertTeamToParticipant = (reg, tournament_id) => {
  // eslint-disable-next-line no-unused-vars
  const { _id: _, team, registeredName, ...regRest } = reg;
  const { _id, name, ...teamRest } = team;
  return {
    ...teamRest,
    ...regRest,
    id: _id.toString(),
    tournament_id,
    name: registeredName || name,
  };
};

/**
 * @returns {import('brackets-model').Stage}
 */
const convertBracketToStage = (bracket, tournament_id) => ({
  id: bracket._id.toString(),
  tournament_id: tournament_id ?? bracket.divisionId.toString(),
  name: bracket.name,
  number: bracket.number,
  settings: bracket.settings,
  type: bracket.type,
});

/**
 * @returns {import('brackets-model').Group}
 */
const convertGroup = (group, stage_id) => ({
  id: group._id.toString(),
  number: group.number,
  stage_id,
});

/**
 * @returns {import('brackets-model').Round}
 */
const convertRound = (round, stage_id) => ({
  id: round._id.toString(),
  group_id: round.groupId, // string
  number: round.number,
  stage_id,
});

// Do not mistake "games" with brackets-manager's "match games".
/**
 * @returns {import('brackets-model').Match}
 */
function convertGameToMatch(game, scheduleGamesByGameId) {
  const scheduleGame = scheduleGamesByGameId[game._id];
  return {
    id: game._id.toString(),
    stage_id: game.bracketId.toString(),
    group_id: game.groupId, // string
    round_id: game.roundId, // string
    number: game.number,
    status: game.status,
    opponent1: game.opponent1,
    opponent2: game.opponent2,
    child_count: 0,
    scheduleGame,
  };
}

module.exports = select;
