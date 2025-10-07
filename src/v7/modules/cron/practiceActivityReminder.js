const cron = require("node-cron");
const logger = require("../../../../app-config/utills/winston.util");
const CoachEventModel = require("../coachEvent/coachEvent.model")?.default;
const FcmNotification = require("../../helpers/fcmNotification");
const moment = require("moment-timezone");
const {
  capitalizeFirstLetter,
} = require("../../../common/helpers/string-utils");
const { getSportData } = require("../../../common/modules/teams/team-helpers");
const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");

const getUpcommingTwoHrsPractice = async () => {
  try {
    const allUpcommingTwoHrsPracticeAndActivity =
      await CoachEventModel.aggregate([
        {
          $match: {
            $and: [
              {
                startTimestamp: {
                  $gte: new Date(moment().add(2, "hours")), //added 2 hrs to current time
                },
              },
              {
                startTimestamp: {
                  $lte: new Date(moment().add(2, "hours").add(1, "minutes")), //added end condition to return for only 2 hrs and 1 minute
                },
              },
              {
                isDeleted: false,
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "myTeam",
            foreignField: "_id",
            as: "teamData",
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
            path: "$teamData",
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "myTeam",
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
                                            "event_reminders",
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
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$profileData",
                },
              },
              {
                $project: {
                  fcmToken: "$profileData.accountData.fcmToken",
                  preferenceSetting:
                    "$profileData.accountData.preferenceSetting",
                  teamId: 1,
                  profileId: 1,
                },
              },
            ],
          },
        },
        ...getSportData(),
      ]);

    for (let event of allUpcommingTwoHrsPracticeAndActivity) {
      let notificationSendedTokens = [];
      const sportsName = event?.sportData?.name ?? "Basketball";
      const pushNotificationText = `Reminder! ${sportsName} ${capitalizeFirstLetter(
        event.eventType
      )} today at ${event.startTime} at ${capitalizeFirstLetter(
        event.address.name ? event.address.name : event.address.street
      )}. - ${event?.teamData?.name ?? "AllBall"}`;
      for (let member of event.teamMembers) {
        if (
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length < 1) ||
          (!notificationSendedTokens.includes(member.fcmToken) &&
            member.preferenceSetting.length > 0 &&
            member.preferenceSetting[0].isActive)
        ) {
          FcmNotification(pushNotificationText, [member.fcmToken], {
            url: `allball://event_reminders/${event._id.toString()}/${member.profileId.toString()}`,
            teamId: event.myTeam.toString(),
            pnType: "event_reminders",
            profileId: member.profileId.toString(),
            eventId: event._id.toString(),
            eventType: event.eventType,
          });
          notificationSendedTokens.push(member.fcmToken);
        }
      }
    }
  } catch (err) {
    logger.error("Error cron getTodaysGames:", err);
  }
};

//cron to run after each 2 hrs
cron.schedule(
  "* * * * *",
  () => {
    // if (process.env.NODE_ENV == "production") {
    //get all profiles
    getUpcommingTwoHrsPractice();
    // logger.info(
    //   `Running a job after 1 minute at ${DEFAULT_TIMEZONE_OBJECT.value}`
    // );
    // }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);
