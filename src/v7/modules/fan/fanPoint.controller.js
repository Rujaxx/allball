const mongoose = require("mongoose");
const FanPointActivityModel = require("./fanPointActivity.model");
const FanPointAwardModel = require("./fanPointAward.model");
const UserModel = require("../profile/profile.modal");
const TeamRoleModel = require("../teams/teamRole.model").default;
const logger = require("../../../../app-config/utills/winston.util");
const {
  getDateCondition,
  getTypeCondition,
} = require("../../helpers/fan.helper.js");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const FAN_POINT_ACTIVITY = require("../../seeder/fanPointActivity.seeder");
const pipelineForTeamRole = (teamId) => {
  return [
    {
      $lookup: {
        from: "teamroles",
        localField: "fanId",
        foreignField: "_id",
        as: "teamroleData",
        pipeline: [
          {
            $project: {
              teamId: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamroleData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $match: {
        "teamroleData.teamId": mongoose.Types.ObjectId(teamId),
      },
    },
  ];
};
const pipelineForDateCondition = (dateCondition, condition) => [
  {
    $match: {
      ...(Object.keys(dateCondition).length > 0
        ? { ...dateCondition }
        : dateCondition),
    },
  },
  {
    $match: {
      ...(Object.keys(condition).length > 0 ? { ...condition } : condition),
    },
  },
];
/**
 * @method seederSaveFanPoint
 * @description  save default activities in database
 * @returns {Object}
 */
exports.seederSaveFanPoint = async () => {
  try {
    const documents = await FanPointActivityModel.countDocuments();
    if (documents == 0) {
      await FanPointActivityModel.create(FAN_POINT_ACTIVITY);
    }
  } catch (error) {
    logger.error(error);
  }
};

/**
 * @method leaderBoard
 * @description                  fetches fanpoint leaderboard
 * @param {string} type
 * @param {string} startDate
 * @param {string} endDate
 * @param {number} page
 * @param {number} limit
 * @returns {[Array]}
 */

exports.leaderBoard = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let dateCondition = {};
    let condition = {};
    if (!req.query.teamId) {
      let profile = await UserModel.findById(req.user.id);
      if (!profile) {
        return sendResponse(
          res,
          false,
          404,
          "Profile not found of logged in user."
        );
      }
      req.query.teamId = profile?.selectedTeam ? profile?.selectedTeam : "";
    }

    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team Id is required");
    }
    let findTeamRoles = await TeamRoleModel.find({
      role: { $nin: ["player", "guestPlayer"] },
      teamId: mongoose.Types.ObjectId(req.query.teamId),
      status: { $ne: "Declined" },
      isDeleted: false,
    }).select("_id");

    if (findTeamRoles.length < 1) {
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "leaderBoard details fetched successfully.",
          totalRecords: 0,
          data: [],
        };
      }

      return sendResponse(
        res,
        true,
        200,
        "LeaderBoard details fetched successfully.",
        []
      );
    }

    let inputTeamRoleIds = findTeamRoles.map((x) => x._id);

    if (req.query.startDate && req.query.endDate) {
      dateCondition = getDateCondition({
        startDate: req.query.startDate,
        endDate: req.query.endDate,
      });
    }
    if (req.query.type && req.query.type != "all") {
      condition = getTypeCondition(req.query.type);
    }

    //get all the fans with their points and sort them in descending order of point count
    let pipeline = [
      {
        $match: {
          fanId: { $in: inputTeamRoleIds },
        },
      },
      ...pipelineForTeamRole(req.query.teamId),
      {
        $lookup: {
          from: "fanpointactivities",
          localField: "fanPointActivityId",
          foreignField: "_id",
          as: "fanPointData",
        },
      },
      {
        $unwind: {
          path: "$fanPointData",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...pipelineForDateCondition(dateCondition, condition),
      {
        $lookup: {
          from: "teamroles",
          localField: "fanId",
          foreignField: "_id",
          pipeline: [
            {
              $match: {
                $and: [
                  {
                    role: { $ne: "player" },
                  },
                  {
                    role: { $ne: "guestPlayer" },
                  },
                  {
                    teamId: mongoose.Types.ObjectId(req.query.teamId),
                  },
                  {
                    isDeleted: false,
                  },
                ],
              },
            },
            {
              $project: {
                teamId: 1,
                role: 1,
                profileId: 1,
              },
            },
          ],
          as: "teamRole",
        },
      },
      {
        $unwind: {
          path: "$teamRole",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          profileId: "$teamRole.profileId",
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "userData",
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            fanId: "$fanId",
          },
          userName: { $first: "$userData" },
          fanName: {
            $first: {
              $concat: ["$userData.firstName", " ", "$userData.lastName"],
            },
          },
          awards: {
            $sum: "$fanPointData.pointValue",
          },
          profileImage: {
            $first: "$userData.profileImage",
          },
          teamRole: {
            $first: "$teamRole",
          },
        },
      },
      {
        $project: {
          _id: 0,
          fanId: "$_id.fanId",
          fanName: { $ifNull: ["$fanName", ""] },
          fanPointActivityId: "$_id.fanPointActivityId",
          awards: 1,
          profileImage: { $ifNull: ["$profileImage", ""] },
          teamRole: 1,
        },
      },
      {
        $match: { teamRole: { $ne: null } },
      },
      {
        $sort: {
          awards: -1,
          fanName: 1,
        },
      },
      {
        $setWindowFields: {
          output: {
            totalDocs: { $count: {} },
          },
        },
      },
      { $skip: skipData },
      { $limit: limit },
    ];
    let leaderBoardDetails = await FanPointAwardModel.aggregate(pipeline);
    const totalRecords =
      leaderBoardDetails.length > 0 ? leaderBoardDetails[0].totalDocs : 0;

    if(req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "leaderBoard details fetched successfully.",
        totalRecords,
        data: leaderBoardDetails,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "leaderBoard details fetched successfully.",
      leaderBoardDetails,
      totalRecords
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method fanDetails
 * @description                  details of fan
 * @param {string} fanId -        Id of fan whose details is required
 * @param {number} limit -        limit no of documents
 * @param {number} page -         page no
 * @returns {Object}
 */
exports.fanDetails = async (req, res, next) => {
  try {
    if (!req.query.fanId) {
      return sendResponse(res, false, 422, "Fan Id is required.");
    }
    if (!req.query.teamId) {
      let profile = await UserModel.findById(req.user.id);
      if (!profile) {
        return sendResponse(
          res,
          false,
          404,
          "Profile not found of logged in user."
        );
      }
      req.query.teamId = profile?.selectedTeam ? profile?.selectedTeam : "";
    }

    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team Id is required");
    }

    const teamRole = await TeamRoleModel.find({
      _id: req.query.fanId,
      role: { $nin: ["player", "guestPlayer"] },
      teamId: req.query.teamId,
      status: "Accepted",
      isDeleted: false,
    })
      .select(["_id", "profileId"])
      .populate({
        path: "profileId",
        model: "profile",
        select: { firstName: 1, lastName: 1, profileImage: 1 },
      })
      .lean();

    if (teamRole.length < 1) {
      return sendResponse(res, false, 404, "Team role not found.");
    }
    let dateCondition = {};
    let condition = {};
    let totalPoints = 0;
    let totalFanDetails = [];
    let fanDetails = [];
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);

    if (req.query.startDate && req.query.endDate) {
      dateCondition = getDateCondition({
        startDate: req.query.startDate,
        endDate: req.query.endDate,
      });
    }

    if (req.query.type && req.query.type != "all") {
      condition = getTypeCondition(req.query.type);
    }

    const fanIdMatch = (fanId) => {
      return [
        {
          $match: {
            fanId: mongoose.Types.ObjectId(fanId),
          },
        },
      ];
    };

    const fanPointActivityMatch = {
      $lookup: {
        from: "fanpointactivities",
        localField: "fanPointActivityId",
        foreignField: "_id",
        as: "fanPointData",
        pipeline: [
          {
            $project: {
              name: 1,
              description: 1,
              pointValue: 1,
            },
          },
        ],
      },
    };
    let pipeline = [
      ...fanIdMatch(req.query.fanId),
      ...pipelineForTeamRole(req.query.teamId),
      fanPointActivityMatch,
      {
        $unwind: "$fanPointData",
      },
      ...pipelineForDateCondition(dateCondition, condition),
      { $addFields: { activity: "$fanPointData" } },
      // in case fanPointData was RSVP or stats
      {
        $lookup: {
          from: "schedulegames",
          localField: "calendarEventId",
          foreignField: "_id",
          as: "details",
          pipeline: [
            {
              $project: {
                teams: 1,
                eventid: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$details",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "coachevents",
          localField: "coachEventId",
          foreignField: "_id",
          as: "coachEventDetails",
          pipeline: [
            {
              $project: {
                eventName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$coachEventDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "details.teams.teamid",
          foreignField: "_id",
          as: "teamDetails",
          pipeline: [
            {
              $project: {
                name: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teamIds: {
            $ifNull: [
              {
                $map: {
                  input: "$teamDetails",
                  as: "teamObj",
                  in: "$$teamObj._id",
                },
              },
              [],
            ],
          },
          teamNames: {
            $map: {
              input: "$teamDetails",
              as: "teamObj",
              in: "$$teamObj.name",
            },
          },
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "details.eventid",
          foreignField: "_id",
          as: "eventDetails",
          pipeline: [
            {
              $project: {
                name: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          name: {
            $ifNull: [
              {
                $ifNull: [
                  {
                    $ifNull: [
                      "$eventDetails.name",
                      "$coachEventDetails.eventName",
                    ],
                  },
                  "$eventName",
                ],
              },
              "deleted game ",
            ],
          },
        },
      },

      // in case fanPointData was team photo
      {
        $lookup: {
          from: "teams",
          localField: "teamId",
          foreignField: "_id",
          as: "team",
          pipeline: [
            {
              $project: {
                name: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teamNames_video: { $ifNull: ["$teamNames", []] },
          eventName: { $ifNull: ["$eventName", ""] },
        },
      },
      {
        $unset: [
          "eventDetails",
          "details",
          "teamDetails",
          "__v",
          "fanPointActivityId",
          "statSessionContributorId",
          "calendarEventId",
          "teamId",
          "videoId",
          "fanPointData",
        ],
      },
      {
        $setWindowFields: {
          output: {
            totalDocs: { $count: {} },
          },
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $skip: skipData,
      },
      {
        $limit: limit,
      },
    ];

    fanDetails = await FanPointAwardModel.aggregate(pipeline);

    totalFanDetails = fanDetails.length > 0 ? fanDetails[0].totalDocs : 0;
    let fanInfo = teamRole[0]?.profileId
      ? teamRole[0]?.profileId
      : {
          _id: "",
          firstName: "",
          lastName: "",
          profileImage: "",
        };

    totalPoints = await FanPointAwardModel.aggregate([
      ...fanIdMatch(req.query.fanId),
      ...pipelineForTeamRole(req.query.teamId),
      fanPointActivityMatch,
      {
        $unwind: "$fanPointData",
      },
      ...pipelineForDateCondition(dateCondition, condition),
      {
        $group: {
          _id: "$fanId",
          totalPoints: { $sum: "$fanPointData.pointValue" },
        },
      },
    ]);
    if (totalPoints.length > 0) totalPoints = totalPoints[0].totalPoints;
    return sendResponse(
      res,
      true,
      200,
      "Fan details fetched successfully.",
      { fanDetails, totalPoints, fanInfo },
      totalFanDetails
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
