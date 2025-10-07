const moment = require("moment");

/**
 * @function reduceTime
 * @param {*} startTime
 * @param {*} gameDuration
 * @returns
 */
function reduceTime(startTime, gameDuration) {
  const inputTime = moment(startTime.toString(), "hh:mm a");
  inputTime.subtract(gameDuration, "minutes");
  return moment(inputTime).format("hh:mm a");
}

/**
 * The incrementTime method above is used in lots of places.  It is
 * broken in many ways.  This is the same logic, except:
 * 1. It's not unnecessarily async.
 * 2. It doesn't catch and return an error, it throws it. None of the callsites
 *    are checking for this error, they just blindly try and insert it into
 *    the database anyway.
 *
 * @param startTime
 * @param gameDuration
 * @return {string}
 */
function incrementTimeSane(startTime, gameDuration) {
  const inputTime = moment(startTime.toString(), "hh:mm a");
  inputTime.add(gameDuration, "minutes");
  return moment(inputTime).format("hh:mm a");
}

/**
 * @function validTimeRange
 * @param {string} startTime
 * @param {string} endTime
 * @returns {boolean}
 * @description Checks whether startTime is before endtime
 */
function validTimeRange(startTime, endTime) {
  const inputTime = moment(startTime.toString(), "hh:mm a");
  const endputTime = moment(endTime.toString(), "hh:mm a");
  return moment(inputTime).isAfter(endputTime);
}

/**
 * @function slotsCount
 * @param {string} startTime
 * @param {string} endTime
 * @param {string} gameDuration
 * @returns {number}
 * @description returns number of slots between  start time and end time
 */
function slotsCount(startTime, endTime, gameDuration) {
  const inputTime = moment(startTime.toString(), "hh:mm a");
  const endputTime = moment(endTime.toString(), "hh:mm a");
  const diff = endputTime.diff(inputTime, "minutes");
  return diff / parseInt(gameDuration) + 1;
}

module.exports = {
  incrementTimeSane,
  reduceTime,
  validTimeRange,
  slotsCount,
};
