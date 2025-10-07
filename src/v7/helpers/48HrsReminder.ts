import Team from "../modules/teams/team.model";
import mongoose, { PipelineStage } from "mongoose";
import ProfileModel from "../modules/profile/profile.modal";
import NotificationTemplateModel from "../modules/notification/notificationTemplate";
import NotificationModel from "../modules/notification/notification.model";
import RequirementModel from "../modules/userDocument/requirement.model";
import moment from "moment";
import { sendSms } from "../utils/twilio.util";
import FcmNotification from "./fcmNotification";
import {
  commonPipelineForReminder,
  sendNotifications,
} from "../../common/helpers/requirement-notification-helper";
import logger from "../../../app-config/utills/winston.util";
import {
  capitalizeFirstLetter,
} from "../../common/helpers/string-utils";

const getPast48HrsInvites = async () => {
  try {
    let twoDaysPastDate = moment().subtract(2, "days");
    let sixDaysPastDate = moment().subtract(6, "days");
    let secondReminderTemplate = await NotificationTemplateModel.findOne({
      notificationTitle: "48 hrs team pending invite reminder",
    });
    let teamData = await Team.aggregate([
      {
        $match: {
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "pendingData",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                status: "Pending",
                createdAt: {
                  $lte: new Date(twoDaysPastDate.toString()),
                  $gt: new Date(sixDaysPastDate.toString()),
                },
              },
            },
            {
              $lookup: {
                from: "notifications",
                localField: "_id",
                foreignField: "teamRoleId",
                as: "notificationData",
                pipeline: [
                  {
                    $match: {
                      notificationTemplate: new mongoose.Types.ObjectId(
                        secondReminderTemplate._id
                      ),
                      notificationStatus: "",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$notificationData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "createdBy",
                foreignField: "_id",
                as: "inviteCreatedBy",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$inviteCreatedBy",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "users",
                localField: "mobileNumber",
                foreignField: "phone",
                as: "userData",
                pipeline: [
                  {
                    $match: {
                      isDelete: false,
                      fcmToken: {
                        $exists: true,
                        $ne: "",
                      },
                    }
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
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                profileId: 1,
                mobileNumber: 1,
                createdBy: 1,
                createdAt: 1,
                notificationData: 1,
                inviteCreatedBy: 1,
                userData: 1,
                name: 1
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "_id",
          as: "teamCreatedBy",
          pipeline: [
            {
              $project: {
                firstName: 1,
                lastName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamCreatedBy",
          preserveNullAndEmptyArrays: false,
        },
      },
      { $match: { pendingData: { $ne: [] } } },
    ]);

    let fcmTokens : string[] = [];
    let remindSendInvites = [];
    for (let team of teamData) {
      for (let invite of team.pendingData) {
        let invitedUser = invite.inviteCreatedBy ? invite.inviteCreatedBy : team.teamCreatedBy;


        if (invite.userData.fcmToken && !fcmTokens.includes(invite.userData.fcmToken)) {
          fcmTokens.push(invite.userData.fcmToken);
          remindSendInvites.push(invite.notificationData._id);

          let message = `Hello ${capitalizeFirstLetter(invite.name)}! Sorry to bother but we don't want you to miss any of the ${capitalizeFirstLetter(team.name)} games or practices. ${capitalizeFirstLetter(invitedUser.firstName)} ${capitalizeFirstLetter(invitedUser.lastName)} invited you to join team on the All Ball App. Download the app now so you don't miss anything! https://link.allballapp.com/d7qckAAAEMb

Reply "Stop" to opt out`;

          await sendSms(invite.mobileNumber, message);

            FcmNotification(message, [invite.userData.fcmToken], {
              url: `allball://invitation/teamInvite`,
              pnType: "invitation",
              inviteType: "teamInvite",
            });
        }
      }
    }

    await NotificationModel.updateMany(
      {
        _id: { $in: remindSendInvites },
      },
      {
        $set: {
          notificationStatus: "sent",
        },
      }
    );
  } catch (error: any) {
    throw new Error(error.message || "Something went wrong");
  }
};

const requirements48Hours = async () => {
  try {
    let twoDaysPastDate = new Date(moment().subtract(2, "days").toString());
    let threeDaysPastDate = new Date(moment().subtract(3, "days").toString());

    //get requirements
    let requirementSecondReminderTemplate =
      await NotificationTemplateModel.findOne({
        notificationTitle: "Requirement second reminder",
      })
        .select("_id")
        .lean();

    let secondNotificationsForRequiredDocs = await RequirementModel.aggregate([
      {
        $match: {
          $and: [
            { status: "required" },
            { profileId: { $exists: true } },
            { profileId: { $ne: null } },
          ],
        },
      },
      {
        $group: {
          _id: "$profileId",
        },
      },
      {
        $lookup: {
          from: "notifications",
          localField: "_id",
          foreignField: "profileId",
          as: "notificationsAccToProfile",
          pipeline: [
            {
              $match: {
                $and: [
                  {
                    createdAt: {
                      $lte: twoDaysPastDate,
                    },
                  },
                  {
                    createdAt: {
                      $gt: threeDaysPastDate,
                    },
                  },
                  {
                    notificationTemplate: requirementSecondReminderTemplate._id,
                  },
                ],
              },
            },
          ],
        },
      }, // we got profileId with all notificationDoc of second reminder type for past 2 days .
      ...commonPipelineForReminder() as PipelineStage[],
    ]);

    sendNotifications(secondNotificationsForRequiredDocs);
  } catch (error) {
    logger.error(`requirements48Hours reminder: failed: ${error}`);
  }
};
module.exports = {
  getPast48HrsInvites,
  requirements48Hours,
};
