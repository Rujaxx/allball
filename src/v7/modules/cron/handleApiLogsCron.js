import { createApiLogSummary, deleteApiLogs } from "../../middlewares/apilogger.middleware";
const cron = require("node-cron");
import logger from "../../../../app-config/utills/winston.util";
import { DEFAULT_TIMEZONE_OBJECT } from "../../config/constants";

// Create summary record for the last hour's Api Logs
cron.schedule(
  "0 * * * *", // Run every hour
  async () => {
    logger.info("Running hourly Api Log Summary job");

    // Target date range is previous hour
    const currentDate = new Date();
    const startDate = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      currentDate.getDate(),
      currentDate.getHours() - 1
    );
    const endDate = new Date(currentDate);
    
    // Create a summary object of all Api Logs for this time
    await createApiLogSummary(startDate, endDate);
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value,
  }
);

// Delete the previous day's Api Logs
cron.schedule(
  "0 0 * * *", // Run every day at 12:00 AM
  async () => {
    logger.info(`Running Api Log Cleanup job at 0:00 at ${DEFAULT_TIMEZONE_OBJECT.value}`);

    // Target date range is previous 24 hours
    const currentDate = new Date();
    const startDate = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      currentDate.getDate(),
      currentDate.getHours() - 24
    );
    const endDate = new Date(currentDate);
    
    // Delete the logs
    await deleteApiLogs(startDate, endDate);
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value,
  }
);