const mongoose = require("mongoose");

const {
  getRegisteredTeamIds,
} = require("../eventRegistration/eventRegistration.helper");

const PoolModel = require("./pool.model");

const dummyPoolId = "dummy";
const dummyPoolName = "Pool A";

/**
 * @return {Promise<{[poolId: string]: string[]}>}
 */
async function getTeamIdsByPoolId(eventId, divisionId) {
  const registeredTeamIds = await getRegisteredTeamIds(eventId, divisionId);

  if (!registeredTeamIds?.length) {
    return {};
  }

  const pools = await PoolModel.find({
    divisionId: mongoose.Types.ObjectId(divisionId),
    isDeleted: { $ne: true },
  }).select(["_id", "teams"]);

  if (!pools.length) {
    pools.push({
      _id: `${dummyPoolId}-${divisionId}`,
      poolName: dummyPoolName,
      divisionId,
    });
  }

  const placedTeamsIds = new Set(
    pools.flatMap((pool) => pool.teams || [])?.map((t) => t.toString())
  );
  const unplacedTeamIds = (registeredTeamIds || []).flatMap((regId) => {
    const id = regId.toString();
    return placedTeamsIds.has(id) ? [] : [id];
  });
  const firstPoolId = pools[0]._id;

  function teamIdsForPool(pool) {
    const result = (pool.teams || []).map((t) => t.toString());
    if (pool._id === firstPoolId) {
      result.push(...unplacedTeamIds);
    }
    return result;
  }

  return Object.fromEntries(
    pools.map((pool) => [pool._id?.toString(), teamIdsForPool(pool)])
  );
}

module.exports = {
  getTeamIdsByPoolId,
};
