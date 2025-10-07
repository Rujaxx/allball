const { helpers } = require("brackets-manager");
const { Status } = require("brackets-model");
const mongoose = require("mongoose");
const { ObjectId } = mongoose.Types;

const {
  indexById,
  indexByProperty,
  mergeDictOfLists,
} = require("../../helpers/dict-utils");
const { calcGeodistanceLonLat } = require("../../helpers/geodistance");
const {
  getUniqueIDs,
  makeConditionFromQueryParams,
  makeObjectIdArray,
} = require("../../helpers/mongo-utils");
const {
  removeUndefinedValues,
  removeUndefinedOrBlankValues,
} = require("../../helpers/removeUndefinedValues.helper");

const EventRegistrationModel =
  require("../../../v7/modules/eventRegistration/eventRegistration.model").default;
const GameModel = require("../../../v7/modules/game/game.model").default;
const {
  makeUpcomingGamesLookupAllDetailsStages,
} = require("../../../v7/helpers/getAllEvent.helper");
const {
  gameModelTournamentsFields,
} = require("../../../v7/modules/game/game-model-helpers");
const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const VenueModel = require("../../../v7/modules/venue/venue.model").default;
const DivisionModel = require("../../../v7/modules/division/division.model");

const { sendAlertToSlack } = require("../debugging/debugging-alerts");
const {
  sendNotificationsForChangedGames,
} = require("../game/gameNotifications");
const { makeDivisionDescriptor } = require("../game/gamePairNames");
const { findTeamDetailsForScheduling } = require("../game/gameScheduling");
const { getPublishedGames } = require("../game/scheduleGame.helper");
const {
  sendPNOnPublishedGame,
} = require("../../../v7/helpers/publishGames.helper");
const { getQuarterUpdateStatTypeId } = require("../../stats/stats-helpers");
const { getTeamRoleIds } = require("../teams/team-helpers");

const BracketModel = require("./bracket.model");
const {
  createConsolationGameForParticipantIfNecessary,
} = require("./bracketConsolationGames");
const {
  addBracketFieldsToGames,
  lookupBracketStages,
} = require("./bracketLookups");
const {
  calcChildGames,
  calcGameInBracketNumber,
  calcParentGameInBracketNumbers,
  calcParentGames,
  makeNameForGame,
  makeNameFromBracketLocationOrOverrides,
  calculateLoserGameInRoundNumber,
  calculateLoserRoundNumber,
} = require("./bracketUtils");

const logger = require("../../../../app-config/utills/winston.util");
const manager = require("./bracketManagerSingleton");

class UpdateTournamentGameScoreException extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Update the tournament bracket to record the given score and move the
 * winner forward to the next round.
 *
 * Be careful here: team1Id / team2Id and team1Score / team2Score are in the
 * order that they were given to us by the frontend.  This is not necessarily
 * the order that they appear in the ScheduleGamesModel!  The UI always puts
 * the user's team first, regardless of whether they were home or away.
 * It is on us to make sure we get the scores the right way around.
 *
 * @param {ScheduleGamesModel} scheduleGame
 * @param {string} team1Id
 * @param {string} team2Id
 * @param {number} team1Score
 * @param {number} team2Score
 * @return {Promise<void>}
 */
async function updateTournamentGameScore(
  scheduleGame,
  team1Id,
  team2Id,
  team1Score,
  team2Score
) {
  const {
    _id: scheduleGameId,
    bracketId,
    eventid: eventId,
    gameId,
    teams,
  } = scheduleGame;
  if (!bracketId || !gameId) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has bracketId=${bracketId}, gameId=${gameId}`
    );
  }
  if (teams.length !== 2) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has missing teams!`
    );
  }
  const t1 = teams[0].teamid?.toString();
  const t2 = teams[1].teamid?.toString();
  if (!t1 || !t2) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has teams[0].teamid=${t1}, teams[1].teamid=${t2}!`
    );
  }
  const providedTeamIds = [team1Id, team2Id];
  if (!providedTeamIds.includes(t1) || !providedTeamIds.includes(t2)) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has teams[0].teamid=${t1}, teams[1].teamid=${t2} but we were given [${team1Id}, ${team2Id}]`
    );
  }
  const bracket = await BracketModel.findById(bracketId);
  if (!bracket) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has bracketId=${bracketId} but the bracket is missing (deleted?)`
    );
  }
  const game = await GameModel.findById(gameId);
  if (!game) {
    throw new UpdateTournamentGameScoreException(
      `Scheduled game ${scheduleGameId} has gameId=${gameId} but the game is missing (deleted?)`
    );
  }

  let oppo1Score;
  let oppo2Score;
  if (team1Id === t1) {
    oppo1Score = team1Score;
    oppo2Score = team2Score;
  } else {
    oppo1Score = team2Score;
    oppo2Score = team1Score;
  }

  manager.storage.resetChangeHistory();
  await manager.update.match({
    id: gameId.toString(),
    stage_id: bracketId.toString(),
    round_id: game.roundId.toString(),
    status: Status.Completed,
    opponent1: {
      score: oppo1Score,
    },
    opponent2: {
      score: oppo2Score,
    },
  });

  const { game: changedGames, scheduleGame: changedScheduleGames } =
    manager.storage.changeHistory;
  (async () => {
    try {
      await sendNotificationsForChangedGames(
        changedGames,
        changedScheduleGames,
        eventId
      );
    } catch (error) {
      const msg = "updateTournamentGameScore: failed to send notifications";
      const meta = { gameId, eventId, error };
      logger.error(msg, meta);
      sendAlertToSlack("error", msg, undefined, meta);
    }
  })();

  if (
    bracket.settings.gameGuarantee < 2 ||
    bracket.type !== "double_elimination"
  ) {
    // Consolation games not required in this bracket.
    return;
  }

  const winnerSide =
    team1Score > team2Score
      ? "opponent1"
      : team1Score < team2Score
      ? "opponent2"
      : null;

  if (winnerSide === null) {
    throw new UpdateTournamentGameScoreException(
      "Score is a draw, which is forbidden in double elimination"
    );
  }

  const loserSide = helpers.getOtherSide(winnerSide);
  if (loserSide === null) {
    throw new UpdateTournamentGameScoreException("Failed to find loser!");
  }

  await createConsolationGameForParticipantIfNecessary(
    bracket,
    game,
    game[winnerSide].id
  );

  await createConsolationGameForParticipantIfNecessary(
    bracket,
    game,
    game[loserSide].id
  );
}

/**
 * Return all the tournament games that the given teams might play in, but
 * are not currently placed into. This effectively walks the path from their
 * current position in the bracket to the final.
 *
 * If they have already lost then nothing is returned for that bracket.
 *
 * If eventId is left out of the query, this request is for all
 * tournaments that the team is registered for.  (In the future you may
 * want to add a min-date to this query, so that the request is not
 * unbounded.)
 *
 * If bracketId is provided, the query will specifically return games from
 * that bracket. Otherwise, it will search across all brackets where the team
 * is registered.
 *
 * @param {{teamIds: string, eventId?: string}} query
 * @param {string} userId
 * @param {string?} bracketId - (Optional) The ID of the specific bracket to filter the games by. If omitted, games from all brackets are considered.
 * @return {Promise<object[]>} The ScheduleGame or Game model for
 * each game (depending on whether the game is scheduled yet) along with
 * the usual decorations for the bracket fields.
 */
async function getPotentialTournamentGames(query, userId, bracketId = null) {
  const { eventId, teamIds: queryTeamIds } = query;
  const teamIds = makeObjectIdArray(queryTeamIds);
  if (!teamIds.length) {
    return [];
  }

  let brackets;
  if (bracketId) {
    brackets = await findBrackets({ _id: bracketId });
  } else {
    brackets = await findBracketsForQuery({
      eventId,
      teamIds,
    });
  }

  if (!brackets.length) {
    return [];
  }
  const bracketsById = indexById(brackets);

  const queryCondition = makeConditionFromQueryParams({
    bracketIds: brackets.map((x) => x._id),
    teamIds,
  });
  const currentGamesCondition = {
    bracketId: queryCondition.bracketId,
    $or: [
      {
        homeTeam: queryCondition.teamId,
      },
      {
        opponentTeam: queryCondition.teamId,
      },
    ],
  };

  const currentGames = await findGames(currentGamesCondition);
  const potentialGamesPromises = brackets.map(async (bracket) => {
    const groupsOfBrackets = bracket.groups;

    let lastPlayedGamesArray = [];
    let grandFinalGames = [];

    for (const group of groupsOfBrackets) {
      // To handle potential games of double elimination and single elimination
      // we only need the last played game
      const lastPlayedGames = getLastPlayedRound(
        currentGames,
        group._id,
        bracket.rounds
      );
      if (lastPlayedGames) {
        // In double elimination, group number 3 is for grand final games
        // if there is a grandFinal game played we only going to pass to the function `findAllChildGamesFromBrackets`
        // the last grandFinal game
        if (group.number === 3) {
          grandFinalGames.push(lastPlayedGames);
        } else {
          lastPlayedGamesArray.push(lastPlayedGames);
        }
      }
    }

    return findAllChildGamesFromBrackets(
      grandFinalGames.length > 0 ? grandFinalGames : lastPlayedGamesArray,
      teamIds,
      bracketsById
    );
  });

  const potentialGamesArrays = await Promise.all(potentialGamesPromises);

  const potentialGames = potentialGamesArrays.flat();

  const [teamRoleIds, quarterUpdateStatTypeId] = await Promise.all([
    getTeamRoleIds(teamIds, userId),
    getQuarterUpdateStatTypeId(),
  ]);
  const scheduledGames =
    potentialGames.length === 0
      ? []
      : await findScheduledGamesForGameIds(
          potentialGames.map((g) => g._id),
          teamIds,
          userId,
          teamRoleIds,
          quarterUpdateStatTypeId
        );
  const placeholderGames = await findAllPlaceholderGames(
    Object.keys(bracketsById),
    teamIds,
    userId,
    teamRoleIds,
    quarterUpdateStatTypeId
  );
  scheduledGames.push(...placeholderGames);

  await addBracketFieldsToGames(scheduledGames, {
    deleteBracketFieldAfterwards: true,
    forPotentialGames: true,
  });

  return scheduledGames;
}

/**
 * Return all the saved potential tournament games that the given teams might play in.
 * This retrieves the potential games already stored in the database, rather than
 * calculating them dynamically.
 * @param {{teamIds: string, eventId?: string}} query
 * @param {string} userId
 * @param {string?} bracketId - (Optional) The ID of the specific bracket to filter the games by. If omitted, games from all brackets are considered.
 * @return {Promise<object[{_id:string}]>} The ScheduleGame or Game model for
 * each game (depending on whether the game is scheduled yet) along with
 * the usual decorations for the bracket fields.
 */
async function getPotentialTournamentGamesStored(
  query,
  userId,
  bracketId = null
) {
  const { eventId, teamIds: queryTeamIds } = query;
  const teamIds = makeObjectIdArray(queryTeamIds);
  if (!teamIds.length) {
    return [];
  }

  let brackets;
  if (bracketId) {
    brackets = await findBrackets({ _id: bracketId });
  } else {
    brackets = await findBracketsForQuery({
      eventId,
      teamIds,
    });
  }

  if (!brackets.length) {
    return [];
  }
  const bracketsById = indexById(brackets);

  // Replaced "removeUndefinedValues" with "removeUndefinedOrBlankValues" eventid was coming as empty string

  const storedPotentialGames = (
    await EventRegistrationModel.find(
      removeUndefinedOrBlankValues({
        event: eventId,
        team: { $in: teamIds },
        potentialGames: { $exists: true },
      }),
      { potentialGames: true }
    )
      .populate("potentialGames")
      .lean()
  )
    .map((teamData) => teamData?.potentialGames)
    .flat();

  const [teamRoleIds, quarterUpdateStatTypeId] = await Promise.all([
    getTeamRoleIds(teamIds, userId),
    getQuarterUpdateStatTypeId(),
  ]);
  const scheduledGames =
    storedPotentialGames.length === 0
      ? []
      : await findScheduledGamesForGameIds(
          storedPotentialGames.map((g) => g.gameId),
          teamIds,
          userId,
          teamRoleIds,
          quarterUpdateStatTypeId
        );
  const placeholderGames = await findAllPlaceholderGames(
    Object.keys(bracketsById),
    teamIds,
    userId,
    teamRoleIds,
    quarterUpdateStatTypeId
  );
  scheduledGames.push(...placeholderGames);

  await addBracketFieldsToGames(scheduledGames, {
    deleteBracketFieldAfterwards: true,
    forPotentialGames: true,
    newNameFormat: true,
    getAllGameEventsScreen: true,
  });

  return scheduledGames;
}

/**
 * Finds the last played match in a specific group within a series of rounds.
 *
 * @param {Array<Object>} matchs - An array of match objects.
 * @param {string} groupId - The identifier of the group whose last played match is being searched for.
 * @param {Array<Object>} rounds - An array of round objects.
 * @returns {Object|undefined} - Returns the match corresponding to the last played round in the specified group, or `undefined` if no match is found.
 */
function getLastPlayedRound(matchs, groupId, rounds) {
  const roundsMap = rounds.reduce((acc, round) => {
    acc[round._id.toString()] = round;
    return acc;
  }, {});

  let lastRoundPlayed = null;
  let lastMatchPlayed = null;

  for (const match of matchs) {
    if (match.groupId == groupId) {
      const currentRound = roundsMap[match.roundId];
      if (!lastRoundPlayed || currentRound.number > lastRoundPlayed.number) {
        lastRoundPlayed = currentRound;
        lastMatchPlayed = match;
      }
    }
  }

  return lastMatchPlayed;
}

/**
 * @param {string} eventId
 * @param {ObjectId[]} teamIds
 * @return {Promise<BracketModel[]>}
 */
async function findBracketsForQuery({ eventId, teamIds }) {
  const eventRegistrationCondition = makeConditionFromQueryParams({
    eventId,
    teamIds,
  });
  const regs = await findEventRegistration(
    removeUndefinedValues({
      isDeleted: { $ne: true },
      event: eventRegistrationCondition.eventId,
      team: eventRegistrationCondition.teamId,
    })
  );
  if (!regs.length) {
    return [];
  }

  const filterDivisionIds = getUniqueIDs(regs, (r) => r.division);

  const bracketCondition = {
    isDeleted: { $ne: true },
    publishedOn: { $exists: true },
    ...makeConditionFromQueryParams({
      divisionId: filterDivisionIds,
    }),
  };

  return findBrackets(bracketCondition);
}

/**
 * @param {ObjectId[]} gameIds
 * @param {ObjectId[]} teamIds
 * @param {string} userId
 * @param {ObjectId[]} teamRoleIds
 * @param {ObjectId} quarterUpdateStatTypeId
 * @return {Promise<ScheduleGamesModel[]>}
 */
async function findScheduledGamesForGameIds(
  gameIds,
  teamIds,
  userId,
  teamRoleIds,
  quarterUpdateStatTypeId
) {
  const pipeline = [
    {
      $match: makeConditionFromQueryParams({
        gameIds,
        status: "published",
      }),
    },
    ...makeUpcomingGamesLookupAllDetailsStages({
      quarterUpdateStatTypeId,
      teamId: teamIds,
      teamInviteId: teamRoleIds,
      userId,
    }),
  ];

  return ScheduleGamesModel.aggregate(pipeline);
}

/**
 * Find all the games that a team could possibly play in, assuming that they're
 * playing in the given currentGames and they win all their games from there,
 * or they lose a game that leads to a consolation final.
 * If currentGames is empty, then assume that any first-round game not yet
 * filled is a possibility.
 *
 * This effectively gives the path from the given games to the final or
 * consolation final, through each of the corresponding brackets.
 *
 * @param {GameModel[]} currentGames
 * @param {ObjectId[]} teamIds
 * @param {{[bracketId: string]: BracketModel}} bracketsById
 * @return {Promise<GameModel[]>}
 */
async function findAllChildGamesFromBrackets(
  currentGames,
  teamIds,
  bracketsById
) {
  const currentGamesByBracketId = indexByProperty(
    currentGames,
    (x) => x.bracketId
  );
  const missingBracketIds = new Set(Object.keys(bracketsById));
  for (const bracketId of Object.keys(currentGamesByBracketId)) {
    missingBracketIds.delete(bracketId);
  }
  const entryGames = await findEntryGames([...missingBracketIds], bracketsById);
  const entryGamesByBracketId = indexByProperty(entryGames, (x) => x.bracketId);
  const allGamesByBracketId = mergeDictOfLists(
    currentGamesByBracketId,
    entryGamesByBracketId
  );

  const result = [];
  result.push(...entryGames);
  for (const [bracketId, games] of Object.entries(allGamesByBracketId)) {
    const bracket = bracketsById[bracketId];
    const roundCount = bracket?.rounds?.length;
    if (!roundCount) {
      continue;
    }
    const roundsById = indexById(bracket.rounds);

    const totalGamesByRounds = await totalGamesPerRound(bracketId);

    const latestGames = findLatestGames(games, roundsById);
    const latestWinningGames = latestGames.filter((game) => {
      const { opponent1, opponent2 } = game;
      for (const teamId of teamIds) {
        if (opponent1?.id === teamId.toString() && opponent1.result === "win") {
          return true;
        }
        if (opponent2?.id === teamId.toString() && opponent2.result === "win") {
          return true;
        }
      }
      return !opponent1?.result;
    });
    if (!latestWinningGames.length) {
      continue; //changed return [], to continue. because it is falling in multiple team selection
    }
    const gs = await findAllChildGames(
      latestWinningGames,
      bracket,
      roundsById,
      totalGamesByRounds
    );
    result.push(...gs);
  }

  return result;
}

/**
 * @param {GameModel[]} startGames
 * @param {BracketModel} bracket
 * @param {{[roundId: string]: object}} roundsById
 * @return {Promise<GameModel[]>}
 */
async function findAllChildGames(
  startGames,
  bracket,
  roundsById,
  totalGamesByRound = {}
) {
  const result = [];
  const seen = new Set();
  for (const startGame of startGames) {
    const childGames = await findAllChildGamesFromSingle(
      startGame,
      bracket,
      roundsById,
      seen,
      totalGamesByRound
    );
    result.push(...childGames);
  }
  return result;
}

/**
 * @param {string[]} bracketIds
 * @param {ObjectId[]} teamIds
 * @param {string} userId
 * @param {ObjectId[]} teamRoleIds
 * @param {ObjectId} quarterUpdateStatTypeId
 * @return {Promise<ScheduleGamesModel[]>}
 */
async function findAllPlaceholderGames(
  bracketIds,
  teamIds,
  userId,
  teamRoleIds,
  quarterUpdateStatTypeId
) {
  const pipeline = [
    {
      $match: makeConditionFromQueryParams({
        bracketIds,
        isPlaceholder: true,
        status: "published",
      }),
    },
    ...makeUpcomingGamesLookupAllDetailsStages({
      quarterUpdateStatTypeId,
      teamId: teamIds,
      teamInviteId: teamRoleIds,
      userId,
    }),
  ];

  return ScheduleGamesModel.aggregate(pipeline);
}

/**
 * @param {GameModel} startGame
 * @param {BracketModel} bracket
 * @param {{[roundId: string]: object}} roundsById
 * @param {Set<string>} seen The gameIds that we've already seen. Once we
 * hit one of these, we stop. This covers the case where the team has multiple
 * first-round entry points, so each path up to the final eventually
 * converges and we don't need to repeat the later games.
 * @return {Promise<GameModel[]>}
 */
async function findAllChildGamesFromSingle(
  startGame,
  bracket,
  roundsById,
  seen,
  totalGamesByRound = {}
) {
  const result = [];
  const gameQueue = [startGame];
  while (gameQueue.length) {
    const game = gameQueue.shift();
    const round = roundsById[game.roundId];
    if (!round) {
      return result;
    }
    const group = bracket.groups.find((g) => g._id.toString() === game.groupId);
    game.totalGamesInRound = totalGamesByRound[game.roundId] ?? 0;
    const childGames = await getChildGames(
      bracket,
      group,
      round.number,
      game.number,
      game.totalGamesInRound
    );

    for (const childGame of childGames) {
      const childGameId = childGame?._id.toString();
      if (childGame && !seen.has(childGameId)) {
        result.push(childGame);
        seen.add(childGameId);
        gameQueue.push(childGame);
      }
    }
  }
  return result;
}

/**
 * Find all the first-round games in the given brackets that have open
 * slots.
 *
 * @param {string[]} bracketIds
 * @param {{[bracketId: string]: BracketModel}} bracketsById
 * @return Promise<GameModel[]>
 */
async function findEntryGames(bracketIds, bracketsById) {
  if (!bracketIds?.length) {
    return [];
  }
  const roundIds = [];
  for (const bracketId of bracketIds) {
    const bracket = bracketsById[bracketId];
    if (!bracket?.rounds?.length) {
      continue;
    }
    roundIds.push(
      ...bracket.rounds
        .filter((r, idx) => idx === 0 || r.isEntry)
        .map((r) => r._id)
    );
  }
  const cond = {
    ...makeConditionFromQueryParams({ roundIds }),
    $or: [
      { "opponent1.id": { $type: mongoose.mongo.BSONType.null } },
      { "opponent2.id": { $type: mongoose.mongo.BSONType.null } },
    ],
  };
  return findGames(cond);
}

/**
 * @param {BracketModel} bracket
 * @param group
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @param {number} totalGamesInRound
 * @return {Promise<GameModel[]>}
 */
async function getChildGames(
  bracket,
  group,
  roundNumber,
  gameInRoundNumber,
  totalGamesInRound
) {
  const bracketId = bracket._id;
  const childGames = calcChildGames(
    bracket,
    group,
    roundNumber,
    gameInRoundNumber,
    totalGamesInRound
  );
  if (!childGames.length) {
    // Final game, so no children.
    return [];
  }
  const result = [];
  for (const childGame of childGames) {
    const {
      groupNumber: childGroupNumber,
      roundNumber: childRoundNumber,
      gameInRoundNumber: childGameInRoundNumber,
    } = childGame;
    const childGroup = bracket.groups.find(
      (g) => g.number === childGroupNumber
    );
    if (!childGroup) {
      continue;
    }
    const childGroupId = childGroup._id.toString();
    const childRound = bracket.rounds.find(
      (r) =>
        r.groupId.toString() === childGroupId && r.number === childRoundNumber
    );
    if (!childRound) {
      continue;
    }
    const game = await getGameByRoundAndNumber(
      bracketId,
      childRound._id,
      childGameInRoundNumber
    );
    if (game) {
      result.push(game);
    }
  }
  return result;
}

/**
 * @param {ObjectId} bracketId
 * @param {ObjectId} roundId
 * @param {number} number
 * @return {Promise<GameModel|undefined>}
 */
async function getGameByRoundAndNumber(bracketId, roundId, number) {
  const l = await GameModel.find({
    bracketId,
    roundId,
    number,
  })
    .populate("bracketId")
    .select(["-__v"])
    .lean();
  const g = l[0];
  if (!g) {
    return;
  }
  return {
    ...g,
    bracket: g.bracketId,
    bracketId: g.bracketId._id,
  };
}

/**
 * Return the latest game(s) in the given list, ordered by round. In other
 * words, the furthest in the tournament that they've qualified so far.
 * Note that the return value can be a list, which would be expected if the
 * tournament hasn't started yet, so all first-round games are potential
 * entry-points to the tournament.
 *
 * @param {GameModel[]} games
 * @param {{[roundId: string]: object}} roundsById
 * @return {GameModel[]}
 */
function findLatestGames(games, roundsById) {
  let roundNumber = 0;
  let result = [];
  for (const game of games) {
    const round = roundsById[game.roundId];
    if (round?.number > roundNumber) {
      roundNumber = round.number;
      result = [game];
    } else if (round?.number === roundNumber) {
      result.push(game);
    }
  }
  return result;
}

async function getUnscheduledTournamentGames(eventId, queryParams) {
  const queryCondition = makeConditionFromQueryParams({
    eventId,
    ...queryParams,
  });
  const bracketCondition = {
    isDeleted: { $ne: true },
    eventId: queryCondition.eventId,
    divisionId: queryCondition.divisionId,
    _id: queryCondition.bracketId,
  };
  const eventRegistrationCondition = {
    isDeleted: { $ne: true },
    team: queryCondition.teamIds,
    event: queryCondition.eventId,
    division: queryCondition.divisionId,
    gender: queryCondition.gender,
    status: queryCondition.status,
  };
  const divisionCondition = {
    isDelete: { $ne: true },
    gender: queryCondition.gender,
    eventId: queryCondition.eventId,
  };
  let gameConditon = {
    isMoved: false,
  };
  if (queryCondition.mode === "published") {
    gameConditon = { status: "published" };
  }

  const divisions = await DivisionModel.find(
    removeUndefinedOrBlankValues({
      _id: queryCondition.divisionId,
      ...divisionCondition,
    })
  ).lean();
  if (divisions.length == 0) {
    return [];
  }
  const divisionIds = divisions.map((x) => x._id);
  const brackets = await findBrackets({
    ...bracketCondition,
    divisionId: { $in: divisionIds },
  });
  if (brackets.length === 0) {
    return [];
  }

  for (let bracket of brackets) {
    const stageData = await manager.get.stageData(bracket._id);
    bracket.match = stageData.match || [];
  }
  const bracketsById = indexById(brackets);
  const groupsById = makeGroupsById(brackets);
  const roundsById = makeRoundsById(brackets);

  const divisionById = indexById(divisions);
  const regs = await findRegisteredTeams(
    eventId,
    eventRegistrationCondition,
    divisionCondition
  );
  if (regs.length === 0) {
    return [];
  }

  const regsByTeamId = indexById(regs);
  const gamesCondition = makeConditionFromQueryParams({
    bracketId: brackets.map((x) => x._id),
  });

  const venueId = queryCondition.venueId;
  const venue = venueId ? await getVenue(venueId) : undefined;

  /**
   * @type {GameModel[]}
   */
  const games = await GameModel.find(gamesCondition).select([
    "_id",
    "opponent1",
    "opponent2",
    "bracketId",
    "groupId",
    "roundId",
    "number",
    "meta",
    "consolationGame",
  ]);
  const gameIds = games.map((x) => x._id);
  const scheduledGames = await ScheduleGamesModel.find({
    gameId: { $in: gameIds },
    ...gameConditon,
  }).select("gameId");
  const scheduledGameIds = new Set(
    scheduledGames.map((x) => x.gameId.toString())
  );

  // Note that queryTeamIds is the valid team IDs in the given query.
  // Compare with regsByTeamIds, which is the team IDs for all teams that are
  // registered for the qualifying divisions, which can be a larger set.
  const queryTeamIds =
    queryCondition.teamIds?.length > 0
      ? new Set(queryCondition.teamIds)
      : undefined;
  const filteredGames = games.filter(
    (game) =>
      !scheduledGameIds.has(game._id.toString()) &&
      game.opponent1 !== null &&
      game.opponent2 !== null &&
      (!queryTeamIds ||
        queryTeamIds.has(game.opponent1?.id) ||
        queryTeamIds.has(game.opponent2?.id)) &&
      !game.opponent1.result &&
      !game.opponent2.result
  );

  return filteredGames
    .map((g) =>
      gameToMatch(
        g,
        eventId,
        regsByTeamId,
        bracketsById,
        groupsById,
        roundsById,
        venue,
        divisionById
      )
    )
    .filter(
      (game) =>
        !queryCondition.round ||
        game.roundNumber == parseInt(queryCondition.round)
    )
    .sort((a, b) => {
      const aName = a.bracket.name.toLowerCase();
      const bName = b.bracket.name.toLowerCase();
      if (aName < bName) {
        return -1;
      }
      if (aName > bName) {
        return 1;
      }
      return 0;
    });
}

function getVenue(venueId) {
  return VenueModel.findById(venueId).select("venueLocation.coordinates");
}

function makeGroupsById(brackets) {
  return Object.fromEntries(
    brackets.flatMap((b) => (b.groups || []).map((g) => [g._id, g]))
  );
}

function makeRoundsById(brackets) {
  return Object.fromEntries(
    brackets.flatMap((b) => (b.rounds || []).map((r) => [r._id, r]))
  );
}

/**
 * Convert a GameModel to the response expected by the webapp scheduler
 * grid.  This is for compat with the eventSchedule/web/pairup response.
 */
function gameToMatch(
  game,
  eventId,
  regsByTeamId,
  bracketsById,
  groupsById,
  roundsById,
  venue,
  divisionsById
) {
  //
  // Note:
  //
  // game.opponentX === null means that this is a bye.
  // These are filtered above.
  //
  // game.opponentX.id unset means that the team for this slot has not
  // yet been set, so this is a game with placeholders. This is a valid
  // target for scheduling, so we have to handle that here.
  //
  const team1Id = game.opponent1.id;
  const team2Id = game.opponent2.id;
  const reg1 = team1Id ? regsByTeamId[team1Id] : null;
  const reg2 = team2Id ? regsByTeamId[team2Id] : null;

  const { bracketId, groupId, roundId, number: gameInRoundNumber } = game;
  const consolationGame = game.consolationGame;

  // `mappedConsolation` represents consolation games that users can add and customize in the bracket editor viewer.
  const isMappedConsolation = consolationGame && groupId == undefined;

  const bracket = bracketsById[bracketId];
  const group = groupsById[groupId];
  const round = roundsById[roundId];
  const division = divisionsById[bracket.divisionId];
  const groupNumber = !isMappedConsolation ? group?.number || 1 : 4;
  const roundNumber = !isMappedConsolation ? round.number : 1;
  const divName = reg1
    ? makeDivisionDescriptor(reg1.divisionDetail)
    : `Round ${roundNumber} match`;
  const roundCount = !isMappedConsolation
    ? bracket.rounds.filter((r) => r.groupId.toString() === groupId.toString())
        .length
    : 1;
  const gameInBracketNumber = !isMappedConsolation
    ? calcGameInBracketNumber(bracket, group, roundNumber, gameInRoundNumber)
    : 1;
  const parentGames = !isMappedConsolation
    ? calcParentGames(bracket, groupNumber, roundNumber, gameInRoundNumber)
    : null;
  const parentNumbers = !isMappedConsolation
    ? calcParentGameInBracketNumbers(
        bracket,
        groupNumber,
        roundNumber,
        gameInRoundNumber
      )
    : null;

  function makeName(i, isAbbreviated) {
    return makeNameFromBracketLocationOrOverrides(
      bracket,
      game,
      i,
      parentGames,
      gameInRoundNumber,
      roundNumber,
      i === 0 ? game.opponent1 : game.opponent2,
      isAbbreviated
    );
  }

  const nameForGame = makeNameForGame(
    bracket,
    groupNumber,
    roundNumber,
    gameInRoundNumber,
    gameInBracketNumber,
    roundCount,
    false
  );
  const nameFromParent1 = makeName(0, false);
  const nameFromParent2 = makeName(1, false);
  const abbrNameFromParent1 = makeName(0, true);
  const abbrNameFromParent2 = makeName(1, true);
  const name1 = reg1 ? reg1.abbr || reg1.registeredName : abbrNameFromParent1;
  const name2 = reg2 ? reg2.abbr || reg2.registeredName : abbrNameFromParent2;
  const abbrName1 = reg1
    ? makeDivisionDescriptor(reg1.divisionDetail, true)
    : abbrNameFromParent1;
  const abbrName2 = reg2
    ? makeDivisionDescriptor(reg2.divisionDetail, true)
    : abbrNameFromParent2;
  const abbrDiv = `${abbrName1} vs ${abbrName2}`;
  const name = `${divName}: ${name1} vs ${name2}`;

  const locV = venue?.venueLocation?.coordinates;
  const loc1 = reg1?.coordinates;
  const loc2 = reg2?.coordinates;

  const distance = loc1 && loc2 ? calcGeodistanceLonLat(loc1, loc2) : 0;
  const distance1 = loc1 && locV ? calcGeodistanceLonLat(loc1, locV) : 0;
  const distance2 = loc2 && locV ? calcGeodistanceLonLat(loc2, locV) : 0;

  return {
    _id: game._id,
    type: "MATCH",
    name,
    nameForGame,
    division: {
      _id: bracket.divisionId,
      divisionName: division.divisionName,
      gender: division.gender,
      eventId,
    },
    teams: [
      reg1
        ? {
            ...reg1,
            distance: distance1 ? `${distance1}` : "-",
          }
        : {
            name: nameFromParent1,
            distance: "-",
            isPlaceholder: team1Id ? undefined : true,
            home: true,
          },
      reg2
        ? {
            ...reg2,
            distance: distance2 ? `${distance2}` : "-",
          }
        : {
            name: nameFromParent2,
            distance: "-",
            isPlaceholder: team2Id ? undefined : true,
          },
    ],
    distance,
    leftTeamPaidStatus: Boolean(reg1?.status === "paid"),
    rightTeamPaidStatus: Boolean(reg2?.status === "paid"),
    abbrDiv,
    bracket: bracket,
    bracketId: game.bracketId,
    gameInBracketNumber,
    gameInRoundNumber,
    parentNumbers,
    roundNumber,
    roundCount,
  };
}

/**
 * @param {object} condition
 * @return {Promise<BracketModel[]>}
 */
function findBrackets(condition) {
  return BracketModel.find(removeUndefinedValues(condition))
    .select([
      "divisionId",
      "name",
      "rounds",
      "groups",
      "settings",
      "type",
      "matchOverride",
      "isFilled",
      "publishedOn",
    ])
    .lean()
    .exec();
}

/**
 * @param {object} condition
 * @return {Promise<EventRegistrationModel[]>}
 */
function findEventRegistration(condition) {
  return EventRegistrationModel.find(removeUndefinedValues(condition))
    .select(["division", "event", "team"])
    .lean()
    .exec();
}

/**
 * @param {object} condition
 * @return {Promise<GameModel[]>}
 */
function findGames(condition) {
  return GameModel.find(removeUndefinedValues(condition))
    .select(["homeTeam", "opponentTeam", ...gameModelTournamentsFields])
    .lean()
    .exec();
}

/**
 * getTotalGamesInRound
 *
 * This function retrieves the total number of games for each round in a specific bracket from the "games" collection.
 *
 * @param {string} bracketId - The ID of the bracket for which you want to count games in each round.
 * @returns {Object} - A map where the key is the roundId and the value is the total number of games in that round.
 *
 */
async function totalGamesPerRound(bracketId) {
  const games = await GameModel.aggregate([
    {
      $match: { bracketId: mongoose.Types.ObjectId(bracketId) },
    },
    {
      $group: {
        _id: "$roundId",
        totalGames: { $sum: 1 },
      },
    },
  ]);

  const result = {};
  games.forEach((game) => {
    result[game._id] = game.totalGames;
  });

  return result;
}

async function findRegisteredTeams(
  eventId,
  eventRegistrationCondition,
  divisionCondition
) {
  const details = await findTeamDetailsForScheduling(
    eventId,
    removeUndefinedValues(eventRegistrationCondition),
    removeUndefinedValues(divisionCondition)
  );
  return Object.values(details).flatMap((x) => x.teams || []);
}

/**
 * @param {GameModel} game
 * @param {0|1} slot Which slot in the bracket game is being updated.
 * @param {string} teamId
 * @param {boolean} isBye
 * @return {Promise<GameModel>}
 */
async function changeTeamInTournamentGame(game, slot, teamId, isBye) {
  const newGame = await updateGameForTeamChange(game, slot, teamId, isBye);
  await updateScheduledGameForTeamChange(newGame, slot);
  return newGame;
}

/**
 * @param {GameModel} game
 * @param {0|1} slot Which slot in the bracket game is being updated.
 * @param {string} teamId
 * @param {boolean} isBye
 * @return {Promise<GameModel>}
 */
function updateGameForTeamChange(game, slot, teamId, isBye) {
  const slotKey = `opponent${slot + 1}`;
  const otherSlotKey = `opponent${slot === 0 ? 2 : 1}`;
  const teamKey = slot === 0 ? "homeTeam" : "opponentTeam";

  if (isBye) {
    // Setting a bye.  The opponent automatically gets a win.
    game[slotKey] = null;
    game[teamKey] = null;
    if (game[otherSlotKey]?.id) {
      game[otherSlotKey] = {
        ...game[otherSlotKey],
        result: "win",
      };
      game.status = Status.Completed;
    }
  } else {
    // Not setting a bye.  The result gets cleared, if any (thus clearing
    // any results awarded through a bye).
    game[slotKey] = {
      ...(game[slotKey] || {}),
      id: teamId,
      result: undefined,
    };
    game[teamKey] = teamId;
    if (game[otherSlotKey]?.result) {
      game[otherSlotKey] = {
        ...(game[otherSlotKey] || {}),
        result: undefined,
      };
    }
    // Note: If the games leading to this one are not yet played, then the
    // status should be Locked, not Ready.  The user probably shouldn't be
    // editing participants in this case though.
    game.status = game[otherSlotKey]?.id ? Status.Ready : Status.Waiting;
  }

  return game.save();
}

/**
 * @param {GameModel} game
 * @param {0|1} slot Which slot in the bracket game is being updated.
 * @return {Promise<void>}
 */
async function updateScheduledGameForTeamChange(game, slot) {
  const { _id: gameId } = game;

  const scheduledGames = await ScheduleGamesModel.find({
    gameId,
  }).exec();

  if (scheduledGames.length > 1) {
    logger.warn(
      `bracketGames.updateScheduledGameForTeamChange: Found ${scheduledGames.length} scheduled games for game ${gameId}. Updating all of them but was not expecting this!`
    );
  }
  for (const schedGame of scheduledGames) {
    schedGame.teams = [
      {
        teamid: game?.opponent1?.id,
        home: true,
      },
      {
        teamid: game?.opponent2?.id,
      },
    ];
    await schedGame.save();
    const isBracketCall = true;
    const isHomeTeam = slot === 0 ? "true" : "false";
    const games = await getPublishedGames({
      gameId: ObjectId(gameId),
      status: "published",
    });
    sendPNOnPublishedGame(games, isBracketCall, isHomeTeam);
  }
}

async function clearAllTournamentGameScores(bracketId) {
  if (!bracketId) {
    throw new Error("bracketId is required");
  }
  const games = await GameModel.aggregate([
    {
      $match: {
        bracketId: ObjectId(bracketId),
      },
    },
    ...lookupBracketStages,
    {
      $addFields: {
        round: {
          $first: {
            $let: {
              vars: { roundId: { $toObjectId: "$roundId" } },
              in: {
                $filter: {
                  input: "$bracket.rounds",
                  as: "round",
                  cond: {
                    $eq: ["$$round._id", "$$roundId"],
                  },
                },
              },
            },
          },
        },
      },
    },
  ]);
  if (games.length === 0) {
    return;
  }
  const gameIds = games.map((x) => x._id);
  const roundNumbers = [
    ...new Set(games.map((x) => x.round?.number).filter(Boolean)),
  ];
  roundNumbers.sort().reverse();

  // Unlock all the games first, otherwise brackets-manager refuses to
  // update them.
  await GameModel.updateMany(
    { _id: { $in: gameIds } },
    {
      $set: {
        status: Status.Ready,
      },
    }
  );

  for (const roundNumber of roundNumbers) {
    for (const game of games) {
      if (game.number === roundNumber) {
        await manager.update.match({
          id: game._id.toString(),
          stage_id: bracketId,
          round_id: game.roundId.toString(),
          opponent1: {
            score: null,
          },
          opponent2: {
            score: null,
          },
        });
      }
    }
  }

  // Unlock all the games again, because brackets-manager locked them during
  // the update above.
  await GameModel.updateMany(
    { _id: { $in: gameIds } },
    {
      $set: {
        status: Status.Ready,
      },
    }
  );

  await GameModel.updateMany(
    { bracketId },
    {
      $unset: {
        "opponent1.score": true,
        "opponent2.score": true,
      },
    }
  );
  await clearScheduleGameScores({ bracketId, gameIds });
}

/**
 * Clear the score on the given tournament game. This may trigger games in
 * future rounds to be updated too (e.g. removing teams that have already
 * qualified).
 *
 * @param {ObjectId} bracketId
 * @param {ObjectId} gameId
 * @param {boolean} clearScheduleGame Set to true if you want to clear the
 * score on the ScheduleGame too. Set this to false if you are deleting the
 * ScheduleGame.
 * @return {Promise<void>}
 */
async function clearTournamentGameScore({
  bracketId,
  gameId,
  clearScheduleGame,
}) {
  if (!bracketId || !gameId) {
    throw new Error("bracketId and gameId are required");
  }

  // Unlock the game first, otherwise brackets-manager refuses to
  // update it.
  const game = await GameModel.findByIdAndUpdate(gameId, {
    $set: {
      status: Status.Ready,
    },
  });

  manager.storage.resetChangeHistory();
  await manager.update.match({
    id: game._id.toString(),
    stage_id: bracketId.toString(),
    round_id: game.roundId.toString(),
    opponent1: {
      score: null,
    },
    opponent2: {
      score: null,
    },
  });

  await GameModel.findByIdAndUpdate(gameId, {
    $unset: {
      "opponent1.score": true,
      "opponent2.score": true,
    },
  });

  const { game: changedGames } = manager.storage.changeHistory;

  // Unlock any changed games again, because brackets-manager locked them
  // during the update above.  This is basically us fighting with
  // brackets-manager about whether clearing a game score is valid.
  if (changedGames?.length) {
    await GameModel.updateMany(
      { _id: { $in: changedGames.map(ObjectId) } },
      {
        $set: {
          status: Status.Ready,
        },
      }
    );
  }

  if (clearScheduleGame) {
    await clearScheduleGameScores({ bracketId, gameIds: [gameId] });
  }
}

function clearScheduleGameScores({ bracketId, gameIds }) {
  return ScheduleGamesModel.updateMany(
    { bracketId, gameId: { $in: gameIds } },
    {
      $unset: {
        "teams.$[t].score": true,
        "teams.$[t].won": true,
      },
    },
    { arrayFilters: [{ "t.score": { $exists: true } }] }
  );
}

/**
 * Finds the corresponding game in the loser bracket for a given game in the winner bracket.
 *
 * @async
 * @function findLoserBracketGame
 * @param {Object} bracket - The bracket object containing all rounds and groups information.
 * @param {Object} game - The game object from the winner bracket.
 * @param {string} bracketId - The ID of the bracket.
 * @returns {Promise<Object>} - An object containing:
 *   - `loserRoundGame` {Object|null}: The game in the loser bracket corresponding to the given game.
 *   - `round` {Object}: The round object of the current game in the winner bracket.
 *   - `gameInLoserBracket` {number}: The calculated game number in the loser bracket.
 */
async function findLoserBracketGame(bracket, game, bracketId) {
  const roundsById = indexById(bracket.rounds);
  const totalGamesByRounds = await totalGamesPerRound(bracketId);

  const gameNumber = game.number;
  const round = roundsById[game.roundId];
  const totalGamesInRound = totalGamesByRounds[game.roundId] ?? 0;
  const winnerRoundCount = bracket.rounds.filter(
    (r) =>
      r.groupId.toString() ===
      bracket.groups.find((g) => g.number === 1)._id.toString()
  ).length;

  const gameInLoserBracket = calculateLoserGameInRoundNumber(
    round.number,
    gameNumber,
    winnerRoundCount,
    totalGamesInRound
  );

  const loserGroup = bracket.groups[1];
  const loserRoundNumber = calculateLoserRoundNumber(round.number);
  const loserRound = bracket.rounds.find(
    (r) =>
      r.groupId.toString() === loserGroup._id.toString() &&
      r.number === loserRoundNumber
  );

  const loserRoundGame = await GameModel.findOne({
    bracketId: bracketId,
    roundId: loserRound._id,
    number: gameInLoserBracket,
  }).lean();

  return { loserRoundGame, round, gameInLoserBracket };
}
/**
 * Determines the slots to update and the opponent slot for a given game in a round.
 *
 * @function determineSlots
 * @param {Object} round - The round object containing the round's details.
 * @param {number} gameNumber - The number of the game in the round.
 * @returns {Object} - An object containing:
 *   - `slotToUpdate` {number}: The slot that needs to be updated (0 or 1).
 *   - `opponentSlot` {number}: The opposing slot (0 or 1) relative to the `slotToUpdate`.
 */
function determineSlots(round, gameNumber) {
  const isFirstRound = round.number === 1;
  const slotToUpdate = isFirstRound ? (gameNumber % 2 === 0 ? 1 : 0) : 0;
  const opponentSlot = slotToUpdate === 0 ? 1 : 0;

  return { slotToUpdate, opponentSlot };
}

/**
 * Updates a game in the loser bracket based on the provided parameters.
 *
 * @async
 * @function updateLoserBracketGame
 * @param {string} loserRoundGameId - The ID of the loser round game to update.
 * @param {number} slotToUpdate - The slot index (0 or 1) to update in the loser round game.
 * @param {number} opponentSlot - The slot index (0 or 1) of the opponent relative to the `slotToUpdate`.
 * @param {number} gameNumber - The game number from the winner bracket to associate with the loser bracket update.
 * @param {boolean} [reset=false] - Indicates if the operation is a reset of the loser round game.
 * @param {boolean} [bothTeamsBye=false] - Indicates if both teams in the loser round game are byes.
 * @param {Object|null} [nextMatch=null] - The next match object, if applicable, to update.
 *
 * @returns {Promise<void>} - Resolves when the updates are successfully applied to the database.
 */
async function updateLoserBracketGame(
  loserRoundGameId,
  slotToUpdate,
  opponentSlot,
  gameNumber,
  reset = false,
  bothTeamsBye = false,
  nextMatch = null
) {
  let updates;

  if (bothTeamsBye && !reset) {
    updates = {
      [`opponent${slotToUpdate + 1}`]: null,
      [`opponent${opponentSlot + 1}`]: null,
      status: 0,
    };
  } else if (bothTeamsBye && reset) {
    // reset one team when both are bye
    updates = {
      [`opponent${slotToUpdate + 1}`]: {
        id: null,
        position: gameNumber,
        result: "win",
      },
      status: 0,
    };
  } else {
    updates = reset
      ? {
          [`opponent${slotToUpdate + 1}`]: { id: null, position: gameNumber },
          [`opponent${opponentSlot + 1}.result`]: null,
          [`opponent${opponentSlot + 1}.id`]: null,
          status: 0,
        }
      : {
          status: 0,
          [`opponent${slotToUpdate + 1}`]: null,
          [`opponent${opponentSlot + 1}.result`]: "win",
          [`opponent${opponentSlot + 1}.id`]: null,
        };
  }

  await GameModel.findByIdAndUpdate(loserRoundGameId, { $set: updates });
  if (nextMatch) {
    const nextMatchUpdates = reset
      ? {
          [`opponent1.result`]: null,
          [`opponent2`]: { id: null },
        }
      : {
          [`opponent1.result`]: "win",
          [`opponent2`]: null,
        };

    await GameModel.findOneAndUpdate(
      {
        _id: nextMatch._id,
      },
      {
        $set: nextMatchUpdates,
      }
    );
  }
}

/**
 * Handles the logic for updating a game in the loser bracket based on the given game in the winner bracket.
 *
 * @async
 * @function handleLoserRoundGame
 * @param {Object} bracket - The bracket object containing rounds and groups.
 * @param {Object} game - The game object from the winner bracket.
 * @param {string} bracketId - The ID of the bracket.
 * @param {boolean} [reset=false] - Indicates whether the operation is a reset of the loser round game.
 * @returns {Promise<void>} - Resolves when the loser bracket game has been processed and updated.
 */
const handleLoserRoundGame = async (
  bracket,
  game,
  bracketId,
  reset = false
) => {
  const { loserRoundGame, round } = await findLoserBracketGame(
    bracket,
    game,
    bracketId
  );

  if (loserRoundGame) {
    const { slotToUpdate, opponentSlot } = determineSlots(round, game.number);
    if (loserRoundGame[`opponent${slotToUpdate + 1}`] === null && !reset) {
      return;
    }
    const bothTeamsWillBeBye =
      loserRoundGame[`opponent${opponentSlot + 1}`] === null;

    let nextMatchGame = null;
    if (bothTeamsWillBeBye) {
      const roundsById = indexById(bracket.rounds);
      const currentRound = roundsById[loserRoundGame.roundId];
      const totalGamesByRound = await totalGamesPerRound(bracket, currentRound);
      const group = bracket.groups.find(
        (g) => g._id.toString() === loserRoundGame.groupId
      );
      const totalGames = totalGamesByRound[loserRoundGame.roundId];
      const nextMatch = calcChildGames(
        bracket,
        group,
        currentRound.number,
        loserRoundGame.number,
        totalGames
      );
      const roundNextMatch = bracket.rounds.find(
        (r) =>
          r.number === nextMatch[0].roundNumber &&
          r.groupId.toString() === group._id.toString()
      );
      nextMatchGame = await GameModel.findOne(
        {
          bracketId: bracketId,
          roundId: roundNextMatch._id,
          number: nextMatch[0].gameInRoundNumber,
        },
        "_id",
        { lean: true }
      );
    }

    await updateLoserBracketGame(
      loserRoundGame._id,
      slotToUpdate,
      opponentSlot,
      game.number,
      reset,
      bothTeamsWillBeBye,
      nextMatchGame
    );
  }
};

module.exports = {
  UpdateTournamentGameScoreException,
  changeTeamInTournamentGame,
  clearAllTournamentGameScores,
  clearTournamentGameScore,
  getPotentialTournamentGames,
  getPotentialTournamentGamesStored,
  getUnscheduledTournamentGames,
  updateTournamentGameScore,
  handleLoserRoundGame,
};
