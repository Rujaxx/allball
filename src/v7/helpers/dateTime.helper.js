const moment = require("moment");
const tConvert = (time, checkDate) => {
  let date = new Date();
  let currentDate = moment.utc(moment(date).toISOString()).format("YYYY-MM-DD");
  //  moment(checkDate).format("YYYY-MM-DD");
  let check_Date = moment
    .utc(moment(checkDate).format("YYYY-MM-DD"))
    .format("YYYY-MM-DD");
  let currentTime = moment.utc(date).format("HH:mm");
  let checkTime = moment.utc(checkDate, ["h:mm a"]).format("HH:mm");

  return {
    checkTime,
    currentTime,
    check_Date,
    currentDate,
  };
};

function isTimeOverlapping(start1, end1, start2, end2) {
  return start1.isBefore(end2) && start2.isBefore(end1);
}

const checkAvailability = (gameStartTime, gameEndTime, unavailableTimes) => {
  // Convert game start and end times to moment objects
  const gameStart = moment(gameStartTime, "hh:mm A");
  const gameEnd = moment(gameEndTime, "hh:mm A");

  for (const unavailable of unavailableTimes) {
    const { startTime, endTime } = unavailable;
    const unavailableStart = moment(startTime, "hh:mm A");
    const unavailableEnd = moment(endTime, "hh:mm A");

    if (
      isTimeOverlapping(gameStart, gameEnd, unavailableStart, unavailableEnd)
    ) {
      return true; // There is an overlap
    }
  }
  return false; // No overlap found
};

// add one day to date
const addOneDayToDate = (inputDate) => {
  const nextDate = new Date(inputDate);
  nextDate.setDate(nextDate.getDate() + 1);
  return nextDate;
};

module.exports = {
  checkAvailability,
  tConvert,
  addOneDayToDate,
};
