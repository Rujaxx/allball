const { utcToZonedTime } = require("date-fns-tz");
const moment = require("moment");
const { DEFAULT_TIMEZONE_OBJECT } = require("../config/constants");
const utcToZoneConvert = (date, timezone) => {
  return moment(utcToZonedTime(date, timezone)).format("h:mm a");
};

const utcToGmtConvert = (
  date,
  startTime,
  endTime,
  timezone = DEFAULT_TIMEZONE_OBJECT.value
) => {
  return {
    updatedDate: utcToGmtConvertSingleDate(date, timezone),
    updateStartTime: utcToZoneConvert(startTime, timezone),
    updateEndTime: utcToZoneConvert(endTime, timezone),
  };
};

const utcToGmtConvertSingleDate = (date, timezone) => {
  return moment(utcToZonedTime(date, timezone)).format("yyyy-MM-DD HH:mm:ss");
};

module.exports = {
  utcToGmtConvert,
  utcToGmtConvertSingleDate,
};
