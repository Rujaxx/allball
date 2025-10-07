const { sendSms } = require("../utils/twilio.util");
const AccountModel = require("../modules/userAuth/user.model");
const { capitalizeFirstLetter } = require("../../common/helpers/string-utils");
const NotificationPreference = require("../modules/notificationPreferences/notificationPreferences.model");
const FcmNotification = require("./fcmNotification");

/**
 * @async
 * @function sendTeamInviteMsg
 * @description function to send team invitation msg
 * @param {string} name
 * @param {string} teamName
 * @param {string} mobileNumber
 * @param {string} sourceFunctionName
 * @param {string} reqPath
 * @returns {Promise<boolean>}
 */
exports.sendTeamInviteMsg = async (
  name,
  teamName,
  mobileNumber,
  sourceFunctionName,
  reqPath,
  invitedName
) => {
  try {
    //check if user exist with phone number
    let isUserExist = await AccountModel.findOne({
      phone: mobileNumber,
      isDelete: false,
    }).lean();

    // making first letter capital for name
    name = name
      .split(" ")
      .map((word) => capitalizeFirstLetter(word))
      .join(" ");
    let text = `Hello ${invitedName}! ${name} has invited you to join team ${teamName} on the All Ball App where you will find your practice and game schedule and see all team communication. Download the app now so you don't miss anything! https://link.allballapp.com/d7qckAAAEMb

Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv`;
    if (isUserExist) {
      text = `Hello ${invitedName}! ${name} has invited you to join team ${teamName} on the All Ball App where you will find your practice and game schedule and see all team communication. Download the app now so you don't miss anything! https://link.allballapp.com/d7qckAAAEMb

Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv`;

      if (reqPath != "/sendSmsToPendingTeamMembers") {
        let notificationPreference = await NotificationPreference.findOne({
          accountId: isUserExist._id,
        });

        let invitationSetting;
        if (notificationPreference) {
          invitationSetting =
            notificationPreference.notificationPreferences.filter(
              (n) => n.pnType == "invitation"
            );
        }
        if (
          (isUserExist.fcmToken &&
            isUserExist.fcmToken != "" &&
            invitationSetting?.length < 1) ||
          (isUserExist.fcmToken &&
            isUserExist.fcmToken != "" &&
            invitationSetting?.length > 0 &&
            invitationSetting[0].isActive)
        ) {
          FcmNotification(
            `${name} has invited you to join Team ${teamName} on the All Ball App.`,
            [isUserExist.fcmToken],
            {
              url: `allball://invitation/teamInvite`,
              pnType: "invitation",
              inviteType: "teamInvite",
            }
          );
        }
      }
    }

    await sendSms(mobileNumber, text, sourceFunctionName, reqPath);
    return true;
  } catch (err) {
    throw new Error(err.message || "Something went wrong");
  }
};
