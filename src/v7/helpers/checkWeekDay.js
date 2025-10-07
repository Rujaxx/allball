const moment = require("moment");

async function checkValidDayFromDate(date) {
  try {
    let blockDays = ["Saturday", "Sunday"];
    date = date.toISOString().split("T")[0];
    if (blockDays.includes(moment(date).format("dddd"))) {
      return false;
    }
    return true;
  } catch (error) {
    return new Error(error.message);
  }
}

module.exports = {
  checkValidDayFromDate,
};
