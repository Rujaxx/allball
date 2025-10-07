const cron = require("node-cron");
const logger = require("../../../../app-config/utills/winston.util");
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model")?.default;
const FcmNotification = require("../../helpers/fcmNotification");
const {
  capitalizeFirstLetter,
  notificationTeamName,
} = require("../../../common/helpers/string-utils");
const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");

const getTodaysGames = async () => {
  try {
    logger.info("start-----gameDatReminder:", {
      startTime: new Date(),
    });
    const todayDate = new Date(); // these is utc but will be 8:00 am mdt
    const tomorrowDate = new Date(todayDate.getTime() + 16 * 60 * 60 * 1000); // since cron is 8:00 am of mdt adding 16 hours to make sure it fetches game of same day only
    const allTodaysGames = await ScheduleGamesModel.aggregate([
      {
        $match: {
          $and: [
            {
              status: "published",
            },
            {
              startTimestamp: {
                $gte: new Date(),
                $lt: tomorrowDate,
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
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
          foreignField: "_id",
          let: { eventId: "$eventid" },
          as: "teamData",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                let: { eventId: "$$eventId" },
                localField: "_id",
                foreignField: "team",
                as: "registeredData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: ["$event", "$$eventId"],
                      },
                    },
                  },
                  {
                    $project: {
                      registeredName: 1,
                    },
                  },
                ],
              },
            },
            {
              $project: {
                appTeamName: "$name",
                eventTeamName: { $first: "$registeredData.registeredName" },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: { gameId: "$_id" },
          localField: "teams.teamid",
          foreignField: "teamId",
          as: "teamMembers",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                status: "Accepted",
              },
            },
            {
              $lookup: {
                from: "gameinvites",
                localField: "_id",
                foreignField: "teamInvite",
                as: "gameRSVP",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$isDeleted", false],
                          },
                          {
                            $ne: ["$status", "Not Going"],
                          },
                          {
                            $eq: ["$calendarEventId", "$$gameId"],
                          },
                        ],
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$gameRSVP",
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $match: {
                            isDelete: false,
                            fcmToken: {
                              $exists: true,
                              $ne: "",
                            },
                          },
                        },
                        {
                          $lookup: {
                            from: "notificationpreferences",
                            localField: "_id",
                            foreignField: "accountId",
                            as: "setting",
                            pipeline: [
                              {
                                $addFields: {
                                  preferenceSetting: {
                                    $filter: {
                                      input: "$notificationPreferences",
                                      as: "setting",
                                      cond: {
                                        $eq: [
                                          "$$setting.pnType",
                                          "game_reminders",
                                        ],
                                      },
                                    },
                                  },
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$setting",
                            preserveNullAndEmptyArrays: true,
                          },
                        },
                        {
                          $project: {
                            fcmToken: 1,
                            preferenceSetting: {
                              $ifNull: ["$setting.preferenceSetting", []],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                fcmToken: "$profileData.accountData.fcmToken",
                preferenceSetting: "$profileData.accountData.preferenceSetting",
                teamId: 1,
                profileId: 1,
              },
            },
          ],
        },
      },
    ]);

    for (let game of allTodaysGames) {
      let notificationSendedTokens = [];
      for (let member of game.teamMembers) {
        if (
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length < 1) ||
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length > 0 &&
            member.preferenceSetting[0].isActive)
        ) {
          const opponentTeam =
            member.teamId.toString() == game.teamData[0]._id.toString()
              ? game.teamData[1]
              : game.teamData[0];

          const myTeam =
            member.teamId.toString() == game.teamData[0]._id.toString()
              ? game.teamData[0]
              : game.teamData[1];

          const opponentTeamName = opponentTeam.eventTeamName
            ? notificationTeamName(
                opponentTeam.appTeamName,
                opponentTeam.eventTeamName
              )
            : opponentTeam.appTeamName;
          const myTeamName = myTeam.eventTeamName
            ? notificationTeamName(myTeam.appTeamName, myTeam.eventTeamName)
            : myTeam.appTeamName;

          FcmNotification(
            `Game today at ${
              game.startTime
            } against ${opponentTeamName} at ${capitalizeFirstLetter(
              game.venueData.venueName
            )}. Be there ready to play! Go ${myTeamName}!`,
            [member.fcmToken],
            {
              url: `allball://game_reminders/${game._id.toString()}/${member.profileId.toString()}`,
              teamId: member.teamId.toString(),
              pnType: "game_reminders",
              profileId: member.profileId.toString(),
              eventId: game._id.toString(),
              eventType: "game",
            }
          );
          notificationSendedTokens.push(member.fcmToken);
        }
      }
    }
  } catch (err) {
    logger.error("Error cron getTodaysGames:", err);
  }
};

//cron to run each morning at 8:00 a.m
cron.schedule(
  "0 8 * * *",
  () => {
    // if (process.env.NODE_ENV == "production") {
    //get all profiles
    getTodaysGames();
    logger.info(`Running a job at 08:00 at ${DEFAULT_TIMEZONE_OBJECT.value}`);
    // }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);
