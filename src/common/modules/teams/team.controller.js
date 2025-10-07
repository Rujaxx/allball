const mongoose = require("mongoose");
const { isValidObjectId } = require("mongoose");

const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const PoolModel = require("../pools/pool.model");
const EventModel = require("../../../v7/modules/event/event.model").default;
const { makeLookupUnique } = require("../../helpers/mongo-utils");
const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const {
  getPotentialTournamentGamesStored,
} = require("../brackets/bracketGames");
const {
  getRecordTeamStandings,
  getHomeAwayStanding,
  makeStandingsResult,
  standingsCalcWLStatsStage,
  standingsCrossReferenceTeamsStages,
  standingsProjectOverrideWinPercentages,
  standingsProjectPointsFields,
  standingsProjectPointsFieldsWithZeroing,
  standingsProjectTeamStats,
  standingsProjectWLTCounts,
  standingsWinPercentageCalcRounded,
} = require("../../standings/standings.helper");
const { STANDINGS_CATEGORY } = require("../../standings/standings-constants");

const logger = require("../../../../app-config/utills/winston.util");

/**
 * Description: get teams standings
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getTeamStanding = async (req, res, next) => {
  try {
    let condition = {},
      result;
    condition.isDelete = false;
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    req.query.limit = limit;
    req.query.skipData = skipData;
    if (req.query.type === "winPer" || req.query.type === "record") {
      result = await getRecordTeamStandings(req.query);
    } else if (req.query.type === "home" || req.query.type === "away") {
      result = await getHomeAwayStanding(req.query);
    } else {
      result = await getRecordTeamStandings(req.query);
    }
    let data = {
      categories: STANDINGS_CATEGORY,
      teamsStandings: result.teamsStandings,
    };
    // let teamCount = await TeamModel.find(condition).countDocuments();
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      data,
      result.totalCount
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @method getTeamStandingByEvent
 * @query {eventId}            event id to get all registered teams for given event id
 * @description                used in web app
 * @returns {data}
 */
exports.getTeamStandingByEvent = async (req, res, next) => {
  // https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2650%3A73699&t=BojxuJBzONDTTl7c-4
  try {
    const {
      eventId,
      division: divisionId,
      pool: poolId,
      team: teamId,
      gender,
      includeUnscheduledTeams,
    } = req.query;

    const standingsSortStage = {
      $sort: {
        winPercentage: -1,
        wonCount: -1,
        PD: -1,
        name: 1,
      },
    };
    const condition = {};
    let poolCondition = {};
    let teamCondition = {};

    condition.status = "published";
    condition.isPracticeGame = false;

    // condition.isGameCompleted = true;
    // condition.isGameTie = false;

    if (isValidObjectId(divisionId)) {
      poolCondition.divisionId = condition.divisionid =
        mongoose.Types.ObjectId(divisionId);
    }

    if (isValidObjectId(eventId)) {
      poolCondition.eventId = condition.eventid =
        mongoose.Types.ObjectId(eventId);
    } else {
      return sendResponse(res, false, 422, "Invalid eventId");
    }

    if (isValidObjectId(teamId)) {
      const teamIdObj = mongoose.Types.ObjectId(teamId);
      teamCondition = {
        "teams.teamid": teamIdObj,
      };
      poolCondition = {
        teams: teamIdObj,
      };
    } else {
      teamCondition = {
        "teams.teamid": { $ne: null },
      };
    }

    const genderFilter = genderQueryToFilter(gender);

    if (poolId) {
      poolCondition._id = poolId;
      const pool = await PoolModel.findOne(poolCondition).lean();
      if (!pool) {
        return sendResponse(
          res,
          true,
          200,
          "No published scheduled games found.",
          0
        );
      }
      if (Object.keys(teamCondition).length < 1 && pool) {
        teamCondition = {
          "teams.teamid": { $in: pool.teams },
        };
      }
    }

    const event = await EventModel.findById(req.query.eventId).select([
      "standings",
    ]);
    let standings = "";
    if (event) {
      standings = event.standings;
      if (event.standings != "includeWinCount") {
        delete standingsSortStage.$sort["wonCount"];
      }
    }

    const pipeline = [
      {
        $match: { ...condition },
      },
      {
        $match: { ...teamCondition },
      },
      {
        $project: {
          divisionid: true,
          teams: true,
          isGameCompleted: true,
          isGameTie: true,
          isHomeExhibition: true,
          isAwayExhibition: true,
          isMobileCoachUpdatedScore: true,
        },
      },
      {
        $addFields: {
          isGameTie: {
            $cond: {
              if: {
                $eq: [
                  {
                    $arrayElemAt: ["$teams.score", 0],
                  },
                  {
                    $arrayElemAt: ["$teams.score", 1],
                  },
                ],
              },
              then: true,
              else: false,
            },
          },
          unTouchGameTie: {
            $cond: {
              if: {
                $and: [
                  {
                    $eq: [
                      {
                        $arrayElemAt: ["$teams.score", 0],
                      },
                      0,
                    ],
                  },
                  {
                    $eq: [
                      {
                        $arrayElemAt: ["$teams.score", 1],
                      },
                      0,
                    ],
                  },
                ],
              },
              then: true,
              else: false,
            },
          },
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: { ...teamCondition },
      },
      ...(genderFilter
        ? [
            {
              $match: {
                $expr: {
                  $in: ["$teamRegistration.gender", genderFilter],
                },
              },
            },
          ]
        : []),
      ...standingsCrossReferenceTeamsStages,
      {
        $group: {
          _id: "$teams.teamid",
          teamsData: {
            $push: "$teams",
          },
          divisionid: {
            $first: "$divisionid",
          },
        },
      },
      ...makeLookupUnique(
        "eventregistrations",
        "_id",
        "team",
        "teamRegistration",
        {
          pipeline: [
            {
              $match: {
                event: condition.eventid,
              },
            },
            //added becouse of gender filter on division
            {
              $lookup: {
                from: "divisions",
                localField: "division",
                foreignField: "_id",
                as: "divisionData",
                pipeline: [
                  {
                    $project: {
                      gender: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$divisionData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                ...standingsProjectOverrideWinPercentages,
                ...standingsProjectPointsFieldsWithZeroing,
                gender: "$divisionData.gender",
                registeredName: true,
                team: true,
              },
            },
          ],
        }
      ),
      {
        $set: {
          PF: "$teamRegistration.PF",
          PA: "$teamRegistration.PA",
          PD: "$teamRegistration.PD",
        },
      },
      standingsCalcWLStatsStage,
      ...makeLookupUnique("teams", "_id", "_id", "team"),
      {
        $project: {
          ...standingsProjectOverrideWinPercentages,
          ...standingsProjectPointsFields,
          ...standingsProjectWLTCounts,
          name: {
            $ifNull: ["$teamRegistration.registeredName", "$team.name"],
          },
          logo: "$team.logo",
          divisionid: true,
          record: true,
          overrideWinPercentageMin:
            "$teamRegistration.overrideWinPercentageMin",
          overrideWinPercentageMax:
            "$teamRegistration.overrideWinPercentageMax",
          // added so that it can be used to redirect to team page from registration id.
          teamRegistrationId: "$teamRegistration._id",
        },
      },
      {
        $project: {
          ...standingsProjectOverrideWinPercentages,
          ...standingsProjectTeamStats,
          divisionid: true,
          record: true,
          winPercentage: standingsWinPercentageCalcRounded,
        },
      },
      standingsSortStage,
    ];

    const totalRecords = await ScheduleGamesModel.aggregate(pipeline);

    const result = await makeStandingsResult(
      { divisionId, eventId, includeUnscheduledTeams, standings },
      totalRecords,
      totalRecords.length
    );
    return sendResponse(res, true, 200, "OK", result.teamsStandings);
  } catch (error) {
    next(error);
  }
};

exports.getTournamentPotentialGamesStored = async (req, res, next) => {
  try {
    const result = await getPotentialTournamentGamesStored(
      req.query,
      req.user.id
    );
    const response = {
      events: result,
    };
    return sendResponse(res, true, 200, "OK", response);
  } catch (error) {
    logger.error(
      `team.controller.getTournamentPotentialGames: internal error`,
      { error }
    );
    next(error);
  }
};

function genderQueryToFilter(gender) {
  return gender === "male"
    ? ["Male"]
    : gender === "female"
    ? ["Female"]
    : undefined;
}
