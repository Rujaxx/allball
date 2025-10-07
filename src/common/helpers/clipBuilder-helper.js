const logger = require("../../../app-config/utills/winston.util");
const { convertHMSToSeconds } = require("./time-format");
const { makeLookup } = require("./mongo-utils");
const FcmNotification = require("../../v7/helpers/fcmNotification");
const ReelModel = require("../../../src/v7/modules/clipBuilder/reel.model");
const ProfileModel = require("../../../src/v7/modules/profile/profile.modal");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { capitalizeFirstLetter } = require("./string-utils");
const { getTeamRolesToSendPN } = require("../modules/teams/team-helpers");
const mongoose = require("mongoose");
const config = {
  region: process.env.S3_BUCKET_REGION,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
};
const client = new LambdaClient(config);

const { CDN } = require("../../v7/config/constants");
/**
 *
 * @param {Date} gameSeconds
 * @param {object} videoMetaData
 * @returns {number} pauseDuration returns total seconds of pause just before stat
 */
const fetchPauseIntervals = (gameSeconds, videoMetaData) => {
  try {
    const arrPausedDurations = videoMetaData.videoPauses
      .filter((videoPause) => {
        if (videoPause.resumeRealTime) {
          return gameSeconds >= new Date(videoPause.resumeRealTime);
        }
      })
      .map((videoPause) => {
        if (videoPause.pauseRealTime && videoPause.resumeRealTime) {
          return Math.max(
            0,
            (new Date(videoPause.resumeRealTime) -
              new Date(videoPause.pauseRealTime)) /
              1000
          );
        } else {
          return 0;
        }
      });
    return arrPausedDurations.reduce((acc, val) => acc + val, 0);
  } catch (error) {
    logger.error("common.helpers.clipbuilder-helper.fetchPauseIntervals:", {
      error,
    });
  }
};

/**
 *
 * @param {object} stat    - stat object
 * @returns {object}  updatedRecordingSeconds returns updated recording seconds of stat after considering pause times
 */
exports.updateRecordingSeconds = (stat) => {
  try {
    let pauseDuration = 0;

    let { gameSeconds } = stat;
    const { videoMetadata, isLocalySaved, type, videoLength } = stat.videoData;
    let updatedRecordingSeconds = 0;
    const duration = convertHMSToSeconds(videoLength);

    // if video doesn't have metadata return zero to match IOS behaviour
    if (!videoMetadata) {
      return {
        recordingSeconds: updatedRecordingSeconds,
        pauseDuration,
      };
    }
    if (videoMetadata?.videoStartTime) {
      const videoStartTime = new Date(videoMetadata.videoStartTime);
      const videoStopTime = new Date(videoMetadata.videoStopTime);
      gameSeconds = new Date(gameSeconds);
      updatedRecordingSeconds = (gameSeconds - videoStartTime) / 1000;
      const isLiveStreamVideo = type == "live" && isLocalySaved == false;
      if (isLiveStreamVideo) {
        updatedRecordingSeconds =
          updatedRecordingSeconds > duration
            ? duration
            : updatedRecordingSeconds;
        return {
          recordingSeconds: updatedRecordingSeconds,
          pauseDuration: 0,
        };
      }

      if (
        !isTimeWithinDateRange(gameSeconds, videoStartTime, videoStopTime) &&
        gameSeconds > videoStopTime
      ) {
        return {
          recordingSeconds: duration,
          pauseDuration: null,
        };
      }
      if (videoMetadata?.videoPauses?.length > 0) {
        pauseDuration = fetchPauseIntervals(gameSeconds, videoMetadata);
        for (const pause of videoMetadata.videoPauses) {
          if (
            isTimeWithinDateRange(
              gameSeconds,
              pause.pauseRealTime,
              pause.resumeRealTime
            )
          ) {
            pauseDuration +=
              (new Date(gameSeconds) - new Date(pause.pauseRealTime)) / 1000;
          }
        }

        updatedRecordingSeconds -= pauseDuration;
      }
    }
    updatedRecordingSeconds =
      updatedRecordingSeconds > duration ? duration : updatedRecordingSeconds;
    return {
      recordingSeconds: updatedRecordingSeconds,
      pauseDuration,
    };
  } catch (error) {
    logger.error(
      "common.helpers.clipBuilder-helper.updateRecordingSeconds.helper internal error:",
      { error }
    );
    return {
      recordingSeconds: 0,
      pauseDuration: 0,
    };
  }
};

/**
 *
 * @param {number} skipData
 * @param {number} limit
 * @returns {Array} - pipeline for sort, skip , limit and fetching reel creator information
 */
exports.pipelineForGettingReelsWithCreatorInfo = (skipData, limit) => {
  return [
    {
      $sort: { createdAt: -1 },
    },
    { $skip: skipData },
    { $limit: limit },
    {
      $lookup: {
        from: "profiles",
        localField: "createdById",
        foreignField: "_id",
        as: "creatorName",
      },
    },
    {
      $unwind: "$creatorName",
    },
    {
      $addFields: {
        nameOfCreator: "$creatorName.name",
      },
    },
    {
      $unset: ["creatorName"],
    },
    {
      $addFields: {
        likes: { $size: { $ifNull: ["$likes", []] } },
        minDate: { $ifNull: ["$minDate", ""] },
        maxDate: { $ifNull: ["$maxDate", ""] },
        duration: { $ifNull: ["$duration", ""] },
        CDN: CDN,
      },
    },
  ];
};

/**
 *
 * @returns {Array} - pipeline for completed reels
 */
exports.completedStatusForReel = () => {
  return [
    {
      $match: { $or: [{ status: "Completed" }, { status: "Editing" }] },
    },
  ];
};

/**
 * Checks if a given time falls within a specified date range.
 * @param {string | number | Date} time - The time to check, in string, number, or Date format.
 * @param {string | number | Date} startDateString - The start date of the date range, in string, number, or Date format.
 * @param {string | number | Date} endDateString - The end date of the date range, in string, number, or Date format.
 * @returns {boolean} Returns true if the time falls within the specified date range, otherwise false.
 */
function isTimeWithinDateRange(time, startDateString, endDateString) {
  const startTime = new Date(startDateString);
  const endTime = new Date(endDateString);
  const timeToCheck = new Date(time);

  return startTime <= timeToCheck && timeToCheck <= endTime;
}

/**
 * Converts a number to have only one decimal place.
 * @param {number} number - The number to convert.
 * @returns {number} Returns the number with only one decimal place (Number is neither rounded off nor it is floored or ceiled).
 */
exports.toOneDecimalPlaces = (number) => {
  try {
    const splitNumber = number.toString().split(".");
    const value = splitNumber[0] + "." + (splitNumber[1]?.slice(0, 1) || 0);
    return parseFloat(value);
  } catch (error) {
    logger.error(
      "common.helpers.clipbuilder-helper.toOneDecimalPlaces internal error:",
      {
        error,
      }
    );
  }
};

/**
 * @param {string} teamIds - The teamIds to match.
 * @returns {Array} - pipeline for matched team reels
 */
exports.matchReelsTeamId = (teamIds) => {
  return [
    makeLookup("clips", "_id", "reelId", "clips", {
      pipeline: [
        makeLookup("stats", "statId", "_id", "stats", {
          pipeline: [
            {
              $match: {
                teamId: { $in: teamIds },
              },
            },
          ],
        }),
        {
          $match: {
            stats: {
              $ne: [],
            },
          },
        },
      ],
    }),
    { $match: { "clips.stats": { $ne: [] } } },
    { $unset: ["clips"] },
  ];
};

/**
 * Retrieves details of reel based on reel Id.
 * @param {Object} filter - The filter for reel Id.
 * @returns {Promise<Array>} A promise that resolves to an array containing reel details.
 */
exports.getReelDetails = async (filter) => {
  return await ReelModel.aggregate([
    {
      $match: filter,
    },
    {
      $lookup: {
        from: "clips",
        localField: "_id",
        foreignField: "reelId",
        as: "clipDetails",
        pipeline: [
          {
            $match: {
              $or: [{ isEnabled: true }, { isEnabled: { $exists: false } }],
            },
          },
          {
            $lookup: {
              from: "stats",
              localField: "statId",
              foreignField: "_id",
              as: "statInfo",
              pipeline: [
                {
                  $project: {
                    calendarEventId: 1,
                    createdAt: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: "$statInfo",
          },
          {
            $addFields: {
              gameId: "$statInfo.calendarEventId",
              statCreation: "$statInfo.createdAt",
            },
          },
          {
            $lookup: {
              from: "schedulegames",
              localField: "gameId",
              foreignField: "_id",
              as: "VideoUrl",
              pipeline: [
                {
                  $project: {
                    teamsDetails: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: "$VideoUrl",
          },
          {
            $addFields: {
              team1: { $arrayElemAt: ["$VideoUrl.teamsDetails", 0] },
              team2: { $arrayElemAt: ["$VideoUrl.teamsDetails", 1] },
            },
          },
          {
            $addFields: {
              trimmed1: { $split: ["$team1.videoUrl", "com/"] },
              trimmed2: { $split: ["$team2.videoUrl", "com/"] },
              clipUrlSplit: { $split: ["$clipUrl", "com/"] },
            },
          },
          {
            $addFields: {
              trimmedUrl1: {
                $arrayElemAt: ["$trimmed1", 1],
              },
              trimmedUrl2: {
                $arrayElemAt: ["$trimmed2", 1],
              },
              clipUrlTrimmed: { $arrayElemAt: ["$clipUrlSplit", 1] },
            },
          },
          {
            $project: {
              _id: 1,
              completeUrl: 1,
              gameId: 1,
              statCreation: 1,
              start: "$clipStart",
              clipEnd: 1,
              clipUrl: "$clipUrl",
              videoURL: {
                $ifNull: [
                  { $ifNull: ["$clipUrlTrimmed", "$trimmedUrl1"] },
                  "$trimmedUrl2",
                ],
              },
              duration: {
                $subtract: ["$clipEnd", "$clipStart"],
              },
              clipOrder: 1,
            },
          },
          {
            $sort: {
              clipOrder: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        clipDetails: 1,
        createdById: 1,
        _id: 1,
        musicLibraryId: 1,
        totalDuration: {
          $sum: "$clipDetails.duration",
        },
        minDate: {
          $ifNull: [
            "$minDate",
            {
              $min: "$clipDetails.statCreation",
            },
          ],
        },
        maxDate: {
          $ifNull: [
            "$maxDate",
            {
              $max: "$clipDetails.statCreation",
            },
          ],
        },
      },
    },
  ]);
};

/**
 *
 * @param {string} funcName
 * @param {string} payload
 * @returns
 */
exports.invokeClipVideo = async (
  funcName,
  payload,
  reelUrl,
  reelId,
  shortUrlForSharing
) => {
  const command = new InvokeCommand({
    FunctionName: funcName,
    Payload: JSON.stringify(payload),
    LogType: "Tail", // Optional: Get function execution logs
  });

  const { Payload, LogResult } = await client.send(command);
  const result = Buffer.from(Payload).toString();
  const logs = Buffer.from(LogResult, "base64").toString();
  const parseResult = JSON.parse(result);
  const status = parseResult.statusCode == 200 ? "success" : "failed";
  await this.triggerPnForReel(reelUrl, reelId, shortUrlForSharing, status);
  if (status == "success" && parseResult.data?.totalDuration) {
    ReelModel.findByIdAndUpdate(reelId, {
      $set: { duration: parseResult.data.totalDuration },
    }).exec();
  }
  return { result, logs };
};

exports.triggerPnForReel = async (
  reelUrl,
  reelId,
  shortUrlForSharing,
  status = "success"
) => {
  const reelDetails = await ReelModel.findById(reelId);
  if (!reelDetails) {
    logger.error(
      `common.helpers.clipbuilder-helper.triggerPnForReel: Weird reel not found! ${reelId}`
    );
    return;
  }
  reelDetails.status = "Completed";
  await reelDetails.save();
  const user = await ProfileModel.findById(reelDetails.createdById).populate({
    path: "accountId",
    select: ["fcmToken"],
  });
  const fcmToken = user?.accountId?.fcmToken;
  let message = `Awesome! Your reel ${reelDetails.name} is all set for a sneak peek! 🎬  Time to see how it looks before sharing it with the world. 🌎`;
  if (status !== "success") {
    message = `Your reel ${reelDetails.name} failed to generate, Please retry with different clips!`;
  }
  if (status == "success") {
    sendPNOnReelCreation(reelDetails.teamVisibility, reelDetails.createdById);
  }
  if (fcmToken) {
    FcmNotification(message, [fcmToken], {
      url: `allball://clipBuilder/completedReel`,
      type: "reelPreview",
      pnType: "highlight_reel",
      reelId,
      reelUrl,
      name: reelDetails.name,
      shortUrlForSharing: shortUrlForSharing || reelUrl,
      status,
    });
  }
};

exports.checkIfReelsExist = () => {
  return [
    {
      $lookup: {
        from: "stats",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "reelsData",
        pipeline: [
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
              calendarEventId: {
                $first: "$calendarEventId",
              },
            },
          },
          {
            $lookup: {
              from: "clips",
              let: { gameId: "$calendarEventId" },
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
                    $expr: {
                      $ne: ["$stats.calendarEventId", "$$gameId"],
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
              pipeline: [
                {
                  $match: {
                    $or: [{ status: "Completed" }, { status: "Editing" }],
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$reel",
            },
          },
        ],
      },
    },
    {
      $addFields: {
        reelsStatus: {
          $cond: {
            if: {
              $eq: ["$reelsData", []],
            },
            then: false,
            else: true,
          },
        },
      },
    },
  ];
};

/**
 * @method sendPNOnReelCreation
 * @description          Send reel creation PN to shared team members
 */

const sendPNOnReelCreation = async (teams, createdById) => {
  try {
    if (teams.length < 1) {
      return;
    }

    const allTeamMembers = await getTeamRolesToSendPN(
      {
        isDeleted: false,
        profileId: { $ne: new mongoose.Types.ObjectId(createdById) },
        teamId: {
          $in: teams.map((team) => mongoose.Types.ObjectId(team)),
        },
      },
      {
        $filter: {
          input: "$notificationPreferences",
          as: "setting",
          cond: {
            $eq: ["$$setting.pnType", "highlight_reel"],
          },
        },
      }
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
        FcmNotification(
          `🎥 Hi there! We've just released a new highlight reel showcasing the best moments on ${capitalizeFirstLetter(
            member.teamData.name
          )}. Click the link below to watch it! 🎥`,
          [member.fcmToken],
          {
            url: `allball://highlight_reel/${member.teamId.toString()}/${member.profileId.toString()}`,
            teamId: member.teamId.toString(),
            pnType: "highlight_reel",
            profileId: member.profileId.toString(),
            status: "success",
          }
        );
        notificationSendedTokens.push(member.fcmToken);
      }
    }

    return;
  } catch (err) {
    logger.error(
      "clipbuilder.controller.sendPNOnReelCreation internal error:",
      {
        err,
      }
    );
  }
};
