const moment = require("moment");

/**
 * Converts seconds to HH:MM:SS format.
 * @param {number} seconds - The number of seconds to convert.
 * @returns {string} The time in HH:MM:SS format.
 */
exports.convertSecondsToHMS = (seconds) => {
  let [hours, minutes, remainingSeconds] = [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ];
  return (
    hours.toString().padStart(2, "0") +
    ":" +
    minutes.toString().padStart(2, "0") +
    ":" +
    remainingSeconds.toString().padStart(2, "0")
  );
};

/**
 * Converts HH:MM:SS format to seconds.
 * @param {string} timeInHMS - The time string in HH:MM:SS format.
 * @returns {number} The number of seconds.
 */
exports.convertHMSToSeconds = (timeInHMS) => {
  let time = 0;
  if (timeInHMS?.includes(":")) {
    timeInHMS = timeInHMS.split(":");
    if (timeInHMS.length == 3) {
      time =
        parseInt(timeInHMS[0]) * 60 * 60 +
        parseInt(timeInHMS[1]) * 60 +
        parseInt(timeInHMS[2]);
    }
    if (timeInHMS.length == 2) {
      time = parseInt(timeInHMS[0]) * 60 + parseInt(timeInHMS[1]);
    }
  }
  return time;
};

/**
 * Appends timestamp to a date string.
 * @param {string} date - The date string in YYYY-MM-DD format.
 * @param {string} timestamp - The timestamp string in HH:MM:SS format.
 * @returns {string} The combined date and timestamp string.
 */
exports.appendTimestamp = (date, timestamp) => {
  return (
    moment(date).format("YYYY-MM-DD") + "T" + timestamp.toString().split("T")[1]
  );
};

exports.hasInvalidDates = (obj) => {
  for (const key in obj) {
    const dateObj = new Date(obj[key]);
    if (isNaN(dateObj.getTime())) {
      return key; // Invalid date found
    }
  }
  return false; // No invalid dates found
};