const { workerData, parentPort } = require("worker_threads");
const {
  countBasedRestrictions,
} = require("../helpers/schedulegamesRestrictions.helper");
const { getPerWeekGames } = require("../helpers/autofillPerWeekPerTeam.helper");
const allPublishedGames = JSON.parse(workerData.allPublishedGames);
const restrictionsArray = JSON.parse(workerData.restrictionsArray);
const gameDuration = JSON.parse(workerData.gameDuration);
const condition = JSON.parse(workerData.condition);
const getGeneralRestricition = JSON.parse(workerData.getGeneralRestricition);
const eventid = JSON.parse(workerData.eventid);
const manualSettings = JSON.parse(workerData.manualSettings);
const gamesToRecalulateRestrictions = JSON.parse(
  workerData.gamesToRecalulateRestrictions
);
async function execute(
  allPublishedGames,
  restrictionsArray,
  gameDuration,
  condition,
  getGeneralRestricition,
  eventid,
  manualSettings
) {
  let restrictionStatusArr = [];
  let publishedAffectedGameIds = [];
  const gamesByWeekforDate = {};
  for (const result of gamesToRecalulateRestrictions) {
    // check whether game has placeholder teams if yes then skip
    const teamsArray = [
      result.teams[0]?.teamid,
      result.teams[1]?.teamid,
    ].filter(Boolean);

    if (teamsArray.length < 2) {
      continue;
    }
    if (!gamesByWeekforDate[result.date]) {
      gamesByWeekforDate[result.date] = getPerWeekGames({
        givenDate: result.date,
        totalScheduleGames: allPublishedGames,
      });
    }

    let getRestrictionStatuses = await countBasedRestrictions({
      gameDuration,
      condition,
      getGeneralRestricition,
      result,
      teamsArray,
      eventid,
      manualSettings,
      gridView: "published",
      totalScheduleGames: gamesByWeekforDate[result.date] ?? [],
      restrictionsArray: restrictionsArray[result._id] ?? [],
    });
    publishedAffectedGameIds = publishedAffectedGameIds.concat(
      getRestrictionStatuses.affectedGameIds
    );
    restrictionStatusArr = restrictionStatusArr.concat(
      getRestrictionStatuses.arr
    );
  }
  return {
    affectedGameIds: publishedAffectedGameIds,
    arr: restrictionStatusArr,
  };
}

execute(
  allPublishedGames,
  restrictionsArray,
  gameDuration,
  condition,
  getGeneralRestricition,
  eventid,
  manualSettings
).then((result) => parentPort.postMessage(result));
