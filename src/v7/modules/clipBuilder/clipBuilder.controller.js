"use strict";
const mongoose = require("mongoose");
const { isValidObjectId } = require("mongoose");
const ScheduleGameModel =
  require("../schedulegames/schedulegames.model").default;
const VideoModel = require("../scoreboard/video.model");
const StatTypeModel = require("../scoreboard/statType.model");
const ReelModel = require("./reel.model");
const ClipModel = require("./clip.model");
const StatsModel = require("../scoreboard/stat.model");
const StatSessionModule = require("../scoreboard/statSession.model");
const ProfileModel = require("../profile/profile.modal");
const TeamRoleModel = require("../teams/teamRole.model").default;
const MusicLibraryModel = require("../clipBuilder/musicLibrary.model");
const { addAward } = require("../../helpers/fan.helper");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const {
  getFullGameSummary,
  getConfirmedSession,
} = require("../../helpers/scoreboard.helper");

const {
  makeLookupVideoDetailsPipelineStages,
  createOnlyIfUnique,
  calculateShortUrl,
  getCDNVideoUrl,
} = require("../../../common/modules/clipBuilder/clipBuilder.helper");
const {
  teamRegisteredName,
  projectTeamRegisteredName,
} = require("../../helpers/teamRegisteredName.helper.js");
const moment = require("moment");
const { save } = require("../../modules/upload/upload.js");
const {
  updateRecordingSeconds,
  pipelineForGettingReelsWithCreatorInfo,
  completedStatusForReel,
  toOneDecimalPlaces,
  matchReelsTeamId,
  getReelDetails,
  invokeClipVideo,
  triggerPnForReel,
} = require("../../../common/helpers/clipBuilder-helper.js");
const {
  makeLookupUnwind,
  makeSimpleProject,
  makeObjectIdArray,
  makeLookup,
} = require("../../../../src/common/helpers/mongo-utils.js");
const { indexById } = require("../../../common/helpers/dict-utils");
const {
  MUSIC_LIST_FOR_REELS,
  SPORT_ID,
  CLIP_BUFFER_TIME,
  DEFAULT_TIMEZONE_OBJECT,
  SORT_ORDER_FOR_PRIMARY_STATS,
  CDN,
} = require("../../config/constants");
const { convertHMSToSeconds } = require("../../../common/helpers/time-format");

const { deleteObject } = require("../../../common/helpers/s3-utils");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method seederSaveDefaultMusic
 * @description  save default music in database
 * @returns {Object}
 */
exports.seederSaveDefaultMusic = async () => {
  try {
    const documents = await MusicLibraryModel.countDocuments();
    if (documents == 0) {
      await MusicLibraryModel.create(MUSIC_LIST_FOR_REELS);
    }
  } catch (error) {
    logger.error(
      "clipbuilder.controller.seederSaveDefaultMusic internal error:",
      { error }
    );
  }
};

/**
 * @method getAllGameSummary
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get all game full summary
 * @returns {Object}
 */
exports.getAllGameSummary = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let summaryObj = {
      statSessionType: "live",
      userSessionIteration: 1,
      limit: limit,
      skipData: skipData,
      recordedById: req.user.id,
      calendarEventId: req.query.scheduleId,
      summaryStatIn: false,
    };
    let getFullSummary = await getFullGameSummary(summaryObj);
    return sendResponse(
      res,
      true,
      200,
      "Game summary fetched successfully",
      getFullSummary
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getAllGameSummary internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getGlobalFilterAndAddThemToReel
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             get global filter and add them to reel
 * @returns {Object}
 */
exports.getGlobalFilterAndAddThemToReel = async (req, res, next) => {
  try {
    if (!req.query.teamIds) {
      return sendResponse(res, false, 422, "Team Id is required.");
    }
    const teamIdsArray = makeObjectIdArray(req.query.teamIds);
    //getting stats
    const condition = {
      $or: [{ playerId: { $exists: true } }, { teamId: { $exists: true } }],
      recordingSeconds: { $gte: 0 },
      teamId: { $in: teamIdsArray },
    };
    if (req.query.players) {
      const playerTeamRoleIds = makeObjectIdArray(req.query.players);
      const playersProfileId = await TeamRoleModel.find({
        _id: { $in: playerTeamRoleIds },
        profileId: { $exists: true },
      }).lean();
      const playerTeamRoles = await TeamRoleModel.find({
        $and: [
          {
            $or: [{ role: "player" }, { role: "guestPlayer" }],
          },
          {
            $or: [
              { profileId: { $in: playersProfileId.map((x) => x.profileId) } },
              { _id: { $in: playerTeamRoleIds } },
            ],
          },
        ],
        ...(teamIdsArray.length > 0 ? { teamId: { $in: teamIdsArray } } : {}),
        isDeleted: false,
        status: { $in: ["Pending", "Accepted"] },
      }).lean();
      condition.playerId = {
        $in: makeObjectIdArray(playerTeamRoles.map((x) => x._id)),
      };
    }
    if (req.query.type) {
      const statTypes = await StatTypeModel.find({
        name: { $in: req.query.type.split(",") },
      }).lean();
      const statTypeIds = statTypes.map((type) => type._id);
      condition.statTypeId =
        statTypeIds.length === 1 ? statTypeIds[0] : { $in: statTypeIds };
    }
    const gameConditionPipeline = {};
    const dateRange = {};
    if (req.query.minDate && req.query.maxDate) {
      dateRange.minDate = new Date(req.query.minDate);
      dateRange.maxDate = new Date(req.query.maxDate);
      gameConditionPipeline.pipeline = [
        {
          $addFields: {
            convertDateToTimezone: {
              $dateToString: {
                date: { $ifNull: ["$timestampDate", "$date"] },
                timezone: req.headers.timezone || DEFAULT_TIMEZONE_OBJECT.value,
              },
            },
          },
        },
        {
          $addFields: {
            utcDate: {
              $dateFromString: { dateString: "$convertDateToTimezone" },
            },
          },
        },
        {
          $match: {
            $and: [
              { utcDate: { $gte: new Date(req.query.minDate) } },
              {
                utcDate: {
                  $lte: new Date(req.query.maxDate + "T23:59:59.999Z"),
                },
              },
            ],
          },
        },
      ];
    }

    const pipeline = [
      { $match: condition },
      {
        $lookup: {
          from: "schedulegames",
          localField: "calendarEventId",
          foreignField: "_id",
          as: "games",
          ...gameConditionPipeline,
        },
      },
      {
        $addFields: {
          gameScheduleDate: {
            $ifNull: ["$games.timestampDate", "$games.date"],
          },
        },
      },
      {
        $unwind: "$games",
      },
      {
        $addFields: {
          team1Details: {
            $first: "$games.teamsDetails",
          },
          team2Details: {
            $last: "$games.teamsDetails",
          },
        },
      },
      {
        $addFields: {
          videoUrl: {
            $cond: {
              if: {
                $in: ["$team1Details.teamId", teamIdsArray],
              },
              then: "$team1Details.videoUrl",
              else: {
                $cond: {
                  if: {
                    $in: ["$team2Details.teamId", teamIdsArray],
                  },
                  then: "$team2Details.videoUrl",
                  else: {
                    $ifNull: [
                      "$team1Details.videoUrl",
                      "$team2Details.videoUrl",
                    ],
                  },
                },
              },
            },
          },
        },
      },
      makeLookup("videos", "videoUrl", "videoUrl", "videoData"),
      {
        $unwind: "$videoData",
      },
      {
        $project: {
          statId: "$_id",
          gameSeconds: 1,
          recordingSeconds: 1,
          calendarEventId: 1,
          videoData: 1,
          videoId: "$videoData._id",
          videoMetaData: "$videoData.videoMetadata",
          videoDuration: { $ifNull: ["$videoData.videoLength", "00:00"] },
          name: {
            $concat: [{ $substr: [{ $toString: "$_id" }, 19, 5] }, "_clip"],
          },
          isConfirmed: {
            $cond: {
              if: {
                $gt: [
                  {
                    $size: { $ifNull: ["$statTimestampConfirmedById", []] },
                  },
                  0,
                ],
              },
              then: true,
              else: false,
            },
          },
          clipUrl: "$videoData.videoUrl",
          team1Details: 1,
          team2Details: 1,
          userStatEntrySession: 1,
        },
      },
    ];

    const statList = await StatsModel.aggregate(pipeline);

    const confirmeStatSessionMap = {};

    for (let stat of statList) {
      if (!confirmeStatSessionMap[stat.calendarEventId.toString()]) {
        // make sure both teams are in request
        const findGameTeams = teamIdsArray.filter(
          (x) =>
            x.toString() === stat.team1Details?.teamId?.toString() ||
            x.toString() === stat.team2Details?.teamId?.toString()
        );

        // if no teams for game are present in request (wouldn't happen just to make sure)
        if (findGameTeams.length === 0) {
          break;
        }

        let confirmedSessionId;

        // find confirmedsesson of teamids
        for (let singleTeam of findGameTeams) {
          const confirmedSessions = await getConfirmedSession(
            stat.calendarEventId,
            singleTeam
          );
          // if found break;
          if (confirmedSessions.length) {
            confirmedSessionId = confirmedSessions[0];
            confirmeStatSessionMap[stat.calendarEventId.toString()] =
              confirmedSessionId.toString();
            break;
          }
        }
        // if not found any then then pick a default session for the game;
        if (!confirmedSessionId) {
          const getDefault = await StatSessionModule.findOne({
            isDefault: true,
            calendarEventId: stat.calendarEventId,
          })
            .lean()
            .select(["_id"]);
          if (!getDefault) {
            // weird stat no sessions present
            break;
          }
          confirmedSessionId = getDefault._id;
          confirmeStatSessionMap[stat.calendarEventId.toString()] =
            confirmedSessionId.toString();
        }
      }
    }

    const confirmedSessionIds = new Set(Object.values(confirmeStatSessionMap));
    const requiredStats = statList.filter((x) =>
      confirmedSessionIds.has(x.userStatEntrySession.toString())
    );
    let filterReel = {};
    let updateReel = {};
    if (req.query.reelId) {
      filterReel._id = req.query.reelId;
      updateReel.status = "Editing";
    } else {
      filterReel = {
        createdById: req.user.id,
        status: "In Process",
      };
      updateReel = {
        name: req.user.id.toString().slice(-5) + "_reel",
        description: "Created by user " + req.user.id.toString(),
        ...dateRange,
      };
    }
    const newOrUpdatedReel = await ReelModel.findOneAndUpdate(
      filterReel,
      {
        $set: updateReel,
      },
      { upsert: true, new: true }
    )
      .select(["_id", "name"])
      .lean();
    let clipOrder = 0; // assuming first time
    const checkIfClipsOfReelExist = await ClipModel.find({
      reelId: newOrUpdatedReel._id,
    })
      .sort({ clipOrder: -1 })
      .select(["clipOrder", "statId"])
      .lean();
    const existingClips = new Map();
    checkIfClipsOfReelExist.map((c) =>
      existingClips.set(c.statId.toString(), c.statId.toString())
    );
    if (checkIfClipsOfReelExist.length > 0) {
      clipOrder = checkIfClipsOfReelExist[0].clipOrder;
    }
    for (const stat of requiredStats) {
      if (!existingClips.has(stat.statId.toString())) {
        stat.reelId = newOrUpdatedReel._id;
        stat.clipOrder = ++clipOrder;
      }

      const { recordingSeconds, pauseDuration } = updateRecordingSeconds(stat);
      const duration =
        convertHMSToSeconds(stat?.videoData?.videoLength) || recordingSeconds;

      //these are calculated recordingSeconds not from stat table
      stat.recordingSeconds = recordingSeconds;
      stat.pauseDuration = pauseDuration;
      stat.clipStart = Math.max(
        toOneDecimalPlaces(recordingSeconds - CLIP_BUFFER_TIME.preBuffer),
        0
      );
      stat.clipEnd = stat.clipStart
        ? Math.max(
            toOneDecimalPlaces(recordingSeconds + CLIP_BUFFER_TIME.postBuffer),
            0
          )
        : CLIP_BUFFER_TIME.postBuffer;
      stat.clipEnd = stat.clipEnd > duration ? duration : stat.clipEnd;
    }

    if (requiredStats.length === 0) {
      return sendResponse(res, false, 404, "No clips found.");
    }
    // Creating clips
    await createOnlyIfUnique({
      arr: requiredStats,
      reelId: newOrUpdatedReel._id,
    });
    return sendResponse(res, true, 200, "Clips added successfully.");
  } catch (error) {
    logger.error(
      "clipbuilder.controller.getGlobalFilterAndAddThemToReel internal error:",
      { error }
    );
    next(error);
  }
};

/**
 * @method getStatTypes
 * @description             Get all the statTypes for the particular sport
 * @returns {Object}
 */
exports.getStatTypes = async (req, res, next) => {
  try {
    let pipeline = [
      {
        $match: {
          sportId: mongoose.Types.ObjectId(SPORT_ID),
        },
      },
      {
        $lookup: {
          from: "statcategories",
          localField: "statCategory",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $unwind: {
          path: "$result",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "statgroups",
          localField: "groupId",
          foreignField: "_id",
          as: "groupdata",
        },
      },
      {
        $unwind: {
          path: "$groupdata",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            categoryId: "$result._id",
            sportId: "$result.sportId",
          },
          categoryName: {
            $first: "$result.name",
          },
          statTypes: {
            $push: "$$ROOT",
          },
        },
      },
      {
        $project: {
          _id: 1,
          categoryName: 1,
          categoryId: "$_id.categoryId",
          statTypes: {
            $map: {
              input: "$statTypes",
              as: "stat",
              in: {
                _id: "$$stat._id",
                name: "$$stat.name",
                statAbbreviation: "$$stat.statAbbreviation",
                description: "$$stat.description",
                key: "$$stat.uniqueKey",
                parentKey: "$$stat.groupdata.uniqueKey",
              },
            },
          },
        },
      },
    ];

    const statTypeData = await StatTypeModel.aggregate(pipeline);
    if (statTypeData.length < 1) {
      return sendResponse(res, false, 400, "StatTypes Not Found");
    }

    // sorting primary stats  https://app.asana.com/0/1204993769733207/1205349145928437
    for (const statType of statTypeData) {
      if (statType.categoryName == "Primary") {
        for (const stat of statType.statTypes) {
          stat.order = SORT_ORDER_FOR_PRIMARY_STATS.indexOf(stat.name);
        }
        statType.statTypes.sort((a, b) => a.order - b.order);
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "StatTypes fetched successfully.",
      statTypeData
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getStatTypes internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method addToClip
 * @description             add clip
 * @returns {Object}
 */
exports.addToClip = async (req, res, next) => {
  try {
    const { stats, gameId, videoId } = req.body;
    if (!videoId || !isValidObjectId(videoId))
      return sendResponse(res, false, 422, "Video id is required.");
    if (!stats || stats.length < 1)
      return sendResponse(res, false, 422, "Stats is required.");
    if (!gameId || !isValidObjectId(gameId))
      return sendResponse(res, false, 422, "Game id is required.");
    const checkStats = [];
    const statIds = [];
    for (const stat of stats) {
      if (isValidObjectId(stat.statId)) {
        checkStats.push(stat);
        statIds.push(mongoose.Types.ObjectId(stat.statId));
      }
    }
    const getAllStats = await StatsModel.aggregate([
      {
        $match: { _id: { $in: statIds } },
      },
      {
        $addFields: {
          isConfirmed: {
            $cond: {
              if: {
                $gt: [
                  {
                    $size: { $ifNull: ["$statTimestampConfirmedById", []] },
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
        $lookup: {
          from: "schedulegames",
          localField: "calendarEventId",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $addFields: {
          game: {
            $first: "$result",
          },
        },
      },
      {
        $setWindowFields: {
          output: {
            maxDate: {
              $max: "$game.date",
            },
            minDate: {
              $min: "$game.date",
            },
          },
        },
      },
    ]);
    const allStatsById = indexById(getAllStats);
    const videoDetails = await VideoModel.findById(videoId)
      .select(["videoUrl"])
      .lean();
    const reel = await ReelModel.findOneAndUpdate(
      { createdById: req.user.id, status: "In Process" },
      {
        $set: {
          createdById: req.user.id,
          status: "In Process",
          name: `${req.user.id.toString().slice(-5)}_reel`,
          description: `Created by user ${req.user.id.toString()}`,
          minDate: getAllStats[0].minDate,
          maxDate: getAllStats[0].maxDate,
        },
      },
      { upsert: true, new: true }
    )
      .select(["_id"])
      .lean();

    let clipOrder = 0;
    const lastClipOrder = await ClipModel.find({ reelId: reel._id })
      .sort({ clipOrder: -1 })
      .select(["clipOrder"])
      .limit(1)
      .lean();

    if (lastClipOrder.length) clipOrder = lastClipOrder[0].clipOrder;

    const clipArr = [];
    for (const stat of checkStats) {
      const element = {
        statId: stat.statId,
        clipOrder: ++clipOrder,
        clipStart: stat.clipStart,
        clipEnd: stat.clipEnd,
        reelId: reel._id,
        name: `${stat.statId.toString().slice(-5)}_clip.`,
        isEnabled: stat.isEnabled,
        isConfirmed: allStatsById[stat.statId]?.isConfirmed ?? false,
        clipUrl: videoDetails.videoUrl,
      };
      clipArr.push(element);
    }
    const result = await createOnlyIfUnique({ arr: clipArr, reelId: reel._id });
    return sendResponse(
      res,
      true,
      200,
      "Clip added successfully.",
      result,
      result.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.addToClip internal error:", { error });
    next(error);
  }
};
/**
 * @method getClips
 * @description             Get all clips
 * @returns {Object}
 */
exports.getClips = async (req, res, next) => {
  try {
    let minDate = "";
    let maxDate = "";
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let finalDuration = 0;
    let reelMusicName = "";
    let reelMusicUrl = "";
    let gameCount = 0;
    let confirmedClips = 0;
    let teamVisibility = [];
    const reelFilter = isValidObjectId(req.query.reelId)
      ? {
          _id: req.query.reelId,
        }
      : {
          status: "In Process",
          createdById: req.user.id,
        };
    let reelInProgress = await ReelModel.findOne(reelFilter)
      .populate("musicLibraryId")
      .lean();

    if (!reelInProgress) {
      return sendResponse(
        res,
        false,
        404,
        "No in process reel found for existing user."
      );
    }

    const reelName = reelInProgress.name;
    const reelId = reelInProgress._id;
    if (reelInProgress.musicLibraryId) {
      reelMusicName = reelInProgress.musicLibraryId.name;
      reelMusicUrl = reelInProgress.musicLibraryId.musicURL;
    }
    teamVisibility = reelInProgress.teamVisibility;

    const clips = await ClipModel.find({ reelId }).select("statId").lean();
    const statIds = clips.map((clip) => clip.statId);
    const pipeline = [
      {
        $match: {
          recordingSeconds: {
            $exists: true,
          },
          _id: { $in: statIds },
        },
      },
      ...makeLookupUnwind("schedulegames", "calendarEventId", "_id", "result"),
      {
        $addFields: {
          teams: "$result.teamsDetails",
          date: {
            $ifNull: ["$result.timestampDate", "$result.date"],
          },
          team1: { $arrayElemAt: ["$result.teamsDetails", 0] },
          team2: { $arrayElemAt: ["$result.teamsDetails", 1] },
          gameId: "$result._id",
          // added these as some of the db entries are missing eventid
          // and it is being user to fetch registered team name
          eventId: "$result.eventid",
        },
      },
      {
        $addFields: {
          firstTeamId: "$team1.teamId",
          secondTeamId: "$team2.teamId",
        },
      },
      {
        $lookup: {
          from: "clips",
          localField: "_id",
          foreignField: "statId",
          as: "clipNameAndDuration",
          pipeline: [
            {
              $match: {
                reelId: mongoose.Types.ObjectId(reelId),
              },
            },
            {
              $project: {
                _id: 1,
                name: 1,
                duration: {
                  $max: [
                    { $round: [{ $subtract: ["$clipEnd", "$clipStart"] }, 1] },
                    0,
                  ],
                },
                clipStart: 1,
                clipEnd: { $max: ["$clipEnd", 0] },
                isConfirmed: 1,
                clipOrder: 1,
                reelId: 1,
                isEnabled: { $ifNull: ["$isEnabled", ""] },
                clipUrl: 1,
              },
            },
            {
              $lookup: {
                from: "videos",
                localField: "clipUrl",
                foreignField: "videoUrl",
                as: "videoData",
                pipeline: [
                  {
                    $project: {
                      type: 1,
                      isDefault: 1,
                      status: 1,
                      isLocalySaved: 1,
                      videoMetadata: 1,
                      videoLength: 1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                videoData: {
                  $first: "$videoData",
                },
                videoUrl: {
                  $arrayElemAt: [{ $split: ["$clipUrl", "com/"] }, 1],
                },
                videoURLWithBaseURL: "$clipUrl",
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$clipNameAndDuration",
        },
      },
      {
        $addFields: {
          isConfirmed: "$clipNameAndDuration.isConfirmed",
          clipOrder: "$clipNameAndDuration.clipOrder",
          clipDurationEnabledStats: {
            $cond: {
              if: { $eq: ["$clipNameAndDuration.isEnabled", true] },
              then: "$clipNameAndDuration.duration",
              else: 0,
            },
          },
        },
      },
      {
        $addFields: {
          checkIfConfirm: {
            $cond: {
              if: { $eq: ["$isConfirmed", true] },
              then: 1,
              else: 0,
            },
          },
        },
      },
      {
        $setWindowFields: {
          sortBy: { clipOrder: 1 },
          output: {
            maxDate: { $max: "$date" },
            minDate: { $min: "$date" },
            totalDuration: { $sum: "$clipDurationEnabledStats" },
            confirmedClips: { $sum: "$checkIfConfirm" },
            uniqueGames: { $addToSet: "$calendarEventId" },
            totalClips: { $count: {} },
          },
        },
      },
      {
        $skip: skipData,
      },
      {
        $limit: limit,
      },
      ...makeLookupUnwind("stattypes", "statTypeId", "_id", "statName"),
      ...makeLookupUnwind("teamroles", "playerId", "_id", "userName", {
        preserveNullAndEmptyArrays: true,
      }),
      ...makeLookupUnwind("profiles", "userName.profileId", "_id", "userData", {
        preserveNullAndEmptyArrays: true,
      }),
      {
        $addFields: {
          playerName: {
            $ifNull: [
              {
                $concat: ["$userData.firstName", " ", "$userData.lastName"],
              },
              "$userName.name",
            ],
          },
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { teamObj: "$teams", eventId: "$eventId" },
          localField: "teams.teamId",
          foreignField: "_id",
          as: "teamInfo",
          pipeline: [
            ...teamRegisteredName(),
            {
              $project: {
                _id: 0,
                ...projectTeamRegisteredName(),
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { teamObj: "$teams", eventId: "$eventId" },
          foreignField: "_id",
          localField: "teamId",
          as: "teamName",
          pipeline: [
            ...teamRegisteredName(),
            {
              $project: {
                ...projectTeamRegisteredName(),
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamName",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          team: { $ifNull: ["$teamName.name", ""] },
        },
      },
      {
        $match: {
          $or: [{ team: { $ne: "" } }, { playerName: { $ne: "" } }],
        },
      },
      {
        $project: {
          ...makeSimpleProject([
            "statTypeId",
            "playerId",
            "teamId",
            "eventId",
            "maxDate",
            "minDate",
            "confirmedClips",
            "uniqueGames",
            "totalClips",
            "checkIfConfirm",
            "date",
            "firstTeamId",
            "secondTeamId",
            "teamInfo",
            "clipDurationEnabledStats",
            "clipOrder",
            "isConfirmed",
            "team",
            "gameSeconds",
            "gameId",
          ]),
          totalDuration: { $max: ["$totalDuration", 0] },
          scheduleId: "$calendarEventId",
          time: "$recordingSeconds",
          statName: { $ifNull: ["$statName.name", ""] },
          uniqueGame: { $size: "$uniqueGames" },
          clipDuration: { $ifNull: ["$clipNameAndDuration.duration", 0] },
          clipName: { $ifNull: ["$clipNameAndDuration.name", ""] },
          clipStart: { $ifNull: ["$clipNameAndDuration.clipStart", 0] },
          clipEnd: { $ifNull: ["$clipNameAndDuration.clipEnd", 0] },
          clipId: { $ifNull: ["$clipNameAndDuration._id", ""] },
          reelId: { $ifNull: ["$clipNameAndDuration.reelId", ""] },
          isEnabled: { $ifNull: ["$clipNameAndDuration.isEnabled", false] },
          videoData: { $ifNull: ["$clipNameAndDuration.videoData", {}] },
          videoURL: "$clipNameAndDuration.videoUrl",
          videoURLWithBaseURL: "$clipNameAndDuration.videoUrl",
          liveStreamStartDate: { $ifNull: ["$result.liveStreamStartDate", ""] },
          startTimestamp: { $ifNull: ["$result.startTimestamp", ""] },
        },
      },
      getCDNVideoUrl("$videoURLWithBaseURL"),
      {
        $addFields: {
          videoURLWithBaseURL: "$videoUrl",
        },
      },
      {
        $addFields: {
          videoURLWithBaseURL: "$videoUrl",
        },
      },
    ];
    const result = await StatsModel.aggregate(pipeline);

    if (result.length < 1) {
      // this is for handling delete clip issue at frontend https://app.asana.com/0/1205200703145273/1206806325793050
      return sendResponse(
        res,
        true,
        200,
        "No clips found!",
        {
          clipInfo: [],
          finalDuration: "00:00",
          totalClips: 0,
          confirmedClips: 0,
          gameCount: 0,
          reelName: "",
          reelMusicName: "",
          reelMusicUrl: "",
          reelId: "",
          minDate: "",
          maxDate: "",
          teamVisibility,
        },
        0
      );
    }
    // finding total Clips
    const totalClips = result[0]?.totalClips || 0;

    // finding total duration
    const duration = result[0]?.totalDuration || 0;
    const durationMinutesPart = parseInt(Math.floor(duration / 60));
    const durationSecondsPart = parseInt(duration % 60);
    finalDuration =
      durationMinutesPart.toString().padStart(2, "0") +
      ":" +
      (durationSecondsPart > 0
        ? durationSecondsPart.toString().padStart(2, "0")
        : "00");
    //finding confirmed stats
    confirmedClips = result[0]?.confirmedClips || 0;
    // finding unique games
    gameCount = result[0]?.uniqueGame || 0;
    // finding minDate and maxDate
    minDate = reelInProgress.minDate || result[0]?.minDate || "";
    maxDate = reelInProgress.maxDate || result[0]?.maxDate || "";

    return sendResponse(
      res,
      true,
      200,
      "Clips fetched successfully.",
      {
        clipInfo: result,
        finalDuration,
        totalClips,
        confirmedClips,
        gameCount,
        reelName,
        reelMusicName,
        reelMusicUrl,
        reelId,
        minDate,
        maxDate,
        teamVisibility,
      },
      totalClips
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getClips internal error:", { error });
    next(error);
  }
};
/**
 * @method editClip
 * @description     Edit clip API
 * @returns {Object}
 */
exports.editClip = async (req, res, next) => {
  try {
    if (!req.query.clipId)
      return sendResponse(res, false, 422, "Clip Id is required.");
    if (req.query.clipStart < 0) {
      return sendResponse(res, false, 400, "Clip start time must be positive.");
    }
    if (req.query.clipEnd < 0) {
      return sendResponse(res, false, 400, "Clip end time must be positive.");
    }

    const checkClip = await ClipModel.findOne({ _id: req.query.clipId });
    if (!checkClip) {
      return sendResponse(res, false, 404, "Clip not found.");
    }

    const editClip = await ClipModel.findOneAndUpdate(
      { _id: req.query.clipId },
      {
        $set: {
          ...req.query,
        },
      },
      { new: true }
    );
    if (editClip) {
      return sendResponse(res, true, 200, "Clip updated successfully.");
    } else {
      return sendResponse(res, false, 204, "Clip not updated.");
    }
  } catch (error) {
    logger.error("clipbuilder.controller.editClip internal error:", { error });
    next(error);
  }
};

/**
 * @method updateReelViews
 * @description             Update the number of views on a particular reel or video
 * @returns {Object}
 */
exports.updateReelViews = async (req, res, next) => {
  try {
    if (!req.query.reelId && !req.query.videoId)
      return sendResponse(res, false, 422, "Reel Id Or Video Id is required.");

    if (req.query.reelId) {
      let reel = await ReelModel.findOneAndUpdate(
        { _id: req.query.reelId },
        {
          $inc: { views: 1 },
        },
        { new: true }
      );
      if (reel) {
        return sendResponse(
          res,
          true,
          200,
          "Views updated successfully.",
          reel,
          1
        );
      }
    }

    if (req.query.videoId) {
      let video = await VideoModel.findOneAndUpdate(
        { _id: req.query.videoId },
        {
          $inc: { views: 1 },
        },
        { new: true }
      );
      if (video) {
        return sendResponse(
          res,
          true,
          200,
          "Views updated successfully.",
          video,
          1
        );
      }
    }

    return sendResponse(res, false, 404, "Video not found.");
  } catch (error) {
    logger.error("clipbuilder.controller.updateReelViews internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method likeDislikeReel
 * @description             Like or dislike a particular reel
 * @returns {Object}
 */
exports.likeDislikeReel = async (req, res, next) => {
  try {
    if (!req.query.reelId)
      return sendResponse(res, false, 422, "Reel Id is required.");

    let reel = await ReelModel.findById(req.query.reelId);
    if (!reel) return sendResponse(res, true, 404, "Reel not found.");

    if (!reel.likes.includes(req.user.id.toString())) {
      await ReelModel.findOneAndUpdate(
        { _id: req.query.reelId },
        {
          $push: { likes: req.user.id.toString() },
        }
      );
      return sendResponse(res, true, 200, "Reel liked successfully.");
    } else {
      await ReelModel.findOneAndUpdate(
        { _id: req.query.reelId },
        {
          $pull: { likes: req.user.id.toString() },
        }
      );
      return sendResponse(res, true, 200, "Reel disliked successfully.");
    }
  } catch (error) {
    logger.error("clipbuilder.controller.likeDislikeReel internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method editReelBuilder
 * @description             Change order of clips in reel or rename a reel
 */
exports.editReelBuilder = async (req, res, next) => {
  try {
    if (!req.query.reelId)
      return sendResponse(res, false, 422, "Reel Id is required");
    if (!req.query.clips)
      return sendResponse(res, false, 422, "Clip Id is required");
    if (req.query.reelName) {
      await ReelModel.findOneAndUpdate(
        { _id: req.query.reelId },
        {
          $set: { name: req.query.reelName },
        }
      );
    }

    let reelId = req.query.reelId;
    let clipsArray = req.query.clips.split(",");
    let y = 1;
    const clipUpdate = [];

    for (let clip of clipsArray) {
      clipUpdate.push({
        updateOne: {
          filter: {
            reelId: mongoose.Types.ObjectId(reelId),
            _id: mongoose.Types.ObjectId(clip),
          },
          update: {
            clipOrder: y,
          },
        },
      });
      y++;
    }
    await ClipModel.bulkWrite(clipUpdate);

    return sendResponse(res, true, 200, "Clips Order updated successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.editReelBuilder internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method  getAllReelsOfAUser
 * @description             Get all reels of a particular user (if userId in query then that user otherwise logged in user)
 * @returns {Object}
 */
exports.getAllReelsOfAUser = async (req, res, next) => {
  try {
    let reels = [];
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let teamIds = [];

    if (req.query.teamId && req.query.teamId.includes("%2C")) {
      req.query.teamId = req.query.teamId.split("%2C");
    } else if (req.query.teamId && req.query.teamId.includes(",")) {
      req.query.teamId = req.query.teamId.split(",");
    } else {
      req.query.teamId = [
        isValidObjectId(req.query.teamId)
          ? mongoose.Types.ObjectId(req.query.teamId)
          : (await ProfileModel.findById(req.user.id).lean())["selectedTeam"],
      ];
    }

    if (req.query.teamId.length > 0) {
      teamIds = req.query.teamId.map((id) => new mongoose.Types.ObjectId(id));
    }
    const statusQuery = req.query.status;
    const reelStatus = Array.isArray(statusQuery)
      ? statusQuery
      : typeof statusQuery === "string"
      ? statusQuery.split(",")
      : ["Completed"];

    const pipeline = [
      {
        $match: {
          createdById: mongoose.Types.ObjectId(req.user.id),
          status: { $in: reelStatus },
        },
      },
      ...matchReelsTeamId(teamIds),
      ...pipelineForGettingReelsWithCreatorInfo(skipData, limit),
    ];

    reels = await ReelModel.aggregate(pipeline);
    return sendResponse(
      res,
      true,
      200,
      "Reels of user fetched successfully.",
      reels,
      reels.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getAllReelsOfAUser internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method shareReelToATeam
 * @description             Share reel to a particular team
 */
exports.shareReelToATeam = async (req, res, next) => {
  try {
    if (!req.query.reelId || !req.query.teamId) {
      return sendResponse(res, false, 422, "ReelId and teamId are required.");
    }
    let teamId = req.query.teamId.split(",");
    teamId = teamId.map((id) => mongoose.Types.ObjectId(id));
    await ReelModel.updateOne(
      { _id: req.query.reelId },
      { $addToSet: { teamVisibility: teamId } }
    );
    return sendResponse(res, true, 200, "Reel shared to team successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.shareReelToATeam internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getAllReelsOfATeam
 * @description            Get all reels of a team
 * @returns {Object}
 */
exports.getAllReelsOfATeam = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "TeamId is required.");
    }
    let teamIds = [];

    if (req.query.teamId.includes("%2C")) {
      req.query.teamId = req.query.teamId.split("%2C");
    } else if (req.query.teamId.includes(",")) {
      req.query.teamId = req.query.teamId.split(",");
    } else {
      req.query.teamId = [req.query.teamId];
    }

    if (req.query.teamId.length > 0) {
      teamIds = req.query.teamId.map((id) => new mongoose.Types.ObjectId(id));
    }

    const pipeline = [
      {
        $match: { teamVisibility: { $in: teamIds } },
      },
      ...completedStatusForReel(),
      ...pipelineForGettingReelsWithCreatorInfo(skipData, limit),
    ];
    let reels = await ReelModel.aggregate([pipeline]);
    return sendResponse(
      res,
      true,
      200,
      "Reels of team fetched successfully.",
      reels,
      reels.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getAllReelsOfATeam internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method removeStatFromCart
 * @description            Delete item from cart while making reels
 */
exports.removeStatFromCart = async (req, res, next) => {
  try {
    if (!req.query.clipId) {
      return sendResponse(res, false, 422, "Clip Id is required.");
    }

    await ClipModel.deleteOne({ _id: req.query.clipId });
    return sendResponse(res, true, 200, "Clip deleted successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.removeStatFromCart internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method confirmStat
 * @description           Updates timestamp in stats table
 */
exports.confirmStat = async (req, res, next) => {
  try {
    if (!req.query.clipId) {
      return sendResponse(res, false, 422, "Clip Id is required.");
    }
    if (!req.query.gameTimeStamp) {
      return sendResponse(res, false, 422, "Timestamp is required.");
    }

    if (!req.query.gameSeconds) {
      return sendResponse(res, false, 422, "gameSeconds are required.");
    }

    if (!req.query.clipStart || !req.query.clipEnd) {
      return sendResponse(
        res,
        false,
        422,
        "Clip start and clipEnd is required."
      );
    }

    let clip = await ClipModel.findById(req.query.clipId)
      .select("_id statId")
      .lean();
    if (!clip) {
      return sendResponse(res, false, 404, "Clip not found.");
    }

    let stat = await StatsModel.findById(clip.statId)
      .select([
        "calendarEventId",
        "userStatEntrySession",
        "gameSeconds",
        "recordingSeconds",
      ])
      .lean();
    if (!stat) {
      return sendResponse(res, false, 404, "Stat not found.");
    }
    const { calendarEventId, userStatEntrySession } = stat;
    let game = await ScheduleGameModel.findById(calendarEventId)
      .select(["startTimestamp"])
      .lean();

    if (!game) {
      return sendResponse(res, false, 404, "Game not found.");
    }

    let gameStartTime = game?.startTimestamp;
    let timeStamp = moment(new Date(gameStartTime));
    timeStamp = timeStamp.add(req.query.gameTimeStamp, "seconds");

    let newCreatedAt, statData;
    let lessStat = await StatsModel.find({
      gameSeconds: { $lt: new Date(req.query.gameSeconds) },
      calendarEventId,
      userStatEntrySession,
      _id: { $ne: clip.statId },
    })
      .sort({ gameSeconds: -1 })
      .limit(1)
      .lean();
    lessStat = lessStat.length > 0 ? lessStat[0] : null;

    if (!lessStat) {
      statData = await StatsModel.findOne({
        gameSeconds: { $gt: new Date(req.query.gameSeconds) },
        calendarEventId,
        userStatEntrySession,
        _id: { $ne: clip.statId },
      });
    }

    if (!statData && !lessStat) {
      statData = await StatsModel.find({
        calendarEventId,
        userStatEntrySession,
      })
        .sort({ gameSeconds: -1 })
        .limit(1)
        .lean();
      statData = statData.length > 0 ? statData[0] : null;
    }
    if (lessStat) {
      newCreatedAt = new Date(
        lessStat.createdAt.setSeconds(lessStat.createdAt.getSeconds() + 1)
      );
    } else {
      newCreatedAt = new Date(
        statData.createdAt.setSeconds(statData.createdAt.getSeconds() - 1)
      );
    }

    await StatsModel.findOneAndUpdate(
      { _id: clip.statId },
      {
        $set: {
          recordingSeconds: req.query.gameTimeStamp, // discuss clip formation is from recording stats, what is the use of key statSecondsConfirmed (which one to update while stat update)
          statTimestampConfirmed: timeStamp,
          createdAt: newCreatedAt,
          gameSeconds: req.query.gameSeconds,
        },
        $addToSet: {
          statTimestampConfirmedById: req.user.id,
        },
      },
      { timestamps: false, overwrite: true, new: true }
    );

    await ClipModel.findOneAndUpdate(
      { _id: req.query.clipId },
      {
        $set: {
          isConfirmed: true,
          isEnabled: true,
          clipStart: parseFloat(req.query.clipStart),
          clipEnd: parseFloat(req.query.clipEnd),
        },
      }
    );
    await ClipModel.updateMany(
      { statId: clip.statId },
      {
        $set: {
          isConfirmed: true,
        },
      }
    );
    return sendResponse(res, true, 200, "Stat confirmed successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.confirmStat internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method addMusicToReel
 * @description            Add music to a reel.
 * @returns {Object}
 */

exports.addMusicToReel = async (req, res, next) => {
  try {
    if (!req.query.reelId) {
      return sendResponse(res, false, 422, "Reel Id is required.");
    }
    if (!req.query.musicId) {
      return sendResponse(res, false, 422, "Music id is required.");
    }

    await ReelModel.findOneAndUpdate(
      { _id: req.query.reelId },
      {
        $set: { musicLibraryId: req.query.musicId },
      },
      { new: true }
    );

    let reel = await ReelModel.findOne({ _id: req.query.reelId }).populate({
      path: "musicLibraryId",
      select: ["name", "musicURL", "artist", "thumbnail"],
    });
    if (reel) {
      return sendResponse(
        res,
        true,
        200,
        "Music added to reel successfully.",
        reel
      );
    } else return sendResponse(res, false, 404, "Reel not found.");
  } catch (error) {
    logger.error("clipbuilder.controller.addMusicToReel internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getMusic
 * @description            Returns constant music files
 * @returns {[Object]}
 */
exports.getMusic = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    const userMusic = await MusicLibraryModel.aggregate([
      {
        $addFields: {
          sortKey: {
            $toLower: { $concat: ["$name", "-", "$artist"] },
          },
        },
      },
      {
        $sort: {
          sortKey: 1,
        },
      },
      {
        $skip: skipData,
      },
      {
        $limit: limit,
      },
      {
        $project: {
          CDN: CDN,
          url: "$musicURL",
          musicName: "$name",
          artistName: "$artist",
          duration: 1,
          thumbnail: 1,
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "Music list fetched successfully.",
      userMusic,
      userMusic.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getMusic internal error:", { error });
    next(error);
  }
};

/**
 * @method previewReel
 * @description            Confirm or cancel reel
 * @returns {Object}
 */
exports.previewReel = async (req, res, next) => {
  try {
    if (!req.query.reelId) {
      return sendResponse(res, false, 404, "Reel Id is required.");
    }
    if (!req.query.status) {
      return sendResponse(res, false, 404, "Status is required.");
    }

    let status = req.query.status;
    let reelId = req.query.reelId;
    if (status != "Cancel" && status != "Confirm") {
      return sendResponse(res, false, 400, "Choose Cancel or Confirm!");
    }
    let filter = { _id: reelId };
    let update = {};
    let fanDetails = {};
    if (req.query.status == "Cancel") {
      update = {
        $set: {
          status: "In Process",
        },
      };
    }

    if (req.query.status == "Confirm") {
      update = {
        $set: {
          status: "Completed",
        },
      };
      fanDetails = await addAward({
        fanId: req.user.id,
        activityName: "TeamReelAddition",
        videoId: req.query.reelId,
      });
    }

    const reel = await ReelModel.findOneAndUpdate(filter, update, {
      new: true,
    });
    return sendResponse(
      res,
      true,
      200,
      "Status updated.",
      {
        reelName: reel.name,
        result: reel.reelUrl,
        reelId: reelId,
      },
      1,
      fanDetails
    );
  } catch (error) {
    logger.error("clipbuilder.controller.previewReel internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getReelDetails
 * @description       ,     Sends reel details as per reel Id.
 * @returns {Object}
 */
exports.getReelDetails = async (req, res, next) => {
  try {
    if (!req.query.reelId) {
      return sendResponse(res, false, 422, "Reel Id is required.");
    }
    let reel = await ReelModel.findById(req.query.reelId)
      .populate({
        path: "createdById",
        select: ["firstName", "lastName", "duration", "likes"],
      })
      .lean();
    if (!reel) {
      return sendResponse(res, false, 404, "Reel not found.");
    }
    reel.CDN = CDN;

    reel.isLiked = false;
    reel.likes = JSON.parse(JSON.stringify(reel.likes));
    if (reel.likes.includes(req.user.id)) {
      reel.isLiked = true;
    }
    reel.likes = reel.likes.length;

    //sending any one game team names for header (this is done randomly, to be discussed)
    let pipeline = [
      {
        $match: {
          reelId: new mongoose.Types.ObjectId(req.query.reelId),
        },
      },
      {
        $lookup: {
          from: "stats", // table change
          localField: "statId",
          foreignField: "_id",
          as: "stat",
        },
      },
      {
        $unwind: {
          path: "$stat",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "stat.calendarEventId",
          foreignField: "_id",
          as: "game",
        },
      },
      {
        $unwind: {
          path: "$game",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          gameName: "$game.pairname",
          _id: 1,
        },
      },
    ];

    reel.pairName = await ClipModel.aggregate([pipeline]);

    reel.totalClips = await ClipModel.countDocuments({
      reelId: req.query.reelId,
      $or: [
        { isReelGenerated: true },
        {
          isReelGenerated: {
            $exists: false,
          },
        },
      ],
    });

    if (reel.pairName.length > 0) {
      reel.pairName = reel.pairName[0].gameName; // here setting first game
    } else {
      reel.pairName = "";
    }
    if (reel?.reelUrl) {
      reel.shortUrlForSharing = await calculateShortUrl(CDN + reel.reelUrl);
    }
    return sendResponse(
      res,
      true,
      200,
      "Reel details found successfully.",
      reel
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getReelDetails internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getGlobalTeamPlayers
 * @description            Get all players of teams of logged in user.
 * @returns {[Object]}
 */
exports.getGlobalTeamPlayers = async (req, res, next) => {
  try {
    let limit = parseInt(req.query.limit);
    let page = parseInt(req.query.page);
    let skipData = limit * (page - 1);
    let check = await ProfileModel.findById(req.user.id).lean();
    if (!check) {
      return sendResponse(res, false, 404, "User not found.");
    }
    let defaultTeam = check?.selectedTeam;
    let teamIds = [mongoose.Types.ObjectId(defaultTeam)];
    if (req.query.teamIds) {
      teamIds = req.query.teamIds.split(",");
      teamIds = teamIds.map((teamId) => mongoose.Types.ObjectId(teamId));
    }

    let nameFilter = {};
    if (req.query.name) {
      nameFilter = {
        $or: [
          {
            "memberId.name": {
              $regex: "^" + req.query.name,
              $options: "i",
            },
          },
          {
            "memberId.jerseryNo": {
              $regex: "^" + req.query.name,
              $options: "i",
            },
          },
        ],
      };
    }

    let pipeline = [
      {
        $match: {
          isDeleted: false,
          teamId: { $in: teamIds },
          $or: [{ role: "player" }, { role: "guestPlayer" }],
          status: { $in: ["Pending", "Accepted"] },
        },
      },
      {
        $lookup: {
          from: "profiles", // table change
          localField: "profileId",
          foreignField: "_id",
          as: "result",
          pipeline: [
            {
              $project: {
                _id: 1,
                phone: 1,
                firstName: 1,
                lastName: 1,
                profileImage: 1,
                gender: 1,
                name: { $concat: ["$firstName", " ", "$lastName"] },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$result",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teamId",
          foreignField: "_id",
          as: "teamName",
        },
      },
      {
        $unwind: {
          path: "$teamName",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: 1,
          memberId: {
            _id: { $ifNull: ["$result._id", "$_id"] },
            name: { $ifNull: [{ $ifNull: ["$result.name", "$name"] }, ""] },
            profileImage: { $ifNull: ["$result.profileImage", ""] },
            teamName: { $ifNull: ["$teamName.name", ""] },
            teamId: { $ifNull: ["$teamName._id", ""] },
          },
          jersey: 1,
        },
      },
      {
        $addFields: {
          "memberId.jerseryNo": {
            $cond: {
              if: { $eq: ["$memberId.name", ""] },
              then: "$jersey",
              else: "",
            },
          },
        },
      },
      {
        $unset: ["jersey"],
      },
      { $group: { _id: "$memberId._id", doc: { $first: "$$ROOT" } } },
      {
        $replaceRoot: { newRoot: "$doc" },
      },
      {
        $match: nameFilter,
      },
      {
        $sort: {
          "memberId.name": 1,
        },
      },
    ];
    let result = await TeamRoleModel.aggregate(pipeline);

    if (page) pipeline.push({ $skip: skipData });
    if (limit) pipeline.push({ $limit: limit });
    let resultAsPerPagination = await TeamRoleModel.aggregate(pipeline);
    return sendResponse(
      res,
      true,
      200,
      "Players fetched successfully.",
      resultAsPerPagination,
      result.length
    );
  } catch (error) {
    logger.error(
      "clipbuilder.controller.getGlobalTeamPlayers internal error:",
      { error }
    );
    next(error);
  }
};

/**
 * @method uploadMusic
 * @description            Upload music for reels.
 * @returns {Object}
 */
exports.uploadMusic = async (req, res, next) => {
  try {
    const createdBy = req.user.id;
    const { name, artist, musicURL, thumbnail, duration } = req.body;
    if (!name) {
      return sendResponse(res, false, 422, "Name is required field.");
    }
    if (!musicURL) {
      return sendResponse(res, false, 422, "Music URL is required field.");
    }

    const findMusicWithName = await MusicLibraryModel.find({
      name: new RegExp(`^${name}$`, "i"),
    }).lean();

    if (findMusicWithName.length > 0) {
      return sendResponse(
        res,
        true,
        200,
        "Music exists already.",
        findMusicWithName[0]
      );
    }
    const music = await MusicLibraryModel.create({
      name,
      artist,
      musicURL,
      thumbnail,
      duration,
      createdBy,
    });
    return sendResponse(res, true, 200, "Music uploaded successfully.", music);
  } catch (error) {
    logger.error("clipbuilder.controller.uploadMusic internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method deleteAllClips
 * @description            Delete all clips.
 */
exports.deleteAllClips = async (req, res, next) => {
  try {
    if (!req.query.reelId && !req.query.userId) {
      return sendResponse(
        res,
        false,
        422,
        "ReelId or userId is required field."
      );
    }

    let reelId;
    if (req.query.reelId) {
      reelId = req.query.reelId;
    }

    if (req.query.userId) {
      reelId = await ReelModel.findOne({
        status: "In Process",
        createdById: req.query.userId,
      }).select("_id");
      if (!reelId) {
        return sendResponse(
          res,
          false,
          404,
          "No in process reel found for given user!"
        );
      }
      reelId = reelId._id;
    }

    let reel = await ReelModel.findById(reelId);
    if (!reel) {
      return sendResponse(res, false, 404, "No reel found!");
    }
    await ClipModel.deleteMany({ reelId });
    await ReelModel.deleteOne({ _id: reelId });
    return sendResponse(res, true, 200, "All clips deleted successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.deleteAllClips internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getGameFilmList
 * @description         Get game films list (primary document and array of videos)
 * @returns {Object}
 */
exports.getGameFilmListv7 = async (req, res, next) => {
  try {
    if (!req.query.gameId) {
      return sendResponse(res, false, 404, "Game Id is required.");
    }

    if (!req.query.teamId) {
      return sendResponse(res, false, 404, "Team Id is required.");
    }

    let data = {
      gameId: req.query.gameId,
      limit: req.query.limit,
      page: req.query.page,
      teamId: req.query.teamId,
    };
    let filmList = await exports.GameFilmListv7(data, res);
    return sendResponse(
      res,
      true,
      200,
      "Game films get successfully.",
      filmList,
      filmList.videos.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getGameFilmListv7 internal error:", {
      error,
    });
    next(error);
  }
};

exports.GameFilmListv7 = async (data, res) => {
  try {
    let checkGameExists = await ScheduleGameModel.findById(data.gameId);
    if (!checkGameExists) {
      return sendResponse(res, false, 404, "Game not found!");
    }
    let gameTeams = checkGameExists.teams;
    gameTeams = gameTeams.map((team) => mongoose.Types.ObjectId(team.teamid));
    let limit = data.limit ? parseInt(data.limit) : 100;
    let page = data.page ? parseInt(data.page) : 1;
    let skipData = limit * (page - 1);
    let pipeline = [];
    let pipelineForPrimaryDoc = [];
    let primaryDoc = {};
    let checkPrimaryVideo = [];
    let checkIfPrimary = await ScheduleGameModel.findOne({
      _id: mongoose.Types.ObjectId(data.gameId),
    }).select("teamsDetails");
    let videoUrl = "";
    if (checkIfPrimary) {
      if (
        checkIfPrimary?.teamsDetails[0]?.teamId?.toString() ==
        data.teamId?.toString()
      ) {
        videoUrl = checkIfPrimary?.teamsDetails[0]?.videoUrl;
      } else {
        videoUrl = checkIfPrimary?.teamsDetails[1]?.videoUrl;
      }
      pipelineForPrimaryDoc.push(
        {
          $match: {
            calendarEventId: mongoose.Types.ObjectId(data.gameId),
            videoUrl: videoUrl,
          },
        },
        ...makeLookupVideoDetailsPipelineStages(
          checkGameExists.eventid,
          gameTeams
        )
      );

      checkPrimaryVideo = await VideoModel.aggregate(pipelineForPrimaryDoc);
    }

    if (checkPrimaryVideo.length > 0) {
      primaryDoc = checkPrimaryVideo[0];
    }
    pipeline.push(
      {
        $match: { calendarEventId: mongoose.Types.ObjectId(data.gameId) },
      },
      ...makeLookupVideoDetailsPipelineStages(
        checkGameExists.eventid,
        gameTeams
      )
    );

    let videos = await VideoModel.aggregate(pipeline);

    // if primaryDoc doesn't exist then first video made primary
    if (Object.keys(primaryDoc).length == 0) {
      primaryDoc = videos[videos.length - 1];
    }

    pipeline.push(
      {
        $skip: skipData,
      },
      {
        $limit: limit,
      }
    );

    videos = await VideoModel.aggregate(pipeline);
    let result = { primaryDoc, videos };
    return result;
  } catch (error) {
    logger.error("clipbuilder.controller.getGameFilmListv7 internal error:", {
      error,
    });
    throw new Error(error);
  }
};

exports.getGameFilmList = async (req, res, next) => {
  try {
    if (!req.query.gameId) {
      return sendResponse(res, false, 404, "Game Id is required.");
    }
    let data = {
      gameId: req.query.gameId,
      limit: req.query.limit,
      page: req.query.page,
    };
    let filmList = await exports.GameFilmList(data, res);
    return sendResponse(
      res,
      true,
      200,
      "Game films get successfully.",
      filmList,
      filmList.videos.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getGameFilmList internal error:", {
      error,
    });
    next(error);
  }
};

exports.GameFilmList = async (data, res) => {
  try {
    let checkGameExists = await ScheduleGameModel.findById(data.gameId);
    if (!checkGameExists) {
      return sendResponse(res, false, 404, "Game not found!");
    }
    let gameTeams = checkGameExists.teams;
    gameTeams = gameTeams.map((teams) => mongoose.Types.ObjectId(teams.teamid));
    let limit = data.limit ? parseInt(data.limit) : 100;
    let page = data.page ? parseInt(data.page) : 1;
    let skipData = limit * (page - 1);
    let pipeline = [];
    let pipelineForPrimaryDoc = [];
    let primaryDoc = {};
    let checkPrimaryVideo = [];
    let checkIfPrimary = await ScheduleGameModel.findOne({
      _id: mongoose.Types.ObjectId(data.gameId),
      "teamsDetails.0.videoUrlStatus": true,
    }).select("teamsDetails");

    let videoUrl = "";
    if (checkIfPrimary) {
      videoUrl = checkIfPrimary.teamsDetails[0].videoUrl;

      pipelineForPrimaryDoc.push(
        {
          $match: {
            calendarEventId: mongoose.Types.ObjectId(data.gameId),
            videoUrl: videoUrl,
          },
        },
        ...makeLookupVideoDetailsPipelineStages(
          checkGameExists?.eventid,
          gameTeams
        )
      );

      checkPrimaryVideo = await VideoModel.aggregate(pipelineForPrimaryDoc);
    }

    if (checkPrimaryVideo.length > 0) {
      primaryDoc = checkPrimaryVideo[0];
    }
    pipeline.push(
      {
        $match: { calendarEventId: mongoose.Types.ObjectId(data.gameId) },
      },
      ...makeLookupVideoDetailsPipelineStages(
        checkGameExists.eventid,
        gameTeams
      )
    );

    let videos = await VideoModel.aggregate(pipeline);

    // if primaryDoc doesn't exist then first video made primary
    if (Object.keys(primaryDoc).length == 0) {
      primaryDoc = videos[videos.length - 1];
    }

    pipeline.push(
      {
        $skip: skipData,
      },
      {
        $limit: limit,
      }
    );

    videos = await VideoModel.aggregate(pipeline);
    let result = { primaryDoc, videos };
    return result;
  } catch (error) {
    logger.error("clipbuilder.controller.GameFilmList internal error:", {
      error,
    });
    throw new Error(error);
  }
};

/**
 * @method deleteVideo
 * @description          Delete a video from database (later on make soft delete)
 */
exports.deleteVideo = async (req, res, next) => {
  try {
    let updatedData = {};
    if (!req.query.videoId) {
      return sendResponse(res, false, 422, "Video Id is required.");
    }
    updatedData["teamsDetails.$.videoUrl"] = "";
    updatedData["teamsDetails.$.videoUrlStatus"] = false;
    updatedData["teamsDetails.$.isVideoConfirmed"] = false;
    const getCalendarEventId = await VideoModel.findById(req.query.videoId)
      .lean()
      .select(["calendarEventId", "videoUrl"]);
    if (!getCalendarEventId) {
      return sendResponse(res, false, 404, "Video not found.");
    }

    const getScheduleData = await ScheduleGameModel.findById(
      getCalendarEventId.calendarEventId
    )
      .lean()
      .select(["teamsDetails"]);

    if (
      getScheduleData &&
      getCalendarEventId.videoUrl === getScheduleData.teamsDetails[0].videoUrl
    ) {
      await ScheduleGameModel.updateOne(
        {
          _id: getCalendarEventId.calendarEventId,
          "teamsDetails.teamId": {
            $in: [getScheduleData.teamsDetails[0].teamId],
          },
        },
        {
          $set: {
            ...updatedData,
            liveStreamRecordedBy: [],
          },
        }
      );
    }

    if (
      getScheduleData &&
      getCalendarEventId.videoUrl === getScheduleData.teamsDetails[1].videoUrl
    ) {
      await ScheduleGameModel.updateOne(
        {
          _id: getCalendarEventId.calendarEventId,
          "teamsDetails.teamId": {
            $in: [getScheduleData.teamsDetails[1].teamId],
          },
        },
        {
          $set: {
            ...updatedData,
            liveStreamRecordedBy: [],
          },
        }
      );
    }

    const result = await VideoModel.findOneAndDelete({
      _id: req.query.videoId,
    });
    if (result)
      return sendResponse(
        res,
        true,
        200,
        "Video deleted successfully.",
        result,
        1
      );
    return sendResponse(res, false, 404, "Video not found.");
  } catch (error) {
    logger.error("clipbuilder.controller.deleteVideo internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method makePrimaryVideo
 * @description          Make a video primary
 */
exports.makePrimaryVideov7 = async (req, res, next) => {
  try {
    let updateData = {};
    if (!req.query.videoId) {
      return sendResponse(res, false, 422, "Video Id is required.");
    }

    let video = await VideoModel.findById(req.query.videoId);
    if (!video) {
      return sendResponse(res, false, 404, "Video not found.");
    }
    updateData["teamsDetails.$.videoUrl"] = video.videoUrl;
    updateData["teamsDetails.$.videoUrlStatus"] = true;
    updateData["teamsDetails.$.isVideoConfirmed"] = true;
    let game = await ScheduleGameModel.findOneAndUpdate(
      {
        _id: video.calendarEventId,
        "teamsDetails.teamId": {
          $in: [mongoose.Types.ObjectId(req.query.teamId)],
        },
      },
      {
        $set: {
          ...updateData,
        },
      },
      { new: true }
    );

    if (!game) {
      return sendResponse(res, false, 404, "Game not found.");
    }
    return sendResponse(res, true, 200, "Video made primary successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.makePrimaryVideov7 internal error:", {
      error,
    });
    next(error);
  }
};

exports.makePrimaryVideo = async (req, res, next) => {
  try {
    if (!req.query.videoId) {
      return sendResponse(res, false, 422, "Video Id is required.");
    }

    let video = await VideoModel.findById(req.query.videoId);
    if (!video) {
      return sendResponse(res, false, 404, "Video not found.");
    }

    let videoUrl = video.videoUrl;

    let game = await ScheduleGameModel.findOneAndUpdate(
      { _id: video.calendarEventId },
      {
        $set: {
          "teamsDetails.0.videoUrl": videoUrl,
          "teamsDetails.0.videoUrlStatus": true,
        },
      },
      { new: true }
    );

    if (!game) {
      return sendResponse(res, false, 404, "Game not found.");
    }
    return sendResponse(res, true, 200, "Video made primary successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.makePrimaryVideo internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method uploadThumbnail
 * @description          Upload thumbnail for a video
 */
exports.uploadThumbnail = async function (req, res, next) {
  try {
    if (!req.files) {
      return sendResponse(res, false, 400, "File not selected.");
    }

    if (!req.body.videoId) {
      return sendResponse(res, false, 422, "Video Id is required.");
    }

    const file = req.files.file;
    let data = await save(file, "thumbnail");
    let checkVideo = await VideoModel.findOne({ _id: req.body.videoId });
    if (checkVideo) {
      // save data to db
      await VideoModel.findOneAndUpdate(
        { _id: req.body.videoId },
        {
          $set: {
            thumbnailURL: data,
          },
        }
      );

      return sendResponse(res, true, 200, "Uploaded successfully.", data);
    }

    let checkReel = await ReelModel.findOne({ _id: req.body.videoId });
    if (checkReel) {
      await ReelModel.findOneAndUpdate(
        { _id: req.body.videoId },
        {
          $set: {
            thumbnailURL: data,
          },
        }
      );
      return sendResponse(res, true, 200, "Uploaded successfully.", data);
    }

    return sendResponse(res, false, 404, "No video or reel found.");
  } catch (error) {
    logger.error("clipbuilder.controller.uploadThumbnail internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method getAllReelsOfAGame
 * @description            Get all reels of a game
 * @param {objectid} gameId  Id of a game whose reels are to be fetched
 * @returns {Object}
 */
exports.getAllReelsOfAGame = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!isValidObjectId(req.query.gameId)) {
      return sendResponse(res, false, 422, "Game Id is required.");
    }
    const calendarEventId = mongoose.Types.ObjectId(req.query.gameId);
    const reels = await StatsModel.aggregate([
      {
        $match: {
          calendarEventId,
        },
      },
      {
        $lookup: {
          from: "clips",
          localField: "_id",
          foreignField: "statId",
          as: "clip",
          pipeline: [
            {
              $match: {
                reelId: {
                  $exists: true,
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$clip",
        },
      },
      {
        $project: {
          clip: 1,
          calendarEventId: 1,
        },
      },
      {
        $group: {
          _id: "$clip.reelId",
        },
      },
      {
        $lookup: {
          from: "clips",
          localField: "_id",
          foreignField: "reelId",
          as: "allClips",
          pipeline: [
            {
              $lookup: {
                from: "stats",
                localField: "statId",
                foreignField: "_id",
                as: "stats",
              },
            },
            {
              $unwind: "$stats",
            },
            {
              $match: {
                "stats.calendarEventId": {
                  $ne: calendarEventId,
                },
              },
            },
          ],
        },
      },
      {
        $match: {
          allClips: [],
        },
      },
      {
        $lookup: {
          from: "reels",
          localField: "_id",
          foreignField: "_id",
          as: "reel",
          pipeline: [...completedStatusForReel()],
        },
      },
      {
        $unwind: {
          path: "$reel",
        },
      },
      {
        $replaceRoot: {
          newRoot: "$reel",
        },
      },
      ...pipelineForGettingReelsWithCreatorInfo(skipData, limit),
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Reels of game fetched successfully.",
      reels,
      reels.length
    );
  } catch (error) {
    logger.error("clipbuilder.controller.getAllReelsOfAGame internal error:", {
      error,
    });
    next(error);
  }
};

exports.reelCompletedNotification = async (req, res, next) => {
  try {
    const name = req.body?.eager[0]?.transformation;
    const reelUrl = req.body?.eager[0]?.secure_url;
    const reelId = name.slice(2, 26);
    await triggerPnForReel(reelUrl, reelId);
    return sendResponse(res, true, 200, "Reels of game fetched successfully.");
  } catch (error) {
    logger.error(
      "clipbuilder.controller.reelCompletedNotification internal error:",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method lambdaReelGeneration
 * @description          Generate a reel using lambda
 */
exports.lambdaReelGeneration = async function (req, res, next) {
  try {
    const reelId = isValidObjectId(req.query.reelId) ? req.query.reelId : null;
    if (!reelId) {
      return sendResponse(res, false, 404, "reeId is incorrect.");
    }
    const filter = { _id: mongoose.Types.ObjectId(reelId) };
    const details = await getReelDetails(filter);
    if (details.length == 0) {
      return sendResponse(res, false, 404, "Reel details not found.");
    }
    // handled game video not found
    if (!details[0].clipDetails || details[0].clipDetails.length == 0) {
      return sendResponse(res, false, 404, "Clips not found.");
    }
    const reelDuration = details[0].totalDuration;
    if (parseFloat(reelDuration) > 300) {
      return sendResponse(
        res,
        false,
        400,
        "Reel cannot be more than five minutes."
      );
    }
    let gameIds = new Set();
    const data = details[0].clipDetails.map((x) => {
      x.clipUrl = decodeURIComponent(x.videoURL);
      x.clipStart = x.start;
      gameIds.add(x.gameId);
      return x;
    });
    const reelName = `${reelId}_${Date.now()}`;
    const reelUrl = `reels/${reelName}.mp4`;
    const thumbnailURL = `thumbnail/${reelName}.png`;
    const invokeData = {
      reelName,
      clips: data,
      reelUrl,
    };
    if (details[0].musicLibraryId) {
      const musicDetails = await MusicLibraryModel.findById(
        details[0].musicLibraryId
      ).lean();
      if (musicDetails) {
        invokeData.musicUrl = decodeURIComponent(musicDetails.musicURL);
      }
    }

    const shortUrlForSharing =
      (await calculateShortUrl(CDN + reelUrl)) || CDN + reelUrl;
    invokeClipVideo(
      "clipVideo",
      invokeData,
      reelUrl,
      reelId,
      shortUrlForSharing
    );
    const update = {
      $set: {
        reelUrl,
        thumbnailURL,
        duration: details[0].totalDuration,
        status: "Generating",
        calendarEventIds: [...gameIds],
      },
    };

    if (req.query.name) {
      update["$set"].name = req.query.name;
    }
    const teamVisibility = Array.isArray(req.body.teamVisibility)
      ? req.body.teamVisibility.filter(isValidObjectId)
      : undefined;
    if (teamVisibility) {
      update["$set"].teamVisibility = teamVisibility;
    }
    await ReelModel.findOneAndUpdate(filter, update, {
      new: true,
    });

    // updating the status

    await ClipModel.updateMany(
      { reelId: filter._id },
      {
        $set: {
          isReelGenerated: true,
        },
      }
    );

    // add Award
    addAward({
      fanId: req.user.id,
      activityName: "TeamReelAddition",
      videoId: reelId,
    });

    details[0].numberOfClips = details[0].clipDetails.length;
    return sendResponse(
      res,
      true,
      200,
      "Reel made successfully.",
      {
        reelName: req.query.name,
        result: reelUrl,
        shortUrlForSharing,
        cloudinaryReelUrl: reelUrl,
        reelId: req.query.reelId,
        thumbnailURL: "",
        details,
      },
      1
    );
  } catch (error) {
    logger.error(
      "clipbuilder.controller.lambdaReelGeneration internal error:",
      { error }
    );
    next(error);
  }
};

/**
 * @method confirmReel
 * @description            Confirm or cancel reel
 * @returns {Object}
 */
exports.confirmReel = async (req, res, next) => {
  try {
    const reelId = isValidObjectId(req.body.reelId)
      ? req.body.reelId
      : undefined;
    if (!reelId) {
      return sendResponse(res, false, 404, "Reel Id is required.");
    }
    if (!req.body.status) {
      return sendResponse(res, false, 404, "Status is required.");
    }

    const status = req.body.status == "Confirm" ? "Completed" : "In Process";

    let reel = await ReelModel.findById(reelId).lean();
    if (!reel) {
      return sendResponse(res, false, 404, "Reel not found!");
    }
    let fanDetails = {};
    if (status == "Completed") {
      reel = await ReelModel.findByIdAndUpdate(
        reelId,
        {
          status,
          duration: req.body.duration,
          thumbnailURL: req.body.thumbnailURL,
        },
        { new: true }
      ).lean();

      fanDetails = await addAward({
        fanId: req.user.id,
        activityName: "TeamReelAddition",
        videoId: reelId,
      });
    } else {
      deleteObject(reel.reelUrl);
    }
    return sendResponse(
      res,
      true,
      200,
      "Status updated.",
      {
        reelName: reel.name,
        result: reel.reelUrl,
        reelId: reelId,
      },
      1,
      fanDetails
    );
  } catch (error) {
    logger.error("clipbuilder.controller.confirmReel internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @method deleteDraftClips
 * @param {ObjectId} reeId
 * @description            Delete all draft clips if reel not updated.
 */
exports.deleteDraftClips = async (req, res, next) => {
  try {
    if (!req.query.reelId) {
      return sendResponse(res, false, 422, "ReelId is required field.");
    }

    let reel = await ReelModel.findById(req.query.reelId);
    if (!reel) {
      return sendResponse(res, false, 404, "No reel found!");
    }
    await ClipModel.deleteMany({
      reelId: req.query.reelId,
      isReelGenerated: false,
    });
    return sendResponse(res, true, 200, "All clips deleted successfully.");
  } catch (error) {
    logger.error("clipbuilder.controller.deleteAllClips internal error:", {
      error,
    });
    next(error);
  }
};
