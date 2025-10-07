const cron = require("node-cron");
const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");
const logger = require("../../../../app-config/utills/winston.util");
const moment = require("moment-timezone");
const { WORKER_THREADS_HANDLER } = require("../../config/constants");
const { runWorker } = require("../../utils/runworker");

//cron to run each night at 11:00 P.M
cron.schedule(
  "00 23 * * *",
  () => {
    if (process.env.NODE_ENV == "production") {
      runWorker(WORKER_THREADS_HANDLER.offline);
      logger.info(
        `Running a job at 11:00 pm at ${
          DEFAULT_TIMEZONE_OBJECT.value
        }, for profiles which is logged in from ${new Date(
          moment().subtract(1, "months")
        )}`
      );
    }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);

//cron to run each night at 11:00 P.M
cron.schedule(
  "30 22 * * *",
  () => {
    if (process.env.NODE_ENV == "production") {
      runWorker(WORKER_THREADS_HANDLER.bucket2Events);
      logger.info(
        `Running a job at 10:30 pm at ${DEFAULT_TIMEZONE_OBJECT.value},
        )}`
      );
    }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);
