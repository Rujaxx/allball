const StatTypeModel = require("../../v7/modules/scoreboard/statType.model");

/**
 * The ID of the "quarterUpdate" StatType.
 * @return {Promise<ObjectId|undefined>}
 */
async function getQuarterUpdateStatTypeId() {
  const m = await StatTypeModel.findOne({
    uniqueKey: "quarterUpdate",
  })
    .select(["_id"])
    .lean();
  return m?._id;
}

async function getQuarterAndLookupStatsAsGameSummaryStage() {
  const quarterId = await getQuarterUpdateStatTypeId();
  return makeLookupStatsAsGameSummaryStage(quarterId);
}

/**
 * @param {ObjectId} quarterUpdateStatTypeId The ID of the "quarterUpdate"
 * StatType. Use getQuarterUpdateStatTypeId if you need to look this up.
 * @return {object}
 */
function makeLookupStatsAsGameSummaryStage(quarterUpdateStatTypeId) {
  return {
    $lookup: {
      from: "stats",
      localField: "_id",
      foreignField: "calendarEventId",
      as: "gameSummary",
      pipeline: [
        {
          $match: {
            statTypeId: {
              $ne: quarterUpdateStatTypeId,
            },
          },
        },
        {
          $project: {
            _id: 1,
          },
        },
      ],
    },
  };
}

module.exports = {
  getQuarterAndLookupStatsAsGameSummaryStage,
  getQuarterUpdateStatTypeId,
  makeLookupStatsAsGameSummaryStage,
};
