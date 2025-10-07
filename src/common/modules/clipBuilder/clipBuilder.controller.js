const mongoose = require("mongoose");

const ScheduleGameModel = require("../../../v7/modules/schedulegames/schedulegames.model").default;
const TeamRoleModel = require("../../../v7/modules/teams/teamRole.model").default;
const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const {
  getQuarterAndLookupStatsAsGameSummaryStage,
} = require("../../stats/stats-helpers");
const {
  teamRegisteredName,
} = require("../../../v7/helpers/teamRegisteredName.helper");

/**
 * @method getAllGameTeams
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get all my teams for published games
 * @returns {Object}
 */
exports.getAllGameTeams = async (req, res, next) => {
  try {
    if (!req.query.userId && !req.user.id)
      return sendResponse(res, false, 422, "User Id is required");
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let userId = req.user.id || req.query.userId;
    let teams = [];
    if (!req.query.teamsId) {
      teams = await TeamRoleModel.find({ profileId: userId })
        .lean()
        .select({ _id: 1, teamId: 1 });
      teams = teams.map((obj) => obj.teamId);
    } else {
      teams = req.query.teamsId.split(",");
      teams = teams.map((x) => mongoose.Types.ObjectId(x));
    }

    const lookupStatsAsGameSummaryStage =
      await getQuarterAndLookupStatsAsGameSummaryStage();

    const pipeline = [
      {
        $match: {
          "teams.teamid": { $in: teams },
          status: "published",
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueData",
          pipeline: [
            {
              $project: {
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: { teamScores: "$teams" },
      },
      {
        $lookup: {
          from: "teams",
          let: { teamObj: "$teams", eventId: "$eventid" },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            ...teamRegisteredName(),
            {
              $project: {
                name: {
                  $ifNull: ["$eventRegisterData.registeredName", "$name"],
                },
                eventRegisterName: {
                  $ifNull: ["$eventRegisterData.registeredName", ""],
                },
                logo: 1,
              },
            },
          ],
        },
      },
      lookupStatsAsGameSummaryStage,
      {
        $project: {
          statRecordStatus: {
            $cond: {
              if: {
                $eq: ["$gameSummary", []],
              },
              then: false,
              else: true,
            },
          },
          pairname: true,
          teams: true,
          venueName: { $ifNull: ["$venueData.venueName", ""] },
          teamScores: true,
          date: { $ifNull: ["$timestampDate", "$date"] },
          isGameCompleted: true,
          isGameTie: true,
          isHomeExhibition: true,
          isAwayExhibition: true,
          teamsDetails: true,
        },
      },
      {
        $addFields: { teamsDetails: { $arrayElemAt: ["$teamsDetails", 0] } },
      },
      {
        $addFields: {
          videoUrlStatus: "$teamsDetails.videoUrlStatus",
        },
      },
      {
        $unset: ["teamsDetails"],
      },
      {
        $sort: {
          date: -1,
        },
      },
    ];
    let totalCount = await ScheduleGameModel.aggregate(pipeline);
    pipeline.push({ $skip: skipData }, { $limit: limit });
    let publishedGames = await ScheduleGameModel.aggregate(pipeline);
    if (!publishedGames.length > 0)
      return sendResponse(res, false, 400, "No records found");
    return sendResponse(
      res,
      true,
      200,
      "Teams fetched successfully.",
      publishedGames,
      totalCount.length
    );
  } catch (error) {
    next(error);
  }
};
