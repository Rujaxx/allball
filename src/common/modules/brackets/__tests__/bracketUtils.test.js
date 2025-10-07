const mongoose = require("mongoose");
const { ObjectId } = mongoose.Types;

const {
  calcChildGameInRoundNumber,
  calcChildGames,
  calcGameInBracketNumber,
  calcGameInRoundNumber,
  calcParentGameInBracketNumbers,
  calcParentGameInRoundNumbers,
  calcParentGames,
  calculateLoserGameInRoundNumber,
} = require("../bracketUtils");

describe("bracketUtils", () => {
  test("calcGameInBracketNumber", () => {
    function testCalcGameInBracketNumber(
      roundCount,
      consolationFinal,
      groupNumber,
      roundNumber,
      gameInRoundNumber
    ) {
      const bracket = makeMockBracket({ roundCount, consolationFinal });
      const group = bracket.groups.find((g) => g.number === groupNumber);
      return calcGameInBracketNumber(
        bracket,
        group,
        roundNumber,
        gameInRoundNumber
      );
    }
    expect(testCalcGameInBracketNumber(3, false, 1, 1, 1)).toStrictEqual(1);
    expect(testCalcGameInBracketNumber(3, false, 1, 1, 4)).toStrictEqual(4);
    expect(testCalcGameInBracketNumber(3, false, 1, 2, 2)).toStrictEqual(6);
    expect(testCalcGameInBracketNumber(3, false, 1, 3, 1)).toStrictEqual(7);
    expect(testCalcGameInBracketNumber(5, false, 1, 4, 2)).toStrictEqual(30);
    expect(testCalcGameInBracketNumber(2, true, 1, 1, 2)).toStrictEqual(2);
    expect(testCalcGameInBracketNumber(2, true, 2, 1, 1)).toStrictEqual(4);
  });

  test("calcParentGameInBracketNumbers", () => {
    function testCalcParentGameInBracketNumbers(
      roundCount,
      consolationFinal,
      groupNumber,
      roundNumber,
      gameInRoundNumber
    ) {
      const bracket = makeMockBracket({ roundCount, consolationFinal });
      return calcParentGameInBracketNumbers(
        bracket,
        groupNumber,
        roundNumber,
        gameInRoundNumber
      );
    }
    // expect(testCalcParentGameInBracketNumbers(3, false, 1, 1, 1)).toBeNull();
    // expect(testCalcParentGameInBracketNumbers(3, false, 1, 3, 1)).toStrictEqual(
    //   [5, 6]
    // );
    // expect(testCalcParentGameInBracketNumbers(5, false, 1, 4, 2)).toStrictEqual(
    //   [27, 28]
    // );
    expect(testCalcParentGameInBracketNumbers(3, true, 2, 1, 1)).toStrictEqual([
      5, 6,
    ]);
  });

  test("calculateLoserGameInRoundNumber", () => {
    function testCalculateLoserGameInRoundNumber(
      winnerRoundNumber,
      winnerGameInRoundNumber,
      winnerRoundCount,
      totalGamesInRound
    ) {
      return calculateLoserGameInRoundNumber(
        winnerRoundNumber,
        winnerGameInRoundNumber,
        winnerRoundCount,
        totalGamesInRound
      );
    }

    expect(testCalculateLoserGameInRoundNumber(3, 1, 3, 2)).toStrictEqual(1); // Last round, should return 1
    expect(testCalculateLoserGameInRoundNumber(1, 2, 3, 4)).toStrictEqual(1); // First round, game 2, 4 games in total, should return 1
    expect(testCalculateLoserGameInRoundNumber(1, 8, 4, 8)).toStrictEqual(4); // First round, game 8, 8 games, should return 4
    expect(testCalculateLoserGameInRoundNumber(2, 3, 3, 4)).toStrictEqual(4); // Second round, game 3, 4 games, should return 4
    expect(testCalculateLoserGameInRoundNumber(1, 1, 3, 2)).toStrictEqual(1); // First round, only 2 games, should return 1
    expect(testCalculateLoserGameInRoundNumber(1, 3, 3, 6)).toStrictEqual(2); // First round, game 3, 6 games in total, should return 2
  });

  test("calcGameInRoundNumber", () => {
    expect(calcGameInRoundNumber(1, 1)).toStrictEqual({
      roundNumber: 1,
      gameInRoundNumber: 1,
    });
    expect(calcGameInRoundNumber(1, 2)).toStrictEqual({
      roundNumber: 1,
      gameInRoundNumber: 1,
    });
    expect(calcGameInRoundNumber(2, 2)).toStrictEqual({
      roundNumber: 1,
      gameInRoundNumber: 2,
    });
    expect(calcGameInRoundNumber(1, 4)).toStrictEqual({
      roundNumber: 1,
      gameInRoundNumber: 1,
    });
    expect(calcGameInRoundNumber(25, 5)).toStrictEqual({
      roundNumber: 3,
      gameInRoundNumber: 1,
    });
    expect(calcGameInRoundNumber(28, 5)).toStrictEqual({
      roundNumber: 3,
      gameInRoundNumber: 4,
    });
    expect(calcGameInRoundNumber(31, 5)).toStrictEqual({
      roundNumber: 5,
      gameInRoundNumber: 1,
    });
  });

  test("calcChildGamesWithoutConsolationFinal", () => {
    function testCalcChildGames(
      groupNumber,
      roundNumber,
      gameInRoundNumber,
      roundCount
    ) {
      const bracket = makeMockBracket({ roundCount, consolationFinal: false });
      const group = bracket.groups.find((g) => g.number === groupNumber);
      return calcChildGames(bracket, group, roundNumber, gameInRoundNumber);
    }

    expect(testCalcChildGames(1, 1, 1, 1)).toStrictEqual([]);
    expect(testCalcChildGames(1, 4, 1, 4)).toStrictEqual([]);
    expect(testCalcChildGames(1, 1, 1, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 1,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 2, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 1,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 6, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 3,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 7, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 4,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 8, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 4,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 3, 1, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 4,
        gameInRoundNumber: 1,
        isLoser: false,
      },
    ]);
  });

  test("calcChildGamesWithConsolationFinal", () => {
    function testCalcChildGames(
      groupNumber,
      roundNumber,
      gameInRoundNumber,
      roundCount
    ) {
      const bracket = makeMockBracket({ roundCount, consolationFinal: true });
      const group = bracket.groups.find((g) => g.number === groupNumber);
      return calcChildGames(bracket, group, roundNumber, gameInRoundNumber);
    }

    expect(testCalcChildGames(1, 1, 1, 1)).toStrictEqual([]);
    expect(testCalcChildGames(1, 4, 1, 4)).toStrictEqual([]);
    expect(testCalcChildGames(1, 1, 1, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 1,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 2, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 1,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 6, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 3,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 7, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 4,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 1, 8, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 2,
        gameInRoundNumber: 4,
        isLoser: false,
      },
    ]);
    expect(testCalcChildGames(1, 3, 1, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 4,
        gameInRoundNumber: 1,
        isLoser: false,
      },
      {
        groupNumber: 2,
        roundNumber: 1,
        gameInRoundNumber: 1,
        isLoser: true,
      },
    ]);
  });

  test("calcParentGamesWithConsolationFinal", () => {
    function testCalcParentGames(
      groupNumber,
      roundNumber,
      gameInRoundNumber,
      roundCount
    ) {
      const bracket = makeMockBracket({ roundCount, consolationFinal: true });
      return calcParentGames(
        bracket,
        groupNumber,
        roundNumber,
        gameInRoundNumber
      );
    }

    expect(testCalcParentGames(1, 1, 1, 2)).toBeNull();
    expect(testCalcParentGames(1, 1, 7, 4)).toBeNull();
    expect(testCalcParentGames(1, 4, 1, 4)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 3,
        gameInRoundNumber: 1,
        isLoser: false,
      },
      {
        groupNumber: 1,
        roundNumber: 3,
        gameInRoundNumber: 2,
        isLoser: false,
      },
    ]);
    expect(testCalcParentGames(1, 2, 8, 5)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 1,
        gameInRoundNumber: 15,
        isLoser: false,
      },
      {
        groupNumber: 1,
        roundNumber: 1,
        gameInRoundNumber: 16,
        isLoser: false,
      },
    ]);
    expect(testCalcParentGames(2, 1, 1, 5)).toStrictEqual([
      {
        groupNumber: 1,
        roundNumber: 4,
        gameInRoundNumber: 1,
        isLoser: true,
      },
      {
        groupNumber: 1,
        roundNumber: 4,
        gameInRoundNumber: 2,
        isLoser: true,
      },
    ]);
  });

  test("calcChildGameInRoundNumber", () => {
    expect(calcChildGameInRoundNumber(1, 1, 1)).toBeNull();
    expect(calcChildGameInRoundNumber(4, 1, 4)).toBeNull();
    expect(calcChildGameInRoundNumber(1, 1, 4)).toStrictEqual({
      roundNumber: 2,
      gameInRoundNumber: 1,
    });
    expect(calcChildGameInRoundNumber(1, 2, 4)).toStrictEqual({
      roundNumber: 2,
      gameInRoundNumber: 1,
    });
    expect(calcChildGameInRoundNumber(1, 6, 4)).toStrictEqual({
      roundNumber: 2,
      gameInRoundNumber: 3,
    });
    expect(calcChildGameInRoundNumber(1, 7, 4)).toStrictEqual({
      roundNumber: 2,
      gameInRoundNumber: 4,
    });
    expect(calcChildGameInRoundNumber(1, 8, 4)).toStrictEqual({
      roundNumber: 2,
      gameInRoundNumber: 4,
    });
  });

  test("calcParentGameInRoundNumbers", () => {
    expect(calcParentGameInRoundNumbers(1, 1)).toBeNull();
    expect(calcParentGameInRoundNumbers(1, 7)).toBeNull();
    expect(calcParentGameInRoundNumbers(4, 1)).toStrictEqual({
      roundNumber: 3,
      gameInRoundNumbers: [1, 2],
    });
    expect(calcParentGameInRoundNumbers(2, 8)).toStrictEqual({
      roundNumber: 1,
      gameInRoundNumbers: [15, 16],
    });
  });
});

function makeMockBracket({ roundCount, consolationFinal }) {
  const groups = makeGroups({ consolationFinal });
  const rounds = makeRounds(groups, { roundCount, consolationFinal });
  return {
    groups,
    rounds,
    settings: {
      consolationFinal,
    },
  };
}

function makeGroups({ consolationFinal }) {
  const g1Id = ObjectId();
  const g2Id = ObjectId();
  const result = [
    {
      _id: g1Id,
      number: 1,
    },
  ];
  if (consolationFinal) {
    result.push({
      _id: g2Id,
      number: 2,
    });
  }
  return result;
}

function makeRounds(groups, { roundCount, consolationFinal }) {
  if (consolationFinal) {
    return Array(roundCount + 1)
      .fill(null)
      .map((_, roundIdx) =>
        roundIdx === roundCount
          ? {
              _id: ObjectId(),
              number: 1,
              groupId: groups[1]._id,
            }
          : {
              _id: ObjectId(),
              number: roundIdx + 1,
              groupId: groups[0]._id,
            }
      );
  } else {
    return Array(roundCount)
      .fill(null)
      .map((_, roundIdx) => ({
        _id: ObjectId(),
        number: roundIdx + 1,
        groupId: groups[0]._id,
      }));
  }
}
