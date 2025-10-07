const mongoose = require("mongoose");
const axios = require("axios");
const ScheduleGamesModel = require("../modules/schedulegames/schedulegames.model").default;
const logger = require("../../../app-config/utills/winston.util");
const VideoModel = require("../modules/scoreboard/video.model");
const {
  teamRegisteredName,
} = require("../helpers/teamRegisteredName.helper.js");

exports.checkLiveStreamChannelStatus = async (games) => {
  let axiosConfig = {
    headers: {
      Authorization: `Basic ${process.env.AGORA_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  };

  for (const game of games) {
    const channelName = game.liveStreamChannelName;
    if (channelName) {
      const url = `https://api.agora.io/dev/v1/channel/user/288833e32452431bac988ff0b9a15b53/${channelName}`;
      const checkChannelStatus = await axios.get(url, axiosConfig);
      if (
        !checkChannelStatus.data?.data.broadcasters?.length ||
        !checkChannelStatus.data?.data.channel_exist
      ) {
        await ScheduleGamesModel.updateOne(
          {
            _id: game._id,
          },
          {
            $set: {
              liveStreamStatus: false,
            },
          }
        );
        await VideoModel.updateMany(
          {
            liveStreamChannelName: channelName,
          },
          {
            $set: {
              liveStreamStatus: false,
            },
          }
        );
      }
    }
  }
};

exports.pipelineForLiveStream = ({ eventId }) => {
  return [
    {
      $addFields: { teamScores: "$teams" },
    },
    {
      $lookup: {
        from: "teams",
        let: { eventId: mongoose.Types.ObjectId(eventId) },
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
              logo: 1,
            },
          },
        ],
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
              venueName: { $ifNull: ["$venueName", ""] },
              logo: { $ifNull: ["$logo", ""] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$venueData",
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
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        pairname: 1,
        venueData: 1,
        videoRecordedTeamName: {
          $ifNull: ["$teamData.name", ""],
        },
        liveStreamChannelName: {
          $ifNull: [
            "$liveStreamChannelName",
            { $concat: ["$_id", "_", "$liveStreamVideos.deviceId"] },
          ],
        },
        teams: 1,
        teamScores: 1,
        date: 1,
        timeslot: 1,
        eventid: 1,
        videoRecordedTeamId: {
          $ifNull: ["$teamData._id", ""],
        },
      },
    },
    {
      $sort: {
        date: 1,
      },
    },
    {
      $setWindowFields: {
        output: { total: { $count: {} } },
      },
    },
  ];
};

exports.splitDataFromChannelName = (channelName) => {
  try {
    let deviceId,
      scheduleId = "";
    if (channelName.startsWith("Channel")) {
      scheduleId = channelName.substring(7);
    } else {
      const channelString = channelName.split("_");
      scheduleId = channelString[0];
      deviceId = channelString[1];
    }
    return { deviceId, scheduleId };
  } catch (err) {
    logger.error(err);
  }
};

exports.pipelineForLiveStreamWebApp = () => {
  return [
    {
      $lookup: {
        from: "teams",
        localField: "teams.teamid",
        let: { teamObj: "$teams", eventId: "$eventid" },
        foreignField: "_id",
        as: "teams",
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
    {
      $project: {
        pairname: 1,
        liveStreamChannelName: {
          $ifNull: [
            "$liveStreamChannelName",
            { $concat: ["$_id", "_", "$liveStreamVideos.deviceId"] },
          ],
        },
        teams: 1,
        eventid: 1,
        venueid: 1,
        courtid: 1,
        date: 1,
        timeslot: 1,
        startTime: {
          $ifNull: ["$startTime", ""],
        },
        arrivalTime: {
          $ifNull: ["$arrivalTime", ""],
        },
        endTime: {
          $ifNull: ["$endTime", ""],
        },
        liveStreamRecordedTeamId: 1,
      },
    },
    {
      $lookup: {
        from: "events",
        localField: "eventid",
        foreignField: "_id",
        as: "eventData",
        pipeline: [
          {
            $project: {
              name: {
                $ifNull: ["$name", ""],
              },
              logo: {
                $ifNull: ["$logo", ""],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$eventData",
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
              venueName: {
                $ifNull: ["$venueName", ""],
              },
              logo: {
                $ifNull: ["$logo", ""],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$venueData",
      },
    },
    {
      $lookup: {
        from: "courts",
        localField: "courtid",
        foreignField: "_id",
        as: "courtData",
        pipeline: [
          {
            $project: {
              courtName: {
                $ifNull: ["$courtName", ""],
              },
              gymPhoto: {
                $ifNull: [
                  {
                    $first: "$gymPhotos",
                  },
                  "",
                ],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$courtData",
      },
    },
    //check stats exists or not if exists give live stream recorded team name
    {
      $lookup: {
        from: "teams",
        localField: "liveStreamRecordedTeamId",
        let: { eventId: "$eventid" },
        foreignField: "_id",
        as: "teamData",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              name: {
                $ifNull: ["$eventRegisterData.registeredName", "$name"],
              },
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
      $lookup: {
        from: "stats",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "statsData",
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
      $project: {
        videoRecordedTeamName: {
          $ifNull: ["$teamData.name", ""],
        },
        videoRecordedTeamId: "$teamData._id",
        liveStreamChannelName: {
          $ifNull: [
            "$liveStreamChannelName",
            { $concat: ["$_id", "_", "$liveStreamVideos.deviceId"] },
          ],
        },
        statRecordedTeamName: {
          $cond: [
            {
              $eq: ["$statsData", []],
            },
            "",
            "$teamData.name",
          ],
        },
        courtData: 1,
        venueData: 1,
        teams: 1,
        eventData: 1,
        date: 1,
        timeslot: 1,
        startTime: {
          $ifNull: ["$startTime", ""],
        },
        arrivalTime: {
          $ifNull: ["$arrivalTime", ""],
        },
        endTime: {
          $ifNull: ["$endTime", ""],
        },
        pairname: 1,
      },
    },
    {
      $sort: {
        date: 1,
        STARTIME: 1,
      },
    },
    {
      $setWindowFields: {
        output: { total: { $count: {} } },
      },
    },
  ];
};

exports.lookupForLiveStreamVideos = () => {
  return [
    {
      $lookup: {
        from: "videos",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "liveStreamVideos",
        pipeline: [
          {
            $match: {
              liveStreamStatus: true,
            },
          },
        ],
      },
    },
    {
      $unwind: "$liveStreamVideo",
    },
  ];
};

exports.getLiveGamesForAllVersions = async ({
  pipelineForOldStructure,
  pipelineForUpdatedStructure,
  skipData,
  limit,
}) => {
  try {
    let liveGamesFromOldVersionOfApp = await ScheduleGamesModel.aggregate(
      pipelineForOldStructure
    );
    let liveGamesFromLatestAppVersion = await ScheduleGamesModel.aggregate(
      pipelineForUpdatedStructure
    );
    if (
      liveGamesFromOldVersionOfApp.length < 1 &&
      liveGamesFromLatestAppVersion.length < 1
    ) {
      return { total: 0, liveGames: [] };
    }
    let total =
      parseInt(liveGamesFromOldVersionOfApp[0]?.total || 0) +
      parseInt(liveGamesFromLatestAppVersion[0]?.total || 0);

    let liveGames = [
      ...liveGamesFromOldVersionOfApp,
      ...liveGamesFromLatestAppVersion,
    ];

    if (skipData && limit) {
      liveGames = liveGames.slice(skipData, skipData + limit);
    }
    return { total, liveGames };
  } catch (error) {
    logger.error(error);
  }
};
