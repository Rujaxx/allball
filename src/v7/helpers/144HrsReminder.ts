import Team from "../modules/teams/team.model";
import mongoose from "mongoose";
import ProfileModel from "../modules/profile/profile.modal";
import NotificationTemplateModel from "../modules/notification/notificationTemplate";
import NotificationModel from "../modules/notification/notification.model";
import moment from "moment";
import { sendSms } from "../utils/twilio.util";
import FcmNotification from "./fcmNotification";
import {
  capitalizeFirstLetter,
} from "../../common/helpers/string-utils";
const getPast144HrsInvites = async () => {
  try {
    let sixDaysPastDate = moment().subtract(6, "days");
    let sevenDaysPastDate = moment().subtract(7, "days");
    let finalReminderTemplate = await NotificationTemplateModel.findOne({
      notificationTitle: "144 hrs team pending invite reminder",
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
                  $lte: new Date(sixDaysPastDate.toString()),
                  $gt: new Date(sevenDaysPastDate.toString()),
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
                        finalReminderTemplate._id as string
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

    let remindSendInvites = [];
    let fcmTokens : string[] = [];
    for (let team of teamData) {
      for (let invite of team.pendingData) {
        let invitedUser = invite.inviteCreatedBy ? invite.inviteCreatedBy : team.teamCreatedBy;
        if (invite.userData.fcmToken && !fcmTokens.includes(invite.userData.fcmToken)) {
          fcmTokens.push(invite.userData.fcmToken);
          remindSendInvites.push(invite.notificationData._id);

          let message = `Hello ${capitalizeFirstLetter(invite.name)}! Reminder, ${capitalizeFirstLetter(invitedUser.firstName)} ${capitalizeFirstLetter(invitedUser.lastName)} invited you to join team ${capitalizeFirstLetter(team.name)} on the All Ball App. Download now https://link.allballapp.com/d7qckAAAEMb

All Ball Features:
-Team Chat
-Team Schedule
-Team Pictures
-Live Stream
-Highlight Reels
-Team Play Book

Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv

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
  } catch (err: any) {
    throw new Error(err.message || "Something went wrong");
  }
};

module.exports = {
  getPast144HrsInvites,
};
