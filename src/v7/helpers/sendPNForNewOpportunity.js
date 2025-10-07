const UserModel = require("../modules/userAuth/user.model");
const FcmNotification = require("./fcmNotification");
const EventModel = require("../modules/event/event.model").default;
const mongoose = require("mongoose");
const { capitalizeFirstLetter } = require("../../common/helpers/string-utils");

const getAllUsers = async (event, registeredCheck) => {
  try {
    return await UserModel.aggregate([
      {
        $match: {
          fcmToken: {
            $exists: true,
            $ne: "",
          },
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "_id",
          foreignField: "accountId",
          as: "registeredOrgProfiles",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            ...registeredCheck,
            {
              $addFields: {
                registeredOrganizations: {
                  $ifNull: ["$registeredOrganizations", []],
                },
              },
            },
            {
              $addFields: {
                registeredOrganizations: {
                  $filter: {
                    input: "$registeredOrganizations",
                    as: "org",
                    cond: {
                      $eq: [
                        "$$org.id",
                        mongoose.Types.ObjectId(event.organizationid),
                      ],
                    },
                  },
                },
              },
            },
            {
              $match: {
                registeredOrganizations: { $ne: [] },
              },
            },
            {
              $project: {
                registeredOrganizations: 1,
              },
            },
          ],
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
                      $eq: ["$$setting.pnType", "new_event"],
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
          timezone: {
            $ifNull: [
              "$timezone",
              {
                value: "America/Boise",
                label: "(GMT-6:00) Mountain Time",
                offset: -6,
              },
            ],
          },
          defaultProfileId: 1,
          fcmToken: 1,
          preferenceSetting: {
            $ifNull: ["$setting.preferenceSetting", []],
          },
          registeredOrgProfiles: 1,
        },
      },
    ]);
  } catch (err) {
    throw new Error("getAllUsers.helper: internal error", { err });
  }
};
const sendPNForNewOpportunity = async (event) => {
  try {
    //check if event is OTP or OTW
    const updatedDate = new Date();
    let otwCondition = {
      _id: event._id,
      isDeleted: false,
      status: "active",
      $or: [
        {
          isHiringEventStaff: true,
          advertiseEventStaffStartDateTimezone: {
            $lte: new Date(
              updatedDate.toISOString().split("T")[0] + "T23:59:59.641Z"
            ),
          }, //new logic
          advertiseEventStaffEndDateTimezone: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "Z"),
          },
        },
        {
          isHiringStaff: true,
          advertiseRefStartDateTimezone: {
            $lte: new Date(
              updatedDate.toISOString().split("T")[0] + "T23:59:59.641Z"
            ),
          }, //new logic
          advertiseRefEndDateTimezone: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "Z"),
          },
        },
      ],
    };

    let otpCondition = {
      _id: event._id,
      isDeleted: false,
      status: "active",
      openTo: "Public", //For events where "Invite Only" is selected, do not show this event in Opportunities to Play in mobile
      eventMarketingStartDateTimezone: {
        $lte: new Date(
          updatedDate.toISOString().split("T")[0] + "T23:59:59.641Z"
        ),
      },
      eventLateFeeRegistrationDeadlineTimezone: {
        $gte: new Date(updatedDate.toISOString().split("T")[0] + "Z"),
      },
    };

    const checkIfOTP = await EventModel.findOne(otpCondition).lean();
    const checkIfOTW = await EventModel.findOne(otwCondition).lean();

    let allUsers = [];
    if (checkIfOTP) {
      //Fetch all users that have FCM token
      allUsers = await getAllUsers(event, [
        {
          $lookup: {
            from: "eventregistrations",
            let: { selectedTeam: "$selectedTeam" },
            localField: "_id",
            foreignField: "event",
            as: "isRegistered",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$team", "$$selectedTeam"],
                      },
                      {
                        $eq: ["$isDeleted", false],
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
        {
          $match: { isRegistered: { $eq: [] } },
        },
      ]);
    } else if (checkIfOTW) {
      allUsers = await getAllUsers(event, [
        {
          $lookup: {
            from: "eventinvites",
            localField: "_id",
            foreignField: "staffId",
            as: "checkIfRegistered",
            pipeline: [
              {
                $match: {
                  eventId: new mongoose.Types.ObjectId(event._id),
                  rsvp: "registered",
                },
              },
            ],
          },
        },
        { $match: { checkIfRegistered: { $eq: [] } } },
      ]);
    }
    let notificationSendedTokens = [];
    for (let member of allUsers) {
      if (
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length < 1) ||
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length > 0 &&
          member.preferenceSetting[0].isActive)
      ) {
        if (member.registeredOrgProfiles.length > 0) {
          FcmNotification(
            `🎉 New Event Alert! Registration Now Open for ${capitalizeFirstLetter(
              event.name
            )}! 🎉`,
            [member.fcmToken],
            {
              url: `allball://new_event/${event._id.toString()}`,
              pnType: "new_event",
              profileId: member.registeredOrgProfiles[0]._id.toString(),
              eventId: event._id.toString(),
              eventType: checkIfOTP
                ? "opportunitiesToPlay"
                : "opportunitiesToWork",
              eventName: capitalizeFirstLetter(event.name),
            }
          );
          notificationSendedTokens.push(member.fcmToken);
        }
      }
    }
  } catch (error) {
    throw new Error("sendPNForNewOpportunity.helper: internal error", {
      error,
    });
  }
};

module.exports = {
  sendPNForNewOpportunity,
};
