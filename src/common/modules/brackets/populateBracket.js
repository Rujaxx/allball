const { helpers } = require("brackets-manager");
const util = require("node:util");

const BracketPlacement = require("./BracketPlacement");

const debug = require("debug")("populate-bracket");

/**
 * Seeds are calculated
 *
 * @param {Array<{poolId: string, standings: Array<{id: string, position: number}>}>} poolStandings
 * @param {'standard' | 'balanced'} bracketPlacement
 *
 * @returns {string[]}
 */
function createSeedingFromPoolStandings(poolStandings, bracketPlacement) {
  const participantCount = getParticipantCountInStandings(poolStandings);
  const bracketSize = helpers.getNearestPowerOfTwo(participantCount);

  // Those participants have a BYE (they go in Round 2), so this also equals to the number of BYEs.
  const byeCount = bracketSize - participantCount;

  // Avoid mutating the input standings.
  poolStandings = JSON.parse(JSON.stringify(poolStandings));

  if (bracketPlacement === BracketPlacement.Standard) {
    return populateFromPoolStandingsStandard(
      poolStandings,
      bracketSize,
      byeCount
    );
  }

  return populateFromPoolStandingsBalanced(
    poolStandings,
    bracketSize,
    byeCount
  );
}

/**
 * @param divisionStandings {string[]}
 * @returns {string[]}
 */
function createSeedingFromDivisionStandings(divisionStandings) {
  const participantCount = divisionStandings.length;
  const bracketSize = helpers.getNearestPowerOfTwo(participantCount);
  return helpers.setArraySize(divisionStandings, bracketSize, null); // Complete with BYEs
}

function populateFromPoolStandingsStandard(
  poolStandings,
  bracketSize,
  byeCount
) {
  const generators = {
    poolIndex: makeStandardPoolIndexGenerator(poolStandings),
    position: makePositionGenerator(),
  };

  if (byeCount === 0) {
    debug("No BYEs");

    const result = [];
    for (let i = 0; i < bracketSize; i++) {
      const poolIndex = generators.poolIndex.next().value;
      const position = generators.position.next().value;
      result.push(getItemAt(poolStandings, poolIndex, position));
    }

    debug("remaining", util.inspect(poolStandings, false, 3));
    debug("result", JSON.stringify(result, null, 2));

    return result;
  }

  debug("BYE count", byeCount);

  const sizeRound2 = bracketSize / 2;
  let remainingByeCount = byeCount;

  const result = [];
  for (let i = 0; i < sizeRound2; i++) {
    const poolIndex = generators.poolIndex.next().value;
    const position = generators.position.next().value;

    const predictionSizeRound1 = result.length + remainingByeCount * 2;

    if (position === "worst" && predictionSizeRound1 < bracketSize) {
      result.push(getItemAt(poolStandings, poolIndex, "worst"));
      result.push(getItemAt(poolStandings, poolIndex, "worst") ?? null);
      if (result.at(-1) === null) {
        remainingByeCount--;
      }
    } else {
      result.push(getItemAt(poolStandings, poolIndex, position));
      result.push(null); // BYE
      remainingByeCount--;
    }
  }

  debug("remaining", util.inspect(poolStandings, false, 3));
  debug("result", JSON.stringify(result, null, 2));

  return result;
}

function populateFromPoolStandingsBalanced(
  poolStandings,
  bracketSize,
  byeCount
) {
  const generators = {
    poolIndex: makeBalancedPoolIndexGenerator(poolStandings, true),
    position: makePositionGenerator(),
  };

  if (byeCount === 0) {
    debug("No BYEs");

    const result = [];
    for (let i = 0; i < bracketSize; i++) {
      const info = { poolStandings, roundSize: bracketSize, i };

      const poolIndex = getNextPoolIndex(info, generators);
      const position = generators.position.next().value;
      result.push(getItemOrNext(poolIndex, position, info, generators));
    }

    debug("remaining", util.inspect(poolStandings, false, 3));
    debug("result", JSON.stringify(result, null, 2));

    return result;
  }

  debug("BYE count", byeCount);

  const sizeRound2 = bracketSize / 2;
  let remainingByeCount = byeCount;

  const result = [];
  for (let i = 0; i < sizeRound2; i++) {
    const info = { poolStandings, roundSize: sizeRound2, i };

    const poolIndex = getNextPoolIndex(info, generators);
    const position = generators.position.next().value;

    const predictionSizeRound1 = result.length + remainingByeCount * 2;

    if (position === "worst" && predictionSizeRound1 < bracketSize) {
      result.push(getItemOrNext(poolIndex, "worst", info, generators));
      result.push(getItemOrNext(poolIndex, "worst", info, generators));
    } else {
      result.push(getItemOrNext(poolIndex, position, info, generators));
      result.push(null); // BYE
      remainingByeCount--;
    }
  }

  debug("remaining", util.inspect(poolStandings, false, 3));
  debug("result", JSON.stringify(result, null, 2));

  return result;
}

function getItemAt(poolStandings, poolIndex, position) {
  const fn = position === "best" ? "shift" : "pop";
  const item = poolStandings[poolIndex].standings[fn]();
  return item?.id;
}

function getNextPoolIndex(info, generators) {
  const { poolStandings, roundSize, i } = info;

  let { value: poolIndex, done } = generators.poolIndex.next();
  if (done) {
    // Renew the generator
    const inFirstHalf = i < roundSize / 2;
    generators.poolIndex = makeBalancedPoolIndexGenerator(
      poolStandings,
      inFirstHalf
    );

    // First value of the new generator
    ({ value: poolIndex } = generators.poolIndex.next());

    debug("got next poolIndex (the generator was done)", poolIndex);
    return poolIndex;
  }

  debug("got next poolIndex", poolIndex);
  return poolIndex;
}

function getItemOrNext(poolIndex, position, info, generators) {
  const { poolStandings } = info;

  let item = getItemAt(poolStandings, poolIndex, position);

  while (!item && poolStandings.some((pool) => pool.standings.length > 0)) {
    debug(
      `Could not find "${position}" in pool "${poolStandings[poolIndex].poolId}"`
    );

    poolIndex = getNextPoolIndex(info, generators);
    item = getItemAt(poolStandings, poolIndex, position);

    if (item) {
      debug(
        `Finally found "${position}" in pool "${poolStandings[poolIndex].poolId}": ${item}`
      );
    }
  }

  return item;
}

function* makeStandardPoolIndexGenerator(poolStandings) {
  const keys = Object.keys(poolStandings);

  let i = 0;
  while (i < poolStandings.length) {
    yield keys[i];

    if (poolStandings[i].standings.length === 0) {
      i++;
    }
  }
}

function* makeBalancedPoolIndexGenerator(poolStandings, firstHalf) {
  if (firstHalf) {
    yield* Object.keys(poolStandings); // array indices of pools
    yield* Object.keys(poolStandings).reverse(); // reversed array indices of pools
  } else {
    yield* Object.keys(poolStandings).reverse(); // reversed array indices of pools
    yield* Object.keys(poolStandings); // array indices of pools
  }
}

function* makePositionGenerator() {
  while (true) {
    yield "best";
    yield "worst";
  }
}

function getParticipantCountInStandings(poolStandings) {
  return poolStandings.reduce((acc, pool) => acc + pool.standings.length, 0);
}

module.exports = {
  createSeedingFromPoolStandings,
  createSeedingFromDivisionStandings,
};
