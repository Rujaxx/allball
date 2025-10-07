const FcmNotification = require("../../v7/helpers/fcmNotification");
const _ = require("lodash");
/**
 * Constructs a common pipeline used for generating reminders.
 * This pipeline is designed to fetch profile and user data and then group them by fcm token to avoid sending multiple notifications for same user having multiple profiles.
 * @returns {Array<Object>} An array representing the stages of the aggregation pipeline.
 */
exports.commonPipelineForReminder = () => {
  return [
    {
      $lookup: {
        from: "profiles",
        localField: "_id",
        foreignField: "_id",
        as: "profileDetails",
        pipeline: [
          {
            $project: {
              accountId: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: "$profileDetails",
    },
    {
      $lookup: {
        from: "users",
        localField: "profileDetails.accountId",
        foreignField: "_id",
        as: "account",
        pipeline: [
          {
            $match: {
              $and: [
                { apiVersion: { $exists: true } },
                { apiVersion: { $gt: 6 } },
              ],
            },
          },
          {
            $project: {
              fcmToken: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: "$account",
    },
    {
      $group: {
        _id: "$account.fcmToken",
        profileId: {
          $first: "$_id",
        },
        selectedTeam: {
          $first: "$selectedTeam",
        },
      },
    },
  ];
};

/**
 * Sends push notifications to the specified FCM tokens.
 * @param {Array<Object>} fcmArray - Array of objects containing FCM token information.
 * @param {string} fcmArray._id - FCM token identifier.
 */
exports.sendNotifications = (fcmArray) => {
  let notificationSendedTokens = [];
  for (let account of fcmArray) {
    // if (
    //   (!notificationSendedTokens.includes(account.fcmToken) &&
    //     account.preferenceSetting.length < 1) ||
    //   (!notificationSendedTokens.includes(account.fcmToken) &&
    //     account.preferenceSetting.length > 0 &&
    //     account.preferenceSetting[0].isActive)
    // ) {
    const text = `Please submit your outstanding documents to prevent interruptions in game play.`;
    FcmNotification(text, [account.fcmToken], {
      url: `allball://profile/profileDocuments`,
      pnType: "profileDocuments",
      profileId: account.profileId ? account.profileId.toString() : "",
      teamId: account.selectedTeam ? account.selectedTeam.toString() : "",
    });

    notificationSendedTokens.push(account.fcmToken);
    // }
  }
};
