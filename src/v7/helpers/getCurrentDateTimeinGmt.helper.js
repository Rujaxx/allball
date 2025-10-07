const moment = require("moment");
const logger = require("../../../app-config/utills/winston.util");

const getTimeDateInGmt = () => {
  try {
    const currentDate = new Date();
    const year = currentDate.getUTCFullYear();
    const month = (currentDate.getUTCMonth() + 1).toString().padStart(2, "0");
    const day = currentDate.getUTCDate().toString().padStart(2, "0");
    const hours = currentDate.getUTCHours().toString().padStart(2, "0");
    const minutes = currentDate.getUTCMinutes().toString().padStart(2, "0");
    const seconds = currentDate.getUTCSeconds().toString().padStart(2, "0");

    let formattedDate = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.000Z`;
    return new Date(formattedDate);
  } catch (err) {
    logger.error(
      `helpers.getCurrentDateTimeinGmt.helper.getTimeDateInGmt: internal error`,
      {
        err,
      }
    );
  }
};

const getTimeDateInGmtForDays = (initialDateTime, daysToSubtract) => {
  try {
    const startDate = moment(initialDateTime, "YYYY-MM-DD HH:mm:ss z");
    const priorDate = startDate.subtract(daysToSubtract, "days");
    const formattedDate = priorDate.format("YYYY-MM-DDTHH:mm:ss");

    return new Date(formattedDate + ".000Z");
  } catch (err) {
    logger.error(
      `helpers.getCurrentDateTimeinGmt.helper.getTimeDateInGmtForDays: internal error`,
      {
        err,
      }
    );
  }
};

module.exports = {
  getTimeDateInGmt,
  getTimeDateInGmtForDays,
};
