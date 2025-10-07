const cron = require("node-cron");
const logger = require("../../../../app-config/utills/winston.util");
const FcmNotification = require("../../helpers/fcmNotification");
const QueuedNotifications = require("../notification/queuedNotifications");

const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");

const getTodaysQueuedNotifications = async () => {
  try {
    const TodaysQueuedNotifications = await QueuedNotifications.find({
      isDelevered: false,
    }).lean();

    let pnSentIds = [];
    for (let pn of TodaysQueuedNotifications) {
      FcmNotification(pn.data, pn.device_token, pn.payload);
      pnSentIds.push(pn._id);
    }
    await QueuedNotifications.updateMany(
      { _id: { $in: pnSentIds } },
      { $set: { isDelevered: true } }
    );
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
    getTodaysQueuedNotifications();
    logger.info(`Running a job at 08:00 at ${DEFAULT_TIMEZONE_OBJECT.value}`);
    // }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);
