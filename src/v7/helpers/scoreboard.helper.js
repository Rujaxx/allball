/* eslint-disable no-empty */
const { default: mongoose, isValidObjectId } = require("mongoose");
const moment = require("moment");
const { utcToZonedTime } = require("date-fns-tz");
const logger = require("../../../app-config/utills/winston.util");
const ProfileModel = require("../modules/profile/profile.modal");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const EventModel = require("../modules/event/event.model").default;
const VideoModel = require("../modules/scoreboard/video.model");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const CalendarEventHistoryModel = require("../modules/scoreboard/calendarEventHistory.model");
const StatsModule = require("../modules/scoreboard/stat.model");
const StatSessionModule = require("../modules/scoreboard/statSession.model");
const StatSessionContributorModel = require("../modules/scoreboard/statSessionContributor.model");
const StatGroupModel = require("../modules/scoreboard/statGroup.model");
const StatTypeModule = require("../modules/scoreboard/statType.model");
const StatCategoryModule = require("../modules/scoreboard/statCategory.model");
const GuestPlayerModel = require("../modules/scoreboard/guestPlayerJunction.model");
const StatTypeModel = require("../modules/scoreboard/statType.model");
const SportModel = require("../modules/scoreboard/sport.model");

const { startTimer, stopTimer } = require("./timers");
const {
  calculateTeamPointsForGames,
} = require("../helpers/teamPointsCalculation.helper");
const {
  teamRegisteredName,
  projectTeamRegisteredName,
} = require("../helpers/teamRegisteredName.helper.js");
const {
  removeUndefinedValues,
} = require("../../common/helpers/removeUndefinedValues.helper.js");
const {
  getCDNVideoUrl,
} = require("../../common/modules/clipBuilder/clipBuilder.helper.js");
const {
  EVENT_QUARTERS,
  EVENT_QUARTERS_ONE_PERIOD,
  EVENT_QUARTERS_TWO_HALF,
  TIMEOUT_EVENT_QUARTERS,
  TIMEOUT_EVENT_QUARTERS_ONE_PERIOD,
  TIMEOUT_EVENT_QUARTERS_TWO_HALF,
  FAN_POINT_ACTIVITES,
  roles,
  StatTypesForBoxScores,
  DEFAULT_TIMEZONE_OBJECT,
  FAN_AWARD_MIN_VIDEO_LENGTH_SECONDS,
  EVENT_DELETE_PERMISSION_ROLES,
} = require("../config/constants");

const { addAward } = require("./fan.helper");
const EventRegistrationModel =
  require("../modules/eventRegistration/eventRegistration.model").default;
const { addTeamidForUser } = require("./getUserTeamId.helper");
const { convertHMSToSeconds } = require("../../common/helpers/time-format.js");
const {
  getTeamRoleLookup,
  getPlayerOrTeamCountsLookup,
} = require("../../common/modules/teams/team-helpers.js");
const {
  getProfileDetailsLookup,
  getProfileDetailsLookupAndUnwindOnDiffLocalField,
} = require("../../common/modules/userDetails/userDetails-helper.js");
const {
  makeGroupFirst,
  makeLookup,
  makeLookupUnwind,
  makeSimpleProject,
} = require("../../common/helpers/mongo-utils.js");
const {
  generateAddFieldsStageForStatTypes,
  LookupTeamsAsTeamDataStage,
  makeLookupAndFilterStatTypeStage,
  AddFieldsToSkipFouls,
  makeLookupUnwindSportData,
  makeGroupSum,
  createLookupPipeline,
} = require("../../common/stats/boxScore-helper.js");
const {
  updateTournamentGameScore,
} = require("../../common/modules/brackets/bracketGames.js");
const FcmNotification = require("./fcmNotification");
const {
  getTeamRolesToSendPN,
} = require("../../common/modules/teams/team-helpers");
const { notificationTeamName } = require("../../common/helpers/string-utils");
const {
  getRegisterNameLookup,
} = require("../../common/modules/game/scheduleGame.helper");

//Calculate player & team fouls according to new arch
const calculatePlayerAndTeamCounts = async (data) => {
  try {
    let getPlayerCounts = [],
      getTeamCounts = [];
    //player count filter
    let playerFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      teamId: mongoose.Types.ObjectId(data.teamId),
      userStatEntrySession: mongoose.Types.ObjectId(data.sessionId),
      statTypeId: mongoose.Types.ObjectId(data.statTypeId),
    };

    let grpPlayerFilter = {
      teamId: "$teamId",
      calendarEventId: "$calendarEventId",
      playerId: "$playerId",
      userStatEntrySession: "$userStatEntrySession",
    };

    //team filter
    let teamFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      teamId: mongoose.Types.ObjectId(data.teamId),
      userStatEntrySession: mongoose.Types.ObjectId(data.sessionId),
      statTypeId: mongoose.Types.ObjectId(data.statTypeId),
      quarter: data.quarter,
    };

    let grpTeamFilter = {
      teamId: "$teamId",
      calendarEventId: "$calendarEventId",
      userStatEntrySession: "$userStatEntrySession",
    };

    if (data.playerId) {
      playerFilter.playerId = mongoose.Types.ObjectId(data.playerId);
      getPlayerCounts = await StatsModule.aggregate([
        ...getPlayerOrTeamCountsLookup(playerFilter),
        {
          $addFields: {
            playerCounts: {
              $sum: {
                $cond: {
                  if: {
                    $eq: ["$groupData.uniqueKey", "points"],
                  },
                  then: {
                    $cond: {
                      if: {
                        $eq: ["$statTypeData.value", "positive"],
                      },
                      then: "$statTypeData.pointValue",
                      else: 0,
                    },
                  },
                  else: {
                    $cond: {
                      if: {
                        $eq: ["$groupData.uniqueKey", "fouls"],
                      },
                      then: { $sum: 1 },
                      else: 0,
                    },
                  },
                },
              },
            },
          },
        },
        {
          $group: {
            _id: {
              ...grpPlayerFilter,
            },
            playerCounts: {
              $sum: "$playerCounts",
            },
          },
        },
      ]);
    }
    getTeamCounts = await StatsModule.aggregate([
      ...getPlayerOrTeamCountsLookup(teamFilter),
      {
        $addFields: {
          teamCounts: {
            $sum: {
              $cond: {
                if: {
                  $eq: ["$groupData.uniqueKey", "points"],
                },
                then: {
                  $cond: {
                    if: {
                      $eq: ["$statTypeData.value", "positive"],
                    },
                    then: "$statTypeData.pointValue",
                    else: 0,
                  },
                },
                else: {
                  $cond: {
                    if: {
                      $eq: ["$groupData.uniqueKey", "fouls"],
                    },
                    then: { $sum: 1 },
                    else: 0,
                  },
                },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: {
            ...grpTeamFilter,
          },
          teamCounts: {
            $sum: "$teamCounts",
          },
        },
      },
    ]);

    let result = {
      playerCumulativeScore:
        getPlayerCounts.length > 0 ? getPlayerCounts[0].playerCounts : 0,
      teamCumulativeScore:
        getTeamCounts.length > 0 ? getTeamCounts[0].teamCounts : 0,
    };
    return result;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//get session Id using the data filter
const createLiveSessionForEntrance = async (data) => {
  try {
    let periods, sessionData;
    let userIterationFilter = {
      calendarEventId: data.calendarEventId,
      statSessionType: data.statSessionType,
      userSessionIteration: data.userSessionIteration,
    };

    let sessionFilter = {
      calendarEventId: data.calendarEventId,
      statSessionType: data.statSessionType,
      userSessionIteration: data.userSessionIteration,
      recordedById: data.recordedById,
    };

    //in all stats category is empty
    if (!data.statCategoryId) {
      const getScheduleData = await ScheduleGamesModel.findById(
        data.calendarEventId
      ).lean();
      const getEventSetting = await EventModel.findById(
        getScheduleData?.eventid
      )
        .lean()
        .select(["periods"]);
      if (getEventSetting?.periods == "4 Quarter") periods = EVENT_QUARTERS;
      else if (getEventSetting?.periods == "1 Period")
        periods = EVENT_QUARTERS_ONE_PERIOD;
      else periods = EVENT_QUARTERS_TWO_HALF;

      const getContributor = await StatSessionContributorModel.countDocuments({
        calendarEventId: data.calendarEventId,
      });
      if (!data.teamId) {
        data.teamId = await addTeamidForUser(
          data.calendarEventId,
          data.recordedById
        );
      }

      if (getContributor == 0 && !data.sessionId) {
        sessionData = await StatSessionModule.findOne({
          ...userIterationFilter,
        }).lean();

        await StatSessionModule.updateOne(
          {
            ...userIterationFilter,
          },
          {
            $set: {
              recordedById: data.recordedById,
              teamId: data.teamId,
            },
          }
        );
      }
      if (
        (getContributor == 0 && data.sessionId) ||
        (getContributor != 0 && data.sessionId)
      ) {
        let sessionObj = {
          _id: data.sessionId,
          ...sessionFilter,
          "gameRulesSnapShot.periods": {
            quarters: periods,
            selectedQuarter: "",
            countQuarter: 1,
          },
          "gameRulesSnapShot.timeouts": {
            gameTimeouts: [],
            gameType: "",
          },
          teamId: data.teamId,
        };
        sessionData = await StatSessionModule.create(sessionObj);
      }
      // 2nd time when all stats done
      if (getContributor != 0 && !data.sessionId) {
        let sessionObj = {
          ...sessionFilter,
          "gameRulesSnapShot.periods": {
            quarters: periods,
            selectedQuarter: "",
            countQuarter: 1,
          },
          "gameRulesSnapShot.timeouts": {
            gameTimeouts: [],
            gameType: "",
          },
          teamId: data.teamId,
        };
        sessionData = await StatSessionModule.create(sessionObj);
      }
      let getPrimaryCategory = await StatCategoryModule.findOne({
        uniqueKey: "primary",
      })
        .lean()
        .select(["_id"]);

      let getSecondaryCategory = await StatCategoryModule.findOne({
        uniqueKey: "secondary",
      })
        .lean()
        .select(["_id"]);

      await StatSessionContributorModel.create({
        statSessionId: sessionData?._id,
        calendarEventId: data.calendarEventId,
        recordedById: data.recordedById,
        statCategoryId: [getPrimaryCategory._id, getSecondaryCategory._id],
      });
    } else {
      sessionData = {
        _id: data.sessionId,
      };
    }
    let result = {
      sessionId: sessionData?._id,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "User session created successfully.",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//get session Id using the data filter
const getSessionIterationId = async (data) => {
  try {
    if (data.sessionId && !isValidObjectId(data.sessionId)) {
      throw new Error("Incorrect sessionId ");
    }
    if (
      data.sessionId &&
      (data.statSessionType == "live" || data.statSessionType == "recorded")
    ) {
      return await StatSessionModule.findById(data.sessionId).lean();
    }
    if (data.statSessionType == "recorded") {
      return await StatSessionModule.findOne({
        calendarEventId: data.calendarEventId,
        statSessionType: data.statSessionType,
        userSessionIteration: data.userSessionIteration,
        recordedById: data.recordedById,
      }).lean();
    }
    return await StatSessionModule.findOne({
      calendarEventId: data.calendarEventId,
      isDefault: true,
    }).lean();
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get confirmed Session Ids
const getConfirmedSession = async (calendarEventId, teamId) => {
  try {
    let sessionIds = [];
    let confirmedSessions = await StatSessionModule.find({
      calendarEventId: calendarEventId,
      statConfirmedTeamId: { $in: [mongoose.Types.ObjectId(teamId)] },
      //status: { $ne: "paused" },
    })
      .lean()
      .select(["_id", "status", "isDefault"]);
    if (confirmedSessions?.length > 1) {
      let IsDefaultSession = confirmedSessions.filter(
        (session) => session.isDefault === true
      );
      let nonDefaultConfirmedSession = confirmedSessions.filter(
        (session) => session.isDefault !== true
      );
      let checkIfStats = await StatsModule.findOne({
        _id: IsDefaultSession[0]?._id,
        statTypeId: {
          $ne: mongoose.Types.ObjectId("64d256931acffc156a8bf0d3"), //Quarter type stats
        },
      });
      confirmedSessions =
        checkIfStats?.length > 0
          ? IsDefaultSession
          : nonDefaultConfirmedSession;
    }
    confirmedSessions?.map((session) => {
      sessionIds.push(session._id);
    });
    return sessionIds;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get confirmed
const getConfirmedQuarters = async (calendarEventId, teamId) => {
  try {
    const getUserSessions = await StatSessionModule.find({
      calendarEventId: calendarEventId,
    })
      .lean()
      .select(["_id"]);

    let getUserSessionIds = [];
    getUserSessions.forEach((sessionId) => {
      getUserSessionIds.push(sessionId._id);
    });
    const getConfirmedData = await StatSessionContributorModel.find({
      statSessionId: { $in: getUserSessionIds },
      statConfirmedTeamId: { $in: [teamId] },
    })
      .lean()
      .select(["_id", "recordedById", "statSessionId"]);

    return getConfirmedData;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

/**
 * @function getRecordedSeconds
 * @param {Date} streamStartTime
 * @Param {Date} startRecordTime
 * @description Find difference between startRecordTime and streamStartTime return the difference in seconds
 * @returns {Number} diff / 1000
 */

function getLiveRecordedSeconds(date1, date2) {
  const millisecondsDiff = Math.abs(date1 - date2);
  const secondsDiff = Math.floor(millisecondsDiff / 1000);
  if (isNaN(secondsDiff)) {
    return 0;
  }
  return secondsDiff;
}

// new add game point
const addGamePoints = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game not found",
      };
    }
    //For leaderBoard filter
    data.eventId = getScheduleData.eventid;
    data.divisionId = getScheduleData.divisionid;
    data.date = getScheduleData.date;

    //adding fan points , discuss where to emit this as this will be needed at FE
    const fanPointAward = await addAward({
      fanId: data.recordedById,
      activityName: FAN_POINT_ACTIVITES.STAT_TAKING,
      calendarEventId: data.calendarEventId,
    });
    //update set isOnlyTeam true when no player Id
    if (!data.playerId) data.isOnlyTeamStat = true;

    // stats entry
    let getUserSessionIteration = await getSessionIterationId(data);
    data.userStatEntrySession = getUserSessionIteration?._id;
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();
    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;

    // Neha requested this be be reverted for Release 1.12

    // New Code
    // let checkIfStatsExists = await StatsModule.findById(data._id).lean();
    // let statData = checkIfStatsExists;
    // if (!checkIfStatsExists) {
    //   statData = await StatsModule.create(data);
    // }

    // Original Code
    let statData = await StatsModule.create(data);

    data._id = statData._id;

    if (!data.statsId) {
      let totalCounts = await calculatePlayerAndTeamCounts(data);
      await StatsModule.updateOne(
        {
          _id: data._id,
        },
        {
          $set: {
            playerCumulativeScore: totalCounts.playerCumulativeScore,
            teamCumulativeScore: totalCounts.teamCumulativeScore,
          },
        }
      );
    }
    let result = {
      fanPointAward: fanPointAward,
      statData: statData,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Scoreboard updated successfully",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// New team score with session id
const getTeamsScores = async (data) => {
  try {
    let userSessionId = await getSessionIterationId(data);
    const getTeamScoresDetails = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(data.calendarEventId),
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamId: "$teams.teamid",
            eventId: "$eventid",
            score: "$teams.score",
            win: "$teams.won",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$_id", "$$teamId"],
                },
              },
            },
            ...teamRegisteredName(),
            {
              $project: {
                ...projectTeamRegisteredName(),
                logo: 1,
                score: "$$score",
                win: "$$win",
              },
            },
          ],
          as: "teamsDetails",
        },
      },
      {
        $unwind: {
          path: "$teamsDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            teamId: "$teams.teamid",
            calendarEventId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$teamId", "$$teamId"] },
                    { $eq: ["$calendarEventId", "$$calendarEventId"] },
                    {
                      $eq: [
                        "$userStatEntrySession",
                        mongoose.Types.ObjectId(userSessionId?._id),
                      ],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                statTypeId: 1,
                teamId: 1,
                recordedById: 1,
              },
            },
          ],
          as: "statDetails",
        },
      },
      {
        $unwind: {
          path: "$statDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stattypes",
          let: {
            statTypeId: "$statDetails.statTypeId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$_id", "$$statTypeId"],
                },
              },
            },
            {
              $project: {
                pointValue: 1,
                value: 1,
              },
            },
          ],
          as: "statTypeDetails",
        },
      },
      {
        $unwind: {
          path: "$statTypeDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          teamId: "$teams.teamid",
          calendarEventId: "$_id",
          // pointValue: "$statTypeResult.pointValue",
          value: "$statTypeDetails.value",
          pointValue: "$statTypeDetails.pointValue",
          recordedById: "$statDetails.recordedById",
          teamsDetails: 1,
        },
      },
      {
        $group: {
          _id: "$teamId",
          counts: {
            $sum: {
              $cond: [{ $eq: ["$value", "positive"] }, "$pointValue", 0],
            },
          },
          teamsDetails: {
            $first: "$teamsDetails",
          },
          calendarEventId: {
            $first: "$calendarEventId",
          },
          recordedById: {
            $first: "$recordedById",
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: [
                        "$profileId",
                        mongoose.Types.ObjectId(data.recordedById),
                      ],
                    },
                    { $eq: ["$teamId", "$$teamId"] },
                    { $eq: ["$isDeleted", false] },
                    { $ne: ["$status", "Declined"] },
                  ],
                },
              },
            },
            {
              $project: {
                role: 1,
                _id: 0,
              },
            },
          ],
          as: "teamrole",
        },
      },
      {
        $addFields: {
          myTeamRole: {
            $function: {
              body: function (teamrole) {
                if (!teamrole || teamrole.length === 0) {
                  return "";
                } else if (teamrole.length > 1) {
                  let roles = ["coach", "programManager"];
                  let role = "";
                  for (let invite of teamrole) {
                    if (roles.includes(invite.role)) {
                      return invite.role;
                    } else {
                      role = invite.role;
                    }
                  }
                  return role;
                } else {
                  return teamrole[0].role;
                }
              },
              args: ["$teamrole"],
              lang: "js",
            },
          },
        },
      },
      {
        $addFields: {
          "teamsDetails.loginUserRole": {
            $ifNull: ["$myTeamRole", ""],
          },
          "teamsDetails.score": {
            $ifNull: ["$counts", 0],
          },
        },
      },
      {
        $group: {
          _id: "$calendarEventId",
          teams: {
            $addToSet: "$teamsDetails",
          },
        },
      },
    ]);
    return getTeamScoresDetails;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get team Final scores
const getTeamFinalScores = async (data) => {
  try {
    const getTeamScoresDetails = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(data.calendarEventId),
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teams",
          let: {
            eventId: "$eventid",
            teamId: "$teams.teamid",
            score: "$teams.score",
            win: "$teams.won",
            home: "$teams.home",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$_id", "$$teamId"],
                },
              },
            },
            ...teamRegisteredName(),
            {
              $project: {
                ...projectTeamRegisteredName(),
                logo: 1,
                score: "$$score",
                win: "$$win",
                home: "$$home",
              },
            },
          ],
          as: "teamsDetails",
        },
      },
      {
        $unwind: {
          path: "$teamsDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$teams.teamid",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: [
                        "$profileId",
                        mongoose.Types.ObjectId(data.recordedById),
                      ],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$status", "Accepted"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                role: 1,
              },
            },
          ],
          as: "teaminvites",
        },
      },
      {
        $addFields: {
          myTeamRole: {
            $function: {
              body: function (teaminvites) {
                if (!teaminvites || teaminvites.length === 0) {
                  return "";
                } else if (teaminvites.length > 1) {
                  let roles = ["coach", "programManager"];
                  let role = "";
                  for (let invite of teaminvites) {
                    if (roles.includes(invite.role)) {
                      return invite.role;
                    } else {
                      role = invite.role;
                    }
                  }
                  return role;
                } else {
                  return teaminvites[0].role;
                }
              },
              args: ["$teaminvites"],
              lang: "js",
            },
          },
        },
      },
      {
        $addFields: {
          "teamsDetails.loginUserRole": {
            $ifNull: ["$myTeamRole", ""],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          teams: { $push: "$teamsDetails" },
        },
      },
    ]);
    return getTeamScoresDetails;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//new send and receive scores New sendAndReceiveTeamScore
const sendAndReceiveTeamScore = async (data) => {
  try {
    let result, getTeamScoresDetails, userSessionData;

    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game details not found",
      };
    }

    // For game summary tab quarters with confirmed stats
    if (!data.scoreStatIn) {
      // Selected teamId
      let teamId = "";
      if (data.selectedTeamIds.length > 0) {
        teamId = data.selectedTeamIds[0];
      } else {
        let getUserSelectedTeam = await ProfileModel.findById(data.recordedById)
          .lean()
          .select(["selectedTeam"]);
        teamId = getUserSelectedTeam?.selectedTeam;
      }
      // Get confirmed sessions ids
      userSessionData = await getConfirmedSession(data.calendarEventId, teamId);
      if (userSessionData.length > 0) {
        if (!isValidObjectId(userSessionData[0])) {
          throw new Error("Incorrect sessionId ");
        }
        userSessionData = await StatSessionModule.findById(userSessionData[0])
          .lean()
          .select(["gameRulesSnapShot"]);
        data.sessionId = userSessionData?._id;
      } else {
        userSessionData = await getSessionData(data);
      }
    } else {
      userSessionData = await getSessionIterationId(data);
    }
    getTeamScoresDetails = await getTeamsScores(data);
    const getPossesionStatTypeId = await StatTypeModule.findOne({
      uniqueKey: "possession",
    })
      .lean()
      .select(["_id"]);
    const getQuarterStatTypeId = await StatTypeModule.findOne({
      uniqueKey: "quarterUpdate",
    })
      .lean()
      .select(["_id"]);

    const [gameSummaryPossessions, getGameSummaryQuarters] = await Promise.all([
      getStats(
        data.calendarEventId,
        getPossesionStatTypeId._id,
        userSessionData?._id
      ),
      getStats(
        data.calendarEventId,
        getQuarterStatTypeId._id,
        userSessionData?._id
      ),
    ]);

    result = {
      teamDetails: getTeamScoresDetails[0],
      periods: userSessionData?.gameRulesSnapShot?.periods,
      gameSummaryPossessions: gameSummaryPossessions,
      gameSummaryQuarters: getGameSummaryQuarters,
    };

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Team details fetched successfully",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const getStats = async (calendarEventId, statTypeId, userStatEntrySession) => {
  return await StatsModule.find({
    calendarEventId,
    statTypeId,
    userStatEntrySession,
  })
    .lean()
    .sort({ createdAt: -1 });
};

//Get session iteration & create recorded session used in send & stat details screen
const getSessionData = async (data) => {
  try {
    let sessionData, result, periods;
    let userIterationFilter = {
      calendarEventId: data.calendarEventId,
      statSessionType: data.statSessionType,
      userSessionIteration: data.userSessionIteration,
      recordedById: data.recordedById,
    };

    let liveSession = {
      calendarEventId: data.calendarEventId,
      statSessionType: data.statSessionType,
      userSessionIteration: data.userSessionIteration,
    };
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game details not found",
      };
    }
    const getEventSetting = await EventModel.findById(getScheduleData?.eventid)
      .lean()
      .select(["periods"]);
    //update quarters 2 Half
    if (getEventSetting?.periods == "4 Quarter") periods = EVENT_QUARTERS;
    else if (getEventSetting?.periods == "1 Period")
      periods = EVENT_QUARTERS_ONE_PERIOD;
    else periods = EVENT_QUARTERS_TWO_HALF;
    /**
     * Along with new session creation we also need to create a new socket room for that session contributor only if the session recording is already started by some other user. If the session recording is not started by any user then we need to connect the session contributor to the socket room the main calender event. By doing this we can avoid the multiple contributors data to be populated on game summary screen. @bharat check and do the needful
     */

    if (data.statSessionType == "recorded") {
      sessionData = await StatSessionModule.findOne(userIterationFilter)
        .lean()
        .select(["_id", "gameRulesSnapShot"]);
      if (!sessionData) {
        //Set 1st session to default
        const checkFirstSession = await StatSessionModule.find({
          calendarEventId: data.calendarEventId,
        }).lean();
        if (!data.teamId) {
          data.teamId = await addTeamidForUser(
            data.calendarEventId,
            data.recordedById
          );
        }
        if (
          checkFirstSession.length == 1 &&
          !checkFirstSession[0].recordedById
        ) {
          await StatSessionModule.updateOne(
            {
              _id: checkFirstSession[0]._id,
            },
            {
              $set: {
                isDefault: false,
                statConfirmedTeamId: [],
              },
            }
          );

          userIterationFilter.isDefault = true;
          userIterationFilter.statConfirmedTeamId = [
            mongoose.Types.ObjectId(getScheduleData.teams[0].teamid),
            mongoose.Types.ObjectId(getScheduleData.teams[1].teamid),
          ];
        }
        sessionData = await StatSessionModule.create({
          ...userIterationFilter,
          "gameRulesSnapShot.periods": {
            quarters: periods,
            selectedQuarter: "",
            countQuarter: 1,
          },
          "gameRulesSnapShot.timeouts": {
            gameTimeouts: [],
            gameType: "",
          },
          teamId: data.teamId,
        });

        //Update game setting
        await updateGameSetting(data);
        // no need to create for recorded
        let getPrimaryCategory = await StatCategoryModule.findOne({
          uniqueKey: "primary",
        })
          .lean()
          .select(["_id"]);

        let getSecondaryCategory = await StatCategoryModule.findOne({
          uniqueKey: "secondary",
        })
          .lean()
          .select(["_id"]);

        await StatSessionContributorModel.create({
          statSessionId: sessionData._id,
          calendarEventId: data.calendarEventId,
          recordedById: data.recordedById,
          statCategoryId: [getPrimaryCategory._id, getSecondaryCategory._id],
        });
      }
      result = {
        _id: sessionData._id,
        gameRulesSnapShot: sessionData.gameRulesSnapShot,
      };
    } else {
      const checkLiveSession = await StatSessionModule.countDocuments({
        calendarEventId: data.calendarEventId,
      });

      if (checkLiveSession == 0) {
        sessionData = await StatSessionModule.create({
          ...liveSession,
          isDefault: true,
          statConfirmedTeamId: [
            mongoose.Types.ObjectId(getScheduleData.teams[0].teamid),
            mongoose.Types.ObjectId(getScheduleData.teams[1].teamid),
          ],
          "gameRulesSnapShot.periods": {
            quarters: periods,
            selectedQuarter: "",
            countQuarter: 1,
          },
          "gameRulesSnapShot.timeouts": {
            gameTimeouts: [],
            gameType: "",
          },
        });

        result = {
          _id: sessionData._id,
          gameRulesSnapShot: sessionData.gameRulesSnapShot,
        };
      }

      if (checkLiveSession == 1) {
        if (!data.statSessionType || !data.userSessionIteration) {
          data.statSessionType = data.statSessionType || "live";
          data.userSessionIteration = data.userSessionIteration || 1;
        }
        const getSession = await StatSessionModule.findOne({
          calendarEventId: data.calendarEventId,
          statSessionType: data.statSessionType,
          userSessionIteration: data.userSessionIteration,
        });
        result = {
          _id: getSession?._id,
          gameRulesSnapShot: getSession?.gameRulesSnapShot,
        };
      } else if (checkLiveSession > 1) {
        const checkUserSession = await StatSessionModule.findOne({
          calendarEventId: data.calendarEventId,
          isDefault: true,
        })
          .lean()
          .select(["gameRulesSnapShot"]);

        result = {
          _id: checkUserSession?._id,
          gameRulesSnapShot: checkUserSession?.gameRulesSnapShot,
        };
      }
    }
    return result;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//For offline stat tracking session create
const createSessionForOfflineStat = async (data) => {
  try {
    let sessionData, periods;
    let sessionFilter = {
      _id: data.userStatEntrySession,
      calendarEventId: data.calendarEventId,
      statSessionType: data.statSessionType,
      userSessionIteration: data.userSessionIteration,
      recordedById: data.recordedById,
      teamId: data.teamId,
    };

    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game details not found",
      };
    }
    let selectedPlayersTeams = [
      {
        teamId: getScheduleData.teams[0].teamid,
        players: [],
      },
      {
        teamId: getScheduleData.teams[1].teamid,
        players: [],
      },
    ];
    const getEventSetting = await EventModel.findById(getScheduleData?.eventid)
      .lean()
      .select(["periods"]);
    //update quarters 2 Half
    if (getEventSetting?.periods == "4 Quarter") periods = EVENT_QUARTERS;
    else if (getEventSetting?.periods == "1 Period")
      periods = EVENT_QUARTERS_ONE_PERIOD;
    else periods = EVENT_QUARTERS_TWO_HALF;

    sessionData = await StatSessionModule.findById(data.userStatEntrySession)
      .lean()
      .select(["_id"]);
    if (!sessionData) {
      sessionData = await StatSessionModule.create({
        ...sessionFilter,
        selectedPlayerIds: selectedPlayersTeams,
        "gameRulesSnapShot.periods": {
          quarters: periods,
          selectedQuarter: "",
          countQuarter: 1,
        },
        "gameRulesSnapShot.timeouts": {
          gameTimeouts: [],
          gameType: "",
        },
      });

      let getPrimaryCategory = await StatCategoryModule.findOne({
        uniqueKey: "primary",
      })
        .lean()
        .select(["_id"]);

      let getSecondaryCategory = await StatCategoryModule.findOne({
        uniqueKey: "secondary",
      })
        .lean()
        .select(["_id"]);

      await StatSessionContributorModel.create({
        statSessionId: sessionData._id,
        calendarEventId: data.calendarEventId,
        recordedById: data.recordedById,
        statCategoryId: [getPrimaryCategory._id, getSecondaryCategory._id],
      });
    }

    // return result;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Start team possession New
const startPossession = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game not found",
      };
    }
    let getPossessionCount = await StatsModule.countDocuments({
      calendarEventId: data.calendarEventId,
      statTypeId: mongoose.Types.ObjectId(data.statTypeId),
    }).lean();

    getPossessionCount = getPossessionCount ? getPossessionCount : 0;
    const getUserIteration = await getSessionIterationId(data);
    data.userStatEntrySession = getUserIteration._id;
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();

    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    if (getPossessionCount > 0) {
      data.recordingSeconds = recordingData;
    }

    const savePossession = await StatsModule.create({
      _id: data._id,
      statTypeId: data.statTypeId,
      teamId: data.teamId,
      calendarEventId: data.calendarEventId,
      recordingSeconds: data.recordingSeconds,
      gameSeconds: data.gameSeconds ? data.gameSeconds : new Date(),
      quarter: data.quarter,
      recordedById: data.recordedById,
      userStatEntrySession: data.userStatEntrySession,
      eventId: getScheduleData.eventid,
      divisionId: getScheduleData.divisionid,
      date: getScheduleData.date,
      createdAt: data.createdAt ? data.createdAt : new Date(),
    });
    savePossession.possessionCount = getPossessionCount + 1;
    data._id = savePossession._id;
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Possession added successfully",
      data: savePossession,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//update play log entries in delete stats
async function deletePlayLogTotalCounts(data) {
  let updatedPoints;

  let deleteStatEntry = await StatsModule.findOne({
    _id: data.statsId,
  }).lean();

  //Get statType point value
  let statTypeEntry = await StatTypeModel.findById({
    _id: deleteStatEntry.statTypeId,
  })
    .lean()
    .select(["pointValue"]);

  updatedPoints = -statTypeEntry?.pointValue;

  let deletedFilter = {
    calendarEventId: deleteStatEntry.calendarEventId,
    teamId: deleteStatEntry.teamId,
    userStatEntrySession: deleteStatEntry.userStatEntrySession,
    createdAt: { $gt: deleteStatEntry.createdAt },
  };
  if (deleteStatEntry.playerId)
    deletedFilter.playerId = deleteStatEntry.playerId;

  //update entries
  await StatsModule.updateMany(
    {
      ...deletedFilter,
    },
    {
      $inc: {
        playerCumulativeScore: updatedPoints,
      },
    }
  );

  await StatsModule.updateMany(
    {
      calendarEventId: deleteStatEntry.calendarEventId,
      teamId: deleteStatEntry.teamId,
      userStatEntrySession: deleteStatEntry.userStatEntrySession,
      createdAt: { $gt: deleteStatEntry.createdAt },
    },
    {
      $inc: {
        teamCumulativeScore: updatedPoints,
      },
    }
  );
}

//delete game stats //For undo used New
const deleteGameStats = async (data) => {
  try {
    let removePlayerIds,
      addPlayerIds,
      updateData = {};
    //Undo for substitute
    if (data.substituteStatsIds && data.substituteStatsIds.length > 0) {
      // selected player filter
      let sessionId = await getSessionIterationId(data);

      if (data.substituteStatsIds.length == 2) {
        const getStatsSubstituteOne = await StatsModule.findOne({
          _id: mongoose.Types.ObjectId(data.substituteStatsIds[0]),
        })
          .lean()
          .select(["statTypeId", "secondaryPlayerIds"]);

        const getStatsSubstituteTwo = await StatsModule.findOne({
          _id: mongoose.Types.ObjectId(data.substituteStatsIds[1]),
        })
          .lean()
          .select(["statTypeId", "secondaryPlayerIds"]);

        await StatsModule.deleteMany({
          _id: {
            $in: [
              mongoose.Types.ObjectId(data.substituteStatsIds[0]),
              mongoose.Types.ObjectId(data.substituteStatsIds[1]),
            ],
          },
        });

        const checkStatTypeId = await StatTypeModule.findById(
          getStatsSubstituteOne?.statTypeId
        )
          .lean()
          .select(["uniqueKey"]);

        if (checkStatTypeId.uniqueKey == "substituteIn") {
          removePlayerIds = getStatsSubstituteOne?.secondaryPlayerIds;
          addPlayerIds = getStatsSubstituteTwo?.secondaryPlayerIds;
        } else {
          removePlayerIds = getStatsSubstituteTwo.secondaryPlayerIds;
          addPlayerIds = getStatsSubstituteOne.secondaryPlayerIds;
        }
        await StatSessionModule.updateMany(
          {
            _id: sessionId,
            "selectedPlayerIds.teamId": data.teamId,
          },
          {
            $pull: {
              "selectedPlayerIds.$.players": {
                $in: removePlayerIds,
              },
            },
          }
        );
        await StatSessionModule.updateMany(
          {
            _id: sessionId,
            "selectedPlayerIds.teamId": data.teamId,
          },
          {
            $addToSet: {
              "selectedPlayerIds.$.players": addPlayerIds,
            },
          }
        );

        return {
          status: true,
          statusCode: 200,
          totalRecords: 0,
          data: {
            deletedId: [getStatsSubstituteOne?._id, getStatsSubstituteTwo?._id],
            isSubstitute: true,
            sessionId: data.sessionId,
          },
          statusMessage: "Game summary deleted successfully.",
        };
      }
      //when only one either sub out or in
      else {
        const getStatSubstitute = await StatsModule.findOne({
          _id: mongoose.Types.ObjectId(data.substituteStatsIds[0]),
        })
          .lean()
          .select(["statTypeId", "secondaryPlayerIds"]);

        await StatsModule.deleteOne({
          _id: getStatSubstitute?._id,
        });
        const checkStatTypeId = await StatTypeModule.findById(
          getStatSubstitute?.statTypeId
        )
          .lean()
          .select(["uniqueKey"]);
        //undo again push
        if (checkStatTypeId.uniqueKey == "substituteOut") {
          await StatSessionModule.updateMany(
            {
              _id: sessionId,
              "selectedPlayerIds.teamId": data.teamId,
            },
            {
              $addToSet: {
                "selectedPlayerIds.$.players":
                  getStatSubstitute?.secondaryPlayerIds,
              },
            }
          );
        } else {
          await StatSessionModule.updateMany(
            {
              _id: sessionId,
              "selectedPlayerIds.teamId": data.teamId,
            },
            {
              $pull: {
                "selectedPlayerIds.$.players": {
                  $in: getStatSubstitute.secondaryPlayerIds,
                },
              },
            }
          );
        }
        return {
          status: true,
          statusCode: 200,
          totalRecords: 0,
          // Neha requested this be be reverted for Release 1.12
          // data: {
          //   deletedId: [getStatSubstitute?._id],
          //   isSubstitute: true,
          // },
          statusMessage: "Game summary deleted successfully.",
        };
      }
    }
    //other than substitute
    else {
      //other cases
      const getStatById = await StatsModule.findById(data.statsId).lean();
      if (!getStatById) {
        return {
          status: false,
          statusCode: 400,
          totalRecords: 0,
          data: {
            deletedId: [data.statsId],
            sessionId: data.sessionId,
          },
          statusMessage: "Stat not found",
        };
      }
      //undo the timeout
      const getTimeoutStatType = await StatTypeModel.findById({
        _id: getStatById.statTypeId,
      })
        .lean()
        .select(["uniqueKey"]);

      if (
        getTimeoutStatType.uniqueKey == "full" ||
        getTimeoutStatType.uniqueKey == "thirtySeconds"
      ) {
        if (getTimeoutStatType.uniqueKey == "full") {
          updateData[
            "gameRulesSnapShot.timeouts.gameTimeouts.$[timeout].timeoutsDetails.$[detail].full"
          ] = -1;
        } else {
          updateData[
            "gameRulesSnapShot.timeouts.gameTimeouts.$[timeout].timeoutsDetails.$[detail].thirtySecond"
          ] = -1;
        }
        await StatSessionModule.updateOne(
          {
            _id: getStatById.userStatEntrySession,
            "gameRulesSnapShot.timeouts.gameTimeouts": {
              $elemMatch: {
                teamId: mongoose.Types.ObjectId(getStatById.teamId),
                "timeoutsDetails.quarter": getStatById.quarter,
              },
            },
          },
          {
            $inc: { ...updateData },
          },
          {
            arrayFilters: [
              { "timeout.teamId": mongoose.Types.ObjectId(getStatById.teamId) },
              { "detail.quarter": getStatById.quarter },
            ],
          }
        );
      }

      //update total count in play logs
      await deletePlayLogTotalCounts(data);

      await StatsModule.deleteOne({
        _id: data.statsId,
      });

      return {
        status: true,
        statusCode: 200,
        totalRecords: 0,
        data: {
          deletedId: [data.statsId],
          sessionId: data.sessionId,
        },
        statusMessage: "Game stats deleted successfully.",
      };
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//update game summary new
const updateGameStats = async (data) => {
  try {
    let updatedIsOnlyTeamStat = false;
    const getStatsEntry = await StatsModule.findOne({
      _id: data.statsId,
    }).lean();

    if (!getStatsEntry) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Stats not found",
      };
    }
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();
    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;
    if (getStatsEntry.playerId && !data.playerId) {
      updatedIsOnlyTeamStat = true;
      await StatsModule.updateOne(
        {
          _id: data.statsId,
        },
        {
          $unset: {
            playerId: "",
          },
        }
      );
    }
    if (!getStatsEntry.playerId && !data.playerId) updatedIsOnlyTeamStat = true;

    await StatsModule.updateOne(
      {
        _id: data.statsId,
      },
      {
        $set: {
          ...data,
          isOnlyTeamStat: updatedIsOnlyTeamStat,
        },
      }
    );

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game summary updated successfully.",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

async function updateGameSetting(data) {
  const getScheduleData = await ScheduleGamesModel.findById(
    data.calendarEventId
  )
    .lean()
    .select(["eventid", "isPracticeGame"]);

  let sessionId = await getSessionIterationId(data);
  let getEventSetting = await EventModel.findById(getScheduleData.eventid)
    .lean()
    .select([
      "periods",
      "periodLength",
      "freeThrows",
      "variances",
      "variancesSec",
      "timeouts",
      "fullTimeoutsPer",
      "thirtySecTimeoutsPer",
      "timeoutsPerSpecific",
      "fullTimeoutsPerSpecific",
      "thirtySecTimeoutsPerSpecific",
      "clockStoppage",
      "halftimeLength",
      "shotClock",
      "foulingOut",
      "fullCourtPress",
      "coachRules",
      "technicalFouls",
      "forfeitRules",
      "otherRules",
      "participationRules",
      "spectatorRules",
      "freeThrowsDetails",
    ]);

  const gameRulesSnapShotUpdate = {
    ...getEventSetting,
    periodType: getEventSetting.periods,
    overtimeTimeouts: parseInt(getEventSetting.timeouts),
    fullOverTimeouts: getEventSetting.fullTimeoutsPer,
    thirtySecondOverTimeouts: getEventSetting.thirtySecTimeoutsPer,
    timeoutType: getEventSetting.timeoutsPerSpecific,
    fullTimeouts: getEventSetting.fullTimeoutsPerSpecific,
    thirtySecondTimeouts: getEventSetting.thirtySecTimeoutsPerSpecific,
    periods: sessionId.gameRulesSnapShot.periods,
    timeouts: sessionId.gameRulesSnapShot.timeouts,
    freeThrowsDetails: getEventSetting.freeThrowsDetails
      ? getEventSetting.freeThrowsDetails
      : "",
  };

  await StatSessionModule.updateOne(
    {
      _id: sessionId._id,
    },
    {
      $set: {
        gameRulesSnapShot: gameRulesSnapShotUpdate,
      },
    }
  );
}

//New game rules setting
const getGameRulesSetting = async (data) => {
  try {
    let getGameRules = {};
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    )
      .lean()
      .select(["eventid", "isPracticeGame"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    let sessionId = await getSessionIterationId(data);
    let checkUpdatedSetting = await StatSessionModule.findOne({
      _id: sessionId?._id,
    })
      .lean()
      .select(["isGameSettingUpdated"]);
    if (checkUpdatedSetting) {
      if (!checkUpdatedSetting.isGameSettingUpdated) {
        await updateGameSetting(data);
      }
      getGameRules = await StatSessionModule.findOne({
        _id: sessionId?._id,
      })
        .lean()
        .select(["gameRulesSnapShot"]);
    } else {
      let getEventSetting = await EventModel.findById(getScheduleData.eventid)
        .lean()
        .select([
          "periods",
          "periodLength",
          "freeThrows",
          "variances",
          "variancesSec",
          "timeouts",
          "fullTimeoutsPer",
          "thirtySecTimeoutsPer",
          "timeoutsPerSpecific",
          "fullTimeoutsPerSpecific",
          "thirtySecTimeoutsPerSpecific",
          "clockStoppage",
          "halftimeLength",
          "shotClock",
          "foulingOut",
          "fullCourtPress",
          "coachRules",
          "technicalFouls",
          "forfeitRules",
          "otherRules",
          "participationRules",
          "spectatorRules",
          "freeThrowsDetails",
        ]);
      getEventSetting.periodType = getEventSetting.periods;
      getEventSetting.overtimeTimeouts = parseInt(getEventSetting.timeouts);
      getEventSetting.fullOverTimeouts = getEventSetting.fullTimeoutsPer;
      getEventSetting.thirtySecondOverTimeouts =
        getEventSetting.thirtySecTimeoutsPer;
      getEventSetting.timeoutType = getEventSetting.timeoutsPerSpecific;
      getEventSetting.fullTimeouts = getEventSetting.fullTimeoutsPerSpecific;
      getEventSetting.thirtySecondTimeouts =
        getEventSetting.thirtySecTimeoutsPerSpecific;

      delete getEventSetting.periods;
      delete getEventSetting.timeouts;
      getGameRules.gameRulesSnapShot = getEventSetting;
    }
    getGameRules.isPracticeGame = getScheduleData.isPracticeGame;

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game Event rules fetched successfully.",
      data: getGameRules,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update game rules setting
const updateGameRulesSetting = async (data) => {
  try {
    let periods, timeouts;
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    )
      .lean()
      .select(["teams", "eventid", "isPracticeGame"]);
    if (!getScheduleData)
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "No game found.",
      };

    let sessionId = await getSessionIterationId(data);
    let gameSnapShotUpdate = {
      ...sessionId.gameRulesSnapShot,
      ...data,
    };
    //update quarters
    if (data.periodType) {
      if (data.periodType == "4 Quarter") {
        periods = EVENT_QUARTERS;
        timeouts = TIMEOUT_EVENT_QUARTERS;
      } else if (data.periodType == "1 Period") {
        periods = EVENT_QUARTERS_ONE_PERIOD;
        timeouts = TIMEOUT_EVENT_QUARTERS_ONE_PERIOD;
      } else {
        timeouts = TIMEOUT_EVENT_QUARTERS_TWO_HALF;
        periods = EVENT_QUARTERS_TWO_HALF;
      }
      gameSnapShotUpdate["periods.quarters"] = periods;
      //create timeout
      let timeoutObj = [
        {
          teamId: getScheduleData.teams[0].teamid,
          timeoutsDetails: timeouts,
        },
        {
          teamId: getScheduleData.teams[1].teamid,
          timeoutsDetails: timeouts,
        },
      ];
      gameSnapShotUpdate["timeouts.gameTimeouts"] = timeoutObj;
    }
    if (data.gameType) {
      gameSnapShotUpdate["timeouts.gameType"] = data.gameType;
    }
    await StatSessionModule.updateOne(
      {
        _id: mongoose.Types.ObjectId(sessionId._id),
      },
      {
        $set: {
          gameRulesSnapShot: gameSnapShotUpdate,
          isGameSettingUpdated: true,
        },
      }
    );
    if (!isValidObjectId(sessionId._id)) {
      throw new Error("Incorrect sessionId ");
    }
    let getGameRules = await StatSessionModule.findOne({
      _id: sessionId._id,
    })
      .lean()
      .select(["gameRulesSnapShot"]);
    getGameRules.isPracticeGame = getScheduleData.isPracticeGame;
    getGameRules.calendarEventId = data.calendarEventId;
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game Event rules fetched successfully.",
      data: getGameRules,
    };
    //need to confirm gameType is sending or not
  } catch (err) {
    throw new Error(err.message || "Something went wrong");
  }
};

// get game summary according to new arch
const getSingleGameSummary = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    const getUserSelectedTeam = await ProfileModel.findById(data.recordedById)
      .lean()
      .select(["selectedTeam"]);

    if (!data._id) data._id = new mongoose.Types.ObjectId();

    const eventRegisterData = await EventRegistrationModel.findOne({
      event: getScheduleData.eventid,
      team: data.teamId,
    });

    const getGameSummaryObject = [
      {
        _id: data._id,
        calendarEventId: data.calendarEventId,
        recordingSeconds: data.recordingSeconds ? data.recordingSeconds : 0,
        cordinates: data.cordinates ? data.cordinates : {},
        statTypeId: data.statTypeId,
        quarter: data.quarter ? data.quarter : "",
        gameSeconds: data.gameSeconds ? data.gameSeconds : new Date(),
        name: data.name ? data.name : "",
        jerseyNo: data.jerseyNo ? data.jerseyNo : "",
        profileImage: data.profileImage ? data.profileImage : "",
        points: data.points ? data.points : 0,
        fullName: data.fullName ? data.fullName : "",
        type: data.type ? data.type : "",
        teamName: eventRegisterData?.registeredName
          ? eventRegisterData?.registeredName
          : data.teamName,
        teamLogo: data.teamLogo ? data.teamLogo : "",
        teamId: data.teamId ? data.teamId : "",
        increment: data.increment ? data.increment : false,
        playerCounts: 0, //no need
        teamCounts: 0,
        sessionId: data.sessionId,
        selectedTeamId: getUserSelectedTeam?.selectedTeam,
        playerCumulativeScore: data.playerCumulativeScore
          ? data.playerCumulativeScore
          : 0,
        teamCumulativeScore: data.teamCumulativeScore
          ? data.teamCumulativeScore
          : 0,
        secondaryPlayerIds: data.secondaryPlayerIds
          ? data.secondaryPlayerIds
          : [],
        userId: data.userId,
      },
    ];
    const statData = await StatsModule.findOne({ _id: data._id }).select([
      "createdAt",
    ]);
    getGameSummaryObject[0].createdAt =
      data?.createdAt ?? statData?.createdAt ?? new Date();
    if (data.playerId) getGameSummaryObject[0].playerId = data.playerId;

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game summary fetched successfully.",
      data: getGameSummaryObject,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//get game full summary according to the new arch
const getFullGameSummary = async (data) => {
  try {
    const { calendarEventId } = data;
    let confirmedSessions = [];
    let limit = data.limit ? parseInt(data.limit) : 1000;
    let page = data.page ? parseInt(data.page) : 1;
    let skipData = limit * (page - 1);
    let totalCount = 0;
    let primaryUrl,
      getGameSummary = [];
    const getScheduleData = await ScheduleGamesModel.findById(calendarEventId)
      .lean()
      .select(["_id", "teamsDetails"]);

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 404,
        totalRecords: 0,
        statusMessage: "Game event not found.",
      };
    }

    // finding primary url
    if (data.selectedTeamIds?.length > 0) {
      if (
        getScheduleData.teamsDetails[0].teamId.toString() ==
        data.selectedTeamIds
      ) {
        primaryUrl = getScheduleData.teamsDetails[0].videoUrl;
      } else {
        primaryUrl = getScheduleData.teamsDetails[1].videoUrl;
      }
    }
    const teamOneSessions = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      teamId: getScheduleData.teamsDetails[0].teamId,
    })
      .lean()
      .select(["_id", "teamId", "statConfirmedTeamId"]);

    const teamTwoSessions = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      teamId: getScheduleData.teamsDetails[1].teamId,
    })
      .lean()
      .select(["_id", "teamId", "statConfirmedTeamId"]);

    let periodsFromStatSession = await StatSessionModule.findOne({
      calendarEventId,
      statSessionType: "live",
      userSessionIteration: 1,
    })
      .lean()
      .select(["gameRulesSnapShot"]);

    let scheduleData = await ScheduleGamesModel.aggregate(
      pipelineForScheduleData({
        calendarEventId,
        selectedTeamIds: data.selectedTeamIds,
      })
    );

    if (scheduleData.length < 1) {
      return {
        status: false,
        statusCode: 404,
        totalRecords: 0,
        statusMessage: "Game details not found.",
      };
    }

    scheduleData = scheduleData[0];

    const videos = await VideoModel.aggregate([
      {
        $match: {
          calendarEventId: mongoose.Types.ObjectId(calendarEventId),
        },
      },
      {
        $addFields: {
          oldVideoUrl: "$videoUrl", // conserving these so that it can be used to match in below
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "recordedById",
          foreignField: "_id",
          as: "recordedByData",
          pipeline: [
            {
              $project: {
                firstName: 1,
                lastName: 1,
                name: 1,
                profileImage: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$recordedByData",
          preserveNullAndEmptyArrays: true,
        },
      },
      getCDNVideoUrl(),
    ]);

    let videoData = videos.find((videoObj) => {
      if (
        isValidObjectId(data.videoId) &&
        data.videoId.toString() == videoObj._id.toString()
      )
        return videoObj;

      if (!isValidObjectId(data.videoId) && videoObj.oldVideoUrl == primaryUrl)
        return videoObj;
    });
    let checkIfAnyLiveStream = videos.some(
      (videoObj) => videoObj.liveStreamStatus
    );

    const liveStreamStatus = videos.some((video) => {
      return video.liveStreamStatus && video.videoUrl === scheduleData.videoUrl;
    });

    if (videoData) {
      const relatedVideoDetails = videoData?.liveStreamVideoId
        ? videos.find((videoObj) => {
            if (
              videoObj._id?.toString() == videoData.liveStreamVideoId.toString()
            )
              return videoObj;
          })
        : videos.find((videoObj) => {
            if (
              videoObj?.liveStreamVideoId?.toString() ==
              videoData?._id?.toString()
            )
              return videoObj;
          });
      scheduleData.relatedVideoDetails = relatedVideoDetails;
      videoData.videoMetadata = videoData.videoMetadata || {};
      videoData.videoMetadata._id = videoData._id;
      scheduleData.isLive = videoData.type == "live" ? true : false;
      scheduleData.videoType =
        videoData.isLocalySaved == true ? "HD" : "recorded";
      scheduleData.videoMetadata = videoData.videoMetadata;
    }

    for (let teamInfo of scheduleData.teamsInfo) {
      for (let team of scheduleData.teams) {
        if (teamInfo._id.toString() == team.teamid.toString()) {
          teamInfo.score = team.score;
        }
      }
    }

    let periods = [];
    const getEventSetting = await EventModel.findById(scheduleData.eventid)
      .lean()
      .select(["periods"]);

    //update quarters 2 Half
    if (getEventSetting?.periods == "4 Quarter") periods = EVENT_QUARTERS;
    else if (getEventSetting?.periods == "1 Period")
      periods = EVENT_QUARTERS_ONE_PERIOD;
    else periods = EVENT_QUARTERS_TWO_HALF;
    let condition = {
      calendarEventId: mongoose.Types.ObjectId(calendarEventId),
    };

    const givenSessionId = isValidObjectId(data.sessionId);
    if (!data.summaryStatIn && !givenSessionId) {
      let teamId = "";
      if (data.selectedTeamIds.length > 0) {
        teamId = data.selectedTeamIds[0];
      } else {
        let getUserSelectedTeam = await ProfileModel.findById(data.recordedById)
          .lean()
          .select(["selectedTeam"]);
        teamId = getUserSelectedTeam?.selectedTeam;
      }

      confirmedSessions = await getConfirmedSession(calendarEventId, teamId);
      if (!confirmedSessions.length) {
        let getDefault = await StatSessionModule.findOne({
          isDefault: true,
          calendarEventId,
        })
          .lean()
          .select(["_id"]);
        condition.userStatEntrySession = getDefault ? getDefault._id : "";
      } else {
        condition.userStatEntrySession = confirmedSessions[0];
      }
    }

    // Inside black stat screen
    else {
      //condition for user stat true
      const getUserSessionId = await getSessionIterationId(data);
      condition.userStatEntrySession = getUserSessionId?._id;
    }

    if (data.quarter) condition.quarter = data.quarter;
    let pipeline = [
      {
        $match: {
          ...condition,
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "playerId",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                _id: 1,
                name: 1,
                jersey: 1,
                profileId: 1,
              },
            },
            ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
              "profileId",
              "userData",
              true
            ),
            {
              $project: {
                _id: 1,
                name: {
                  $ifNull: [
                    {
                      $concat: [
                        "$userData.firstName",
                        " ",
                        "$userData.lastName",
                      ],
                    },
                    "$name",
                  ],
                },
                jersey: 1,
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
              },
            },
          ],
          as: "Players",
        },
      },
      {
        $unwind: {
          path: "$Players",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamId: "$teamId",
            eventId: "$eventId",
          },
          as: "teams",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$_id", "$$teamId"],
                },
              },
            },
            ...teamRegisteredName(),
            {
              $project: {
                ...projectTeamRegisteredName(),
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      makeLookup("stattypes", "statTypeId", "_id", "statData", {
        pipeline: [
          {
            $project: {
              ...makeSimpleProject([
                "uniqueKey",
                "pointValue",
                "groupId",
                "value",
                "name",
              ]),
            },
          },
          makeLookup("statgroups", "groupId", "_id", "groupData", {
            pipeline: [
              {
                $project: {
                  ...makeSimpleProject(["uniqueKey", "name"]),
                },
              },
            ],
          }),
          {
            $unwind: {
              path: "$groupData",
              preserveNullAndEmptyArrays: true,
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$statData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          gameSeconds: 1,
          cordinates: 1,
          name: {
            $ifNull: ["$Players.name", ""],
          },
          jerseyNo: {
            $ifNull: ["$Players.jersey", ""],
          },
          profileImage: {
            $ifNull: ["$Players.profileImage", ""],
          },
          teamName: {
            $ifNull: ["$teams.name", ""],
          },
          teamLogo: {
            $ifNull: ["$teams.logo", ""],
          },
          eventRegisterName: {
            $ifNull: ["$teams.eventRegisterName", ""],
          },
          teamId: "$teams._id",
          quarter: 1,
          createdAt: 1,
          calendarEventId: 1,
          playerId: 1,
          statTypeId: 1,
          userStatEntrySession: 1,
          statKey: "$statData.uniqueKey",
          pointValue: "$statData.pointValue",
          groupId: "$statData.groupId",
          value: "$statData.value",
          statName: "$statData.name",
          secondaryPlayerIds: "$secondaryPlayerIds",
          recordingSeconds: 1,
          statTimestampConfirmedById: {
            $ifNull: ["$statTimestampConfirmedById", []],
          },
          groupName: "$statData.groupData.name",
          groupUniqueKey: "$statData.groupData.uniqueKey",
          userId: "$recordedById",
        },
      },
      {
        $addFields: {
          isVerified: {
            $cond: {
              if: {
                $gt: [
                  {
                    $size: "$statTimestampConfirmedById",
                  },
                  0,
                ],
              },
              then: true,
              else: false,
            },
          },
        },
      },
      {
        $addFields: {
          type: {
            $cond: {
              if: {
                $eq: ["$groupUniqueKey", "points"],
              },
              then: "$groupUniqueKey",
              else: "$statKey",
            },
          },
          fullName: {
            $cond: {
              if: {
                $eq: ["$groupUniqueKey", "points"],
              },
              then: "$groupUniqueKey",
              else: "$statName",
            },
          },
          points: "$pointValue",
          playerCounts: 0,
          teamCounts: 0,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "secondaryPlayerIds",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                _id: 1,
                name: 1,
                jersey: 1,
                profileId: 1,
              },
            },
            ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
              "profileId",
              "profile",
              true
            ),
            {
              $addFields: {
                profile: { $ifNull: ["$profile", {}] },
              },
            },
            {
              $project: {
                _id: 1,
                name: {
                  $cond: {
                    if: "$profile.firstName",
                    then: {
                      $concat: [
                        "$profile.firstName",
                        " ",
                        {
                          $ifNull: ["$profile.lastName", ""],
                        },
                      ],
                    },
                    else: {
                      $ifNull: ["$name", ""],
                    },
                  },
                },
                jersey: 1,
                profileImage: { $ifNull: ["$profile.profileImage", ""] },
              },
            },
          ],
          as: "secondaryPlayerIds",
        },
      },
      makeLookup("statsessions", "userStatEntrySession", "_id", "sessionData", {
        pipeline: [
          {
            $project: {
              statSessionType: 1,
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$sessionData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          ...makeSimpleProject([
            "isVerified",
            "statTimestampConfirmedById",
            "userStatEntrySession",
            "teamCumulativeScore",
            "playerCumulativeScore",
            "playerId",
            "teamId",
            "calendarEventId",
            "createdAt",
            "teamCounts",
            "playerCounts",
            "fullName",
            "points",
            "type",
            "statName",
            "statTypeId",
            "teamLogo",
            "teamName",
            "profileImage",
            "jerseyNo",
            "eventRegisterName",
            "gameSeconds",
            "cordinates",
            "recordingSeconds",
            "quarter",
            "name",
            "userId",
          ]),
          time: {
            $ifNull: ["$recordingSeconds", 0],
          },
          secondaryPlayerIds: {
            $cond: {
              if: {
                $ne: ["$secondaryPlayerIds", []],
              },
              then: "$secondaryPlayerIds",
              else: "$$REMOVE",
            },
          },
          statSessionType: "$sessionData.statSessionType",
        },
      },
    ];
    let sortOrder = "";

    // If the game is ongoing sorted stats with latest stat first.
    if (!data.summaryStatIn && checkIfAnyLiveStream) {
      pipeline.push({
        $sort: {
          createdAt: -1,
        },
      });
      sortOrder = "descending";
    }

    // if game is over, sorted stats the oldest stat first.
    if (!data.summaryStatIn && !checkIfAnyLiveStream) {
      pipeline.push({
        $sort: {
          createdAt: 1,
        },
      });
      sortOrder = "ascending";
    }
    if (condition.userStatEntrySession !== "") {
      totalCount = await StatsModule.countDocuments({ ...condition });

      pipeline.push({ $skip: skipData }, { $limit: limit });

      getGameSummary = await StatsModule.aggregate(pipeline);
    }

    const sportData = await SportModel.findOne({ uniqueKey: "basketBall" })
      .lean()
      .select(["excludedClipbuilderStatTypes"]);

    let confirmedSessionId = await StatSessionModule.findOne({
      calendarEventId,
      statConfirmedTeamId: {
        $in: [mongoose.Types.ObjectId(data.selectedTeamIds[0])],
      },
    })
      .lean()
      .select(["_id"]);

    const allSessionContributors = await StatSessionContributorModel.aggregate([
      {
        $match: {
          statSessionId: mongoose.Types.ObjectId(
            condition.userStatEntrySession
          ),
        },
      },
      ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
        "recordedById",
        "profileData",
        true
      ),
      {
        $sort: {
          createdAt: 1,
        },
      },
      //project contributor
      {
        $project: {
          _id: "$profileData._id",
          firstName: "$profileData.firstName",
          lastName: "$profileData.lastName",
          profileImage: "$profileData.profileImage",
          sessionId: "$statSessionId",
          statCategoryId: "$statCategoryId",
          categorysize: {
            $size: "$statCategoryId",
          },
        },
      },
    ]);

    let result = {
      ...scheduleData,
      confirmedSessionId: confirmedSessionId?._id,
      selectedTeamId: data.selectedTeamIds[0],
      getGameSummary: getGameSummary,
      statSessionType: getGameSummary[0]?.statSessionType || "",
      allSessionContributors,
      videoLength: videoData?.videoLength || "00:00:00",
      quarters: periodsFromStatSession
        ? periodsFromStatSession?.gameRulesSnapShot?.periods?.quarters
        : periods,
      sortOrder: sortOrder,
      excludedClipbuilderStatTypes: sportData
        ? sportData.excludedClipbuilderStatTypes
        : [],
      startTimestamp: scheduleData.startTimestamp || "",
      liveStreamStartDate: scheduleData.liveStreamStartDate || "",
      videoUrl: isValidObjectId(data.videoId)
        ? videoData.videoUrl
        : scheduleData.videoUrl || "",
      teams: scheduleData.teamsInfo || [], // handle whether teamsInfo exists or not
      videoMetaData: scheduleData.videoMetadata || {},
      // Key added to identify whether livestream is going on or not
      liveStreamStatus,
      totalVideos: videos.length,
      teamOneSessions,
      teamTwoSessions,
      videoData: {
        recordedByData: videoData?.recordedByData || {},
        teamId: videoData?.teamId || "",
      },
    };

    return {
      status: true,
      statusCode: 200,
      totalRecords: totalCount,
      statusMessage: "Game summary fetched successfully.",
      data: result,
    };
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

const pipelineForScheduleData = ({ calendarEventId, selectedTeamIds }) => {
  return [
    {
      $match: {
        _id: mongoose.Types.ObjectId(calendarEventId),
      },
    },
    {
      $lookup: {
        from: "teams",
        let: { teamObj: "$teams", eventId: "$eventid" },
        localField: "teams.teamid",
        foreignField: "_id",
        as: "teamsInfo",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              ...projectTeamRegisteredName(),
              logo: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        teamsInfo: 1,
        teams: 1,
        eventid: 1,
        date: { $ifNull: ["$dateTimestamp", "$date"] },
        teamsDetails: 1,
        liveStreamStatus: 1,
        startTimestamp: 1,
        liveStreamStartDate: 1,
      },
    },
    {
      $addFields: {
        teamsDetails: {
          $cond: {
            if: {
              $gt: [{ $size: { $ifNull: [selectedTeamIds, []] } }, 0],
            }, // Check if selectedTeamIds is not an empty array
            then: {
              $filter: {
                input: "$teamsDetails",
                as: "teamDetail",
                cond: {
                  $eq: [
                    "$$teamDetail.teamId",
                    mongoose.Types.ObjectId(selectedTeamIds[0]),
                  ],
                },
              },
            },
            else: [{ $arrayElemAt: ["$teamsDetails", 0] }], // No filtering if selectedTeamIds is empty
          },
        },
      },
    },
    {
      $unwind: "$teamsDetails",
    },
    {
      $addFields: {
        videoUrl: "$teamsDetails.videoUrl",
        videoUrlStatus: "$teamsDetails.videoUrlStatus",
      },
    },
    getCDNVideoUrl(),
    {
      $addFields: {
        "teamsDetails.videoUrl": "$videoUrl",
      },
    },
  ];
};

//get game team members according to new arch
const getGameTeamMembers = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    let pipeline;
    if (!data.isDemoStats) {
      pipeline = [
        {
          $match: {
            _id: mongoose.Types.ObjectId(data.calendarEventId),
          },
        },
        {
          $project: {
            teams: 1,
            eventid: 1,
          },
        },
        {
          $unwind: {
            path: "$teams",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "teams",
            let: {
              team: "$teams.teamid",
              eventId: "$eventid",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$_id", "$$team"],
                  },
                },
              },
              {
                $project: {
                  name: 1,
                },
              },
              //event register name
              {
                $lookup: {
                  from: "eventregistrations",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$team", "$$team"],
                            },
                            {
                              $eq: ["$event", "$$eventId"],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        _id: 0,
                        registeredName: 1,
                      },
                    },
                  ],
                  as: "eventRegisterName",
                },
              },
              //unwind
              {
                $unwind: {
                  path: "$eventRegisterName",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $addFields: {
                  eventRegisterName: {
                    $ifNull: ["$eventRegisterName.registeredName", ""],
                  },
                  name: {
                    $ifNull: ["$eventRegisterName.registeredName", "$name"],
                  },
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  let: {
                    teamId: "$team",
                  },
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$teamId", "$$team"],
                            },
                            {
                              $eq: ["$role", "guestPlayer"],
                            },
                            {
                              $eq: ["$isDeleted", false],
                            },
                            {
                              $eq: [
                                "$calendarEventId",
                                mongoose.Types.ObjectId(data.calendarEventId),
                              ],
                            },
                            {
                              $in: ["$status", ["Accepted", "Pending"]],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        _id: 1,
                        name: { $ifNull: ["$name", ""] },
                        jersey: { $ifNull: ["$jersey", ""] },
                        profileImage: { $ifNull: ["$profileImage", ""] },
                      },
                    },
                  ],
                  as: "guestPlayers",
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  let: {
                    teamId: "$team",
                  },
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$teamId", "$$team"],
                            },
                            {
                              $eq: ["$role", "player"],
                            },
                            {
                              $eq: ["$isDeleted", false],
                            },
                            {
                              $in: ["$status", ["Accepted", "Pending"]],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        ...makeSimpleProject([
                          "_id",
                          "jersey",
                          "name",
                          "profileId",
                        ]),
                      },
                    },
                    ...makeLookupUnwind(
                      "profiles",
                      "profileId",
                      "_id",
                      "profileData",
                      { preserveNullAndEmptyArrays: true }
                    ),
                    {
                      $project: {
                        _id: 1,
                        jersey: 1,
                        profileImage: {
                          $ifNull: ["$profileData.profileImage", ""],
                        },
                        name: {
                          $ifNull: [
                            {
                              $concat: [
                                "$profileData.firstName",
                                " ",
                                "$profileData.lastName",
                              ],
                            },
                            "$name",
                          ],
                        },
                      },
                    },
                  ],
                  as: "permanentPlayers",
                },
              },
            ],
            as: "teamsDetails",
          },
        },
        {
          $unwind: {
            path: "$teamDetails",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: "$_id",
            teamsData: {
              $push: {
                $arrayElemAt: ["$teamsDetails", 0],
              },
            },
          },
        },
      ];
    } else {
      pipeline = [
        {
          $match: {
            _id: mongoose.Types.ObjectId(data.calendarEventId),
          },
        },
        {
          $project: {
            teams: 1,
            eventid: 1,
          },
        },
        {
          $unwind: {
            path: "$teams",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "teams",
            let: {
              team: "$teams.teamid",
              eventId: "$eventid",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$_id", "$$team"],
                  },
                },
              },
              {
                $project: {
                  name: 1,
                },
              },
              //event register name
              {
                $lookup: {
                  from: "eventregistrations",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$team", "$$team"],
                            },
                            {
                              $eq: ["$event", "$$eventId"],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        _id: 0,
                        registeredName: 1,
                      },
                    },
                  ],
                  as: "eventRegisterName",
                },
              },
              //unwind
              {
                $unwind: {
                  path: "$eventRegisterName",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $addFields: {
                  eventRegisterName: {
                    $ifNull: ["$eventRegisterName.registeredName", ""],
                  },
                  name: {
                    $ifNull: ["$eventRegisterName.registeredName", "$name"],
                  },
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  let: {
                    teamId: "$team",
                  },
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$teamId", "$$team"],
                            },
                            {
                              $eq: ["$role", "guestPlayer"],
                            },
                            {
                              $eq: [
                                "$calendarEventId",
                                mongoose.Types.ObjectId(data.calendarEventId),
                              ],
                            },
                            {
                              $eq: [
                                "$createdBy",
                                mongoose.Types.ObjectId(data.recordedById),
                              ],
                            },
                            {
                              $eq: ["$isDeleted", false],
                            },
                            {
                              $in: ["$status", ["Accepted", "Pending"]],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        _id: 1,
                        name: { $ifNull: ["$name", ""] },
                        jersey: { $ifNull: ["$jersey", ""] },
                        profileImage: { $ifNull: ["$profileImage", ""] },
                      },
                    },
                  ],
                  as: "guestPlayers",
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  let: {
                    teamId: "$team",
                  },
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$teamId", "$$team"],
                            },
                            {
                              $eq: ["$role", "player"],
                            },
                            {
                              $eq: ["$isDeleted", false],
                            },
                            {
                              $in: ["$status", ["Accepted", "Pending"]],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        _id: 1,
                        jersey: 1,
                        profileId: 1,
                      },
                    },
                    ...makeLookupUnwind(
                      "profiles",
                      "profileId",
                      "_id",
                      "profileData",
                      { preserveNullAndEmptyArrays: true }
                    ),
                    {
                      $project: {
                        _id: 1,
                        jersey: 1,
                        profileImage: {
                          $ifNull: ["$profileData.profileImage", ""],
                        },
                        name: {
                          // eslint-disable-next-line no-sparse-arrays
                          $ifNull: [
                            {
                              $concat: [
                                "$profileData.firstName",
                                " ",
                                "$profileData.lastName",
                              ],
                            },
                            ,
                            "",
                          ],
                        },
                      },
                    },
                  ],
                  as: "permanentPlayers",
                },
              },
            ],
            as: "teamsDetails",
          },
        },
        {
          $unwind: {
            path: "$teamDetails",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: "$_id",
            teamsData: {
              $push: {
                $arrayElemAt: ["$teamsDetails", 0],
              },
            },
          },
        },
      ];
    }
    let sessionData;
    const getGameTeamMembers = await ScheduleGamesModel.aggregate(pipeline);
    if (data.sessionId) {
      sessionData = await getSessionIterationId(data);
    } else {
      sessionData = await StatSessionModule.findOne({
        calendarEventId: data.calendarEventId,
        isDefault: true,
      }).lean();
    }
    // selected team members
    let getGamePlayers = await StatSessionModule.findById({
      _id: sessionData?._id,
    })
      .lean()
      .select(["selectedPlayerIds"]);

    // if selected playerIds empty
    if (!getGamePlayers.selectedPlayerIds.length) {
      let selectedPlayersTeams = [
        {
          teamId: getScheduleData.teams[0].teamid,
          players: [],
        },
        {
          teamId: getScheduleData.teams[1].teamid,
          players: [],
        },
      ];
      await StatSessionModule.updateOne(
        {
          _id: sessionData._id,
        },
        {
          selectedPlayerIds: selectedPlayersTeams,
        }
      );
      getGamePlayers = await StatSessionModule.findOne({
        _id: sessionData._id,
      })
        .lean()
        .select(["selectedPlayerIds"]);
    }
    let result = {
      teamMembers: getGameTeamMembers[0],
      selectedTeamMembers: getGamePlayers.selectedPlayerIds,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game members fetched successfully.",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update team roaster team members
const updateTeamRosterPlayers = async (data) => {
  try {
    let updatePlayers = {};
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    // selected player filter
    let sessionData = await getSessionIterationId(data);

    updatePlayers["selectedPlayerIds.$.players"] = data.players;
    updatePlayers["selectedPlayerIds.$.isRosterConfirmed"] = true;
    await StatSessionModule.updateOne(
      {
        _id: sessionData?._id,
        "selectedPlayerIds.teamId": data.teamId,
      },
      {
        $set: {
          ...updatePlayers,
        },
      }
    );
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game players updated successfully.",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// calculateFouls new
const calculateFoulsByQuarter = async (data) => {
  try {
    const getFoulGrp = await StatGroupModel.findOne({
      uniqueKey: "fouls",
    })
      .lean()
      .select(["_id"]);
    const getFoulsStatTypes = await StatTypeModel.find({
      groupId: getFoulGrp._id,
    })
      .lean()
      .select(["_id"]);
    let foulsId = [];
    await getFoulsStatTypes.map((statTypeId) => {
      foulsId.push(statTypeId._id);
    });
    let getUserIteration = await getSessionIterationId(data);
    data.userStatEntrySession = getUserIteration?._id;
    let foulsFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      teamId: mongoose.Types.ObjectId(data.teamId),
      userStatEntrySession: data.userStatEntrySession,
      statTypeId: {
        $in: foulsId,
      },
    };
    if (data.statSessionType == "recorded") {
      foulsFilter.recordedById = mongoose.Types.ObjectId(data.recordedById);
    }
    const getTeamFouls = await StatsModule.aggregate([
      {
        $match: {
          ...foulsFilter,
        },
      },
      {
        $group: {
          _id: {
            quarter: "$quarter",
          },
          totalFouls: {
            $sum: 1,
          },
          quarter: {
            $first: "$quarter",
          },
          teamId: {
            $first: "$teamId",
          },
        },
      },
      {
        $project: {
          _id: 0,
        },
      },
    ]);
    return getTeamFouls;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// updated
const getCalendarEventStats = async (data) => {
  try {
    let teamOnePlayersStats,
      teamTwoPlayersStats,
      selectedTeam,
      confirmedSession;
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    const eventData = await EventModel.findOne({
      _id: getScheduleData.eventid,
    })
      .lean()
      .select(["teamFoulsReset"]);

    if (!data.teamOneId || !data.teamTwoId) {
      data.teamOneId = getScheduleData.teams[0].teamid;
      data.teamTwoId = getScheduleData.teams[1].teamid;
    }

    //filter with only player stats
    let playerStatsFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      teamId: mongoose.Types.ObjectId(data.teamOneId),
    };

    //type stats
    if (data.type == "stats" && !isValidObjectId(data.sessionId)) {
      //selected team id may be allLeagues  & schdule event
      if (data.selectedTeamIds.length > 0) {
        selectedTeam = data.selectedTeamIds[0];
        confirmedSession = await getConfirmedSession(
          data.calendarEventId,
          selectedTeam
        );
      }

      if (confirmedSession.length > 0) {
        playerStatsFilter.userStatEntrySession = confirmedSession;
      } else {
        // if not selected set default stat
        let getDefault = await StatSessionModule.findOne({
          isDefault: true,
          calendarEventId: data.calendarEventId,
        })
          .lean()
          .select(["_id"]);
        playerStatsFilter.userStatEntrySession = getDefault
          ? [getDefault._id]
          : [];
      }
    }
    //type box scores
    else {
      let getUserIteration = await getSessionIterationId(data);
      playerStatsFilter.userStatEntrySession = [
        mongoose.Types.ObjectId(getUserIteration?._id),
      ];
    }
    if (data.quarter) {
      playerStatsFilter.quarter = data.quarter;
    }

    //calculate box score for selected team
    teamOnePlayersStats = await getGameBoxScorePoints(playerStatsFilter);
    playerStatsFilter.teamId = mongoose.Types.ObjectId(data.teamTwoId);

    teamTwoPlayersStats = await getGameBoxScorePoints(playerStatsFilter);

    //calucalte fouls
    data.teamId = data.teamOneId;
    let teamOneFouls = await calculateFoulsByQuarter(data);
    data.teamId = data.teamTwoId;
    let teamTwoFouls = await calculateFoulsByQuarter(data);

    //get box score keys
    const headingBoxScoreKeys = await getHeadingBoxLabels();
    let result = {
      teamOneFouls: teamOneFouls,
      teamTwoFouls: teamTwoFouls,
      teamOnePlayersStats: teamOnePlayersStats,
      teamTwoPlayersStats: teamTwoPlayersStats,
      headingBoxLabels: headingBoxScoreKeys,
      quarter: data.quarter,
      teamFoulsReset: eventData.teamFoulsReset ? eventData.teamFoulsReset : "",
      type: data.type || "",
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game players stats fetched successfully.",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//new and optimize one  // updated
const getGameBoxScorePoints = async (statsFilter) => {
  try {
    const statGroupIds = await StatGroupModel.find({ uniqueKey: "fouls" });
    const groupIds = statGroupIds.map((groupId) => groupId._id);
    let pipeline = [
      {
        $match: {
          _id: statsFilter.calendarEventId,
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          $expr: {
            $cond: {
              if: { $ne: [statsFilter.teamId, null] },
              then: { $eq: ["$teams.teamid", statsFilter.teamId] },
              else: true,
            },
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teams.teamid",
          foreignField: "teamId",
          as: "profileData",
          pipeline: [
            {
              $match: {
                $and: [
                  {
                    role: {
                      $in: ["player", "guestPlayer"],
                    },
                  },
                  {
                    status: {
                      $in: ["Accepted", "Pending"],
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                isValidEvent: {
                  $cond: {
                    if: {
                      $eq: ["$role", "guestPlayer"],
                    },
                    then: {
                      $eq: ["$calendarEventId", statsFilter.calendarEventId],
                    },
                    else: true,
                  },
                },
                demoStats: {
                  $cond: {
                    if: {
                      $and: [
                        {
                          $eq: ["$role", "guestPlayer"],
                        },

                        { $eq: [statsFilter.isDemoStats, true] },
                      ],
                    },
                    then: {
                      $in: ["$createdBy", statsFilter.recordedById],
                    },
                    else: true,
                  },
                },
              },
            },
            {
              $match: {
                isValidEvent: true,
                demoStats: true,
              },
            },
            {
              $project: {
                isValidEvent: 0,
                demoStats: 0,
              },
            },
            {
              $project: {
                ...makeSimpleProject([
                  "name",
                  "jersey",
                  "profileId",
                  "isDeleted",
                ]),
              },
            },
            ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
              "profileId",
              "userData"
            ),
          ],
        },
      },
      {
        $unwind: {
          path: "$profileData",
        },
      },
      ...makeLookupUnwindSportData(),
      {
        $lookup: {
          from: "stats",
          let: {
            calendarEventId: "$_id",
            playerId: "$profileData._id",
            teamId: "$teams.teamid",
          },
          pipeline: createLookupPipeline(true, false, statsFilter),
          as: "playerStats",
        },
      },
      {
        $match: {
          $or: [
            { "profileData.isDeleted": false },
            {
              $and: [
                { "profileData.isDeleted": true },
                { playerStats: { $not: { $size: 0 } } },
              ],
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$playerStats",
          preserveNullAndEmptyArrays: true,
        },
      },
      generateAddFieldsStageForStatTypes("playerStats"),
      {
        $addFields: {
          name: {
            $ifNull: ["$profileData.userData.firstName", "$profileData.name"],
          },
          jersey: {
            $ifNull: ["$profileData.jersey", ""],
          },
        },
      },
      ...LookupTeamsAsTeamDataStage(),
      {
        $group: {
          _id: "$profileData._id",
          statTypeIds: {
            $push: "$playerStats.statTypeId",
          },
          playerStats: {
            $push: "$playerStats",
          },
          teamId: {
            $first: "$teams.teamid",
          },
          calendarEventId: {
            $first: "$_id",
          },
          eventRegisterName: {
            $first: "$teamData.eventRegisterName",
          },
          ...makeGroupFirst(["teamData", "jersey", "name", "sportData"]),
          ...makeGroupSum([
            "points",
            "fg",
            "ft",
            "rbnd",
            "missFg",
            "missFt",
            "fouls",
          ]),
        },
      },
      ...makeLookupAndFilterStatTypeStage("playerStats"),
      {
        $project: {
          _id: 0,
          playerId: { $ifNull: ["$_id", "$teamData._id"] },
          name: { $ifNull: ["$name", "$teamData.name"] },
          statsArray: StatTypesForBoxScores,
          eventRegisterName: {
            $ifNull: ["$eventRegisterName", ""],
          },
          ...makeSimpleProject([
            "jersey",
            "teamId",
            "calendarEventId",
            "playerStats",
            "statTypes",
          ]),
        },
      },
      {
        $project: {
          ...makeSimpleProject([
            "playerId",
            "teamId",
            "calendarEventId",
            "name",
            "jersey",
            "eventRegisterName",
          ]),
          stats: {
            $concatArrays: ["$statTypes", "$statsArray", "$playerStats"],
          },
        },
      },
      AddFieldsToSkipFouls(groupIds),
      {
        $unionWith: {
          coll: "schedulegames",
          pipeline: [
            {
              $match: {
                _id: statsFilter.calendarEventId,
              },
            },
            {
              $unwind: {
                path: "$teams",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $match: {
                $expr: {
                  $cond: {
                    if: { $ne: [statsFilter.teamId, null] },
                    then: { $eq: ["$teams.teamid", statsFilter.teamId] },
                    else: true,
                  },
                },
              },
            },
            ...makeLookupUnwindSportData(),
            {
              $lookup: {
                from: "stats",
                let: {
                  calendarEventId: "$_id",
                  teamId: "$teams.teamid",
                },
                pipeline: createLookupPipeline(false, true, statsFilter),
                as: "stats",
              },
            },
            {
              $unwind: {
                path: "$stats",
                preserveNullAndEmptyArrays: true,
              },
            },
            generateAddFieldsStageForStatTypes("stats"),
            ...LookupTeamsAsTeamDataStage(),
            {
              $group: {
                _id: "$teams.teamid",
                statTypeIds: {
                  $push: "$stats.statTypeId",
                },
                stats: {
                  $push: "$stats",
                },
                name: {
                  $first: "$teamData.name",
                },
                teamId: {
                  $first: "$teams.teamid",
                },
                calendarEventId: {
                  $first: "$_id",
                },
                eventRegisterName: {
                  $first: "$teamData.eventRegisterName",
                },
                ...makeGroupFirst(["jersey", "eventid", "sportData"]),
                ...makeGroupSum([
                  "points",
                  "fg",
                  "ft",
                  "rbnd",
                  "missFg",
                  "missFt",
                  "fouls",
                ]),
              },
            },
            ...makeLookupAndFilterStatTypeStage("stats"),
            {
              $project: {
                ...makeSimpleProject([
                  "teamId",
                  "name",
                  "calendarEventId",
                  "stats",
                  "statTypes",
                  "eventRegisterName",
                ]),
                _id: 0,
                statsArray: StatTypesForBoxScores,
              },
            },
            {
              $project: {
                ...makeSimpleProject([
                  "playerId",
                  "teamId",
                  "calendarEventId",
                  "name",
                  "eventRegisterName",
                ]),
                stats: {
                  $concatArrays: ["$statTypes", "$statsArray", "$stats"],
                },
              },
            },
            AddFieldsToSkipFouls(groupIds),
          ],
        },
      },
    ];
    if (statsFilter.type === "gameDetails") {
      pipeline.push({ $limit: 1 });
    }
    const getPlayerStats = await ScheduleGamesModel.aggregate(pipeline);
    return getPlayerStats;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//get heading box dynamic labels
const getHeadingBoxLabels = async () => {
  try {
    const headingBoxLabels = await StatTypeModel.aggregate([
      ...makeLookupUnwind("statgroups", "groupId", "_id", "groupData", {
        preserveNullAndEmptyArrays: true,
      }),

      {
        $group: {
          _id: {
            groupId: "$groupId",
            groupName: "$groupData.name",
            groupKey: "$groupData.uniqueKey",
            groupAbb: "$groupData.abbreviation",
          },
          stats: {
            $push: {
              name: "$name",
              statAbb: "$statAbbreviation",
              value: "$value",
              statKey: "$uniqueKey",
              orderNo: "$orderNo",
            },
          },
        },
      },
      {
        $match: {
          $or: [
            {
              "_id.groupKey": "points",
            },
            {
              "_id.groupKey": "fouls",
            },
            {
              "_id.groupKey": "advanced",
            },
            {
              "_id.groupKey": "other",
            },
          ],
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id.groupName",
          key: "$_id.groupKey",
          fullName: "$_id.groupName",
          shortName: "$_id.groupAbb",
          values: {
            $map: {
              input: "$stats",
              as: "value",
              in: {
                name: "$$value.name",
                key: "$$value.statKey",
                fullName: "$$value.name",
                shortName: "$$value.statAbb",
                value: "$$value.value",
                orderNo: "$$value.orderNo",
              },
            },
          },
        },
      },
    ]);

    let othersSection = [];
    let advanceSection = [];
    let remainingAttributes = [];
    let pointSection = [];

    for (let i = 0; i < headingBoxLabels.length; i++) {
      const currentLabel = headingBoxLabels[i].key.toLowerCase();

      if (currentLabel === "other") {
        othersSection = headingBoxLabels[i].values.map((value) => ({
          name: value.shortName,
          key: value.key,
          fullName: value.fullName,
          shortName: value.shortName,
          orderNo: value.orderNo,
        }));
        othersSection.push(
          {
            name: "Player",
            key: "name",
            shortName: "Player",
            fullName: "Player",
            orderNo: 0,
          },
          {
            name: "FG",
            key: "fg",
            shortName: "FG",
            fullName: "Field Goals",
            orderNo: 2,
          },
          {
            name: "FT",
            key: "ft",
            shortName: "FT",
            fullName: "Free Throw",
            orderNo: 4,
          },
          {
            name: "Reb",
            key: "rbnd",
            shortName: "REB",
            fullName: "All Rebounds",
            orderNo: 6,
          }
        );
      } else if (currentLabel === "advanced") {
        headingBoxLabels[i].values.forEach((gamevalue) => {
          gamevalue.color =
            gamevalue.value === "positive" ? "#2ECC71" : "#E3584A";
          delete gamevalue.value;
        });
        advanceSection.push(headingBoxLabels[i]);
      } else if (currentLabel === "fouls") {
        delete headingBoxLabels[i].values;
        headingBoxLabels[i].orderNo = 12;
        remainingAttributes.push(headingBoxLabels[i]);
      } else if (currentLabel === "points") {
        pointSection = headingBoxLabels[i].values
          .filter(
            (value) => value.key === "thirdPoints" && value.value === "positive"
          )
          .map((value) => ({
            name: value.shortName,
            key: value.key,
            fullName: value.fullName,
            shortName: value.shortName,
            orderNo: value.orderNo,
          }));
        delete headingBoxLabels[i].values;
        headingBoxLabels[i].name = headingBoxLabels[i].shortName;
        headingBoxLabels[i].orderNo = 1;
        remainingAttributes.push(headingBoxLabels[i]);
      } else {
        delete headingBoxLabels[i].values;
        remainingAttributes.push(headingBoxLabels[i]);
      }
    }

    let headingBoxScoreKeys = [
      ...othersSection,
      ...remainingAttributes,
      ...pointSection,
      ...advanceSection,
    ];

    return headingBoxScoreKeys;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Box score for particular user
const getBoxScorePointsByUser = async (statsFilter) => {
  try {
    const statGroupIds = await StatGroupModel.aggregate([
      {
        $match: {
          $or: [
            {
              uniqueKey: "points",
            },
            {
              uniqueKey: "fouls",
            },
            {
              uniqueKey: "other",
            },
            {
              uniqueKey: "advanced",
            },
          ],
        },
      },
      {
        $project: {
          _id: 1,
        },
      },
    ]);
    const groupIds = statGroupIds.map((groupId) => groupId._id);
    const boxScoreStatsByUser = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(statsFilter.calendarEventId),
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teams.teamid",
          foreignField: "teamId",
          as: "playerData",
          pipeline: [
            {
              $match: {
                $and: [
                  {
                    role: {
                      $in: ["player", "guestPlayer"],
                    },
                  },
                  {
                    isDeleted: false,
                  },
                  {
                    status: {
                      $in: ["Accepted", "Pending"],
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                isValidEvent: {
                  $cond: {
                    if: { $eq: ["$role", "guestPlayer"] },
                    then: {
                      $eq: ["$calendarEventId", statsFilter.calendarEventId],
                    },
                    else: true,
                  },
                },
              },
            },
            {
              $match: {
                isValidEvent: true,
              },
            },
            {
              $project: {
                isValidEvent: 0,
              },
            },
            {
              $project: {
                ...makeSimpleProject(["name", "jersey", "profileId", "teamId"]),
              },
            },
            ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
              "profileId",
              "userData"
            ),
          ],
        },
      },
      {
        $unwind: {
          path: "$playerData",
        },
      },
      {
        $addFields: {
          sportUniqueKey: "basketBall",
        },
      },
      makeLookup("sports", "sportUniqueKey", "uniqueKey", "sportData", {
        pipeline: [
          {
            $project: {
              _id: 1,
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$sportData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            calendarEventId: "$_id",
            playerId: "$playerData._id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $eq: ["$playerId", "$$playerId"],
                    },
                    // {
                    //   $in: ["$recordedById", statsFilter.recordedById],
                    // },
                  ],
                },
              },
            },
          ],
          as: "statOutput",
        },
      },
      {
        $unwind: {
          path: "$statOutput",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          $or: [
            {
              $and: [
                {
                  statOutput: {
                    $exists: true,
                  },
                },
                {
                  "statOutput.isOnlyTeamStat": false,
                  "statOutput.userStatEntrySession":
                    statsFilter.userStatEntrySession,
                },
              ],
            },
            {
              $and: [
                {
                  statOutput: {
                    $exists: false,
                  },
                },
                {
                  $expr: {
                    $eq: ["$teams.teamid", "$playerData.teamId"],
                  },
                },
              ],
            },
          ],
        },
      },
      ...makeLookupUnwind(
        "stattypes",
        "statOutput.statTypeId",
        "_id",
        "statTypeResult",
        { preserveNullAndEmptyArrays: true }
      ),
      {
        $lookup: {
          from: "stattypes",
          localField: "sportData._id",
          foreignField: "sportId",
          as: "statTypeData",
        },
      },
      {
        $lookup: {
          from: "statgroups",
          let: {
            groupId: "$statTypeResult.groupId",
          },
          as: "groupData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$_id", "$$groupId"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                uniqueKey: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$groupData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          points: {
            $cond: {
              if: {
                $and: [
                  {
                    $eq: ["$groupData.uniqueKey", "points"],
                  },
                  {
                    $eq: ["$statTypeResult.value", "positive"],
                  },
                ],
              },
              then: {
                $ifNull: ["$statTypeResult.pointValue", 0],
              },
              else: 0,
            },
          },
          ft: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statTypeResult.uniqueKey", "onePoints"],
                },
                1,
                0,
              ],
            },
          },
          fg: {
            $sum: {
              $cond: [
                {
                  $or: [
                    {
                      $eq: ["$statTypeResult.uniqueKey", "twoPoints"],
                    },
                    {
                      $eq: ["$statTypeResult.uniqueKey", "thirdPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          rbnd: {
            $sum: {
              $cond: [
                {
                  $or: [
                    {
                      $eq: ["$statTypeResult.uniqueKey", "defReb"],
                    },
                    {
                      $eq: ["$statTypeResult.uniqueKey", "offReb"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          fouls: {
            $sum: {
              $cond: [
                {
                  $eq: ["$groupData.uniqueKey", "fouls"],
                },
                1,
                0,
              ],
            },
          },
          missFg: {
            $sum: {
              $cond: [
                {
                  $or: [
                    {
                      $eq: ["$statTypeResult.uniqueKey", "misstwoPoints"],
                    },
                    {
                      $eq: ["$statTypeResult.uniqueKey", "missThirdPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          missFt: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statTypeResult.uniqueKey", "missonePoints"],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $addFields: {
          name: {
            $ifNull: ["$playerData.userData.firstName", "$playerData.name"],
          },
          jersey: {
            $ifNull: ["$playerData.jersey", ""],
          },
        },
      },
      {
        $group: {
          _id: {
            playerId: "$playerData._id",
            statAbb: "$statTypeResult._id",
          },
          statTypes: {
            $first: "$statTypeData",
          },
          teamId: {
            $first: "$teams.teamid",
          },
          playerName: {
            $first: "$name",
          },
          counts: {
            $sum: 1,
          },
          statAbb: {
            $first: "$statTypeResult.uniqueKey",
          },
          points: {
            $sum: "$points",
          },
          fg: {
            $sum: "$fg",
          },
          ft: {
            $sum: "$ft",
          },
          rbnd: {
            $sum: "$rbnd",
          },
          fouls: {
            $sum: "$fouls",
          },
          missFt: {
            $sum: "$missFt",
          },
          missFg: {
            $sum: "$missFg",
          },
          jersey: {
            $first: "$jersey",
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          statTypes: {
            $first: "$statTypes",
          },
          teamId: {
            $first: "$teamId",
          },
          playerName: {
            $first: "$playerName",
          },
          counts: {
            $push: {
              k: "$statAbb",
              v: "$counts",
            },
          },
          statAbb: {
            $first: "$statAbb",
          },
          points: {
            $sum: "$points",
          },
          jersey: {
            $first: "$jersey",
          },
          fg: {
            $sum: "$fg",
          },
          ft: {
            $sum: "$ft",
          },
          rbnd: {
            $sum: "$rbnd",
          },
          fouls: {
            $sum: "$fouls",
          },
          missFt: {
            $sum: "$missFt",
          },
          missFg: {
            $sum: "$missFg",
          },
        },
      },
      {
        $addFields: {
          counts: {
            $cond: {
              if: {
                $ne: ["$statAbb", null],
              },
              then: "$counts",
              else: [],
            },
          },
        },
      },
      {
        $addFields: {
          counts: {
            $arrayToObject: "$counts",
          },
        },
      },
      {
        $addFields: {
          statTypes: {
            $filter: {
              input: "$statTypes",
              as: "attribute",
              cond: {
                $in: ["$$attribute.groupId", groupIds],
              },
            },
          },
        },
      },
      {
        $addFields: {
          statTypes: "$statTypes.uniqueKey",
        },
      },
      {
        $addFields: {
          statTypes: {
            $map: {
              input: "$statTypes",
              as: "pair",
              in: {
                k: "$$pair",
                v: 0,
              },
            },
          },
        },
      },
      {
        $addFields: {
          statTypes: {
            $arrayToObject: "$statTypes",
          },
        },
      },
      {
        $group: {
          _id: "$_id.playerId",
          teamId: {
            $first: "$teamId",
          },
          playerName: {
            $first: "$playerName",
          },
          statTypes: {
            $mergeObjects: "$statTypes",
          },
          counts: {
            $mergeObjects: "$counts",
          },
          points: {
            $sum: "$points",
          },
          jersey: {
            $first: "$jersey",
          },
          fg: {
            $sum: "$fg",
          },
          ft: {
            $sum: "$ft",
          },
          rbnd: {
            $sum: "$rbnd",
          },
          fouls: {
            $sum: "$fouls",
          },
          missFt: {
            $sum: "$missFt",
          },
          missFg: {
            $sum: "$missFg",
          },
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                playerId: "$_id",
                teamId: "$teamId",
                name: "$playerName",
                points: "$points",
                jersey: "$jersey",
                fg: "$fg",
                ft: "$ft",
                rbnd: "$rbnd",
                fouls: "$fouls",
                missFt: "$missFt",
                missFg: "$missFg",
              },
              "$statTypes",
              "$counts",
            ],
          },
        },
      },
      {
        $unionWith: {
          coll: "schedulegames",
          pipeline: [
            {
              $match: {
                _id: statsFilter.calendarEventId,
              },
            },
            {
              $unwind: {
                path: "$teams",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                sportUniqueKey: "basketBall",
              },
            },
            makeLookup("sports", "sportUniqueKey", "uniqueKey", "sportData", {
              pipeline: [
                {
                  $project: {
                    _id: 1,
                  },
                },
              ],
            }),
            {
              $unwind: {
                path: "$sportData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "stats",
                let: {
                  calendarEventId: "$_id",
                  teamId: "$teams.teamid",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$calendarEventId", "$$calendarEventId"],
                          },
                          {
                            $eq: ["$isOnlyTeamStat", true],
                          },
                          {
                            $eq: ["$teamId", "$$teamId"],
                          },
                          // {
                          //   $in: ["$recordedById", statsFilter.recordedById],
                          // },
                        ],
                      },
                    },
                  },
                ],
                as: "statOutput",
              },
            },
            {
              $unwind: {
                path: "$statOutput",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $match: {
                $or: [
                  {
                    $and: [
                      {
                        statOutput: {
                          $exists: true,
                        },
                      },
                      {
                        "statOutput.isOnlyTeamStat": true,
                        "statOutput.userStatEntrySession":
                          statsFilter.userStatEntrySession,
                      },
                    ],
                  },
                  {
                    $and: [
                      {
                        statOutput: {
                          $exists: false,
                        },
                      },
                      {
                        $expr: {
                          $eq: ["$teams.teamid", "$teams.teamid"],
                        },
                      },
                    ],
                  },
                ],
              },
            },
            ...makeLookupUnwind(
              "stattypes",
              "statOutput.statTypeId",
              "_id",
              "statTypeResult",
              { preserveNullAndEmptyArrays: true }
            ),
            {
              $lookup: {
                from: "stattypes",
                localField: "sportData._id",
                foreignField: "sportId",
                as: "statTypeData",
              },
            },
            {
              $lookup: {
                from: "statgroups",
                let: {
                  groupId: "$statTypeResult.groupId",
                },
                as: "groupData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$_id", "$$groupId"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      uniqueKey: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$groupData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                points: {
                  $cond: {
                    if: {
                      $and: [
                        {
                          $eq: ["$groupData.uniqueKey", "points"],
                        },
                        {
                          $eq: ["$statTypeResult.value", "positive"],
                        },
                      ],
                    },
                    then: {
                      $ifNull: ["$statTypeResult.pointValue", 0],
                    },
                    else: 0,
                  },
                },
                ft: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$statTypeResult.uniqueKey", "onePoints"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                fg: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          {
                            $eq: ["$statTypeResult.uniqueKey", "twoPoints"],
                          },
                          {
                            $eq: ["$statTypeResult.uniqueKey", "thirdPoints"],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                rbnd: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          {
                            $eq: ["$statTypeResult.uniqueKey", "defReb"],
                          },
                          {
                            $eq: ["$statTypeResult.uniqueKey", "offReb"],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                fouls: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$groupData.uniqueKey", "fouls"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                missFg: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          {
                            $eq: ["$statTypeResult.uniqueKey", "misstwoPoints"],
                          },
                          {
                            $eq: [
                              "$statTypeResult.uniqueKey",
                              "missThirdPoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                missFt: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$statTypeResult.uniqueKey", "missonePoints"],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
            {
              $group: {
                _id: {
                  statTypeId: "$statTypeResult._id",
                  teamId: "$teams.teamid",
                },
                statTypes: {
                  $first: "$statTypeData",
                },
                teamId: {
                  $first: "$teams.teamid",
                },
                counts: {
                  $sum: 1,
                },
                statAbb: {
                  $first: "$statTypeResult.uniqueKey",
                },
                points: {
                  $sum: "$points",
                },
                fg: {
                  $sum: "$fg",
                },
                ft: {
                  $sum: "$ft",
                },
                rbnd: {
                  $sum: "$rbnd",
                },
                fouls: {
                  $sum: "$fouls",
                },
                missFt: {
                  $sum: "$missFt",
                },
                missFg: {
                  $sum: "$missFg",
                },
              },
            },
            {
              $group: {
                _id: "$_id",
                statTypes: {
                  $first: "$statTypes",
                },
                teamId: {
                  $first: "$teamId",
                },
                counts: {
                  $push: {
                    k: "$statAbb",
                    v: "$counts",
                  },
                },
                statAbb: {
                  $first: "$statAbb",
                },
                points: {
                  $sum: "$points",
                },
                fg: {
                  $sum: "$fg",
                },
                ft: {
                  $sum: "$ft",
                },
                rbnd: {
                  $sum: "$rbnd",
                },
                fouls: {
                  $sum: "$fouls",
                },
                missFt: {
                  $sum: "$missFt",
                },
                missFg: {
                  $sum: "$missFg",
                },
              },
            },
            {
              $addFields: {
                counts: {
                  $cond: {
                    if: {
                      $ne: ["$statAbb", null],
                    },
                    then: "$counts",
                    else: [],
                  },
                },
              },
            },
            {
              $addFields: {
                counts: {
                  $arrayToObject: "$counts",
                },
              },
            },
            {
              $addFields: {
                statTypes: {
                  $filter: {
                    input: "$statTypes",
                    as: "attribute",
                    cond: {
                      $in: ["$$attribute.groupId", groupIds],
                    },
                  },
                },
              },
            },
            {
              $addFields: {
                statTypes: "$statTypes.uniqueKey",
              },
            },
            {
              $addFields: {
                statTypes: {
                  $map: {
                    input: "$statTypes",
                    as: "pair",
                    in: {
                      k: "$$pair",
                      v: 0,
                    },
                  },
                },
              },
            },
            {
              $addFields: {
                statTypes: {
                  $arrayToObject: "$statTypes",
                },
              },
            },
            {
              $group: {
                _id: "$teamId",
                teamId: {
                  $first: "$teamId",
                },
                statTypes: {
                  $mergeObjects: "$statTypes",
                },
                counts: {
                  $mergeObjects: "$counts",
                },
                points: {
                  $sum: "$points",
                },
                fg: {
                  $sum: "$fg",
                },
                ft: {
                  $sum: "$ft",
                },
                rbnd: {
                  $sum: "$rbnd",
                },
                fouls: {
                  $sum: "$fouls",
                },
                missFt: {
                  $sum: "$missFt",
                },
                missFg: {
                  $sum: "$missFg",
                },
              },
            },
            ...makeLookupUnwind("teams", "teamId", "_id", "teamsData", {
              preserveNullAndEmptyArrays: true,
            }),
            {
              $addFields: {
                name: "$teamsData.name",
              },
            },
            {
              $replaceRoot: {
                newRoot: {
                  $mergeObjects: [
                    {
                      teamId: "$teamId",
                      points: "$points",
                      name: "$name",
                      fg: "$fg",
                      ft: "$ft",
                      rbnd: "$rbnd",
                      fouls: "$fouls",
                      missFt: "$missFt",
                      missFg: "$missFg",
                    },
                    "$statTypes",
                    "$counts",
                  ],
                },
              },
            },
          ],
        },
      },
    ]);
    return boxScoreStatsByUser;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Player substitute
const playerSubstitute = async (data) => {
  try {
    let getSubOutSummary,
      getSubInSummary,
      result = {};

    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game not found",
      };
    }
    // Time calculate for summary
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();
    let sessionId = await getSessionIterationId(data);
    data.userStatEntrySession = sessionId?._id;
    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;

    //substitute out
    if (data.oldPlayerData) {
      data.oldPlayerId = data.oldPlayerData.oldPlayerId || [];
      data._id = data.oldPlayerData._id;
    }
    if (data.oldPlayerId && data.oldPlayerId.length > 0) {
      let oldPlayerIds = [];
      data.oldPlayerId.map((oldPlayerId) => {
        oldPlayerIds.push(mongoose.Types.ObjectId(oldPlayerId._id));
      });
      await StatSessionModule.updateMany(
        {
          _id: sessionId._id,
          "selectedPlayerIds.teamId": data.teamId,
        },
        {
          $pull: {
            "selectedPlayerIds.$.players": {
              $in: oldPlayerIds,
            },
          },
        }
      );
      if (data.statsId) {
        //get summary and set createdAt
        let timeObj = await getAboveBelowStatDate(data);
        data.createdAt = timeObj.date;
      }
      data.statTypeId = data.subOutStatTypeId;
      data.secondaryPlayerIds = oldPlayerIds;
      let saveData = await StatsModule.create(data);
      data._id = saveData._id;
      data.secondaryPlayerIds = data.oldPlayerId;
      getSubOutSummary = await getSingleGameSummary(data);
      result.getSubOutSummary = getSubOutSummary;
    }

    //substitute in
    if (data.newPlayerData) {
      data.newPlayerId = data.newPlayerData.newPlayerId || [];
      data._id = data.newPlayerData._id;
    }
    if (data.newPlayerId && data.newPlayerId.length > 0) {
      let newPlayerIds = [];
      data.newPlayerId.map((newPlayerId) => {
        newPlayerIds.push(mongoose.Types.ObjectId(newPlayerId._id));
      });
      await StatSessionModule.updateMany(
        {
          _id: sessionId._id,
          "selectedPlayerIds.teamId": data.teamId,
        },
        {
          $addToSet: {
            "selectedPlayerIds.$.players": newPlayerIds,
          },
        }
      );
      if (data.statsId) {
        //get summary and set createdAt
        let timeObj = await getAboveBelowStatDate(data);
        data.createdAt = timeObj.date;
      }
      data.statTypeId = data.subInStatTypeId;
      data.secondaryPlayerIds = newPlayerIds;

      // Neha requested this be be reverted for Release 1.12

      // New Code
      // delete data._id; commented to return same _id, which is generated from FE.

      // Original Code
      // delete data._id;

      let saveData = await StatsModule.create(data);
      data._id = saveData._id;
      data.secondaryPlayerIds = data.newPlayerId;
      getSubInSummary = await getSingleGameSummary(data);
      result.getSubInSummary = getSubInSummary;
    }
    return result;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update quarters New
const updateEventQuarter = async (data) => {
  try {
    let quarterSummary;
    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    ).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game not found",
      };
    }

    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();
    let sessionId = await getSessionIterationId(data);

    await StatSessionModule.updateOne(
      {
        _id: sessionId._id,
      },
      {
        $set: {
          "gameRulesSnapShot.periods.selectedQuarter": data.quarter,
        },
      }
    );
    data.eventId = getScheduleData.eventid;
    data.divisionId = getScheduleData.divisionid;
    data.statTypeId = data.quarterStatTypeId;
    data.userStatEntrySession = sessionId._id;

    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;

    quarterSummary = await getSingleGameSummary(data);
    data._id = quarterSummary.data[0]._id;
    data.createdAt = data.createdAt || new Date();
    await StatsModule.create(data);
    return quarterSummary;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get event timeouts only new
const getEventTimeouts = async (data) => {
  try {
    let eventTimeouts = [],
      timeouts = [];
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["eventid", "teams"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    let getGameRules = await EventModel.findOne({
      _id: getScheduleData.eventid,
    })
      .lean()
      .select([
        "fullTimeoutsPer",
        "thirtySecTimeoutsPer",
        "fullTimeoutsPerSpecific",
        "thirtySecTimeoutsPerSpecific",
        "periods",
        "timeoutsPerSpecific",
      ]);

    eventTimeouts = [
      {
        name: "Full",
        key: "full",
        value: getGameRules.fullTimeoutsPerSpecific,
      },
      {
        name: "30s",
        key: "thirtySecond",
        value: getGameRules.thirtySecTimeoutsPerSpecific,
      },
    ];

    if (getGameRules.periods == "4 Quarter") timeouts = TIMEOUT_EVENT_QUARTERS;
    else if (getGameRules.periods == "1 Period")
      timeouts = TIMEOUT_EVENT_QUARTERS_ONE_PERIOD;
    else {
      timeouts = TIMEOUT_EVENT_QUARTERS_TWO_HALF;
    }

    let getGameTimeoutData = await await getSessionIterationId(data);
    if (!getGameTimeoutData.gameRulesSnapShot.timeouts.gameTimeouts.length) {
      let timeoutObj = [
        {
          teamId: getScheduleData.teams[0].teamid,
          timeoutsDetails: timeouts,
        },
        {
          teamId: getScheduleData.teams[1].teamid,
          timeoutsDetails: timeouts,
        },
      ];
      await StatSessionModule.updateOne(
        {
          _id: mongoose.Types.ObjectId(data.sessionId),
        },
        {
          $set: {
            "gameRulesSnapShot.timeouts.gameTimeouts": timeoutObj,
          },
        }
      );
      getGameTimeoutData = await StatSessionModule.findOne({
        _id: getGameTimeoutData._id,
      })
        .lean()
        .select([
          "gameRulesSnapShot",
          "statSessionType",
          "userSessionIteration",
        ]);
    }
    getGameTimeoutData.full = getGameRules.fullTimeoutsPerSpecific;
    getGameTimeoutData.thirtySecond = getGameRules.thirtySecTimeoutsPerSpecific;
    getGameTimeoutData.fullOverTime = getGameRules.fullTimeoutsPer;
    getGameTimeoutData.thirtySecondOverTime = getGameRules.thirtySecTimeoutsPer;
    let result = {
      eventTimeouts: eventTimeouts,
      gameTimeouts: getGameTimeoutData,
      // selectedQuarter: "", neeed to confirm
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game timeouts fetched successfully",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update game timeouts
const updateEventTimeouts = async (data) => {
  try {
    let updateData = {},
      quarterSummary = {},
      timeoutSummary,
      overTimeSummary;
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();
    let sessionData = await getSessionIterationId(data);

    const getScheduleData = await ScheduleGamesModel.findById(
      data.calendarEventId
    )
      .lean()
      .select(["eventid", "divisionid", "liveStreamStartDate"]);

    const getGameSession = await StatSessionModule.findOne({
      _id: sessionData?._id,
    })
      .lean()
      .select(["gameRulesSnapShot"]);
    if (!getGameSession) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    if (data.fullStatTypeId) {
      updateData[
        "gameRulesSnapShot.timeouts.gameTimeouts.$[timeout].timeoutsDetails.$[detail].full"
      ] = 1;
    } else {
      updateData[
        "gameRulesSnapShot.timeouts.gameTimeouts.$[timeout].timeoutsDetails.$[detail].thirtySecond"
      ] = 1;
    }
    await StatSessionModule.updateOne(
      {
        _id: sessionData._id,
        "gameRulesSnapShot.timeouts.gameTimeouts": {
          $elemMatch: {
            teamId: mongoose.Types.ObjectId(data.teamId),
            "timeoutsDetails.quarter": data.quarter,
          },
        },
      },
      {
        $inc: { ...updateData },
      },
      {
        arrayFilters: [
          { "timeout.teamId": mongoose.Types.ObjectId(data.teamId) },
          { "detail.quarter": data.quarter },
        ],
      }
    );
    //find selected quarter if different then create game summary for quarterUpdate
    let isQuarterChanges = false;

    if (
      getGameSession.gameRulesSnapShot.periods.selectedQuarter != data.quarter
    ) {
      //Handled one edge case when last quarter selected new entry create for overtime
      if (data.addOverTime) {
        isQuarterChanges = true;
        overTimeSummary = await addOverTime(data);
      } else {
        isQuarterChanges = true;
        quarterSummary = await updateEventQuarter(data);
      }
    }
    if (data.fullStatTypeId) {
      data.type = "full";
      data.statTypeId = data.fullStatTypeId;
    } else {
      data.type = "thirtySecond";
      data.statTypeId = data.thirtySecondStatTypeId;
    }
    data.eventId = getScheduleData.eventid;
    data.divisionId = getScheduleData.divisionid;
    data.userStatEntrySession = sessionData._id;

    let liveStreamStartDate = getScheduleData.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;

    // Neha requested this be be reverted for Release 1.12

    // New Code
    // if (data._id) delete data._id; commented to return same id, which is generated from FE

    // Original Code
    // if (data._id) delete data._id;

    timeoutSummary = await getSingleGameSummary(data);
    data._id = timeoutSummary.data[0]._id;

    if (!isQuarterChanges) {
      await StatsModule.create(data);
    }
    let result = {
      timeoutSummary: timeoutSummary,
      quarterSummary: quarterSummary,
      overTimeSummary: overTimeSummary,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game timeouts updated successfully",
      result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// New Add over time
const addOverTime = async (data) => {
  try {
    let nameValue,
      overTimekey,
      periodObj = {};

    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["eventid", "teams", "divisionid", "liveStreamStartDate"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    let sessionId = await getSessionIterationId(data);

    if (data.addOverTime) {
      nameValue = "OT" + (data.countQuarter + 1);
      overTimekey = "ot" + (data.countQuarter + 1);
      periodObj = {
        name: nameValue,
        key: overTimekey,
      };
      await getEventTimeouts(data);

      await StatSessionModule.updateOne(
        {
          _id: sessionId._id,
        },
        {
          $set: {
            "gameRulesSnapShot.periods.selectedQuarter": data.quarter,
            "gameRulesSnapShot.periods.countQuarter": data.countQuarter + 1,
          },
          $addToSet: { "gameRulesSnapShot.periods.quarters": periodObj },
        }
      );
      await StatSessionModule.updateOne(
        {
          _id: sessionId._id,
        },
        {
          $push: {
            "gameRulesSnapShot.timeouts.gameTimeouts.$[].timeoutsDetails": {
              $each: [
                {
                  quarter: overTimekey,
                  full: 0,
                  thirtySecond: 0,
                },
              ],
            },
          },
        },
        { multi: true }
      );
    } else {
      await StatSessionModule.updateOne(
        {
          _id: sessionId._id,
        },
        {
          $set: {
            "gameRulesSnapShot.periods.selectedQuarter": data.quarter,
          },
        }
      );
    }
    data.eventId = getScheduleData.eventid;
    data.divisionId = getScheduleData.divisionid;
    data.statTypeId = data.quarterStatTypeId;
    data.userStatEntrySession = sessionId._id;
    data.gameSeconds = data.gameSeconds ? data.gameSeconds : new Date();

    let liveStreamStartDate = getScheduleData?.liveStreamStartDate;
    let recordingData = await calculateRecordingSeconds(
      liveStreamStartDate,
      data
    );
    data.recordingSeconds = recordingData;

    const checkQuarterPlayLog = await StatsModule.findOne({
      calendarEventId: data.calendarEventId,
      recordedById: data.recordedById,
      statTypeId: data.statTypeId,
      userStatEntrySession: data.userStatEntrySession,
      quarter: data.quarter,
    }).lean();
    //quarter stat created
    if (!checkQuarterPlayLog) {
      await StatsModule.create(data);
      let quarterSummary = await getSingleGameSummary(data);
      return quarterSummary;
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Add new player for updated arch
const addNewPlayer = async (data) => {
  try {
    const existingPlayerIds = (
      await TeamRoleModel.find({
        _id: { $in: data.players.map((player) => player._id) },
      })
    ).map((player) => String(player._id));

    const filteredPlayers = data.players.filter((player) => {
      if (!player._id) {
        return true;
      }
      return !existingPlayerIds.includes(String(player._id));
    });

    const temporaryPlayers = filteredPlayers.map((player) => ({
      calendarEventId: data.calendarEventId,
      teamId: data.teamId,
      name: player.name,
      jersey: player.jersey,
      role: roles.guestPlayer,
      createdBy: data.recordedById,
      _id: player._id || new mongoose.Types.ObjectId(),
    }));
    const createdTemporaryPlayers = await TeamRoleModel.create(
      temporaryPlayers
    );

    const event = await ScheduleGamesModel.findById(data.calendarEventId)
      .lean()
      .select({ eventid: 1, _id: 0 });

    const guestPlayers = createdTemporaryPlayers.map((player) => ({
      eventId: event.eventid,
      guestPlayerId: player._id,
    }));

    // Save guest players
    await GuestPlayerModel.create(guestPlayers);
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update jersey number
const updateJerseyNumber = async (data) => {
  try {
    await TeamRoleModel.updateOne(
      {
        _id: mongoose.Types.ObjectId(data.playerId),
      },
      {
        $set: { jersey: data.jersey },
      }
    );
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Jersey number updated",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get stats details
const getStatsDetails = async (data) => {
  try {
    let isGameTie = false,
      teamScores,
      allSessionContributores = [];
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    if (!getScheduleData.teamsDetails || !getScheduleData.teamsDetails.length) {
      let teamsDetails = [
        { teamId: new Object(getScheduleData.teams[0].teamid) },
        { teamId: new Object(getScheduleData.teams[1].teamid) },
      ];
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
        },
        {
          $set: { teamsDetails },
        }
      );
    }
    isGameTie = getScheduleData.isGameTie;
    teamScores = await getTeamFinalScores(data);
    let sessionData = await getSessionData(data);
    let getScheduleDetails = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(data.calendarEventId),
        },
      },
      {
        $unwind: {
          path: "$teamsDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...getProfileDetailsLookup("teamsDetails.coachId"),
      ...getProfileDetailsLookup("teamsDetails.postCoachId"),
      ...getTeamRoleLookup(
        "teamsDetails.offensive",
        "permanentOffensive",
        "temporaryOffensive"
      ),
      ...getTeamRoleLookup(
        "teamsDetails.defensive",
        "permanentDefensive",
        "temporaryDefensive"
      ),
      {
        $addFields: {
          "teamsDetails.offensive": {
            $ifNull: ["$permanentOffensive", "$temporaryOffensive"],
          },
          "teamsDetails.defensive": {
            $ifNull: ["$permanentDefensive", "$temporaryDefensive"],
          },
        },
      },
      {
        $project: {
          teamsDetails: 1,
        },
      },
      {
        $group: {
          _id: "$_id",
          teamsDetails: {
            $push: "$teamsDetails",
          },
          teams: {
            $push: "$teams",
          },
        },
      },
    ]);
    //all session contributores
    allSessionContributores = await StatSessionContributorModel.aggregate([
      {
        $match: {
          calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
        "recordedById",
        "profileData",
        true
      ),
      {
        $project: {
          _id: "$profileData._id",
          status: "$status",
          firstName: "$profileData.firstName",
          lastName: "$profileData.lastName",
          profileImage: "$profileData.profileImage",
          sessionId: "$statSessionId",
          statCategoryId: "$statCategoryId",
          categorysize: {
            $size: "$statCategoryId",
          },
        },
      },
      {
        $lookup: {
          from: "statcategories",
          let: {
            statCategory: "$statCategoryId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $in: ["$_id", "$$statCategory"],
                },
              },
            },
            {
              $project: {
                uniqueKey: 1,
              },
            },
          ],
          as: "categoryData",
        },
      },
      {
        $addFields: {
          statCategory: {
            $cond: {
              if: {
                $eq: ["$categorysize", 2],
              },
              then: "allStat",
              else: {
                $arrayElemAt: ["$categoryData.uniqueKey", 0],
              },
            },
          },
        },
      },
      {
        $project: {
          categoryData: 0,
          categorysize: 0,
          statCategoryId: 0,
        },
      },
      makeLookup("statsessions", "sessionId", "_id", "sessionData", {
        pipeline: [
          {
            $project: {
              statSessionType: 1,
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$sessionData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          "sessionData.statSessionType": "live",
        },
      },
      {
        $project: {
          sessionData: 0,
        },
      },
    ]);
    if (
      !getScheduleData.isCoachUpdatedScore &&
      !getScheduleData.isAutoStatTimerStarted
    ) {
      // updating the timer
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
        },
        {
          $set: {
            isAutoStatTimerStarted: true,
          },
        }
      );
      startTimer(
        {
          calendarEventId: data.calendarEventId,
          time: 5, //Send Time in Minutes 0.5
          timerId: data.calendarEventId,
        },
        autoConfirmedSession,
        data
      );
    }

    const defaultSessionId = await StatSessionModule.findOne({
      calendarEventId: data.calendarEventId,
      isDefault: true,
    })
      .lean()
      .select(["_id"]);

    let result = {
      teamScoresData: teamScores[0],
      defaultSessionId: defaultSessionId?._id,
      statsTrackingData: getScheduleDetails[0].teamsDetails,
      isGameCompleted: getScheduleData.isGameCompleted || false,
      isGameTie: isGameTie,
      isHomeExhibition: getScheduleData.isHomeExhibition || false,
      isAwayExhibition: getScheduleData.isAwayExhibition || false,
      isMobileCoachUpdatedScore: getScheduleData.isMobileCoachUpdatedScore,
      allSessionContributores: allSessionContributores,
      calendarEventId: data.calendarEventId,
    };
    if (data.statSessionType === "recorded") {
      result.sessionId = sessionData?._id;
    }
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game event details fetched successfully",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//auto confirmed functionality Updated
async function autoConfirmedSession(data) {
  try {
    const io = data.io;

    const getSessions = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      status: "closed",
    })
      .lean()
      .select(["recordedById", "teamId", "statSessionType"]);

    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "isGameCompleted"]);

    const teamOne = getScheduleData.teams[0].teamid;
    const teamTwo = getScheduleData.teams[1].teamid;

    let teamIds = [teamOne, teamTwo];
    if (getSessions.length > 0) {
      if (getSessions.length == 1) {
        await StatSessionModule.updateOne(
          {
            _id: getSessions[0]._id,
          },
          {
            $addToSet: {
              statConfirmedTeamId: { $each: teamIds },
            },
          }
        );
        data.sessionId = getSessions[0]._id;
        await createAndUpdateSelectedScores(
          data,
          teamOne,
          "autoConfirmedSession-teamOne-getSessions.length == 1"
        );
        await createAndUpdateSelectedScores(
          data,
          teamTwo,
          "autoConfirmedSession-teamTwo-getSessions.length == 1"
        );
      } else {
        const teamOneSessions = getTeamSession(getSessions, teamOne);
        const teamTwoSessions = getTeamSession(getSessions, teamTwo);

        await updateTeamSessions(teamOne, teamOneSessions, data, getSessions);
        await updateTeamSessions(teamTwo, teamTwoSessions, data, getSessions);
      }
      //when session updated emit to FE for updated
      io.to(data.calendarEventId).emit("newSessionUpdated", {
        result: {
          message: "New Session Updated",
        },
      });
    }

    // stop timer when game completed true
    if (getScheduleData.isGameCompleted) stopTimer(data.calendarEventId);
  } catch (error) {}
}

const getTeamSession = (sessions, teamId) => {
  return sessions
    .filter((session) => session.teamId.toString() === teamId.toString())
    .map((session) => mongoose.Types.ObjectId(session._id));
};

async function updateTeamSessions(teamId, teamSessions, data, getSessions) {
  let newUpdatedData = {};
  for (let session of getSessions) {
    if (
      session.teamId.toString() === teamId.toString() &&
      session.statSessionType === "recorded"
    )
      return;
  }
  const maxTeamSession = await getMaxStatsSessionId(
    data.calendarEventId,
    teamSessions
  );

  //team one  set to isOpp false for
  newUpdatedData["teamsDetails.$.isOpponentSelectedStat"] = false;

  await Promise.all([
    StatSessionModule.updateMany(
      { calendarEventId: data.calendarEventId },
      { $pull: { statConfirmedTeamId: teamId } }
    ),
    StatSessionModule.updateOne(
      { _id: maxTeamSession },
      { $addToSet: { statConfirmedTeamId: teamId } }
    ),
    ScheduleGamesModel.updateOne(
      { _id: data.calendarEventId, "teamsDetails.teamId": teamId },
      { $set: { "teamsDetails.$.isOpponentSelectedStat": false } }
    ),
  ]);

  //check opp team like team B
  data.currentUserteamId = teamId;
  let { opponentTeamId, isOpponentSelectedStat } = await getOpponentTeamId(
    data
  );
  //team Opp
  if (isOpponentSelectedStat) {
    await Promise.all([
      StatSessionModule.updateMany(
        { calendarEventId: data.calendarEventId },
        {
          $pull: {
            statConfirmedTeamId: mongoose.Types.ObjectId(opponentTeamId),
          },
        }
      ),
      StatSessionModule.updateOne(
        { _id: maxTeamSession },
        {
          $addToSet: {
            statConfirmedTeamId: mongoose.Types.ObjectId(opponentTeamId),
          },
        }
      ),
    ]);
    data.sessionId = maxTeamSession;
    await createAndUpdateSelectedScores(
      data,
      opponentTeamId,
      "autoConfirmedSession-opponentTeamId-checkRecordedSessionInTeamTwoExist.length == 0"
    );
  }
  // calculate scores
  data.sessionId = maxTeamSession;
  await createAndUpdateSelectedScores(
    data,
    teamId,
    "autoConfirmedSession-teamTwo-checkRecordedSessionInTeamTwoExist.length == 0"
  );
}

// calculate & update scores in calendar event history for selected stats
async function createAndUpdateSelectedScores(data, teamId, callFrom) {
  try {
    let teamsData = [];

    // need to get session id for old games
    const teamsScores = (await getTeamsScores(data))[0];
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams"]);
    const teamOne = getScheduleData.teams[0].teamid;
    const teamTwo = getScheduleData.teams[1].teamid;

    //check calendar event history for selected scores
    const checkStatScoreHistory = await CalendarEventHistoryModel.findOne({
      calendarEventId: data.calendarEventId,
      requestType: "statScores",
    }).lean();

    //create entry
    if (!checkStatScoreHistory) {
      //set teamScores data
      const [team1Index, team2Index] =
        teamsScores.teams[0]._id.toString() == teamOne.toString()
          ? [0, 1]
          : [1, 0];
      teamsData = [
        {
          teamId: teamOne,
          score: teamsScores.teams[team1Index].score,
          awayScore: teamsScores.teams[team2Index].score,
        },
        {
          teamId: teamTwo,
          score: teamsScores.teams[team2Index].score,
          awayScore: teamsScores.teams[team1Index].score,
        },
      ];

      let calendarEventHistory = new CalendarEventHistoryModel({
        calendarEventId: data.calendarEventId,
        requestType: "statScores",
        teamsScores: teamsData,
        recordedById: data.recordedById,
        date: new Date(),
      });

      data.createdFrom = "createAndUpdateSelectedScores";
      data.teamId = teamId;
      data.callFrom = callFrom;
      await calendarEventHistory.save(data);
    } else {
      const teamIndex = teamsScores.teams.findIndex(
        (team) => team._id.toString() == teamId.toString()
      );
      if (teamIndex === -1) throw new Error("Invalid Team Id");
      const otherTeamIndex = teamIndex === 0 ? 1 : 0;
      await CalendarEventHistoryModel.updateOne(
        {
          calendarEventId: data.calendarEventId,
          "teamsScores.teamId": { $in: [teamId] },
          requestType: "statScores",
        },
        {
          $set: {
            "teamsScores.$.score": teamsScores.teams[teamIndex].score,
            "teamsScores.$.awayScore": teamsScores.teams[otherTeamIndex].score,
          },
        }
      );
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
}
//auto confirmed functionality Updated
async function autoConfirmedVideo(data) {
  let teamOne,
    teamTwo,
    teamIds = [],
    updateData = {};
  let getScheduleData = await ScheduleGamesModel.findOne({
    _id: data.calendarEventId,
  })
    .lean()
    .select(["teams"]);

  teamOne = getScheduleData.teams[0].teamid;
  teamTwo = getScheduleData.teams[1].teamid;
  teamIds = [teamOne, teamTwo];

  let getAllVideos = await VideoModel.find({
    calendarEventId: data.calendarEventId,
    type: { $ne: "reel" },
  }).lean();

  if (getAllVideos.length == 1) {
    await VideoModel.updateOne(
      {
        _id: getAllVideos[0]._id,
      },
      {
        $addToSet: {
          teamIds: { $each: teamIds },
        },
      }
    );
    updateData["teamsDetails.$.videoUrl"] = getAllVideos[0].videoUrl;
    updateData["teamsDetails.$.videoUrlStatus"] = true;
    updateData["teamsDetails.$.isVideoConfirmed"] = true;
    await ScheduleGamesModel.updateOne(
      {
        _id: data.calendarEventId,
        "teamsDetails.teamId": { $in: [mongoose.Types.ObjectId(teamOne)] },
      },
      {
        $set: { ...updateData },
      }
    );
    await ScheduleGamesModel.updateOne(
      {
        _id: data.calendarEventId,
        "teamsDetails.teamId": { $in: [mongoose.Types.ObjectId(teamTwo)] },
      },
      {
        $set: { ...updateData },
      }
    );
  } else {
    await VideoModel.updateMany(
      {
        calendarEventId: data.calendarEventId,
      },
      {
        $pull: {
          teamIds: { $in: [mongoose.Types.ObjectId(data.teamId)] },
        },
      }
    );

    //confirmed video also
    await VideoModel.updateOne(
      {
        _id: data.videoId,
      },
      {
        $addToSet: {
          teamIds: mongoose.Types.ObjectId(data.teamId),
        },
      }
    );
    let videodata = await VideoModel.findOne({
      _id: data.videoId,
      type: { $ne: "reel" },
    }).lean();
    updateData["teamsDetails.$.videoUrl"] = videodata.videoUrl;
    updateData["teamsDetails.$.videoUrlStatus"] = true;
    updateData["teamsDetails.$.isVideoConfirmed"] = true;
    await ScheduleGamesModel.updateOne(
      {
        _id: data.calendarEventId,
        "teamsDetails.teamId": { $in: [mongoose.Types.ObjectId(data.teamId)] },
      },
      {
        $set: { ...updateData },
      }
    );
  }
}

// autoConfirmedVideo({
//   calendarEventId: "65af63791cd2012eaa9faf59",
//   teamId: "64c8a81afa6988db4365a7e4",
// });
// Update stats entrance New socket
const updateStatsEntrance = async (data) => {
  try {
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    data.statSessionType = "live";
    data.userSessionIteration = 1;
    let result = await createLiveSessionForEntrance(data);

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "User session created successfully.",
      data: result.data,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Update contributor status
const updateContributorStatus = async (data) => {
  try {
    await StatSessionContributorModel.updateOne(
      {
        statSessionId: data.room,
        recordedById: data.recordedById,
        status: { $eq: "paused" },
      },
      {
        $set: {
          status: "open",
        },
      }
    );
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Accept or declined stats request
const sendEntranceRequestToReceiver = async (data) => {
  try {
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    let getCategory = await StatCategoryModule.findById(data.statCategoryId)
      .lean()
      .select(["name"]);

    let getUser = await ProfileModel.findById(data.recordedById)
      .lean()
      .select(["firstName", "lastName"]);

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Stats invitation received successfully",
      data: {
        calendarEventId: data.calendarEventId,
        senderId: data.recordedById,
        senderName: getUser.firstName + " " + getUser.lastName,
        categoryName: getCategory.name,
        statCategoryId: data.statCategoryId,
      },
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//create contributor for prim/secondary
const createContributorForAcceptRequest = async (data) => {
  try {
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    if (data.type == "accepted") {
      //update all stat user category to prim/secondary
      await StatSessionContributorModel.findOneAndUpdate(
        {
          statSessionId: mongoose.Types.ObjectId(data.sessionId),
          recordedById: mongoose.Types.ObjectId(data.recordedById),
          status: "open",
        },
        {
          $pull: {
            statCategoryId: mongoose.Types.ObjectId(data.statCategoryId),
          },
        }
      );
      await StatSessionContributorModel.create({
        calendarEventId: data.calendarEventId,
        statSessionId: data.sessionId,
        recordedById: data.senderId,
        statCategoryId: [data.statCategoryId],
      });
    }

    let receiverResult = {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Stats invitation updated successfully",
      data: {
        type: data.type,
        calendarEventId: data.calendarEventId,
      },
    };
    return receiverResult;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Update stats screen fields
const updateGameDetails = async (data) => {
  try {
    const updateData = {};
    const keys = [
      "jerseyColor",
      "preGameNotes",
      "coachId",
      "postCoachId",
      "postGameNotes",
      "offensive",
      "defensive",
      "offensiveBonusPoints",
      "defensiveBonusPoints",
    ];

    // Iterate over the keys and construct the updateData object
    keys.forEach((key) => {
      if (data[key]) {
        updateData[`teamsDetails.$.${key}`] = data[key];
      }
    });
    // Perform the update operation
    await ScheduleGamesModel.updateOne(
      {
        _id: data.calendarEventId,
        "teamsDetails.teamId": { $in: [data.teamId] },
      },
      {
        $set: { ...updateData },
      }
    );
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

async function getTeamSessions(data, teamOne, teamTwo) {
  let isOpponentSelectedStat;
  let getScheduleData = await ScheduleGamesModel.findOne({
    _id: data.calendarEventId,
  })
    .lean()
    .select(["videoUrlStatus", "teams", "teamsDetails"]);
  if (getScheduleData.teamsDetails[0].teamId.toString() == teamOne.toString()) {
    isOpponentSelectedStat =
      getScheduleData.teamsDetails[0].isOpponentSelectedStat;
  } else {
    isOpponentSelectedStat =
      getScheduleData.teamsDetails[1].isOpponentSelectedStat;
  }

  const getAllMySessions = await StatSessionModule.find({
    calendarEventId: data.calendarEventId,
    teamId: teamOne,
  })
    .lean()
    .select(["_id"]);

  const myTeamSessions = getAllMySessions.map((session) =>
    mongoose.Types.ObjectId(session._id)
  );
  //get another confirmed session
  let teamTwoConfirmedSession = await StatSessionModule.findOne({
    calendarEventId: data.calendarEventId,
    statConfirmedTeamId: { $in: [mongoose.Types.ObjectId(teamTwo)] },
    status: "closed",
  })
    .lean()
    .select(["_id"]);

  if (teamTwoConfirmedSession) {
    teamTwoConfirmedSession = [
      mongoose.Types.ObjectId(teamTwoConfirmedSession._id),
    ];
  } else {
    teamTwoConfirmedSession = [];
  }
  let pipeline = [
    {
      $match: {
        calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
        userStatEntrySession: {
          $in: myTeamSessions,
        },
        statTypeId: {
          $ne: mongoose.Types.ObjectId("64d256931acffc156a8bf0d3"),
        }, //single entry for quarter show review stat entry
      },
    },
    {
      $group: {
        _id: {
          calendarEventId: "$calendarEventId",
          userStatEntrySession: "$userStatEntrySession",
        },
        statTypeId: {
          $push: "$statTypeId",
        },
        stats: {
          $push: "$$ROOT",
        },
        ...makeGroupFirst([
          "calendarEventId",
          "createdAt",
          "recordedById",
          "userStatEntrySession",
          "teamId",
          "eventId",
        ]),
      },
    },
    {
      $unwind: {
        path: "$statTypeId",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $sort: {
        createdAt: -1,
      },
    },
    makeLookup("stattypes", "statTypeId", "_id", "statTypeData", {
      pipeline: [
        {
          $project: {
            statCategory: 1,
            name: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$statTypeData",
        preserveNullAndEmptyArrays: true,
      },
    },
    ...makeLookupUnwind(
      "statcategories",
      "statTypeData.statCategory",
      "_id",
      "categoryData",
      { preserveNullAndEmptyArrays: true }
    ),
    {
      $set: {
        stats: {
          $sortArray: {
            input: "$stats",
            sortBy: { createdAt: 1 },
          },
        },
      },
    },
    {
      $project: {
        ...makeSimpleProject([
          "categoryData",
          "userStatEntrySession",
          "eventId",
          "teamId",
          "recordedById",
          "statTypeData",
          "secondName",
          "secondUserId",
        ]),
        _id: 0,
        firstGameSeconds: { $first: "$stats.gameSeconds" },
        lastGameSeconds: { $last: "$stats.gameSeconds" },
        calendarEventId: {
          $ifNull: ["$calendarEventId", ""],
        },
      },
    },
    {
      $addFields: {
        primaryStats: {
          $cond: {
            if: {
              $eq: ["$categoryData.uniqueKey", "primary"],
            },
            then: {
              $sum: 1,
            },
            else: 0,
          },
        },
        secondaryStats: {
          $cond: {
            if: {
              $or: [
                {
                  $eq: ["$categoryData.uniqueKey", "secondary"],
                },
                {
                  $eq: ["$categoryData.uniqueKey", "advance stats"],
                },
              ],
            },
            then: {
              $sum: 1,
            },
            else: 0,
          },
        },
      },
    },
    {
      $group: {
        _id: {
          userStatEntrySession: "$userStatEntrySession",
        },
        ...makeGroupFirst([
          "calendarEventId",
          "userStatEntrySession",
          "recordedById",
          "teamId",
          "eventId",
          "lastGameSeconds",
          "firstGameSeconds",
        ]),
        primaryStats: {
          $sum: "$primaryStats",
        },
        secondaryStats: {
          $sum: "$secondaryStats",
        },
      },
    },
    makeLookup(
      "statsessions",
      "userStatEntrySession",
      "_id",
      "statsessionData",
      {
        pipeline: [
          {
            $project: {
              ...makeSimpleProject([
                "statSessionType",
                "userSessionIteration",
                "status",
                "statConfirmedTeamId",
              ]),
            },
          },
        ],
      }
    ),
    {
      $unwind: {
        path: "$statsessionData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        currentDefault: {
          $cond: {
            if: {
              $and: [
                {
                  $in: [
                    mongoose.Types.ObjectId(teamOne),
                    "$statsessionData.statConfirmedTeamId",
                  ],
                },
                {
                  $eq: [isOpponentSelectedStat, false],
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
      $project: {
        ...makeSimpleProject([
          "currentDefault",
          "calendarEventId",
          "primaryStats",
          "recordedById",
          "secondaryStats",
          "teamId",
          "eventId",
          "lastGameSeconds",
          "firstGameSeconds",
        ]),
        _id: 0,
        sessionStatus: {
          $ifNull: ["$statsessionData.status", ""],
        },
        sessionId: "$userStatEntrySession",
        statSessionType: {
          $ifNull: ["$statsessionData.statSessionType", ""],
        },
        userSessionIteration: {
          $ifNull: ["$statsessionData.userSessionIteration", 0],
        },
      },
    },
    makeLookup(
      "statsessioncontributors",
      "sessionId",
      "statSessionId",
      "allSessionContributors",
      {
        pipeline: [
          //lookup profile
          ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
            "recordedById",
            "profileData",
            true
          ),
          {
            $sort: {
              createdAt: 1,
            },
          },
          //project contributor
          {
            $project: {
              contributorId: "$_id",
              _id: "$profileData._id",
              status: "$status",
              firstName: "$profileData.firstName",
              lastName: "$profileData.lastName",
              profileImage: "$profileData.profileImage",
              sessionId: "$statSessionId",
              statCategoryId: "$statCategoryId",
              categorysize: {
                $size: "$statCategoryId",
              },
            },
          },
          //get category name
          {
            $lookup: {
              from: "statcategories",
              let: {
                statCategory: "$statCategoryId",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $in: ["$_id", "$$statCategory"],
                    },
                  },
                },
                {
                  $project: {
                    uniqueKey: 1,
                  },
                },
              ],
              as: "categoryData",
            },
          },
          // category field added
          {
            $addFields: {
              statCategory: {
                $cond: {
                  if: {
                    $eq: ["$categorysize", 2],
                  },
                  then: "allStat",
                  else: {
                    $arrayElemAt: ["$categoryData.uniqueKey", 0],
                  },
                },
              },
            },
          },
          // removed extra fields
          {
            $project: {
              categoryData: 0,
              categorysize: 0,
              statCategoryId: 0,
            },
          },
        ],
      }
    ),
    {
      $lookup: {
        from: "profiles",
        let: {
          recordedByIdLocal: "$recordedById",
          sessionIdLocal: "$sessionId",
          sessionStatusLocal: "$sessionStatus",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$recordedByIdLocal"],
              },
            },
          },
          {
            $project: {
              contributorId: "$_id",
              _id: "$_id",
              firstName: "$firstName",
              lastName: "$lastName",
              profileImage: "$profileImage",
              sessionId: "$$sessionIdLocal",
              sessionStatus: "$$sessionStatusLocal",
              statCategoryId: "$statCategoryId",
            },
          },
        ],
        as: "profileData",
      },
    },
    {
      $addFields: {
        allSessionContributors: {
          $cond: {
            if: {
              $eq: [
                {
                  $size: "$allSessionContributors",
                },
                0,
              ],
            },
            then: "$profileData",
            else: "$allSessionContributors",
          },
        },
      },
    },
    {
      $addFields: {
        sessionOwner: {
          $arrayElemAt: ["$allSessionContributors", 0],
        },
      },
    },
    {
      $lookup: {
        from: "teams",
        let: { teamObj: "$teams", eventId: "$eventId" },
        localField: "teamId",
        foreignField: "_id",
        as: "teamData",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              ...projectTeamRegisteredName(),
              logo: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        ...makeSimpleProject([
          "statSessionType",
          "calendarEventId",
          "primaryStats",
          "secondaryStats",
          "currentDefault",
          "userSessionIteration",
          "sessionStatus",
          "sessionId",
          "lastGameSeconds",
          "firstGameSeconds",
        ]),
        allSessionContributors: {
          $map: {
            input: "$allSessionContributors",
            as: "contributor",
            in: {
              contributorId: {
                $ifNull: ["$$contributor.contributorId", "$teamData._id"],
              },
              firstName: {
                $ifNull: ["$$contributor.firstName", "$teamData.name"],
              },
              lastName: {
                $ifNull: ["$$contributor.lastName", ""],
              },
              profileImage: {
                $ifNull: ["$$contributor.profileImage", "$teamData.logo"],
              },
              sessionId: "$$contributor.sessionId",
              statCategory: "$$contributor.statCategory",
              status: "$$contributor.status",
              _id: "$$contributor._id",
            },
          },
        },
        isOppenentTeam: { $literal: false },
        sessionOwner: {
          _id: { $ifNull: ["$sessionOwner._id", "$teamData._id"] },
          firstName: { $ifNull: ["$sessionOwner.firstName", "$teamData.name"] },
          lastName: { $ifNull: ["$sessionOwner.lastName", ""] },
        },
      },
    },
    {
      $unionWith: {
        coll: "stats",
        pipeline: [
          {
            $match: {
              calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
              userStatEntrySession: { $in: teamTwoConfirmedSession },
              statTypeId: {
                $ne: mongoose.Types.ObjectId("64d256931acffc156a8bf0d3"),
              },
            },
          },
          {
            $group: {
              _id: {
                userStatEntrySession: "$userStatEntrySession",
              },
              ...makeGroupFirst([
                "calendarEventId",
                "createdAt",
                "userStatEntrySession",
                "eventId",
              ]),
              statTypeId: {
                $push: "$statTypeId",
              },
              stats: {
                $push: "$$ROOT",
              },
            },
          },
          {
            $unwind: {
              path: "$statTypeId",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $sort: {
              createdAt: -1,
            },
          },
          {
            $set: {
              stats: {
                $sortArray: {
                  input: "$stats",
                  sortBy: { createdAt: 1 },
                },
              },
            },
          },
          makeLookup("stattypes", "statTypeId", "_id", "statTypeData", {
            pipeline: [
              {
                $project: {
                  statCategory: 1,
                  name: 1,
                },
              },
            ],
          }),
          {
            $unwind: {
              path: "$statTypeData",
              preserveNullAndEmptyArrays: true,
            },
          },
          ...makeLookupUnwind(
            "statcategories",
            "statTypeData.statCategory",
            "_id",
            "categoryData",
            { preserveNullAndEmptyArrays: true }
          ),
          {
            $project: {
              ...makeSimpleProject([
                "_id",
                "eventId",
                "calendarEventId",
                "createdAt",
                "categoryData",
                "userStatEntrySession",
                "statTypeId",
              ]),
              firstGameSeconds: { $first: "$stats.gameSeconds" },
              lastGameSeconds: { $last: "$stats.gameSeconds" },
            },
          },
          {
            $addFields: {
              primaryStats: {
                $cond: {
                  if: {
                    $eq: ["$categoryData.uniqueKey", "primary"],
                  },
                  then: {
                    $sum: 1,
                  },
                  else: 0,
                },
              },
              secondaryStats: {
                $cond: {
                  if: {
                    $or: [
                      {
                        $eq: ["$categoryData.uniqueKey", "secondary"],
                      },
                      {
                        $eq: ["$categoryData.uniqueKey", "advance stats"],
                      },
                    ],
                  },
                  then: {
                    $sum: 1,
                  },
                  else: 0,
                },
              },
              teamId: mongoose.Types.ObjectId(teamTwo),
            },
          },
          {
            $group: {
              _id: {
                userStatEntrySession: "$userStatEntrySession",
              },
              ...makeGroupFirst([
                "eventId",
                "teamId",
                "calendarEventId",
                "userStatEntrySession",
                "lastGameSeconds",
                "firstGameSeconds",
              ]),
              primaryStats: {
                $sum: "$primaryStats",
              },
              secondaryStats: {
                $sum: "$secondaryStats",
              },
            },
          },
          makeLookup(
            "statsessions",
            "userStatEntrySession",
            "_id",
            "statsessionData",
            {
              pipeline: [
                {
                  $project: {
                    ...makeSimpleProject([
                      "statConfirmedTeamId",
                      "statSessionType",
                      "userSessionIteration",
                      "status",
                    ]),
                  },
                },
              ],
            }
          ),
          {
            $unwind: {
              path: "$statsessionData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $addFields: {
              currentDefault: {
                $cond: {
                  if: {
                    $eq: [isOpponentSelectedStat, true],
                  },
                  then: true,
                  else: false,
                },
              },
            },
          },
          {
            $project: {
              _id: 0,
              ...makeSimpleProject([
                "eventId",
                "secondaryStats",
                "primaryStats",
                "teamId",
                "calendarEventId",
                "currentDefault",
                "lastGameSeconds",
                "firstGameSeconds",
              ]),
              sessionStatus: {
                $ifNull: ["$statsessionData.status", ""],
              },
              sessionId: "$userStatEntrySession",
              statSessionType: {
                $ifNull: ["$statsessionData.statSessionType", ""],
              },
              userSessionIteration: {
                $ifNull: ["$statsessionData.userSessionIteration", 0],
              },
            },
          },
          makeLookup(
            "statsessioncontributors",
            "sessionId",
            "statSessionId",
            "allSessionContributors",
            {
              pipeline: [
                ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
                  "recordedById",
                  "profileData",
                  true
                ),
                {
                  $sort: {
                    createdAt: 1,
                  },
                },
                //project contributor
                {
                  $project: {
                    contributorId: "$_id",
                    _id: "$profileData._id",
                    status: "$status",
                    firstName: "$profileData.firstName",
                    lastName: "$profileData.lastName",
                    profileImage: "$profileData.profileImage",
                    sessionId: "$statSessionId",
                    statCategoryId: "$statCategoryId",
                    categorysize: {
                      $size: "$statCategoryId",
                    },
                  },
                },
                //get category name
                {
                  $lookup: {
                    from: "statcategories",
                    let: {
                      statCategory: "$statCategoryId",
                    },
                    pipeline: [
                      {
                        $match: {
                          $expr: {
                            $in: ["$_id", "$$statCategory"],
                          },
                        },
                      },
                      {
                        $project: {
                          uniqueKey: 1,
                        },
                      },
                    ],
                    as: "categoryData",
                  },
                },
                // category field added
                {
                  $addFields: {
                    statCategory: {
                      $cond: {
                        if: {
                          $eq: ["$categorysize", 2],
                        },
                        then: "allStat",
                        else: {
                          $arrayElemAt: ["$categoryData.uniqueKey", 0],
                        },
                      },
                    },
                  },
                },
                // removed extra fields
                {
                  $project: {
                    categoryData: 0,
                    categorysize: 0,
                    statCategoryId: 0,
                  },
                },
              ],
            }
          ),
          {
            $lookup: {
              from: "teams",
              let: { teamObj: "$teams", eventId: "$eventId" },
              localField: "teamId",
              foreignField: "_id",
              as: "teamData",
              pipeline: [
                ...teamRegisteredName(),
                {
                  $project: {
                    ...projectTeamRegisteredName(),
                    logo: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$teamData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $addFields: {
              sessionOwner: {
                $arrayElemAt: ["$allSessionContributors", 0],
              },
              isOppenentTeam: true,
            },
          },
          {
            $project: {
              ...makeSimpleProject([
                "isOppenentTeam",
                "teamData",
                "allSessionContributors",
                "statSessionType",
                "sessionId",
                "sessionStatus",
                "userSessionIteration",
                "currentDefault",
                "secondaryStats",
                "primaryStats",
                "calendarEventId",
                "lastGameSeconds",
                "firstGameSeconds",
              ]),
            },
          },
        ],
      },
    },
  ];
  return pipeline;
}

// get game stat users according to new arch
const getGameStatsUsers = async (data) => {
  try {
    let teamOne, teamTwo;
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["videoUrlStatus", "teams"]);

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    teamOne = getScheduleData.teams[0].teamid;
    teamTwo = getScheduleData.teams[1].teamid;

    let teamOnePipeline = await getTeamSessions(data, teamOne, teamTwo);
    let teamTwoPipeline = await getTeamSessions(data, teamTwo, teamOne);
    let getTeamOneSessions = await StatsModule.aggregate(teamOnePipeline);
    let getTeamTwoSessions = await StatsModule.aggregate(teamTwoPipeline);

    let teamOneResult = {
      getGameStatSessions: getTeamOneSessions,
      teamId: teamOne,
    };

    let teamTwoResult = {
      getGameStatSessions: getTeamTwoSessions,
      teamId: teamTwo,
    };
    let result = {
      getTeamOneStatSessions: teamOneResult,
      getTeamTwoStatSessions: teamTwoResult,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game stats users fetched successfully.",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Get recorded videos
const getRecordedVideos = async (data) => {
  try {
    let videoTotalCount = 0;
    let limit = data.limit ? parseInt(data.limit) : 100;
    let page = data.page ? parseInt(data.page) : 1;
    let skipData = limit * (page - 1);
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    const primaryVideo =
      getScheduleData.teamsDetails.find(
        (x) => x.teamId.toString() == data.teamId
      )?.videoUrl ?? getScheduleData.teamsDetails[0]?.videoUrl;
    //vidos list
    let getVideosList = await VideoModel.aggregate([
      {
        $facet: {
          statVideoUsers: [
            {
              $match: {
                calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
                type: { $ne: "reel" },
              },
            },
            {
              $addFields: {
                videoKey: {
                  $arrayElemAt: [{ $split: ["$videoUrl", "com/"] }, 1],
                },
              },
            },
            ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
              "recordedById",
              "userId",
              true
            ),
            {
              $lookup: {
                from: "statsessions",
                let: { videoId: "$_id" },
                as: "videoPauseData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$statSessionType", "recorded"],
                          },
                          {
                            $eq: [
                              "$recordedById",
                              mongoose.Types.ObjectId(data.recordedById),
                            ],
                          },
                          {
                            $eq: ["$status", "paused"],
                          },
                          {
                            $eq: ["$videoId", "$$videoId"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      ...makeSimpleProject([
                        "status",
                        "pauseDuration",
                        "_id",
                        "statSessionType",
                        "userSessionIteration",
                      ]),
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$videoPauseData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                currentDefault: {
                  $cond: {
                    if: {
                      $eq: [primaryVideo, "$videoUrl"],
                    },
                    then: true,
                    else: false,
                  },
                },
                status: {
                  $ifNull: ["$videoPauseData.status", ""],
                },
                pauseDuration: {
                  $ifNull: ["$videoPauseData.pauseDuration", ""],
                },
                sessionId: {
                  $ifNull: ["$videoPauseData._id", ""],
                },
                statSessionType: {
                  $ifNull: ["$videoPauseData.statSessionType", ""],
                },
                userSessionIteration: {
                  $ifNull: ["$videoPauseData.userSessionIteration", ""],
                },
              },
            },
            getCDNVideoUrl(),
            makeLookup("teams", "teamId", "_id", "teamData", {
              pipeline: [
                {
                  $project: {
                    ...makeSimpleProject(["name", "logo"]),
                  },
                },
              ],
            }),
            {
              $unwind: {
                path: "$teamData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                teamIds: 0,
                videoPauseData: 0,
              },
            },
            {
              $addFields: {
                isLive: {
                  $cond: {
                    if: {
                      $eq: ["$type", "live"],
                    },
                    then: true,
                    else: false,
                  },
                },
              },
            },
            {
              $sort: { currentDefault: -1, createdAt: -1 },
            },
            { $skip: skipData },
            { $limit: limit },
          ],
          totalCount: [
            {
              $match: {
                calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
              },
            },
            {
              $project: {
                _id: 1,
              },
            },
            { $count: "count" },
          ],
        },
      },
    ]);
    getVideosList = getVideosList[0];
    if (getVideosList.statVideoUsers.length > 0)
      videoTotalCount = getVideosList.totalCount[0].count;
    else videoTotalCount = 0;
    let result = {
      getVideosList: getVideosList.statVideoUsers,
      videoTotalCount: videoTotalCount,
      teamId: data.teamId,
    };
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game stats users fetched successfully.",
      data: result,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Upload Game Video Url Used in Game details page
const uploadVideoUrl = async (data) => {
  try {
    let fanPointAward,
      updateData = {};
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "teamsDetails", "videoUrlStatus"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    const existingVideo = data.videoId
      ? await VideoModel.findById(data.videoId).lean()
      : null;

    if (existingVideo?.liveStreamVideoId) {
      await updateMetaDataForHDVideo(existingVideo);
    }
    if (
      existingVideo?.calendarEventId &&
      existingVideo.calendarEventId.toString() !== data.calendarEventId
    ) {
      return {
        status: false,
        statusCode: 422,
        totalRecords: 0,
        statusMessage: "Video does not match game",
      };
    }

    if (!data.teamId) {
      data.teamId =
        existingVideo?.teamId ||
        (await addTeamidForUser(data.calendarEventId, data.recordedById));
    }

    //add video
    const saveVideoObj = removeUndefinedValues({
      calendarEventId: data.calendarEventId,
      videoUrl: data.videoUrl,
      recordedById: data.recordedById || existingVideo?.recordedById,
      status: "uploaded",
      type: data.type,
      thumbnailURL: data.thumbnailURL || existingVideo?.thumbnailURL,
      teamId: data.teamId || existingVideo?.teamId,
      videoMetadata: data.videoMetaData || existingVideo?.videoMetadata,
      deviceId: data.deviceId || existingVideo?.deviceId,
      videoLogs: data.videoLogs,
    });

    if (data.videoLength && data.videoResolution) {
      saveVideoObj.videoLength = data.videoLength;
      saveVideoObj.videoResolution = data.videoResolution;
    }
    updateData["teamsDetails.$.videoUrl"] = data.videoUrl;
    updateData["teamsDetails.$.videoUrlStatus"] = true;

    // new enhancement
    if (data.type === "reel") {
      if (!data.teamId) {
        throw new Error("Team Id is required for reel.");
      }

      let saveVideo = await VideoModel.create({
        ...saveVideoObj,
        teamIds: [data.teamId.toString()],
      });

      fanPointAward = await addAward({
        fanId: data.recordedById,
        activityName: FAN_POINT_ACTIVITES.TEAM_REEL_ADDITION,
        calendarEventId: data.calendarEventId,
      });

      return {
        status: true,
        statusCode: 200,
        totalRecords: 0,
        statusMessage: "Video url updated successfully.",
        data: saveVideo,
        fanPointAward: fanPointAward,
      };
    }

    //need confirmation
    // added guardcase to save only live and recorded in schedule games table
    if (data.type === "live") {
      saveVideoObj.isDefault = true;
      // if liveStreamVideoId
      if (data.liveStreamVideoId) {
        saveVideoObj.isLocalySaved = true;
        await VideoModel.updateOne(
          {
            _id: data.liveStreamVideoId,
          },
          {
            $set: {
              isDefault: false,
            },
          }
        );
      }
    }

    let finalVideo;
    if (existingVideo) {
      finalVideo = await VideoModel.findByIdAndUpdate(
        existingVideo._id,
        saveVideoObj,
        {
          new: true,
        }
      );
    } else {
      finalVideo = await VideoModel.create(saveVideoObj);
      data.videoId = finalVideo._id;
    }

    // adding fan points after database updated with duration
    if (!data.videoLengthInSeconds && data.videoId) {
      const gameLength = await VideoModel.findOne({ _id: data.videoId })
        .lean()
        .select("videoLength");
      data.videoLengthInSeconds = convertHMSToSeconds(gameLength?.videoLength);
    }
    if (
      ["live", "recorded"].includes(data.type) &&
      data.videoLengthInSeconds >= FAN_AWARD_MIN_VIDEO_LENGTH_SECONDS
    ) {
      fanPointAward = await addAward({
        fanId: data.recordedById,
        activityName:
          data.type === "recorded"
            ? FAN_POINT_ACTIVITES.GAME_RECORDING
            : FAN_POINT_ACTIVITES.LIVE_STREAM_BROADCASTING,
        calendarEventId: data.calendarEventId,
      });
    }

    await autoConfirmedVideo(data);
    // Don't send notification in case of livestream;
    if (data.type !== "live") {
      const teamIds = getScheduleData.teams.map(
        (team) => new mongoose.Types.ObjectId(team.teamid)
      );
      const allTeamMembers = await getTeamRolesToSendPN(
        {
          isDeleted: false,
          profileId: { $ne: new mongoose.Types.ObjectId(data.userId) },
          teamId: {
            $in: teamIds,
          },
        },
        {
          $filter: {
            input: "$notificationPreferences",
            as: "setting",
            cond: {
              $eq: ["$$setting.pnType", "video_upload"],
            },
          },
        }
      );

      // for Team Details
      const { teams } = await getTeamRegisteredNamesOfGame(
        data.calendarEventId
      );
      let notificationSendedTokens = [];
      for (let member of allTeamMembers) {
        if (
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length < 1) ||
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length > 0 &&
            member.preferenceSetting[0].isActive)
        ) {
          const homeTeam = teams.find(
            (x) => x._id.toString() == member.teamId.toString()
          );
          const awayTeam = teams.find(
            (x) => x._id.toString() !== member.teamId.toString()
          );
          FcmNotification(
            `New Game Film uploaded for ${notificationTeamName(
              homeTeam.appTeamName,
              homeTeam.eventTeamName
            )} vs ${notificationTeamName(
              awayTeam.appTeamName,
              awayTeam.eventTeamName
            )}! Check it out now.`,
            [member.fcmToken],
            {
              url: `allball://video_upload/${member.teamId.toString()}/${member.profileId.toString()}`,
              teamId: member.teamId.toString(),
              pnType: "video_upload",
              profileId: member.profileId.toString(),
              eventId: getScheduleData._id.toString(),
              eventType: "game",
            }
          );
          notificationSendedTokens.push(member.fcmToken);
        }
      }
    }

    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Video url updated successfully.",
      data: finalVideo,
      fanPointAward: fanPointAward,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const updateLiveStreamVideoMetaData = async (data) => {
  try {
    if (!data.videoId) {
      return {
        isUpdated: false,
        errorMessage:
          "Video Id is required for updating live stream meta data!",
      };
    }

    const updates = {};
    if (data.videoStartTime) {
      updates["videoMetadata.videoStartTime"] = new Date(data.videoStartTime);
    }
    if (data.videoStopTime) {
      updates["videoMetadata.videoStopTime"] = new Date(data.videoStopTime);
    }
    if (data.videoPauses && data.videoPauses.length) {
      updates["videoMetadata.videoPauses"] = data.videoPauses.map((pause) => ({
        pauseRealTime: new Date(pause.pauseRealTime),
        resumeRealTime: new Date(pause.resumeRealTime),
      }));
    }

    if (!Object.keys(updates).length) {
      return { isUpdated: false, errorMessage: "No updates provided" };
    }

    await VideoModel.updateOne(
      { _id: data.videoId },
      { $set: updates },
      { new: true }
    );

    return { isUpdated: true };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const updateVideoPauseTrack = async (data) => {
  try {
    let sessionData = await getSessionIterationId(data);
    await StatSessionModule.updateOne(
      {
        _id: sessionData._id,
      },
      {
        $set: {
          videoId: data.videoId,
          pauseDuration: data.pauseDuration,
          status: "paused",
        },
      }
    );
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Get max live stats userId
const getMaxStatsSessionId = async (calendarEventId, sessions) => {
  try {
    const getMaxSession = await StatsModule.aggregate([
      {
        $match: {
          calendarEventId: mongoose.Types.ObjectId(calendarEventId),
          userStatEntrySession: { $in: sessions },
        },
      },
      {
        $group: {
          _id: "$userStatEntrySession",
          totalStats: { $sum: 1 }, // Count documents per session
          sessionId: { $first: "$userStatEntrySession" },
        },
      },
      {
        $sort: { totalStats: -1 },
      },
      {
        $limit: 1,
      },
    ]);

    if (getMaxSession.length === 0) {
      const defaultSession = await StatSessionModule.findOne({
        calendarEventId,
        isDefault: true,
      })
        .lean()
        .select(["_id"]);
      return defaultSession ? defaultSession._id : null;
    }

    return getMaxSession[0].sessionId;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const submitGameStats = async (data) => {
  try {
    if (data.userId) {
      //Added as this function used on 2 places, and on bulk offline API recordedById not override with userId as it is in submitGameStats socket.
      data.recordedById = data.userId;
    }
    let newUpdatedData = {};
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "teamsDetails"]);

    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    await StatSessionContributorModel.updateOne(
      {
        statSessionId: data.sessionId,
        recordedById: data.recordedById,
        status: { $ne: "closed" },
      },
      {
        $set: {
          status: data.status,
        },
      }
    );
    // Need as in live to check auto confirmed closed status directly
    await updateMainSessionStatus(data);

    if (data.statSessionType === "live" && data.status === "closed") {
      const getCurrentContributor = await StatSessionContributorModel.findOne({
        statSessionId: data.sessionId,
        recordedById: data.recordedById,
      })
        .sort({ createdAt: -1 })
        .lean()
        .select(["statCategoryId"]);
      //if prim/secondary
      if (
        getCurrentContributor &&
        getCurrentContributor?.statCategoryId.length != 2
      ) {
        let categoryId = getCurrentContributor.statCategoryId[0];
        const getOtherContributor = await StatSessionContributorModel.findOne({
          statSessionId: data.sessionId,
          status: { $ne: "closed" },
          recordedById: { $ne: data.recordedById },
        }).lean();

        if (getOtherContributor && getOtherContributor?.status != "closed") {
          // update prim/secondary user to all stat user
          await StatSessionContributorModel.updateOne(
            {
              statSessionId: data.sessionId,
              recordedById: getOtherContributor?.recordedById,
              status: { $ne: "closed" },
            },
            {
              $addToSet: {
                statCategoryId: mongoose.Types.ObjectId(categoryId),
              },
            }
          );
        }
      }
    }

    // New requirement in recorded case latest is comfirmed
    if (data.statSessionType === "recorded" && data.status === "closed") {
      await StatSessionModule.updateMany(
        {
          calendarEventId: data.calendarEventId,
        },
        {
          $pull: { statConfirmedTeamId: mongoose.Types.ObjectId(data.teamId) },
        }
      );
      //team A update
      await StatSessionModule.updateOne(
        {
          _id: data.sessionId,
        },
        {
          $addToSet: {
            statConfirmedTeamId: mongoose.Types.ObjectId(data.teamId),
          },
        }
      );
      newUpdatedData["teamsDetails.$.isOpponentSelectedStat"] = false;
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
          "teamsDetails.teamId": { $in: [data.teamId] },
        },
        {
          $set: {
            ...newUpdatedData,
          },
        }
      );
      data.currentUserteamId = data.teamId;
      let { opponentTeamId, isOpponentSelectedStat } = await getOpponentTeamId(
        data
      );
      //team Opp
      if (isOpponentSelectedStat) {
        await StatSessionModule.updateMany(
          {
            calendarEventId: data.calendarEventId,
          },
          {
            $pull: {
              statConfirmedTeamId: mongoose.Types.ObjectId(opponentTeamId),
            },
          }
        );
        //team Opp update
        await StatSessionModule.updateOne(
          {
            _id: data.sessionId,
          },
          {
            $addToSet: {
              statConfirmedTeamId: mongoose.Types.ObjectId(opponentTeamId),
            },
          }
        );
        await createAndUpdateSelectedScores(
          data,
          opponentTeamId,
          "submitGameStats-opponentTeamId"
        );
      }
      await createAndUpdateSelectedScores(
        data,
        data.teamId,
        "submitGameStats-data.teamId"
      );
    }
    let getTeamSession = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      status: "closed",
      teamId: data.teamId,
    })
      .lean()
      .select(["recordedById"]);

    if (getTeamSession.length == 1) {
      await autoConfirmedSession(data);
    }
    await updateStatScores(data);
    await calculateTeamPointsForGames(data.calendarEventId);

    if (data.status === "closed") {
      //commented as per IOS request
      sendPNOnUpdateScore(data.userId, getScheduleData);
    }
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game status updated successfully.",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const getOpponentTeamId = async (data) => {
  try {
    let opponentTeamId, isOpponentSelectedStat;
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "isMobileCoachUpdatedScore", "teamsDetails"]);
    if (
      getScheduleData.teams[0].teamid.toString() ==
      data.currentUserteamId.toString()
    ) {
      opponentTeamId = getScheduleData.teams[1].teamid;
    } else {
      opponentTeamId = getScheduleData.teams[0].teamid;
    }
    //get the opp team isOppSelected param
    if (
      getScheduleData.teamsDetails[0].teamId.toString() ==
      opponentTeamId.toString()
    ) {
      isOpponentSelectedStat =
        getScheduleData.teamsDetails[0].isOpponentSelectedStat;
    } else {
      isOpponentSelectedStat =
        getScheduleData.teamsDetails[1].isOpponentSelectedStat;
    }

    let result = {
      opponentTeamId: opponentTeamId,
      isOpponentSelectedStat: isOpponentSelectedStat,
    };
    return result;
  } catch (err) {}
};

//Update stats by user id confirm stats
const confirmStats = async (data) => {
  try {
    let updateData = {},
      newUpdatedData = {};
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "isMobileCoachUpdatedScore", "teamsDetails"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }

    if (!data.currentUserteamId) {
      return {
        status: false,
        statusCode: 422,
        totalRecords: 0,
        statusMessage: "Current Team Id Not Found",
      };
    }
    // update the oppoenet param
    newUpdatedData["teamsDetails.$.isOpponentSelectedStat"] =
      data.isOpponentSelectedStat;
    await ScheduleGamesModel.updateOne(
      {
        _id: data.calendarEventId,
        "teamsDetails.teamId": { $in: [data.currentUserteamId] },
      },
      {
        $set: {
          ...newUpdatedData,
        },
      }
    );

    // get the oppo team id
    let { opponentTeamId, isOpponentSelectedStat } = await getOpponentTeamId(
      data
    );
    if (data.currentUserteamId)
      data.teamId = [mongoose.Types.ObjectId(data.currentUserteamId)];

    if (data.userStats.length > 0) {
      //unconfirmed stats with that teamId
      await StatSessionModule.updateMany(
        {
          calendarEventId: data.calendarEventId,
        },
        {
          $pull: { statConfirmedTeamId: { $in: data.teamId } },
        }
      );

      //update status confirmed true for summary & stats
      for (let i = 0; i < data.userStats.length; i++) {
        await StatSessionModule.updateMany(
          {
            _id: data.userStats[i].sessionId,
          },
          {
            $addToSet: {
              statConfirmedTeamId: Array.isArray(data.teamId)
                ? { $each: data.teamId }
                : data.teamId,
            },
          }
        );
        //unconfirmed opp team if opp team is true
        if (isOpponentSelectedStat) {
          await StatSessionModule.updateMany(
            {
              calendarEventId: data.calendarEventId,
            },
            {
              $pull: { statConfirmedTeamId: { $in: opponentTeamId } },
            }
          );

          await StatSessionModule.updateMany(
            {
              _id: data.userStats[i].sessionId,
            },
            {
              $addToSet: {
                statConfirmedTeamId: opponentTeamId,
              },
            }
          );
          data.sessionId = data.userStats[0].sessionId;
          await createAndUpdateSelectedScores(
            data,
            opponentTeamId,
            "confirmStats-opponentTeamId"
          );
        }
      }
      data.sessionId = data.userStats[0].sessionId;
      await createAndUpdateSelectedScores(
        data,
        data.currentUserteamId,
        "confirmStats-data.currentUserteamId"
      );
    }
    //update video stats to final game video
    if (data.videoUrlId) {
      const getVideoData = await VideoModel.findById(data.videoUrlId)
        .lean()
        .select(["videoUrl"]);
      //unconfirmed video video
      await VideoModel.updateMany(
        {
          calendarEventId: data.calendarEventId,
        },
        {
          $pull: {
            teamIds: { $in: data.teamId },
          },
        }
      );

      //confirmed video also
      await VideoModel.updateOne(
        {
          _id: data.videoUrlId,
        },
        {
          $addToSet: {
            teamIds: { $each: data.teamId },
          },
        }
      );
      updateData["teamsDetails.$.videoUrl"] = getVideoData.videoUrl;
      updateData["teamsDetails.$.videoUrlStatus"] = true;
      updateData["teamsDetails.$.isVideoConfirmed"] = true;
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
          "teamsDetails.teamId": { $in: [data.teamId] },
        },
        {
          $set: {
            ...updateData,
          },
        }
      );
    }

    await calculateTeamPointsForGames(data.calendarEventId);
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game stats confirmed successfully.",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Delete stats by user id New
const deleteStatsByUser = async (data) => {
  try {
    let updateData = {},
      teamOneSessions,
      teamTwoSessions;
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    })
      .lean()
      .select(["teams", "teamsDetails"]);
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    //  update calendar stat selected scores
    const getConfirmedSessionData = await StatSessionModule.findOne({
      _id: data.sessionId,
      statConfirmedTeamId: { $in: [mongoose.Types.ObjectId(data.teamId)] },
    }).lean();

    if (getConfirmedSessionData) {
      updateData["teamsScores.$.score"] = 0;
      updateData["teamsScores.$.awayScore"] = 0;
      await CalendarEventHistoryModel.updateOne(
        {
          calendarEventId: data.calendarEventId,
          requestType: "statScores",
          "teamsScores.teamId": {
            $in: [getConfirmedSessionData.statConfirmedTeamId[0]],
          },
        },
        {
          $set: { ...updateData },
        }
      );

      //if second team also confirmed set scores to zero
      if (getConfirmedSessionData.statConfirmedTeamId.length == 2) {
        await CalendarEventHistoryModel.updateOne(
          {
            calendarEventId: data.calendarEventId,
            requestType: "statScores",
            "teamsScores.teamId": {
              $in: [getConfirmedSessionData.statConfirmedTeamId[1]],
            },
          },
          {
            $set: { ...updateData },
          }
        );
      }
    }

    // delete session
    await StatSessionModule.deleteOne({
      _id: data.sessionId,
    });

    //delete player stats
    await StatsModule.deleteMany({
      calendarEventId: data.calendarEventId,
      userStatEntrySession: data.sessionId,
    });
    //delete contributor
    await StatSessionContributorModel.deleteMany({
      statSessionId: data.sessionId,
    });

    //Get Opp team
    data.currentUserteamId = data.teamId;
    let { opponentTeamId } = await getOpponentTeamId(data);

    const getTeamOneSessions = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      teamId: data.teamId,
      status: "closed",
    })
      .lean()
      .select(["_id"]);

    teamOneSessions = getTeamOneSessions.map((session) =>
      mongoose.Types.ObjectId(session._id)
    );

    const getTeamtwoSessions = await StatSessionModule.find({
      calendarEventId: data.calendarEventId,
      teamId: opponentTeamId,
      status: "closed",
    })
      .lean()
      .select(["_id"]);

    teamTwoSessions = getTeamtwoSessions.map((session) =>
      mongoose.Types.ObjectId(session._id)
    );

    if (teamOneSessions.length == 0) {
      let updatedData = {};
      updatedData["teamsDetails.$.isOpponentSelectedStat"] = false;
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
          "teamsDetails.teamId": { $in: [data.teamId] },
        },
        {
          $set: {
            ...updatedData,
          },
        }
      );
    }
    if (teamTwoSessions.length == 0) {
      let updatedData = {};
      updatedData["teamsDetails.$.isOpponentSelectedStat"] = false;
      await ScheduleGamesModel.updateOne(
        {
          _id: data.calendarEventId,
          "teamsDetails.teamId": { $in: [opponentTeamId] },
        },
        {
          $set: {
            ...updatedData,
          },
        }
      );
    }
    await autoConfirmedSession(data);
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game stats deleted successfully.",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//getAboveBelowDate
const getAboveBelowStatDate = async (data) => {
  try {
    let recordingSeconds, date, avgSec, avgMilliSec, gameSeconds, avgGameSec;
    //get summary and set createdAt
    const getCurrentStatEntry = await StatsModule.findById(data.statsId)
      .lean()
      .select([
        "createdAt",
        "calendarEventId",
        "recordingSeconds",
        "gameSeconds",
      ]);

    if (!getCurrentStatEntry) {
      return {
        status: false,
        statusCode: 404,
        totalRecords: 0,
        statusMessage: "Stat not found!",
      };
    }
    if (!data.addStatBelow) {
      const getBelowStatEntry = await StatsModule.findOne({
        calendarEventId: getCurrentStatEntry.calendarEventId,
        createdAt: { $gt: new Date(getCurrentStatEntry.createdAt) },
      })
        .lean()
        .sort({ createdAt: 1 })
        .select(["createdAt", "recordingSeconds", "gameSeconds"]);

      if (getBelowStatEntry) {
        date = new Date(getBelowStatEntry.createdAt);
        gameSeconds = new Date(getBelowStatEntry.gameSeconds);
        gameSeconds.setSeconds(
          (getBelowStatEntry.gameSeconds.getSeconds() +
            getCurrentStatEntry.gameSeconds.getSeconds()) /
            2 +
            1
        );
        gameSeconds.setMilliseconds(
          (getBelowStatEntry.gameSeconds.getMilliseconds() +
            getCurrentStatEntry.gameSeconds.getMilliseconds()) /
            2 +
            1
        );
        const currentMilliseconds = getCurrentStatEntry.createdAt.getTime();
        const belowMilliseconds = getBelowStatEntry.createdAt.getTime();

        const averageMilliseconds =
          (currentMilliseconds + belowMilliseconds) / 2;

        date = new Date(averageMilliseconds);
      } else {
        date = new Date(getCurrentStatEntry.createdAt);
        gameSeconds = new Date(getCurrentStatEntry.gameSeconds);
        date.setSeconds(date.getSeconds() + 1);
        date.setMilliseconds(date.getMilliseconds() + 10);
        gameSeconds.setSeconds(gameSeconds.getSeconds() + 1);
        gameSeconds.setMilliseconds(gameSeconds.getMilliseconds() + 10);
      }

      recordingSeconds = getBelowStatEntry
        ? Math.round(
            (getCurrentStatEntry.recordingSeconds +
              getBelowStatEntry?.recordingSeconds) /
              2
          )
        : getCurrentStatEntry.recordingSeconds + 1;
    } else {
      const getAboveStatEntry = await StatsModule.findOne({
        calendarEventId: getCurrentStatEntry.calendarEventId,
        createdAt: { $lt: getCurrentStatEntry.createdAt },
      })
        .lean()
        .sort({ createdAt: -1 })
        .select(["createdAt", "recordingSeconds", "gameSeconds"]);
      if (getAboveStatEntry) {
        date = new Date(getAboveStatEntry.createdAt);
        let aboveStatSeconds = getAboveStatEntry.createdAt.getSeconds();
        let currentStatSeconds = getCurrentStatEntry.createdAt.getSeconds();
        let aboveStatGameSeconds = getAboveStatEntry.gameSeconds.getTime();
        let currentStatGameSeconds = getCurrentStatEntry.gameSeconds.getTime();
        avgSec = (aboveStatSeconds + currentStatSeconds) / 2 + 1;
        avgGameSec = (aboveStatGameSeconds + currentStatGameSeconds) / 2;
        if (avgSec < aboveStatSeconds) {
          avgSec = aboveStatSeconds + 1;
        }
        if (avgGameSec < aboveStatGameSeconds) {
          avgGameSec = aboveStatGameSeconds + 1;
        }
        let aboveStatMilliSeconds =
          getAboveStatEntry.createdAt.getMilliseconds();
        let currentStatMilliSeconds =
          getCurrentStatEntry.createdAt.getMilliseconds();
        avgMilliSec = (aboveStatMilliSeconds + currentStatMilliSeconds) / 2 + 1;
        date.setSeconds(avgSec);
        date.setMilliseconds(avgMilliSec);
        gameSeconds = new Date(avgGameSec);
      } else {
        date = new Date(getCurrentStatEntry.createdAt);
        gameSeconds = new Date(getCurrentStatEntry.gameSeconds);
        date.setSeconds(date.getSeconds() - 1);
        date.setMilliseconds(date.getMilliseconds() - 1);
        gameSeconds.setSeconds(gameSeconds.getSeconds() - 1);
        gameSeconds.setMilliseconds(gameSeconds.getMilliseconds() - 1);
      }

      recordingSeconds = getAboveStatEntry
        ? Math.round(
            (getCurrentStatEntry.recordingSeconds +
              getAboveStatEntry.recordingSeconds) /
              2
          )
        : getCurrentStatEntry.recordingSeconds - 1;
    }
    return { recordingSeconds, date, gameSeconds };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Get scores history
const getGameScoresHistory = async (data) => {
  try {
    if (!data.calendarEventId) {
      return {
        status: false,
        statusCode: 422,
        totalRecords: 0,
        statusMessage: "Game Id  is required.",
      };
    }

    const getScoresHistory = await CalendarEventHistoryModel.aggregate([
      {
        $match: {
          calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
          requestType: { $ne: "statScores" },
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      ...getProfileDetailsLookupAndUnwindOnDiffLocalField(
        "recordedById",
        "userData",
        true
      ),
      makeLookup("organizations", "organizationId", "_id", "orgData", {
        pipeline: [
          {
            $project: {
              ...makeSimpleProject(["nameOfOrganization", "organizationLogo"]),
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$orgData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          ...makeSimpleProject(["role", "date", "teamsScores"]),
          logo: {
            $ifNull: ["$orgData.organizationLogo", "$userData.profileImage"],
          },
          name: {
            $ifNull: ["$orgData.nameOfOrganization", "$userData.firstName"],
          },
        },
      },
    ]);
    if (!getScoresHistory.length) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "No records found",
      };
    }
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Calendar history fetch successfully.",
      getScoresHistory,
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// create scores history
const createScoresHistory = async (data) => {
  try {
    let teamRole;
    //https://app.asana.com/0/1206377368966012/1206377582236612
    if (data.isEventAdminForMobile && data.isEventAdminForMobile == true) {
      teamRole = "League Admin";
    } else {
      const getGame = await ScheduleGamesModel.findById(
        data.calendarEventId
      ).lean();
      const teamsArray = getGame.teams
        .map((item) => item.teamid)
        .filter(Boolean);
      const getTeamRole = await TeamRoleModel.find({
        teamId: { $in: teamsArray },
        profileId: data.recordedById,
        isDeleted: false,
        role: { $in: EVENT_DELETE_PERMISSION_ROLES },
        status: "Accepted",
      })
        .sort("role")
        .lean()
        .select(["role"]);
      //Not sure whether these would happen still adding default programManager role for entry
      teamRole = getTeamRole.length ? getTeamRole[0]?.role : "programManager";
    }

    const saveCalendarHistory = {
      calendarEventId: data.calendarEventId,
      recordedById: data.recordedById,
      role: teamRole,
      teamsScores: data.teamsScores,
      date: new Date(),
    };
    if (data.organizationId)
      saveCalendarHistory.organizationId = data.organizationId;

    await CalendarEventHistoryModel.create(saveCalendarHistory);
    await calculateTeamPointsForGames(data.calendarEventId);
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Delete all game data by game id used in demo stats
const deleteAllDataByGameId = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    await StatsModule.deleteMany({
      calendarEventId: data.calendarEventId,
      recordedById: data.recordedById,
    });

    let sessionId = await StatSessionModule.findOne({
      calendarEventId: data.calendarEventId,
      recordedById: data.recordedById,
    })
      .lean()
      .select(["_id"]);

    await StatSessionModule.deleteMany({
      calendarEventId: data.calendarEventId,
      recordedById: data.recordedById,
    });

    await StatSessionContributorModel.deleteMany({
      statSessionId: sessionId?._id,
    });

    await TeamRoleModel.deleteMany({
      calendarEventId: data.calendarEventId,
      teamId: { $in: data.teams },
      createdBy: data.recordedById,
    });

    await VideoModel.deleteMany({
      calendarEventId: data.calendarEventId,
    });

    await ScheduleGamesModel.updateMany(
      {
        _id: data.calendarEventId,
        "teams.teamid": {
          $in: [getScheduleData.teams[0].teamid],
        },
      },
      {
        $set: {
          "teams.$.score": 0,
          "teams.$.won": false,
          videoUrl: "",
          videoUrlStatus: false,
          isGameCompleted: false,
          isGameTie: false,
        },
      }
    );

    await ScheduleGamesModel.updateMany(
      {
        _id: data.calendarEventId,
        "teams.teamid": {
          $in: [getScheduleData.teams[1].teamid],
        },
      },
      {
        $set: {
          "teams.$.score": 0,
          "teams.$.won": false,
          videoUrl: "",
          videoUrlStatus: false,
          isGameCompleted: false,
          isGameTie: false,
        },
      }
    );
    return {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Game deleted successfuuly",
    };
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const getDefaultPlayerStatsForTeams = async (data) => {
  try {
    const getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    }).lean();
    if (!getScheduleData) {
      return {
        status: false,
        statusCode: 400,
        totalRecords: 0,
        statusMessage: "Game event not found",
      };
    }
    const statGroupIds = await StatGroupModel.aggregate([
      {
        $match: {
          $or: [
            {
              uniqueKey: "points",
            },
            {
              uniqueKey: "fouls",
            },
            {
              uniqueKey: "other",
            },
            {
              uniqueKey: "advanced",
            },
          ],
        },
      },
      {
        $project: {
          _id: 1,
        },
      },
    ]);
    const groupIds = statGroupIds.map((groupId) => groupId._id);

    const defaultPlayerStats = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(data.calendarEventId),
        },
      },
      {
        $unwind: {
          path: "$teams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teams.teamid",
          foreignField: "teamId",
          as: "playerData",
        },
      },
      {
        $unwind: {
          path: "$playerData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          sportUniqueKey: "basketBall",
        },
      },
      {
        $lookup: {
          from: "sports",
          localField: "sportUniqueKey",
          foreignField: "uniqueKey",
          as: "sportData",
          pipeline: [
            {
              $project: {
                _id: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$sportData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            calendarEventId: "$_id",
            player: "$playerData._id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $eq: ["$playerId", "$$player"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 0,
                statTypeId: 1,
                playerId: 1,
              },
            },
          ],
          as: "statOutput",
        },
      },
      {
        $unwind: {
          path: "$statOutput",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stattypes",
          localField: "statOutput.statTypeId",
          foreignField: "_id",
          as: "statTypeResult",
        },
      },
      {
        $unwind: {
          path: "$statTypeResult",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "stattypes",
          localField: "sportData._id",
          foreignField: "sportId",
          as: "statTypeData",
        },
      },
      {
        $addFields: {
          points: {
            $ifNull: ["$statTypeResult.pointValue", 0],
          },
        },
      },
      {
        $group: {
          _id: {
            playerId: "$playerData._id",
            statAbb: "$statTypeResult.uniqueKey",
          },
          statTypes: {
            $first: "$statTypeData",
          },
          teamId: {
            $first: "$teams.teamid",
          },
          playerName: {
            $first: "$playerData.name",
          },
          counts: {
            $sum: 1,
          },
          statAbb: {
            $first: "$statTypeResult.uniqueKey",
          },
          points: {
            $first: "$points",
          },
          jersey: {
            $first: "$playerData.jersey",
          },
        },
      },
      {
        $addFields: {
          points: {
            $multiply: ["$points", "$counts"],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          statTypes: {
            $first: "$statTypes",
          },
          teamId: {
            $first: "$teamId",
          },
          playerName: {
            $first: "$playerName",
          },
          counts: {
            $push: {
              k: "$statAbb",
              v: "$counts",
            },
          },
          statAbb: {
            $first: "$statAbb",
          },
          points: {
            $sum: "$points",
          },
        },
      },
      {
        $addFields: {
          counts: {
            $cond: {
              if: {
                $ne: ["$statAbb", null],
              },
              then: "$counts",
              else: [],
            },
          },
        },
      },
      {
        $addFields: {
          counts: {
            $arrayToObject: "$counts",
          },
        },
      },
      {
        $addFields: {
          statTypes: {
            $filter: {
              input: "$statTypes",
              as: "attribute",
              cond: {
                $in: ["$$attribute.groupId", groupIds],
              },
            },
          },
        },
      },
      {
        $addFields: {
          statTypes: "$statTypes.uniqueKey",
        },
      },
      {
        $addFields: {
          statTypes: {
            $map: {
              input: "$statTypes",
              as: "pair",
              in: {
                k: "$$pair",
                v: 0,
              },
            },
          },
        },
      },
      {
        $addFields: {
          statTypes: {
            $arrayToObject: "$statTypes",
          },
        },
      },
      {
        $group: {
          _id: "$_id.playerId",
          teamId: {
            $first: "$teamId",
          },
          playerName: {
            $first: "$playerName",
          },
          statTypes: {
            $mergeObjects: "$statTypes",
          },
          counts: {
            $mergeObjects: "$counts",
          },
          points: {
            $sum: "$points",
          },
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                playerId: "$_id",
                teamId: "$teamId",
                playerName: "$playerName",
                points: "$points",
              },
              "$statTypes",
              "$counts",
            ],
          },
        },
      },
      {
        $group: {
          _id: "$teamId",
          playerData: {
            $push: "$$ROOT",
          },
        },
      },
    ]);
    return defaultPlayerStats;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

/**
 * @function getSessionContributorsIds
 * @param {*} calendarEventId Unique id of the calendar event
 * @description This function will return the list of user ids who haves contributed to the given calendar event
 */

const getSessionContributorsIds = async (data) => {
  try {
    let result = [];
    let sessionId = await getSessionIterationId(data);
    let sessionContributors = await StatSessionModule.aggregate([
      {
        $match: {
          calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
          isDefault: true,
        },
      },
      {
        $lookup: {
          from: "statsessioncontributors",
          localField: "_id",
          foreignField: "statSessionId",
          as: "sessionContributors",
        },
      },
      {
        $project: {
          _id: 1,
          status: 1,
          statContributorIds: {
            $map: {
              input: "$sessionContributors",
              as: "contributor",
              in: "$$contributor.recordedById",
            },
          },
        },
      },
      {
        $match: {
          statContributorIds: {
            $in: [mongoose.Types.ObjectId(data.recordedById)],
          },
          _id: sessionId?._id,
        },
      },
      {
        $project: {
          _id: 0,
          statContributorIds: 1,
        },
      },
    ]);

    if (sessionContributors.length > 0) {
      result = sessionContributors[0].statContributorIds;
    }
    return result;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

/**
 * @function updateMainSessionStatus
 * @param {*} sessionId Unique id of the session
 * @description This function will update the main session status based on the status of the session contributors
 */
const updateMainSessionStatus = async (data) => {
  try {
    let totalSessionContributors = await StatSessionContributorModel.find({
      statSessionId: data.sessionId,
    }).countDocuments();
    let totalClosedSessions = await StatSessionContributorModel.find({
      statSessionId: data.sessionId,
      status: "closed",
    }).countDocuments();

    if (totalSessionContributors === totalClosedSessions) {
      await StatSessionModule.updateOne(
        {
          _id: data.sessionId,
        },
        {
          $set: {
            status: "closed",
          },
        }
      );
    }
    // Check how many session are paused
    let totalPausedSessions = await StatSessionContributorModel.find({
      statSessionId: data.sessionId,
      status: "paused",
    }).countDocuments();
    if (totalSessionContributors === totalPausedSessions) {
      await StatSessionModule.updateOne(
        {
          _id: data.sessionId,
        },
        {
          $set: {
            status: "paused",
          },
        }
      );
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// update to close sessions running cron after every 1 hr With timezone
const updateSessionsForPastGames = async () => {
  try {
    let timeFlag = false;
    const getScheduleData = await ScheduleGamesModel.find({
      isMobileCoachUpdatedScore: false,
      isGameCompleted: false,
      status: { $in: ["published", "draft"] },
      endTimestamp: { $lte: new Date() },
    })
      .lean()
      .select(["_id", "endTimestamp", "endTime", "timezone", "createdAt"]);
    for (let scheduleGame of getScheduleData) {
      timeFlag = checkIfGameIsCompleted(scheduleGame);
      if (timeFlag) {
        //update session contributor status to closed
        await StatSessionContributorModel.updateMany(
          {
            calendarEventId: mongoose.Types.ObjectId(scheduleGame._id),
          },
          {
            $set: {
              status: "closed",
            },
          }
        );
        //update session status to closed
        await StatSessionModule.updateMany(
          {
            calendarEventId: mongoose.Types.ObjectId(scheduleGame._id),
          },
          {
            $set: {
              status: "closed",
            },
          }
        );
        //update game status
        await ScheduleGamesModel.updateOne(
          {
            _id: mongoose.Types.ObjectId(scheduleGame._id),
          },
          {
            $set: {
              isGameCompleted: true,
            },
          }
        );
      }
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

// Updating the auto stat timer to false when server restarted
const resetAutoStatTimer = async () => {
  try {
    await ScheduleGamesModel.updateMany(
      {
        isCoachUpdatedScore: false,
      },
      {
        $set: {
          isAutoStatTimerStarted: false,
        },
      }
    );
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

//Script for old games to update selected scores
const updateScheduleScoresForOldGames = async () => {
  try {
    let teamOne, teamTwo;
    const getScheduleData = await ScheduleGamesModel.find({
      status: "published",
      isGameCompleted: false,
      isCoachUpdatedScore: false,
      isMobileCoachUpdatedScore: false,
      createdAt: { $lte: new Date("2023-09-01T00:00:00+05:30") },
    })
      .lean()
      .select(["_id", "teams"]);

    for (let scheduleGame of getScheduleData) {
      scheduleGame.calendarEventId = scheduleGame._id;
      teamOne = scheduleGame.teams[0].teamid;
      teamTwo = scheduleGame.teams[1].teamid;

      //get max sesssion for team one
      let teamOnesessions = await StatSessionModule.find({
        calendarEventId: scheduleGame.calendarEventId,
        statConfirmedTeamId: { $in: [teamOne] },
      })
        .lean()
        .select(["_id"]);

      if (teamOnesessions.length > 0) {
        let teamSessions = [];
        teamOnesessions.map((session) => {
          teamSessions.push(session._id);
        });

        let maxSessionId = await getMaxStatsSessionId(
          scheduleGame.calendarEventId,
          teamSessions
        );
        if (maxSessionId) {
          let sessionData = await StatSessionModule.findById(maxSessionId)
            .lean()
            .select(["statSessionType", "statSessionType"])
            .lean()
            .select(["_id"]);
          scheduleGame.sessionId = maxSessionId;
          scheduleGame.recordedById = sessionData.recordedById;
          scheduleGame.statSessionType = sessionData.statSessionType;
          await createAndUpdateSelectedScores(
            scheduleGame,
            teamOne,
            "updateScheduleScoresForOldGames-teamOne-teamOnesessions.length > 0"
          );
        }
      }

      //get max sesssion for team two
      let teamTwosessions = await StatSessionModule.find({
        calendarEventId: scheduleGame.calendarEventId,
        statConfirmedTeamId: { $in: [teamTwo] },
      })
        .lean()
        .select(["_id"]);

      if (teamTwosessions.length > 0) {
        let teamSessions = [];
        teamTwosessions.map((session) => {
          teamSessions.push(session._id);
        });
        let maxSessionId = await getMaxStatsSessionId(
          scheduleGame.calendarEventId,
          teamSessions
        );
        if (maxSessionId) {
          let sessionData = await StatSessionModule.findById(maxSessionId)
            .lean()
            .select(["statSessionType", "statSessionType"])
            .lean()
            .select(["_id"]);
          scheduleGame.sessionId = maxSessionId;
          scheduleGame.recordedById = sessionData.recordedById;
          scheduleGame.statSessionType = sessionData.statSessionType;
          await createAndUpdateSelectedScores(
            scheduleGame,
            teamOne,
            "updateScheduleScoresForOldGames-teamOne-teamTwosessions.length > 0"
          );
        }
      }
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const saveMobileDataToProfile = async (userId, data) => {
  try {
    // Find the document in the database with the matching user ID
    const userDocument = await ProfileModel.findOne({ _id: userId });

    if (userDocument) {
      await ProfileModel.updateOne(
        {
          _id: mongoose.Types.ObjectId(userId),
        },
        {
          $set: {
            latencyData: data.latencyData,
          },
        }
      );
    } else {
      logger.error(`No document found with the provided user ID: ${userId}`);
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

const calculateRecordingSeconds = async (liveStreamStartDate, data) => {
  try {
    let startLiveGame = liveStreamStartDate;
    let getLiveRecordingSeconds, sessionId;
    sessionId = data.userStatEntrySession ?? data.sessionId;
    data.gameSeconds = new Date(data.gameSeconds);
    let getStatFirstEntry = await StatsModule.findOne({
      calendarEventId: data.calendarEventId,
      userStatEntrySession: sessionId,
    })
      .lean()
      .select(["gameSeconds"])
      .sort({ createdAt: 1 });
    if (!startLiveGame) {
      if (!getStatFirstEntry) {
        startLiveGame = data.gameSeconds;
      } else {
        startLiveGame = getStatFirstEntry?.gameSeconds;
      }
    } else {
      if (startLiveGame > getStatFirstEntry?.gameSeconds) {
        startLiveGame = getStatFirstEntry?.gameSeconds;
      } else {
        startLiveGame = liveStreamStartDate;
      }
    }
    if (startLiveGame) {
      getLiveRecordingSeconds = getLiveRecordedSeconds(
        startLiveGame,
        data.gameSeconds
      );
    }
    data.recordingSeconds = data.recordingSeconds
      ? data.recordingSeconds
      : getLiveRecordingSeconds;
    return data.recordingSeconds;
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
};

async function updateStatScores(data) {
  try {
    let teamsScores = (await getTeamsScores(data))[0];
    let getScheduleData = await ScheduleGamesModel.findOne({
      _id: data.calendarEventId,
    });
    const teamOne = getScheduleData.teams[0].teamid.toString();
    const teamTwo = getScheduleData.teams[1].teamid.toString();
    // const isGameCompleted = checkIfGameIsCompleted(getScheduleData);
    // const checkIfScoreToBeUpdated = await checkIfScoreSettingMeet(
    //   getScheduleData.eventid,
    //   data.calendarEventId,
    //   getScheduleData.teams,
    //   isGameCompleted
    // );
    // const { scoreToBeUpdated, scoreSetting } = checkIfScoreToBeUpdated;
    let team1Score = 0,
      team2Score = 0;

    [team1Score, team2Score] =
      teamsScores.teams[0]._id.toString() == teamOne
        ? [teamsScores.teams[0].score, teamsScores.teams[1].score]
        : [teamsScores.teams[1].score, teamsScores.teams[0].score];

    const wonStatus1 = team1Score > team2Score;
    const wonStatus2 = team1Score < team2Score;
    const isGameTie = team1Score === team2Score;
    if (!getScheduleData.isMobileCoachUpdatedScore) {
      for (const [teamId, score, wonStatus] of [
        [teamOne, team1Score, wonStatus1],
        [teamTwo, team2Score, wonStatus2],
      ]) {
        await ScheduleGamesModel.updateOne(
          {
            _id: data.calendarEventId,
            "teams.teamid": { $in: [teamId] },
          },
          {
            $set: {
              "teams.$.score": score,
              "teams.$.won": wonStatus,
              isGameTie,
            },
          }
        );
      }
    }
    if (
      !getScheduleData.isMobileCoachUpdatedScore &&
      getScheduleData.bracketId
      // &&
      // scoreToBeUpdated &&
      // (scoreSetting == 2 || scoreSetting == 4)
    ) {
      await updateTournamentGameScore(
        getScheduleData,
        teamOne,
        teamTwo,
        team1Score,
        team2Score
      );
    }
  } catch (error) {
    logger.error("scoreboard.helper: internal error", { error });
    throw error;
  }
}

const checkIfGameIsCompleted = (scheduleGame) => {
  try {
    let timeFlag = false;
    let today = new Date();
    let selectedZone = scheduleGame.timezone
      ? scheduleGame.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let currentZoneDate = utcToZonedTime(today, selectedZone.value);
    currentZoneDate = moment(currentZoneDate).format("yyyy-MM-DD HH:mm");

    let currentDate = moment(currentZoneDate).format("yyyy-MM-DD");
    let currentEndTime = moment(currentZoneDate).format("HH:mm");

    let gameDate = utcToZonedTime(
      scheduleGame.endTimestamp,
      selectedZone.value
    );
    let gameEndTime = moment(gameDate).format("HH:mm");
    gameDate = moment(gameDate).format("yyyy-MM-DD");

    if (gameDate == currentDate) {
      if (gameEndTime < currentEndTime) {
        timeFlag = true;
      }
    } else {
      if (gameDate < currentDate) {
        timeFlag = true;
      } else {
        timeFlag = false;
      }
    }
    return timeFlag;
  } catch (error) {
    logger.error("scoreboard.helper.checkIfGameIsCompleted: internal error", {
      error,
    });
    throw error;
  }
};

async function checkIfScoreSettingMeet(
  eventId,
  gameId,
  teams,
  isGameCompleted
) {
  const eventData = await EventModel.findById(eventId);
  const teamOneScore = teams[0].score;
  const teamTwoScore = teams[1].score;
  const isScoreSubmitted = await CalendarEventHistoryModel.findOne({
    calenderEventId: gameId,
    requestType: "statScores",
  });
  let scoreToBeUpdated = false;
  if (isGameCompleted && [2, 3, 4].includes(eventData.scoreSetting)) {
    // Check if the game is completed and score setting is 2, 3, or 4
    scoreToBeUpdated =
      !isScoreSubmitted || (teamOneScore === 0 && teamTwoScore === 0);
  }
  return { scoreToBeUpdated, scoreSetting: eventData.scoreSetting };
}

/**
 * Asynchronously updates metadata for a high-definition video.
 * @param {Object} highDefinitionVideo - The high-definition video object to update.
 */
async function updateMetaDataForHDVideo(highDefinitionVideo) {
  let liveStreamVideo = await VideoModel.findById(
    highDefinitionVideo.liveStreamVideoId
  )
    .select("videoMetadata")
    .lean();

  if (liveStreamVideo?.videoMetadata) {
    await VideoModel.updateOne(
      { _id: highDefinitionVideo._id },
      { $set: { videoMetadata: liveStreamVideo?.videoMetadata } }
    );
  }
}

/**
 * Sends push notifications to team members about a score update.
 *
 * @param {string} profileId The ID of the profile that updated the score.
 * @param {object} oldGameData The game data object containing team information.
 * @param {object[]} oldGameData.teams An array of objects representing teams.
 * @param {string} oldGameData.teams[].teamid The ID of the team.
 * @returns {Promise<void>} (nothing is explicitly returned)
 *
 * @throws {Error} Will throw an error if there's an internal issue.
 *
 * @example
 * await sendPNOnUpdateScore("profile123", {
 *   teams: [
 *     { teamid: "teamA" },
 *     { teamid: "teamB" },
 *   ],
 * });
 */
const sendPNOnUpdateScore = async (profileId, oldGameData) => {
  try {
    const gameOldScores = oldGameData.teams.map((team) => team.score);
    const updatedGame = await ScheduleGamesModel.findById(
      oldGameData._id
    ).lean();

    const teamScoreObj = {};
    const gameNewScores = updatedGame.teams.map((team) => {
      teamScoreObj[team.teamid] = team.score;
      return team.score;
    });

    const noChange =
      gameOldScores.length === gameNewScores.length &&
      gameOldScores.every((score, index) => score === gameNewScores[index]);
    if (noChange || updatedGame.status !== "published") {
      return;
    }
    const teamIds = oldGameData.teams
      .filter((team) => isValidObjectId(team.teamid))
      .map((team) => mongoose.Types.ObjectId(team.teamid));
    const allTeamMembers = await getTeamRolesToSendPN(
      {
        isDeleted: false,
        profileId: { $ne: new mongoose.Types.ObjectId(profileId) },
        teamId: {
          $in: teamIds,
        },
      },
      {
        $filter: {
          input: "$notificationPreferences",
          as: "setting",
          cond: {
            $eq: ["$$setting.pnType", "score_entry"],
          },
        },
      }
    );

    const { teams, eventDetails } = await getTeamRegisteredNamesOfGame(
      oldGameData._id
    );

    const eventName = !eventDetails.isDeleted ? `${eventDetails.name}\n` : "";
    const videoEmoji = (await VideoModel.exists({
      calendarEventId: oldGameData._id,
    }))
      ? "🎥"
      : "";
    const statsEmoji = (await StatsModule.exists({
      calendarEventId: oldGameData._id,
    }))
      ? "📈"
      : "";
    let teamTwoName, teamOneName, teamOneScore, teamTwoScore;
    let notificationSendedTokens = [];
    for (let member of allTeamMembers) {
      if (
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length < 1) ||
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length > 0 &&
          member.preferenceSetting[0].isActive)
      ) {
        const [teamOne, teamTwo] =
          member.teamId.toString() === teams[0]._id.toString()
            ? [teams[0], teams[1]]
            : [teams[1], teams[0]];

        teamOneName = notificationTeamName(
          teamOne.appTeamName,
          teamOne.eventTeamName
        );
        teamOneScore = teamScoreObj[teamOne._id.toString()];
        teamTwoName = notificationTeamName(
          teamTwo.appTeamName,
          teamTwo.eventTeamName
        );
        teamTwoScore = teamScoreObj[teamTwo._id.toString()];
        FcmNotification(
          `${videoEmoji}${statsEmoji}Score update!\n${eventName}${teamOneName} - ${teamOneScore}\n${teamTwoName} - ${teamTwoScore}`,
          [member.fcmToken],
          {
            url: `allball://score_entry/${member.teamId.toString()}/${member.profileId.toString()}`,
            teamId: member.teamId.toString(),
            pnType: "score_entry",
            profileId: member.profileId.toString(),
            eventId: oldGameData._id.toString(),
            eventType: "game",
          }
        );
        notificationSendedTokens.push(member.fcmToken);
      }
    }
  } catch (error) {
    logger.error("scoreboard.helper.sendPNOnUpdateScore: internal error", {
      error,
    });
  }
};

const getTeamRegisteredNamesOfGame = async (id) => {
  const gameDetails = await ScheduleGamesModel.aggregate([
    {
      $match: {
        _id: mongoose.Types.ObjectId(id),
      },
    },
    {
      $lookup: {
        from: "events",
        localField: "eventid",
        foreignField: "_id",
        as: "eventDetails",
      },
    },
    {
      $unwind: "$eventDetails",
    },
    {
      $lookup: {
        from: "teams",
        let: { eventId: "$eventid" },
        localField: "teams.teamid",
        foreignField: "_id",
        as: "teamDetails",
        pipeline: [...getRegisterNameLookup()],
      },
    },
    {
      $unwind: "$teamDetails",
    },
  ]);
  return {
    teams: gameDetails.map((item) => item.teamDetails),
    eventDetails: gameDetails[0].eventDetails,
  };
};

module.exports = {
  updateSessionsForPastGames,
  addGamePoints,
  sendAndReceiveTeamScore,
  startPossession,
  deleteGameStats,
  updateGameStats,
  getGameRulesSetting,
  updateGameRulesSetting,
  getSingleGameSummary,
  getFullGameSummary,
  getGameTeamMembers,
  updateTeamRosterPlayers,
  getCalendarEventStats,
  playerSubstitute,
  updateEventQuarter,
  getEventTimeouts,
  updateEventTimeouts,
  addOverTime,
  deleteAllDataByGameId,
  addNewPlayer,
  getStatsDetails,
  updateStatsEntrance,
  updateGameDetails,
  getGameStatsUsers,
  getGameBoxScorePoints,
  getTeamsScores,
  submitGameStats,
  confirmStats,
  deleteStatsByUser,
  uploadVideoUrl,
  updateVideoPauseTrack,
  calculatePlayerAndTeamCounts,
  calculateFoulsByQuarter,
  updateJerseyNumber,
  getAboveBelowStatDate,
  getGameScoresHistory,
  createScoresHistory,
  getTeamFinalScores,
  getHeadingBoxLabels,
  getBoxScorePointsByUser,
  getSessionIterationId,
  getDefaultPlayerStatsForTeams,
  createLiveSessionForEntrance,
  getRecordedVideos,
  getConfirmedQuarters,
  sendEntranceRequestToReceiver,
  createContributorForAcceptRequest,
  getSessionData,
  createSessionForOfflineStat,
  getSessionContributorsIds,
  updateContributorStatus,
  updateLiveStreamVideoMetaData,
  resetAutoStatTimer,
  updateScheduleScoresForOldGames,
  saveMobileDataToProfile,
  calculateRecordingSeconds,
  checkIfGameIsCompleted,
  checkIfScoreSettingMeet,
  sendPNOnUpdateScore,
  getConfirmedSession,
};
