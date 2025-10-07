const mongoose = require("mongoose");
const ProfileModel = require("../modules/profile/profile.modal");
const NotificationTemplateModel = require("../modules/notification/notificationTemplate");
const NotificationModel = require("../modules/notification/notification.model");
const logger = require("../utils/winston.util").default;
const FcmNotification = require("../helpers/fcmNotification");
const onCreateRequirementReminder = async (profileId) => {
  try {
    if (profileId) {
      let requirementFirstReminderTemplate =
        await NotificationTemplateModel.findOne({
          notificationTitle: "Requirement first reminder",
        })
          .select("_id")
          .lean();

      let iSNotificationSentToday =
        await checkIfAnyRequirementNotificationSentToday(profileId);
      if (!iSNotificationSentToday) {
        let dateStart = new Date();
        let dateEnd = new Date();
        dateStart.setUTCHours(0, 0, 0, 0);
        dateEnd.setUTCHours(23, 59, 59, 999);

        await sendSmsAndUpdateDatabase({
          profileId,
          reminderTypeId: requirementFirstReminderTemplate._id,
          greaterThanDate: dateStart,
          lessThanEqualToDate: dateEnd,
        });
      }
    }
    return;
  } catch (error) {
    logger.error(
      "Error in requirement reminder helper function while creating reminder."
    );
  }
};

const checkIfAnyRequirementNotificationSentToday = async (profileId) => {
  try {
    let allProfiles = await findAllProfiles(profileId);
    let dateStart = new Date();
    let dateEnd = new Date();

    dateStart.setUTCHours(0, 0, 0, 0);
    dateEnd.setUTCHours(23, 59, 59, 999);
    let iSNotifiedToday = await NotificationModel.findOne({
      $and: [
        { profileId: { $in: allProfiles } },
        { notificationStatus: "sent" },
        { notificationTimestamp: { $gt: dateStart } },
        { notificationTimestamp: { $lte: dateEnd } },
      ],
    });
    if (iSNotifiedToday) {
      return true;
    }
    return false;
  } catch (error) {
    logger.error(
      "Error in requirement reminder helper function while checking for notifications."
    );
  }
};

const sendSmsAndUpdateDatabase = async ({
  profileId,
  reminderTypeId,
  greaterThanDate,
  lessThanEqualToDate,
}) => {
  try {
    let allProfiles = await findAllProfiles(profileId);
    let filterArray = [
      { profileId: { $in: allProfiles } },
      { notificationTemplate: reminderTypeId },
    ];
    if (greaterThanDate) {
      filterArray.push({ createdAt: { $gt: greaterThanDate } });
    }
    if (lessThanEqualToDate) {
      filterArray.push({ createdAt: { $lte: lessThanEqualToDate } });
    }
    let profile = await ProfileModel.findById(profileId).populate([
      { path: "accountId", select: ["phone", "fcmToken", "apiVersion"] },
    ]);

    if (profile && profile?.accountId?.apiVersion > 6) {
      // send pn
      let text = `Please submit your outstanding documents to prevent interruptions in game play.`;

      FcmNotification(text, [profile?.accountId?.fcmToken], {
        url: `allball://profile/profileDocuments`,
        pnType: "profileDocuments",
        profileId: profile._id.toString(),
        teamId: profile.selectedTeam.toString(),
      });

      await NotificationModel.updateMany(
        { $and: filterArray },
        {
          $set: {
            notificationStatus: "sent",
            notificationTimestamp: new Date(),
          },
        }
      );
      return;
    }
    return;
  } catch (error) {
    logger.error(
      "Error in requirement reminder helper function while sending sms."
    );
  }
};

// handling for multiple profiles with same account
const findAllProfiles = async (profileId) => {
  try {
    let profiles = [];
    let users = await ProfileModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(profileId),
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "accountId",
          foreignField: "_id",
          as: "account",
        },
      },
      {
        $unwind: "$account",
      },
      {
        $lookup: {
          from: "profiles",
          localField: "account._id",
          foreignField: "accountId",
          as: "allProfiles",
        },
      },
      {
        $project: {
          _id: 0,
          allProfiles: 1,
        },
      },
    ]);

    if (users.length > 0) {
      users = users[0];
      profiles = users.allProfiles;
      profiles = profiles.map((obj) => obj._id);
    }

    return profiles;
  } catch (error) {
    logger.error(
      "Error in requirement reminder helper function for finding all profiles."
    );
  }
};

module.exports = {
  onCreateRequirementReminder,
  checkIfAnyRequirementNotificationSentToday,
  sendSmsAndUpdateDatabase,
};
