/* eslint-disable no-prototype-builtins */
const checkMinParticipationEvent = (result) => {
  let minRange;

  if (
    result.participation.hasOwnProperty("boysMin") &&
    !result.participation.hasOwnProperty("girlsMin")
  ) {
    minRange = result.participation.boysMin;
  } else if (
    !result.participation.hasOwnProperty("boysMin") &&
    result.participation.hasOwnProperty("girlsMin")
  )
    minRange = result.participation.girlsMin;
  else if (
    result.participation.hasOwnProperty("boysMin") &&
    result.participation.hasOwnProperty("girlsMin")
  ) {
    if (
      parseInt(result.participation.boysMin) >=
      parseInt(result.participation.girlsMin)
    )
      minRange = result.participation.girlsMin;
    else minRange = result.participation.boysMin;
  }

  return minRange;
};

const checkMaxParticipationEvent = (result) => {
  let maxRange;

  if (
    result.participation.hasOwnProperty("boysMax") &&
    !result.participation.hasOwnProperty("girlsMax")
  )
    maxRange = result.participation.boysMax;
  else if (
    !result.participation.hasOwnProperty("boysMax") &&
    result.participation.hasOwnProperty("girlsMax")
  )
    maxRange = result.participation.girlsMax;
  else if (
    result.participation.hasOwnProperty("boysMax") &&
    result.participation.hasOwnProperty("girlsMax")
  ) {
    if (
      parseInt(result.participation.boysMax) >=
      parseInt(result.participation.girlsMax)
    )
      maxRange = result.participation.boysMax;
    else maxRange = result.participation.girlsMax;
  }

  return maxRange;
};

function modifiedParticipationEventResult(result) {
  if (result.participation) {
    let minRangeEvent = checkMinParticipationEvent(result);
    let maxRangeEvent = checkMaxParticipationEvent(result);
    result.participation.minRange = minRangeEvent;
    result.participation.maxRange = maxRangeEvent;
  }
  return result;
}
module.exports = {
  checkMinParticipationEvent,
  checkMaxParticipationEvent,
  modifiedParticipationEventResult,
};
