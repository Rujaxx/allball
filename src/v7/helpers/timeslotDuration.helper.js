const getNextHourTimeDuration = (startTimeDuration) => {
  let startTime = startTimeDuration;
  let splitData = startTime.split(":");
  let splitAMOrPM = splitData[1].split(" ");
  splitAMOrPM[1] = splitAMOrPM[1].toUpperCase();
  startTime = splitData[0] + ":" + splitAMOrPM[0] + " " + splitAMOrPM[1];
  if (splitData[0] == "12") splitData[0] = "0";
  if (
    (splitData[0] == "11") &
    (splitAMOrPM[1] == "am" || splitAMOrPM[1] == "AM")
  ) {
    splitAMOrPM[1] = "PM";
  } else if (
    (splitData[0] == "11") &
    (splitAMOrPM[1] == "pm" || splitAMOrPM[1] == "PM")
  ) {
    splitAMOrPM[1] = "AM";
  }
  let endTime = (parseInt(splitData[0]) + 1).toString();
  endTime = endTime + ":" + splitAMOrPM[0] + " " + splitAMOrPM[1];
  return { startTime, endTime };
};

const getArrivalTime = (startTimeDuration) => {
  let startTime = startTimeDuration;
  let splitData = startTime.split(":");
  let splitAMOrPM = splitData[1].split(" ");
  splitAMOrPM[1] = splitAMOrPM[1].toUpperCase();

  if (splitData[0] == "12" && splitAMOrPM[1] == "PM") splitAMOrPM[1] = "AM";
  else if (splitData[0] == "12" && splitAMOrPM[1] == "AM")
    splitAMOrPM[1] = "PM";
  else if (
    splitData[0] == "1" &&
    parseInt(splitAMOrPM[0]) >= 0 &&
    parseInt(splitAMOrPM[0]) < 15
  )
    splitData[0] = "13";

  if (parseInt(splitAMOrPM[0]) >= 0 && parseInt(splitAMOrPM[0]) < 15) {
    splitAMOrPM[0] = 60 + parseInt(splitAMOrPM[0]) - 15;
    splitData[0] = parseInt(splitData[0]) - 1;
  } else splitAMOrPM[0] = 60 + parseInt(splitAMOrPM[0]) - 15;
  let arrivalTime = splitData[0] + ":" + splitAMOrPM[0] + " " + splitAMOrPM[1];
  return arrivalTime;
};
module.exports = {
  getNextHourTimeDuration,
  getArrivalTime,
};
