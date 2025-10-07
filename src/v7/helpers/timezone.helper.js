const moment = require("moment-timezone");
const { logger } = require("../../../app-config/utills/winston.util");
const { DEFAULT_TIMEZONE_OBJECT } = require("../config/constants");

exports.getTimezoneValues = async (
  value = DEFAULT_TIMEZONE_OBJECT.value,
  date = new Date()
) => {
  try {
    //To get offset match to label
    let gmtOffset = moment(date).tz(value).format("Z");
    //To get offset match to offset
    let offset = moment(date).tz(value).utcOffset() / 60;
    offset = offset.toFixed(1);
    if (offset.split(".")[1] == 0) {
      offset = offset.split(".")[0];
    }

    //To get abbreviation
    let abbrev = moment(date).tz(value).zoneAbbr();

    return {
      gmtOffset: gmtOffset,
      offset: offset,
      abbrev: abbrev,
    };
  } catch (err) {
    logger.error("cron.handleDaylightCron.getTimezoneValues", err);
  }
};
