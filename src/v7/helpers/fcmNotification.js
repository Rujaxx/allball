/* eslint-disable no-console */
const admin = require("firebase-admin");
const serviceAccount = require("../config/realtime-app-e0a61-firebase-adminsdk-xc86r-caa4385d50.json");
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}
const { DEFAULT_TIMEZONE_OBJECT } = require("../config/constants");
// const { utcToZonedTime } = require("date-fns-tz");
const QueuedNotifications = require("../modules/notification/queuedNotifications");
const moment = require("moment");

const addToQueue = async (data, device_token, payload) => {
  try {
    await QueuedNotifications.create({ data, device_token, payload });
    return;
  } catch (err) {
    return;
  }
};
module.exports = function (data, device_token, payload) {
  try {
    if (process.env.NODE_ENV == "local" || process.env.NODE_ENV === "test") {
      return;
    }
    if (
      process.env.NODE_ENV == "production" &&
      typeof data == "string" &&
      data.includes(
        "Please submit your outstanding documents to prevent interruptions in game play."
      )
    ) {
      return;
    }

    //commented for now
    // if (
    //   // process.env.NODE_ENV == "production" &&
    //   moment(utcToZonedTime(new Date(), DEFAULT_TIMEZONE_OBJECT.value)).format(
    //     "HH:mm"
    //   ) >= "22:00" ||
    //   moment(utcToZonedTime(new Date(), DEFAULT_TIMEZONE_OBJECT.value)).format(
    //     "HH:mm"
    //   ) <= "08:00"
    // ) {
    //   addToQueue(data, device_token, payload);
    //   return;
    // }
    let notificationData = {
      message: {
        apns: {
          headers: {
            "apns-priority": "10",
          },
          payload: {
            aps: {
              alert: {
                title: "All Ball",
                body: data,
              },
              sound: "default",
            },
          },
        },
        tokens: device_token,
      },
    };

    if (payload) {
      notificationData.message.data = {
        payload: payload.url,
        message: data,
        title: "All Ball",
        teamID: payload.teamId ? payload.teamId.toString() : "",
        ...payload,
      };
    }

    admin
      .messaging()
      .sendEachForMulticast(notificationData.message)
      .then((response) => {
        console.log(`${response.successCount} messages were sent successfully`);

        response.responses.forEach((resp, idx) => {
          if (resp.success) {
            console.log(
              `Message sent successfully to token: ${device_token[idx]}`
            );
          } else {
            console.error(
              `Failed to send message to token: ${device_token[idx]}`,
              resp.error
            );
          }
        });
      })
      .catch((error) => {
        console.error("Error sending multicast message:", error);
      });

    return;
  } catch (err) {
    return;
  }
};
