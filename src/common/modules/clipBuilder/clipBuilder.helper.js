const mongoose = require("mongoose");
const turl = require("turl");
const ClipModel = require("../../../v7/modules/clipBuilder/clip.model");
const logger = require("../../../../app-config/utills/winston.util");
const {
  teamRegisteredName,
} = require("../../../v7/helpers/teamRegisteredName.helper");
const {
  makeGroupFirst,
  makeSetArrayElem0,
} = require("../../helpers/mongo-utils");
const { CDN } = require("../../../v7/config/constants");

/**
 * Note that recordedBy and recordedById are in this response for compat
 * with older frontends, but the recorder field in the response includes
 * those and more.  We can remove recordedBy / recordedById eventually.
 *
 * Note that liveStreamChannelName and liveStreamStatus are taken from
 * the VideoModel, which is a change from earlier behavior.  These fields
 * used to come from the ScheduleGamesModel but that does not allow for
 * multiple users to stream the same game, so these fields were moved to
 * the VideoModel. We copy teamId over to liveStreamRecordedTeamId so that
 * it's in the location it used to be, even though that's redundant now.
 */
exports.makeLookupVideoDetailsPipelineStages = (eventId, gameTeams) => {
  return [
    {
      $lookup: {
        from: "profiles",
        localField: "recordedById",
        foreignField: "_id",
        as: "recorderDetails",
        pipeline: [
          {
            $project: {
              firstName: true,
              lastName: true,
              teamRoles: true,
              name: {
                $concat: ["$firstName", " ", "$lastName"],
              },
            },
          },
          {
            $lookup: {
              from: "teamroles",
              localField: "teamRoles",
              foreignField: "_id",
              as: "teamRoles",
              pipeline: [
                {
                  $project: {
                    teamId: true,
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      $addFields: {
        recordedBy: { $first: "$recorderDetails.name" },
        recorder: {
          _id: { $first: "$recorderDetails._id" },
          firstName: { $first: "$recorderDetails.firstName" },
          lastName: { $first: "$recorderDetails.lastName" },
          teamId: {
            $first: {
              $setIntersection: [
                { $first: "$recorderDetails.teamRoles.teamId" },
                [
                  mongoose.Types.ObjectId(gameTeams[0]),
                  mongoose.Types.ObjectId(gameTeams[1]),
                ],
              ],
            },
          },
        },
      },
    },
    {
      $unset: [
        "userDetails",
        "recorderDetails",
        "videoResolution",
        "userConfirmedStatus",
        "__v",
      ],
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
        views: { $ifNull: ["$views", 0] },
        thumbnailFirst: {
          $arrayElemAt: [{ $split: ["$videoUrl", "com/"] }, 1],
        },
      },
    },
    {
      $addFields: {
        liveStreamRecordedTeamId: "$teamId",
      },
    },
    {
      $lookup: {
        from: "teams",
        let: { eventId: mongoose.Types.ObjectId(eventId) },
        localField: "liveStreamRecordedTeamId",
        foreignField: "_id",
        as: "teamData",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              name: {
                $ifNull: ["$eventRegisterData.registeredName", "$name"],
              },
              logo: 1,
            },
          },
        ],
      },
    },
    makeSetArrayElem0("teamData"),
    {
      $lookup: {
        from: "eventregistrations",
        as: "firstTeamRegisteredOrNot",
        pipeline: [
          {
            $match: {
              event: mongoose.Types.ObjectId(eventId),
              isDeleted: false,
              team: gameTeams[0],
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$firstTeamRegisteredOrNot",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "eventregistrations",
        as: "secondTeamRegisteredOrNot",
        pipeline: [
          {
            $match: {
              event: mongoose.Types.ObjectId(eventId),
              isDeleted: false,
              team: gameTeams[1],
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$secondTeamRegisteredOrNot",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "teams",
        as: "teamDetails",
        pipeline: [
          {
            $match: {
              _id: mongoose.Types.ObjectId(gameTeams[0]),
              isDelete: false,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamDetails",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "teams",
        as: "teamDetailsOfSecondTeam",
        pipeline: [
          {
            $match: {
              _id: mongoose.Types.ObjectId(gameTeams[1]),
              isDelete: false,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamDetailsOfSecondTeam",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        teamName: {
          $ifNull: [
            "$firstTeamRegisteredOrNot.registeredName",
            "$teamDetails.name",
          ],
        },
        teamLogo: { $ifNull: ["$teamDetails.logo", ""] },
        secondTeamName: {
          $ifNull: [
            "$secondTeamRegisteredOrNot.registeredName",
            "$teamDetailsOfSecondTeam.name",
          ],
        },
        secondTeamLogo: { $ifNull: ["$teamDetailsOfSecondTeam.logo", ""] },
        registeredTeamName: {
          $ifNull: ["$firstTeamRegisteredOrNot.registeredName", ""],
        },
        registeredTeamNameForSecondTeam: {
          $ifNull: ["$secondTeamRegisteredOrNot.registeredName", ""],
        },
        firstTeamId: {
          $ifNull: ["$teamDetails._id", "NA"],
        },
        secondTeamId: {
          $ifNull: ["$teamDetailsOfSecondTeam._id", "NA"],
        },
        videoType: {
          $cond: {
            if: { $eq: ["$isLocalySaved", true] },
            then: "HD",
            else: "recorded",
          },
        },
        videoRecordedTeamName: {
          $ifNull: ["$teamData.name", ""],
        },
      },
    },
    {
      $unset: [
        "firstTeamRegisteredOrNot",
        "secondTeamRegisteredOrNot",
        "thumbnailFirst",
        "liveStreamDetails",
        "eventRegisteredOrNot",
        "teamDetails",
        "teamDetailsOfSecondTeam",
      ],
    },
    {
      $group: {
        _id: "$_id",
        ...makeGroupFirst([
          "calendarEventId",
          "recordedById",
          "teamIds",
          "videoUrl",
          "videoLength",
          "type",
          "isDefault",
          "isLocalySaved",
          "views",
          "thumbnailURL",
          "createdAt",
          "updatedAt",
          "recordedBy",
          "recorder",
          "isLive",
          "liveStreamChannelName",
          "liveStreamStatus",
          "teamName",
          "teamLogo",
          "secondTeamName",
          "secondTeamLogo",
          "registeredTeamName",
          "registeredTeamNameForSecondTeam",
          "firstTeamId",
          "secondTeamId",
          "videoType",
          "status",
          "videoRecordedTeamName",
        ]),
        videoRecordedTeamId: {
          $first: "$liveStreamRecordedTeamId",
        },
      },
    },
    this.getCDNVideoUrl(),
    {
      $sort: {
        createdAt: -1,
      },
    },
  ];
};

/**
 * createOnlyIfUnique - Creates or updates clips in the database only if they are unique.
 * @param {Object} data - Object containing array of clips and reelId.
 * @param {Array} data.arr - Array of clips to be created or updated.
 * @param {string} data.reelId - ID of the reel for which clips are created or updated.
 * @returns {Promise<Array>} - Promise resolving to an array of clips matching the reelId after creation or update.
 */
exports.createOnlyIfUnique = async (data) => {
  try {
    const updateCreateClipsArr = [];
    for (let clip of data.arr) {
      delete clip._id;
      updateCreateClipsArr.push({
        updateOne: {
          filter: {
            reelId: data.reelId,
            statId: clip.statId,
          },
          update: {
            $set: clip,
          },
          upsert: true,
        },
      });
    }
    await ClipModel.bulkWrite(updateCreateClipsArr);
    return await ClipModel.find({ reelId: data.reelId }).lean();
  } catch (error) {
    return error;
  }
};

/**
 * calculateShortUrl - Shortens a given URL using a URL shortening service.
 * @param {string} url - The URL to be shortened.
 * @returns {Promise<string>} - Promise resolving to the shortened URL.
 */
exports.calculateShortUrl = async (url) => {
  try {
    return await turl.shorten(url);
  } catch (error) {
    logger.error("clipbuilder.helper.calculateShortUrl : bad request", {
      error,
    });
    return "";
  }
};

exports.getCDNVideoUrl = (keyName = "$videoUrl") => {
  return {
    $addFields: {
      CDN: CDN,
      videoUrl: {
        $cond: {
          if: {
            $ne: [keyName, ""],
          },
          then: {
            $concat: [
              CDN,
              {
                $arrayElemAt: [
                  { $reverseArray: { $split: [keyName, "com/"] } }, // reversing it so that it doesnt split we will have original key at 0
                  0,
                ],
              },
            ],
          },
          else: "",
        },
      },
    },
  };
};
