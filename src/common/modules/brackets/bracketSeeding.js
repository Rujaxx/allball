const PoolModel = require("../pools/pool.model");

const mongoose = require("mongoose");

const DivisionModel = require("../../../v7/modules/division/division.model");
const EventRegistration =
  require("../../../v7/modules/eventRegistration/eventRegistration.model").default;
const GameModel = require("../../../v7/modules/game/game.model").default;
const BracketModel = require("./bracket.model");
const { getTeamIdsByPoolId } = require("../pools/poolTeams");
const { getRecordTeamStandings } = require("../../standings/standings.helper");

const {
  createSeedingFromPoolStandings,
  createSeedingFromDivisionStandings,
} = require("./populateBracket");
const PopulateFrom = require("./PopulateFrom");

const manager = require("./bracketManagerSingleton");

class BracketSeedingException extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * @param bracket The bracket being queried.
 * @param {number} seedCount The number of seeds per X, where X is either
 * division or pool, depending on seedType.
 * @param {PopulateFrom} seedType The source of the teams for seeding.
 * @param {'standard' | 'balanced'} bracketPlacement How seeds are placed in the bracket.
 * @param {boolean} isSeedingReady True if this request is for the committed
 * seedings. In this case we need to run the standings calcs to get the teams
 * in the correct order. False if this is just to calc the size of the bracket,
 * in which case we need to find the number of teams in each division / pool,
 * but we don't need them in specific order.
 * @return {Promise<string[]>} List of IDs, ordered by standing ranks.
 */
async function calcTeamsForBracket(
  bracket,
  seedCount,
  seedType,
  bracketPlacement,
  isSeedingReady,
  poolSeedingSelections,
  divisionSeedingSelections
) {
  const divisionId = bracket.divisionId;
  const division = await DivisionModel.findById(divisionId).select("eventId");
  const eventId = division?.eventId;
  if (!eventId) {
    throw new BracketSeedingException(
      `Cannot find division ${divisionId} (deleted?)`
    );
  }

  // Example with 2 pools in a division:
  //
  // ┌────────┬──────┬────────┬────────────────────────┬──────────────────┬────────────────────┐
  // │ Pool A │ Wins │ Losses │ Pool Standings (Seeds) │  Seed Standings  │ Division Standings │
  // ├────────┼──────┼────────┼────────────────────────┼──────────────────┼────────────────────┤
  // │ Team A │   7  │    1   │           1st          │ 2nd of 1st Seeds │         2nd        │
  // │ Team B │   4  │    4   │           2nd          │ 2nd of 2nd Seeds │         4th        │
  // │ Team C │   2  │    6   │           3rd          │ 2nd of 3rd Seeds │         6th        │
  // │ Team D │   1  │    7   │           4th          │ 1st of 4th Seeds │         7th        │
  // ├────────┼──────┼────────┼────────────────────────┼──────────────────┼────────────────────┤
  // │ Pool B │      │        │                        │                  │                    │
  // ├────────┼──────┼────────┼────────────────────────┼──────────────────┼────────────────────┤
  // │ Team E │   8  │    0   │           1st          │ 1st of 1st Seeds │         1st        │
  // │ Team F │   6  │    2   │           2nd          │ 1st of 2nd Seeds │         3rd        │
  // │ Team G │   3  │    5   │           3rd          │ 1st of 3rd Seeds │         5th        │
  // │ Team H │   0  │    8   │           4th          │ 2nd of 4th Seeds │         8th        │
  // └────────┴──────┴────────┴────────────────────────┴──────────────────┴────────────────────┘

  switch (seedType) {
    case PopulateFrom.PoolStandings: {
      const poolStandings =
        poolSeedingSelections?.length > 0
          ? poolSeedingSelections
          : await calcPoolStandings(
              eventId,
              divisionId,
              seedCount,
              isSeedingReady
            );
      return createSeedingFromPoolStandings(poolStandings, bracketPlacement);
    }
    case PopulateFrom.DivisionStandings: {
      const divisionStandings =
        divisionSeedingSelections?.length > 0
          ? divisionSeedingSelections
          : await calcDivisionStandings(
              eventId,
              divisionId,
              seedCount,
              isSeedingReady
            );
      return createSeedingFromDivisionStandings(divisionStandings);
    }

    default:
      throw new BracketSeedingException(
        `Invalid seed_type ${seedType} for bracket ${bracket._id}`
      );
  }
}

async function calcPoolStandings(
  eventId,
  divisionId,
  seedCount,
  isSeedingReady
) {
  const teamIdsByPoolId = await getTeamIdsByPoolId(eventId, divisionId);

  const divisionStandings = await getTeamStandingsIfNeeded(
    eventId,
    divisionId,
    isSeedingReady
  );
  return Object.entries(teamIdsByPoolId)
    .map(([poolId, teamIds]) => {
      if (!teamIds || teamIds.length === 0) {
        return null;
      }
      const rankedTeamIds = isSeedingReady
        ? getRankedTeamsFromPool(teamIds, divisionStandings)
        : teamIds;
      const chosenTeamIds =
        seedCount === -1 ? rankedTeamIds : rankedTeamIds.slice(0, seedCount);
      return {
        poolId: poolId.toString(),
        standings: chosenTeamIds.map((teamId, index) => ({
          id: teamId,
          position: index + 1,
        })),
      };
    })
    .filter(Boolean);
}

async function calcDivisionStandings(
  eventId,
  divisionId,
  seedCount,
  isSeedingReady
) {
  if (isSeedingReady) {
    const divisionStandings = await getTeamStandingsIfNeeded(
      eventId,
      divisionId,
      true
    );
    const chosenStandings =
      seedCount === -1
        ? divisionStandings
        : divisionStandings.slice(0, seedCount);
    return chosenStandings.map((team) => team._id.toString());
  } else {
    const registrations = await EventRegistration.find({
      event: eventId,
      division: divisionId,
      isDeleted: { $ne: true },
    }).select(["team"]);

    const chosenRegs =
      seedCount === -1 ? registrations : registrations.slice(0, seedCount);
    return chosenRegs.map((reg) => reg.team.toString());
  }
}

async function getTeamStandingsIfNeeded(eventId, divisionId, isSeedingReady) {
  const { teamsStandings: divisionStandings } = isSeedingReady
    ? await getRecordTeamStandings({
        eventId,
        divisionId,
      })
    : {};
  return divisionStandings;
}

function getRankedTeamsFromPool(teamIds, divisionStandings) {
  const teamsInPool = new Set(teamIds);
  return divisionStandings.flatMap((x) => {
    const id = x._id.toString();
    return teamsInPool.has(id) ? [id] : [];
  });
}

/**
 * Save the given seedings to the bracket, and save the BracketModel.
 *
 * This is broken out from calcTeamsForBracket because if createBracket is
 * called with isBracketSizeReady === true then this function is not called
 * (we calc the current seeding to get the bracket size, but we're not
 * committing to the teams to their first-round locations).
 *
 * @param bracket {BracketModel}
 * @param seedings {[]}
 * @param isFilled {boolean} true if this is the committed seedings, false
 * if this is just placeholder seedings.
 */
async function saveSeedings(bracket, seedings, isFilled) {
  await manager.update.seedingIds(bracket._id.toString(), seedings, true);
  bracket.isFilled = isFilled;
  await bracket.save();
}

/**
 * Call saveSeedings with the given seedings, replace first-round TBDs with
 * BYEs, and then if isSeedingReady is false, replace the teams with placeholders.
 *
 * This results in a bracket with all the slots present, and those slots
 * are either filled with teams or placeholders depending upon
 * isSeedingReady.
 */
async function createBracketPositions(
  bracket,
  seedings,
  isSeedingReady,
  poolSeedingSelections,
  divisionSeedingSelections
) {
  await saveSeedings(bracket, seedings, isSeedingReady);

  const bracketId = bracket._id;
  const round1Id = bracket.rounds[0]?._id.toString();
  if (round1Id) {
    await convertTBDsToByes(bracketId, round1Id);
    await GameModel.updateMany(
      { bracketId, roundId: round1Id, groupId: bracket.groups[0]?._id },
      { $unset: { [`opponent1.position`]: "", [`opponent2.position`]: "" } }
    );
  }

  if (!isSeedingReady) {
    const updatedBracket = await BracketModel.findById(bracketId, "rounds", {
      lean: true,
    });

    const gamesModel = await GameModel.find(
      { bracketId, roundId: updatedBracket.rounds[0]._id },
      { opponent1: 1, opponent2: 1, _id: 1 },
      { lean: true }
    );

    const matchOverride = [];

    if (bracket.seedType === PopulateFrom.PoolStandings) {
      const pools = await PoolModel.find(
        { divisionId: bracket.divisionId, isDeleted: false },
        "poolName",
        { lean: true }
      );

      const teamsWithData = new Map();
      poolSeedingSelections.forEach((pool) => {
        const poolId = pool.poolId;

        const poolName = pools.find(
          (pool) => pool._id.toString() === poolId
        ).poolName;

        pool.standings.forEach((team) => {
          teamsWithData.set(team.id, { seed: team.position, poolName, poolId });
        });
      });

      const bulkOperations = gamesModel.map((game) => {
        const team1 = game.opponent1?.id
          ? teamsWithData?.get(game.opponent1.id)
          : null;
        const team2 = game.opponent2?.id
          ? teamsWithData?.get(game.opponent2.id)
          : null;
        const match = {
          matchId: game._id,
        };

        const meta = {};
        if (team1 !== null && team1 !== undefined) {
          meta.opponent1_from = {
            seed_number: team1.seed,
            type: "pool_seed",
            pool_id: team1.poolId,
          };
          match.opponent1Name = `${team1.poolName} Seed ${team1.seed}`;
        }
        if (team2 !== null && team2 !== undefined) {
          meta.opponent2_from = {
            seed_number: team2.seed,
            type: "pool_seed",
            pool_id: team2.poolId,
          };
          match.opponent2Name = `${team2.poolName} Seed ${team2.seed}`;
        }

        if (Object.keys(meta).length > 0) {
          matchOverride.push(match);
          return {
            updateOne: {
              filter: { _id: game._id, bracketId },
              update: {
                $set: { meta },
              },
            },
          };
        }
        return null;
      });

      const filteredOperations = bulkOperations.filter((op) => op !== null);

      if (filteredOperations.length > 0) {
        await GameModel.bulkWrite(filteredOperations);
      }

      if (matchOverride.length > 0) {
        await BracketModel.updateOne(
          { _id: bracketId },
          {
            $set: { matchOverride },
          }
        );
      }
    } else if (bracket.seedType === PopulateFrom.DivisionStandings) {
      const bulkOperations = gamesModel.map((game) => {
        const team1 = game.opponent1?.id
          ? divisionSeedingSelections?.get(game.opponent1.id)
          : null;
        const team2 = game.opponent2?.id
          ? divisionSeedingSelections?.get(game.opponent2.id)
          : null;
        const match = {
          matchId: game._id,
        };

        const meta = {};
        if (team1 !== null && team1 !== undefined) {
          meta.opponent1_from = team1;
          match.opponent1Name = `Seed ${team1.seed_number}`;
        }
        if (team2 !== null && team2 !== undefined) {
          meta.opponent2_from = team2;
          match.opponent2Name = `Seed ${team2.seed_number}`;
        }

        if (Object.keys(meta).length > 0) {
          matchOverride.push(match);
          return {
            updateOne: {
              filter: { _id: game._id, bracketId },
              update: {
                $set: { meta },
              },
            },
          };
        }
        return null;
      });

      const filteredOperations = bulkOperations.filter((op) => op !== null);

      if (filteredOperations.length > 0) {
        await GameModel.bulkWrite(filteredOperations);
      }

      if (matchOverride.length > 0) {
        await BracketModel.updateOne(
          { _id: bracketId },
          {
            $set: { matchOverride },
          }
        );
      }
    }

    await GameModel.updateMany(
      { bracketId, opponent1: { $ne: null } },
      {
        $set: {
          "opponent1.id": null,
        },
        $unset: {
          homeTeam: true,
        },
      }
    );
    await GameModel.updateMany(
      { bracketId, opponent2: { $ne: null } },
      {
        $set: {
          "opponent2.id": null,
        },
        $unset: {
          opponentTeam: true,
        },
      }
    );
  }
}

/**
 * Convert TBDs to BYEs in the given bracket / round (which is always round 1).
 *
 * We don't use the TBD slots because we don't generate the bracket until the
 * division / pool sizes are set, so any first-round empty slots are
 * automatically BYEs.
 *
 * brackets-manager has a method for this -- confirmSeeding -- but it is
 * buggy in our configuration (using IDs to reference to teams, not names).
 * We do it ourselves instead.
 */
async function convertTBDsToByes(bracketId, roundId) {
  await GameModel.updateMany(
    {
      bracketId,
      roundId,
      "opponent1.id": { $type: mongoose.mongo.BSONType.null },
    },
    {
      $set: {
        opponent1: null,
      },
    }
  );
  await GameModel.updateMany(
    {
      bracketId,
      roundId,
      "opponent2.id": { $type: mongoose.mongo.BSONType.null },
    },
    {
      $set: {
        opponent2: null,
      },
    }
  );
}

module.exports = {
  BracketSeedingException,
  calcTeamsForBracket,
  createBracketPositions,
  calcPoolStandings,
  calcDivisionStandings,
};
