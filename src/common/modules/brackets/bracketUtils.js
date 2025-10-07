/**
 * Calculate the groupNumber, roundNumber and gameInRoundNumber for the
 * children of the specified game.  Returns the empty list if this is the
 * final or consolation final.  This can be children plural because the
 * semi-final can be followed by a consolation final for 3rd/4th place.
 *
 * This assumes the bracket is symmetrical (which all ours are, for now)
 *
 * @param bracket
 * @param group
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @param {number} totalGamesInRound
 * @return {{groupNumber: number, roundNumber: number, gameInRoundNumber: number, isLoser: boolean}[]}
 */
function calcChildGames(
  bracket,
  group,
  roundNumber,
  gameInRoundNumber,
  totalGamesInRound
) {
  const groupId = group._id.toString();
  const groupNumber = group.number;
  const roundCount = bracket.rounds.filter(
    (r) => r.groupId.toString() === groupId
  ).length;
  const winnerRoundCount = bracket.rounds.filter(
    (r) =>
      r.groupId.toString() ===
      bracket.groups.find((g) => g.number === 1)._id.toString()
  ).length;

  const isDoubleElimination = bracket.type === "double_elimination";
  const grandFinalType = bracket.settings.grandFinal; // 'none', 'single' o 'double'
  const hasConsolationFinal = bracket.settings.consolationFinal;

  const result = [];

  if (isDoubleElimination) {
    // Winner Bracket Logic
    // in double elimination bracket type,  groupNumber = 1 is the Winner bracket
    if (groupNumber === 1) {
      const nextRoundNumber = roundNumber + 1;
      const nextGameInRoundNumber = Math.ceil(gameInRoundNumber / 2);

      if (nextRoundNumber <= winnerRoundCount) {
        // Continue on winner bracket
        result.push({
          groupNumber: 1,
          roundNumber: nextRoundNumber,
          gameInRoundNumber: nextGameInRoundNumber,
          isLoser: false,
        });
      } else {
        // grand final path
        if (grandFinalType !== "none") {
          result.push({
            groupNumber: 3,
            roundNumber: 1,
            gameInRoundNumber: 1,
            isLoser: false,
          });
        }
      }

      // Loser path in case of losing the current match
      const loserRoundNumber = calculateLoserRoundNumber(roundNumber);
      const loserGameInRoundNumber = calculateLoserGameInRoundNumber(
        roundNumber,
        gameInRoundNumber,
        winnerRoundCount,
        totalGamesInRound
      );

      result.push({
        groupNumber: 2,
        roundNumber: loserRoundNumber,
        gameInRoundNumber: loserGameInRoundNumber,
        isLoser: true,
        winnerBracketTotalGames: totalGamesInRound,
      });

      // Consolation Final is always a potential games even in the final of the Winner bracket
      if (hasConsolationFinal) {
        let consolationFinalRoundNumber;
        if (grandFinalType === "single") {
          consolationFinalRoundNumber = 2;
        } else if (grandFinalType === "double") {
          consolationFinalRoundNumber = 3;
        } else {
          consolationFinalRoundNumber = 1;
        }

        result.push({
          groupNumber: 3, // grand final
          roundNumber: consolationFinalRoundNumber,
          gameInRoundNumber: 2, // Consolation Final is gameNumber 2
          isLoser: true,
        });
      }
    } else if (groupNumber === 2) {
      // Loser Bracket logic
      // in double elimination bracket type,  groupNumber = 2 is the Loser bracket
      const nextRoundNumber = roundNumber + 1;
      let nextGameInRoundNumber;

      let currentLoserGames = gameInRoundNumber;

      let nextLoserGames;
      /**
       * Logic to calculate how many games will be in the next round of the loser bracket,
       * and determine the correct game number for a team advancing from the current round:
       *
       * - If the current round number (roundnumber) is even, the next round will have half the number of games.
       * - If the current round number (roundnumber) is odd, the number of games remains the same in the next round.
       * - If only one game remains in the next round, the team is always assigned to game 1.
       * - Game assignment logic:
       *    - If the current round is even and the current game number is even,
       *      the team advances to the second game in the next round.
       *    - If the game number is odd, the team advances to the first game of the next round.
       *
       * - Finally, ensure that the calculated game number does not exceed the total games available in the next round.
       */

      if (roundNumber % 2 == 0) {
        nextLoserGames = Math.ceil(currentLoserGames / 2);
      } else {
        nextLoserGames = currentLoserGames;
      }

      if (nextLoserGames === 1) {
        nextGameInRoundNumber = 1;
      } else {
        if (gameInRoundNumber % 2 === 0 && roundNumber % 2 === 0) {
          nextGameInRoundNumber = Math.ceil(gameInRoundNumber / 2);
        } else {
          nextGameInRoundNumber = nextLoserGames;
        }
      }

      if (nextGameInRoundNumber > nextLoserGames) {
        nextGameInRoundNumber = nextLoserGames;
      }

      if (nextRoundNumber <= roundCount) {
        // Continue on Loser Bracket
        result.push({
          groupNumber: 2,
          roundNumber: nextRoundNumber,
          gameInRoundNumber: nextGameInRoundNumber,
          isLoser: true,
        });
      } else {
        // Go to Gran Final
        if (grandFinalType !== "none") {
          result.push({
            groupNumber: 3,
            roundNumber: 1,
            gameInRoundNumber: 1,
            isLoser: true,
          });
        }
      }

      // Consolation final
      if (
        hasConsolationFinal &&
        roundNumber === roundCount - 1 // if is the semifinal of loser bracket
      ) {
        let consolationFinalRoundNumber;
        if (grandFinalType === "single") {
          consolationFinalRoundNumber = 2;
        } else if (grandFinalType === "double") {
          consolationFinalRoundNumber = 3;
        } else {
          consolationFinalRoundNumber = 1;
        }

        result.push({
          groupNumber: 3, // Final group
          roundNumber: consolationFinalRoundNumber,
          gameInRoundNumber: 2, // Consolation Final is the gameNumber 2 on the grand final group
          isLoser: true,
        });
      }
    } else if (groupNumber === 3) {
      // Gran Final logic
      // in double elimination bracket type,  groupNumber = 3 is the Grand Final bracket
      if (grandFinalType === "double" && roundNumber === 1) {
        // second grand final
        result.push({
          groupNumber: 3,
          roundNumber: 2,
          gameInRoundNumber: 1,
          isLoser: false,
        });
      }
    }
  } else {
    // Single elimination bracket logic
    const winnerGameNums = calcChildGameInRoundNumber(
      roundNumber,
      gameInRoundNumber,
      roundCount
    );
    if (!winnerGameNums) {
      return [];
    }

    /**
     * @type {{groupNumber: number, roundNumber: number, gameInRoundNumber: number, isLoser: boolean}}
     */
    const winnerGame = {
      groupNumber,
      ...winnerGameNums,
      isLoser: false,
    };

    result.push(winnerGame);

    if (
      bracket.settings.consolationFinal &&
      groupNumber === 1 &&
      bracket.groups.length > 1 &&
      roundNumber === roundCount - 1
    ) {
      result.push({
        groupNumber: 2,
        roundNumber: 1,
        gameInRoundNumber: 1,
        isLoser: true,
      });
    }
  }

  return result;
}

/**
 * Calculates the corresponding loser game number in a specific round based on the winner's round number and game number.
 *
 * @param {number} winnerRoundNumber - The current round number in the winner's bracket.
 * @param {number} winnerGameInRoundNumber - The game number in the winner's round.
 * @param {number} winnerRoundCount - The total number of rounds in the winner's bracket.
 * @param {number} totalGamesInRound - The total number of games in the current winner's round.
 * @returns {number} - The corresponding loser game number for the given round and game.
 */
function calculateLoserGameInRoundNumber(
  winnerRoundNumber,
  winnerGameInRoundNumber,
  winnerRoundCount,
  totalGamesInRound
) {
  if (winnerRoundNumber === winnerRoundCount) {
    return 1;
  } else if (winnerRoundNumber > 1) {
    return winnerGameInRoundNumber % 2 == 0
      ? winnerGameInRoundNumber - 1
      : winnerGameInRoundNumber + 1;
  } else {
    if (totalGamesInRound > 2) {
      return Math.ceil(winnerGameInRoundNumber / 2);
    } else {
      return 1;
    }
  }
}

/**
 * Calculate in which round of the loser's bracket
 * a team will fall after losing in a specific round of the winner's bracket
 * in a double elimination bracket
 *
 * @param {number} currentWinnerRound - Round number in the winner bracket where team can lost.
 * @returns {number} - The round number in the loser's bracket where the team will enter
 */
function calculateLoserRoundNumber(currentWinnerRound) {
  let lbRound;
  if (currentWinnerRound == 1) {
    lbRound = 1;
  } else if (currentWinnerRound > 1) {
    lbRound = (currentWinnerRound - 1) * 2;
  }

  return lbRound;
}
/**
 * Calculate the roundNumber and gameInRoundNumber for the child
 * of the specified game, down the winner's path, within this game's group.
 * Returns null if this is the final or consolation final.
 *
 * This assumes the bracket is symmetrical (which all ours are, for now),
 * and does not handle double-elim tournaments (so there's no path out of
 * the given game's group).
 *
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @param {number} roundCount
 * @return {{roundNumber: number, gameInRoundNumber: number}|null}
 */
function calcChildGameInRoundNumber(
  roundNumber,
  gameInRoundNumber,
  roundCount
) {
  if (roundNumber >= roundCount) {
    return null;
  }
  return {
    roundNumber: roundNumber + 1,
    gameInRoundNumber: ((gameInRoundNumber - 1) >> 1) + 1,
  };
}

/**
 * Calculate the groupNumber, roundNumber and gameInRoundNumber for the
 * parents of the specified game.  Returns the empty list if this is a
 * first-round game. If this is a consolation final, returns the two
 * semi-finals (the losers from there come into the consolation final).
 * That means crossing the group boundary.
 *
 * This assumes the bracket is symmetrical (which all ours are, for now),
 * and does not handle double-elim tournaments.
 *
 * @param bracket
 * @param {number} groupNumber
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {{groupNumber: number, roundNumber: number, gameInRoundNumber: number, isLoser: boolean}[]|null}
 */
function calcParentGames(bracket, groupNumber, roundNumber, gameInRoundNumber) {
  const parentsInGroup = calcParentGameInRoundNumbers(
    roundNumber,
    gameInRoundNumber
  );
  if (parentsInGroup) {
    return parentsInGroup.gameInRoundNumbers.map((gameInRoundNumber) => ({
      groupNumber,
      roundNumber: parentsInGroup.roundNumber,
      gameInRoundNumber,
      isLoser: false,
    }));
  }

  if (
    bracket.settings.consolationFinal &&
    groupNumber === 2 &&
    roundNumber === 1
  ) {
    const group1 = bracket.groups.find((g) => g.number === 1);
    const group1Id = group1?._id;
    const group1RoundCount = bracket.rounds.filter((r) =>
      group1Id?.equals(r.groupId)
    ).length;
    if (group1RoundCount) {
      return [
        {
          groupNumber: 1,
          roundNumber: group1RoundCount - 1,
          gameInRoundNumber: 1,
          isLoser: true,
        },
        {
          groupNumber: 1,
          roundNumber: group1RoundCount - 1,
          gameInRoundNumber: 2,
          isLoser: true,
        },
      ];
    }
  }

  return null;
}

/**
 * Calculate the roundNumber and the two gameInRoundNumbers for the two
 * parents of the specified game.  Returns null if this is a first-round game
 * within the game's group (so it won't go from a consolation final back to
 * the semi).
 *
 * This assumes the group is symmetrical (which all ours are, for now).
 *
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {{roundNumber: number, gameInRoundNumbers: [number, number]}|null}
 */
function calcParentGameInRoundNumbers(roundNumber, gameInRoundNumber) {
  if (roundNumber <= 1) {
    return null;
  }
  return {
    roundNumber: roundNumber - 1,
    gameInRoundNumbers: [gameInRoundNumber * 2 - 1, gameInRoundNumber * 2],
  };
}

/**
 * Calculate the gameInBracketNumber for the two parents of the specified game.
 * Returns null if this is a first-round game.
 * If this is a consolation final, returns the two semi-finals (the losers
 * from there come into the consolation final). That means crossing the group
 * boundary.
 *
 * This assumes the bracket groups are symmetrical (which all ours are, for
 * now).
 *
 * @param bracket
 * @param {number} groupNumber
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {[number, number]|null}
 */
function calcParentGameInBracketNumbers(
  bracket,
  groupNumber,
  roundNumber,
  gameInRoundNumber
) {
  const parentNumbers = calcParentGames(
    bracket,
    groupNumber,
    roundNumber,
    gameInRoundNumber
  );

  if (!parentNumbers) {
    return null;
  }

  return parentNumbers.map((parent) => {
    const { groupNumber, roundNumber, gameInRoundNumber } = parent;
    const group = bracket.groups.find((g) => g.number === groupNumber);
    return calcGameInBracketNumber(
      bracket,
      group,
      roundNumber,
      gameInRoundNumber
    );
  });
}

/**
 * Calculate the gameInBracketNumber (i.e. unique to the bracket).
 *
 * This assumes the groups are all symmetrical (which all ours are, for now).
 *
 * @param bracket
 * @param group
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {number}
 */
function calcGameInBracketNumber(
  bracket,
  group,
  roundNumber,
  gameInRoundNumber
) {
  const { _id: groupId, number: groupNumber } = group;
  const roundCount = bracket.rounds.filter((r) =>
    groupId.equals(r.groupId)
  ).length;
  const gameInGroupNumber = calcGameInGroupNumber(
    roundNumber,
    gameInRoundNumber,
    roundCount
  );
  // group 4 are mapped consolation games
  if (groupNumber === 1 || groupNumber === 4) {
    return gameInGroupNumber;
  }
  let result = gameInGroupNumber;
  for (const g of bracket.groups) {
    if (g._id.equals(groupId)) {
      continue;
    }
    if (g.number < groupNumber) {
      result += calcGameCountInGroup(bracket, g);
    }
  }
  return result;
}

function calcGameCountInGroup(bracket, group) {
  const roundCount = bracket.rounds.filter((r) =>
    group._id.equals(r.groupId)
  ).length;
  return (1 << roundCount) - 1;
}

function calcGameInGroupNumber(roundNumber, gameInRoundNumber, roundCount) {
  let priorRoundGames = 0;
  let roundSize = 1 << (roundCount - 1);
  for (let i = 0; i < roundNumber - 1; i++) {
    priorRoundGames += roundSize;
    roundSize /= 2;
  }
  return priorRoundGames + gameInRoundNumber;
}

/**
 * Calculate the roundNumber and gameInRoundNumber from the given
 * gameInGroupNumber and roundCount.
 *
 * This assumes the group is symmetrical (which all ours are, for now).
 *
 * @param {number} gameInGroupNumber
 * @param {number} roundCount
 * @return {{gameInRoundNumber: number, roundNumber: number}}
 */
function calcGameInRoundNumber(gameInGroupNumber, roundCount) {
  let prevRoundGames = 0;
  let roundNumber = 1;
  let roundSize = 1 << (roundCount - 1);
  while (roundSize > 0 && prevRoundGames + roundSize < gameInGroupNumber) {
    prevRoundGames += roundSize;
    roundSize >>= 1;
    roundNumber++;
  }
  return {
    gameInRoundNumber: gameInGroupNumber - prevRoundGames,
    roundNumber,
  };
}

/**
 * @param bracket
 * @param {number} groupNumber
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @param {number} gameInBracketNumber
 * @param {number} roundCount
 * @param {boolean} isAbbreviated
 * @return {string}
 */
function makeNameForGame(
  bracket,
  groupNumber,
  roundNumber,
  gameInRoundNumber,
  gameInBracketNumber,
  roundCount,
  isAbbreviated
) {
  // single elimination naming logic
  if (bracket.type === "single_elimination") {
    if (
      bracket.settings?.consolationFinal &&
      groupNumber === 2 &&
      roundNumber === 1 &&
      gameInRoundNumber === 1
    ) {
      return isAbbreviated ? "3rd place game" : "3rd\u2009/\u20094th";
    }

    switch (roundCount - roundNumber) {
      case 0:
        return "Final 🏆";
      case 1:
        return isAbbreviated
          ? `SF ${gameInRoundNumber}`
          : `Semi Final ${gameInRoundNumber}`;
      case 2:
        return isAbbreviated
          ? `QF ${gameInRoundNumber}`
          : `Quarter Final ${gameInRoundNumber}`;
      default:
        return isAbbreviated
          ? `#${gameInBracketNumber}`
          : `game ${gameInBracketNumber}`;
    }
  } else if (bracket.type === "double_elimination") {
    // double elimination naming logic
    if (
      (bracket.settings?.consolationFinal &&
        bracket.settings?.grandFinalType === "single" &&
        groupNumber === 3 &&
        roundNumber === 2 &&
        gameInRoundNumber === 2) ||
      (bracket.settings?.consolationFinal &&
        bracket.settings?.grandFinalType === "double" &&
        groupNumber === 3 &&
        roundNumber === 3 &&
        gameInRoundNumber === 2)
    ) {
      return isAbbreviated ? "Consolation Final" : "Consolation Final";
    }
    const prefixTypeBracket = groupNumber === 1 ? "WB" : "LB";

    if (
      groupNumber === 3 &&
      roundNumber === 1 &&
      gameInRoundNumber === 1 &&
      bracket.settings?.grandFinal !== "none"
    ) {
      return isAbbreviated ? "GF" : "Grand Final 🏆";
    }

    switch (roundCount - roundNumber) {
      case 0:
        return `${prefixTypeBracket} Final 🏆`;
      case 1:
        return isAbbreviated
          ? `${prefixTypeBracket} SF ${gameInRoundNumber}`
          : `${prefixTypeBracket} Semi Final ${gameInRoundNumber}`;
      case 2:
        return isAbbreviated
          ? `${prefixTypeBracket} QF ${gameInRoundNumber}`
          : `${prefixTypeBracket} Quarter Final ${gameInRoundNumber}`;
      default:
        return isAbbreviated
          ? `${prefixTypeBracket} #${gameInBracketNumber}`
          : `${prefixTypeBracket} game ${gameInBracketNumber}`;
    }
  }
}

/**
 * @param bracket
 * @param {GameModel} game
 * @param {0|1} i
 * @param {{groupNumber: number, roundNumber: number, gameInRoundNumber: number, isLoser: boolean}[]} parentGames
 * @param {number} gameInRoundNumber
 * @param {number} roundNumber
 * @param {{position: string}} placeholderSlot
 * @param {boolean} isAbbreviated
 * @return {string|`T${*}`}
 */
function makeNameFromBracketLocationOrOverrides(
  bracket,
  game,
  i,
  parentGames,
  gameInRoundNumber,
  roundNumber,
  placeholderSlot,
  isAbbreviated
) {
  const {
    _id,
    gameId,
    isPlaceholder,
    placeholderNameTeam0,
    placeholderNameTeam1,
  } = game;

  if (isPlaceholder) {
    const placeholderName =
      i === 0 ? placeholderNameTeam0 : placeholderNameTeam1;
    return placeholderName || "TBD";
  }

  const matchOverride = (bracket.matchOverride || []).find(
    (x) => x.matchId.equals(_id) || x.matchId.equals(gameId)
  );
  if (matchOverride) {
    const overrideName =
      matchOverride[i === 0 ? "opponent1Name" : "opponent2Name"];
    if (overrideName) {
      return overrideName;
    }
  }

  return makeNameFromBracketLocation(
    bracket,
    i,
    parentGames,
    gameInRoundNumber,
    roundNumber,
    placeholderSlot,
    isAbbreviated
  );
}

/**
 * @param bracket
 * @param {0|1} i
 * @param {{groupNumber: number, roundNumber: number, gameInRoundNumber: number, isLoser: boolean}[]} parentGames
 * @param {number} gameInRoundNumber
 * @param {number} roundNumber
 * @param {{position: string}} placeholderSlot
 * @param {boolean} isAbbreviated
 * @return {string|`T${*}`}
 */
function makeNameFromBracketLocation(
  bracket,
  i,
  parentGames,
  gameInRoundNumber,
  roundNumber,
  placeholderSlot,
  isAbbreviated
) {
  if (parentGames?.length > 0) {
    return makeNameFromParentGames(bracket, parentGames, i, isAbbreviated);
  }
  return makeNameFromPlaceholderSlot(placeholderSlot) || `T${i + 1}`;
}

/**
 * @param {{position: string}} placeholderSlot
 * @return {string|undefined}
 */
function makeNameFromPlaceholderSlot(placeholderSlot) {
  const { position } = placeholderSlot || {};
  return position ? `Seed #${position}` : undefined;
}

/**
 * @param bracket
 * @param {{groupNumber: number, roundNumber: number, gameInRoundNumber: number}[]} parentGames
 * @param {0|1} i
 * @param {boolean} isAbbreviated
 * @return {string}
 */
function makeNameFromParentGames(bracket, parentGames, i, isAbbreviated) {
  const { groupNumber, roundNumber, gameInRoundNumber, isLoser } =
    parentGames[i];
  const group = bracket.groups.find((g) => g.number === groupNumber);
  const roundCount = bracket.rounds.filter((r) =>
    group._id.equals(r.groupId)
  ).length;
  const gameInBracketNumber = calcGameInBracketNumber(
    bracket,
    group,
    roundNumber,
    gameInRoundNumber
  );
  const parentName = makeNameForGame(
    bracket,
    groupNumber,
    roundNumber,
    gameInRoundNumber,
    gameInBracketNumber,
    roundCount,
    isAbbreviated
  );
  return isLoser
    ? isAbbreviated
      ? `Loser ${parentName}`
      : `Loser of ${parentName}`
    : isAbbreviated
    ? `Winner ${parentName}`
    : `Winner of ${parentName}`;
}

function findDependentConsolationMatches(
  consolationGames,
  potentialGameIds,
  currentGame
) {
  // Create a dependency map where each of_match_id points to the matches that depend on it
  const dependencyMap = new Map();

  for (const game of consolationGames) {
    const opponent1MatchId = game.meta.opponent1_from?.of_match_id?.toString();
    const opponent2MatchId = game.meta.opponent2_from?.of_match_id?.toString();

    if (opponent1MatchId) {
      if (!dependencyMap.has(opponent1MatchId)) {
        dependencyMap.set(opponent1MatchId, []);
      }
      dependencyMap.get(opponent1MatchId).push(game);
    }

    if (opponent2MatchId) {
      if (!dependencyMap.has(opponent2MatchId)) {
        dependencyMap.set(opponent2MatchId, []);
      }
      dependencyMap.get(opponent2MatchId).push(game);
    }
  }

  const resultIds = new Set();
  const visitedIds = new Set();
  const queue = [
    ...potentialGameIds.map((id) => id.toString()),
    currentGame ? currentGame._id.toString() : null,
  ];

  while (queue.length > 0) {
    const currentId = queue.shift();

    if (visitedIds.has(currentId)) {
      continue;
    }
    visitedIds.add(currentId);

    const dependentGames = dependencyMap.get(currentId);

    if (dependentGames) {
      for (const game of dependentGames) {
        const gameId = game._id.toString();

        if (!resultIds.has(gameId)) {
          resultIds.add(game.scheduleGameId);
          queue.push(gameId);
        }
      }
    }
  }

  return Array.from(resultIds);
}

module.exports = {
  calcChildGames,
  calcParentGames,
  calcGameInBracketNumber,
  calcGameInRoundNumber,
  calcParentGameInBracketNumbers,
  makeNameForGame,
  makeNameFromBracketLocationOrOverrides,
  findDependentConsolationMatches,

  // Exposed for unit testing, but you probably don't want to call these
  // directly because they don't understand groups.  Use calcChildGames
  // and calcParentGames instead.
  calculateLoserGameInRoundNumber,
  calcChildGameInRoundNumber,
  calcParentGameInRoundNumbers,
  calculateLoserRoundNumber,
};
