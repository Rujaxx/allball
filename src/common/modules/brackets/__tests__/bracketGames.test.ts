import mongoose from "mongoose";
const { ObjectId } = mongoose.Types;

import GameModel from "../../../../v7/modules/game/game.model";
import ScheduleGamesModel from "../../../../v7/modules/schedulegames/schedulegames.model";

import {
  createScheduleGamePlaceholder,
} from "../../game/scheduleGame.helper";

import BracketModel from "../bracket.model";
import BracketPlacement from "../BracketPlacement";
import PopulateFrom from "../PopulateFrom";

import {
  notificationsMockReset,
  notificationsMockGet,
} from "../../../notifications/notifications";
import { sleepAsync } from "../../../helpers/test-utils";

import {
  getPotentialTournamentGames,
  changeTeamInTournamentGame,
  updateTournamentGameScore,
} from "../bracketGames";
import { addBracketFieldsToGames } from "../bracketLookups";
import { createBracketAndPopulate } from "../bracketManagement";
import { calcGameInBracketNumber } from "../bracketUtils";

import {
  mockDbInsertEventAndDivision,
  mockDbInsertSports,
  mockDbInsertTeams,
  mockDbInsertVenueAndCourt,
} from "../../../testDb/mockDb";

let mongoMemoryServer: any = null;

beforeAll(async () => {
  mockDbInsertSports();
});
afterAll(async () => {
  mongoMemoryServer = null;
});

describe("bracketGames", () => {
  test("tournamentProgressionWithoutConsolationFinal", async () => {
    // const dummyUserId = new ObjectId();

    // const { event, division, teams, bracket, bracketGames } =
    //   await insertEventDivisionBracket(
    //     "bracketGames.tournamentProgression",
    //     8,
    //     {
    //       seedCount: 8,
    //       seedType: PopulateFrom.DivisionStandings,
    //       bracketPlacement: BracketPlacement.Standard,
    //       gameGuarantee: 1,
    //       isBracketSizeReady: true,
    //       isSeedingReady: false,
    //     },
    //     3,
    //     7
    //   );

    // const divisionId = division._id;
    // const eventId = event._id;

    // //
    // // Expect no games in the response if there are no games scheduled yet.
    // //
    // const noGamesForUnscheduledGames = await getPotentialTournamentGames(
    //   {
    //     eventId,
    //     teamIds: teams[0]._id,
    //   },
    //   dummyUserId.toString()
    // );
    // expect(noGamesForUnscheduledGames).toStrictEqual([]);

    //
    // Schedule every game in the bracket.
    // After this we expect all games in the bracket to be valid potential
    // games because the bracket has not been filled yet.
    //
    // for (const game of bracketGames) {
    //   await insertScheduleGame({ eventId, divisionId, bracket, game });
    // }

    // for (const phase of ["noEvent", "event", "badEvent"]) {
    //   for (const team of teams) {
    //     const filterEventId =
    //       phase === "noEvent"
    //         ? undefined
    //         : phase === "event"
    //         ? eventId
    //         : new ObjectId();
    //     const tournamentGames = await getPotentialTournamentGames(
    //       {
    //         eventId: filterEventId,
    //         teamIds: team._id,
    //       },
    //       dummyUserId.toString()
    //     );
    //     if (phase === "badEvent") {
    //       expect(tournamentGames.length).toStrictEqual(0);
    //     } else {
    //       expect(tournamentGames.length).toStrictEqual(7);
    //       const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
    //       expect(gameInBracketNumbers).toStrictEqual([1, 2, 3, 4, 5, 6, 7]);
    //       for (const game of tournamentGames) {
    //         expect((game as any).bracketId).toStrictEqual(bracket._id);
    //       }
    //     }
    //   }
    // }

    // //
    // // Add team0 to the first game in the bracket.
    // // After this:
    // //   *  team0: their semi-final and final.
    // //   *  Everyone else: the full bracket.
    // //
    // await changeTeamInTournamentGame(
    //   bracketGames[0],
    //   0,
    //   teams[0]._id.toString(),
    //   false
    // );
    // for (const team of teams) {
    //   const tournamentGames = await getPotentialTournamentGames(
    //     {
    //       eventId,
    //       teamIds: team._id,
    //     },
    //     dummyUserId.toString()
    //   );
    //   const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
    //   if (team._id.equals(teams[0]._id)) {
    //     expect(gameInBracketNumbers).toStrictEqual([5, 7]);
    //   } else {
    //     expect(gameInBracketNumbers).toStrictEqual([1, 2, 3, 4, 5, 6, 7]);
    //   }
    // }

    // //
    // // Add team1 to the first game in the bracket.
    // // After this:
    // //   *  team0, team1: their semi-final and final.
    // //   *  Everyone else: the empty games in the bracket, so everything except
    // //   for the first game.
    // //
    // await changeTeamInTournamentGame(
    //   bracketGames[0],
    //   1,
    //   teams[1]._id.toString(),
    //   false
    // );

    // for (const team of teams) {
    //   const tournamentGames = await getPotentialTournamentGames(
    //     {
    //       eventId,
    //       teamIds: team._id,
    //     },
    //     dummyUserId.toString()
    //   );
    //   const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
    //   if (team._id.equals(teams[0]._id) || team._id.equals(teams[1]._id)) {
    //     expect(gameInBracketNumbers).toStrictEqual([5, 7]);
    //   } else {
    //     expect(gameInBracketNumbers).toStrictEqual([2, 3, 4, 5, 6, 7]);
    //   }
    // }

    // //
    // // Make the first game a win for team1.
    // // After this:
    // //   *  team0: there should be no games because they've been eliminated.
    // //   *  team1: just the final because they are through to the semi.
    // //   *  Everyone else: the empty games in the bracket, so everything except
    // //   for the first game.
    // //
    // // The change in game score should also trigger some notifications.
    // //
    // const scheduleGame0 = (
    //   await ScheduleGamesModel.find({
    //     gameId: bracketGames[0]._id,
    //   })
    // )[0];
    // expect(scheduleGame0?._id).toBeTruthy();

    // notificationsMockReset();
    // await updateTournamentGameScore(
    //   scheduleGame0,
    //   teams[0]._id.toString(),
    //   teams[1]._id.toString(),
    //   1,
    //   10
    // );

    // {
    //   const nots = await pollForNotifications(2);
    //   expect(nots.length).toStrictEqual(2);
    //   const groups = nots.map((not) => not.groupId);
    //   groups.sort();
    //   expect(groups).toStrictEqual([
    //     `everyone${teams[1]._id}`,
    //     `psa${teams[1]._id}`,
    //   ]);
    //   for (const not of nots) {
    //     expect(
    //       not.message.startsWith(
    //         "You have made it through to the next round! Your opponent has not yet qualified"
    //       )
    //     ).toBeTruthy();
    //   }
    // }

    // for (const team of teams) {
    //   const tournamentGames = await getPotentialTournamentGames(
    //     {
    //       eventId,
    //       teamIds: team._id,
    //     },
    //     dummyUserId.toString()
    //   );
    //   const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
    //   if (team._id.equals(teams[0]._id)) {
    //     expect(gameInBracketNumbers).toStrictEqual([]);
    //   } else if (team._id.equals(teams[1]._id)) {
    //     expect(gameInBracketNumbers).toStrictEqual([7]);
    //   } else {
    //     expect(gameInBracketNumbers).toStrictEqual([2, 3, 4, 5, 6, 7]);
    //   }
    // }

    // //
    // // Add team2 and team3 to game 2, and make it a win for team2.
    // // After this:
    // //   *  team0, team3: there should be no games because they've been
    // //      eliminated.
    // //   *  team1, team2: just the final because they are through to the semi.
    // //   *  Everyone else: the remaining two games in the first round,
    // //      the second semi, and the final.
    // //
    // // The change in game score should also trigger some notifications.
    // // team1 get told about their new opponent, and team2 get told about
    // // qualifying.
    // //
    // notificationsMockReset();
    // await changeTeamInTournamentGame(
    //   bracketGames[1],
    //   0,
    //   teams[2]._id.toString(),
    //   false
    // );
    // await changeTeamInTournamentGame(
    //   bracketGames[1],
    //   1,
    //   teams[3]._id.toString(),
    //   false
    // );
    // const scheduleGame1 = (
    //   await ScheduleGamesModel.find({
    //     gameId: bracketGames[1]._id,
    //   })
    // )[0];
    // expect(scheduleGame1?._id).toBeTruthy();
    // await updateTournamentGameScore(
    //   scheduleGame1,
    //   teams[2]._id.toString(),
    //   teams[3]._id.toString(),
    //   10,
    //   9
    // );

    // {
    //   const nots = await pollForNotifications(4);
    //   expect(nots.length).toStrictEqual(4);
    //   const notsForTeam1 = nots.filter((not) =>
    //     not.groupId.includes(teams[1]._id.toString())
    //   );
    //   const notsForTeam2 = nots.filter((not) =>
    //     not.groupId.includes(teams[2]._id.toString())
    //   );
    //   const groupsForTeam1 = notsForTeam1.map((not) => not.groupId);
    //   groupsForTeam1.sort();
    //   const groupsForTeam2 = notsForTeam2.map((not) => not.groupId);
    //   groupsForTeam2.sort();
    //   expect(groupsForTeam1).toStrictEqual([
    //     `everyone${teams[1]._id}`,
    //     `psa${teams[1]._id}`,
    //   ]);
    //   expect(groupsForTeam2).toStrictEqual([
    //     `everyone${teams[2]._id}`,
    //     `psa${teams[2]._id}`,
    //   ]);
    //   for (const not of notsForTeam1) {
    //     expect(
    //       not.message.startsWith(
    //         "Your opponent for the next round will be Team 2."
    //       )
    //     ).toBeTruthy();
    //   }
    //   for (const not of notsForTeam2) {
    //     expect(
    //       not.message.startsWith(
    //         "You have made it through to the next round! Your opponent is Team 1."
    //       )
    //     ).toBeTruthy();
    //   }
    // }

    // for (const team of teams) {
    //   const tournamentGames = await getPotentialTournamentGames(
    //     {
    //       eventId,
    //       teamIds: team._id,
    //     },
    //     dummyUserId.toString()
    //   );
    //   const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
    //   if (team._id.equals(teams[0]._id) || team._id.equals(teams[3]._id)) {
    //     expect(gameInBracketNumbers).toStrictEqual([]);
    //   } else if (
    //     team._id.equals(teams[1]._id) ||
    //     team._id.equals(teams[2]._id)
    //   ) {
    //     expect(gameInBracketNumbers).toStrictEqual([7]);
    //   } else {
    //     expect(gameInBracketNumbers).toStrictEqual([3, 4, 6, 7]);
    //   }
    // }
  });

  // test("tournamentProgressionWithConsolationFinal", async () => {
  //   const dummyUserId = new ObjectId();

  //   const { event, division, teams, bracket, bracketGames } =
  //     await insertEventDivisionBracket(
  //       "bracketGames.tournamentProgression",
  //       8,
  //       {
  //         seedCount: 8,
  //         seedType: PopulateFrom.DivisionStandings,
  //         bracketPlacement: BracketPlacement.Standard,
  //         gameGuarantee: 1,
  //         isBracketSizeReady: true,
  //         isSeedingReady: false,
  //         consolationFinal: true,
  //       },
  //       3,
  //       8
  //     );

  //   const divisionId = division._id;
  //   const eventId = event._id;

  //   //
  //   // Expect no games in the response if there are no games scheduled yet.
  //   //
  //   const noGamesForUnscheduledGames = await getPotentialTournamentGames(
  //     {
  //       eventId,
  //       teamIds: teams[0]._id,
  //     },
  //     dummyUserId.toString()
  //   );
  //   expect(noGamesForUnscheduledGames).toStrictEqual([]);

  //   //
  //   // Schedule every game in the bracket.
  //   // After this we expect all games in the bracket to be valid potential
  //   // games because the bracket has not been filled yet.
  //   //
  //   for (const game of bracketGames) {
  //     await insertScheduleGame({ eventId, divisionId, bracket, game });
  //   }

  //   for (const phase of ["noEvent", "event", "badEvent"]) {
  //     for (const team of teams) {
  //       const filterEventId =
  //         phase === "noEvent"
  //           ? undefined
  //           : phase === "event"
  //           ? eventId
  //           : new ObjectId();
  //       const tournamentGames = await getPotentialTournamentGames(
  //         {
  //           eventId: filterEventId,
  //           teamIds: team._id,
  //         },
  //         dummyUserId.toString()
  //       );
  //       if (phase === "badEvent") {
  //         expect(tournamentGames.length).toStrictEqual(0);
  //       } else {
  //         expect(tournamentGames.length).toStrictEqual(8);
  //         const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //         expect(gameInBracketNumbers).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  //         for (const game of tournamentGames) {
  //           expect((game as any).bracketId).toStrictEqual(bracket._id);
  //         }
  //       }
  //     }
  //   }

  //   //
  //   // Add team0 to the first game in the bracket.
  //   // After this:
  //   //   *  team0: their semi-final, final, and consolation final.
  //   //   *  Everyone else: the full bracket.
  //   //
  //   await changeTeamInTournamentGame(
  //     bracketGames[0],
  //     0,
  //     teams[0]._id.toString(),
  //     false
  //   );
  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     if (team._id.equals(teams[0]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([5, 7, 8]);
  //     } else {
  //       expect(gameInBracketNumbers).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  //     }
  //   }

  //   //
  //   // Add team1 to the first game in the bracket.
  //   // After this:
  //   //   *  team0, team1: their semi-final, final, and consolation final.
  //   //   *  Everyone else: the empty games in the bracket, so everything except
  //   //   for the first game.
  //   //
  //   await changeTeamInTournamentGame(
  //     bracketGames[0],
  //     1,
  //     teams[1]._id.toString(),
  //     false
  //   );

  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     if (team._id.equals(teams[0]._id) || team._id.equals(teams[1]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([5, 7, 8]);
  //     } else {
  //       expect(gameInBracketNumbers).toStrictEqual([2, 3, 4, 5, 6, 7, 8]);
  //     }
  //   }

  //   //
  //   // Make the first game a win for team1.
  //   // After this:
  //   //   *  team0: there should be no games because they've been eliminated.
  //   //   *  team1: the final and consolation final because they are through to
  //   //      the semi.
  //   //   *  Everyone else: the empty games in the bracket, so everything except
  //   //      for the first game.
  //   //
  //   // The change in game score should also trigger some notifications.
  //   //
  //   const scheduleGame0 = (
  //     await ScheduleGamesModel.find({
  //       gameId: bracketGames[0]._id,
  //     })
  //   )[0];
  //   expect(scheduleGame0?._id).toBeTruthy();

  //   notificationsMockReset();
  //   await updateTournamentGameScore(
  //     scheduleGame0,
  //     teams[0]._id.toString(),
  //     teams[1]._id.toString(),
  //     1,
  //     10
  //   );

  //   {
  //     const nots = await pollForNotifications(2);
  //     expect(nots.length).toStrictEqual(2);
  //     const groups = nots.map((not) => not.groupId);
  //     groups.sort();
  //     expect(groups).toStrictEqual([
  //       `everyone${teams[1]._id}`,
  //       `psa${teams[1]._id}`,
  //     ]);
  //     for (const not of nots) {
  //       expect(
  //         not.message.startsWith(
  //           "You have made it through to the next round! Your opponent has not yet qualified"
  //         )
  //       ).toBeTruthy();
  //     }
  //   }

  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     if (team._id.equals(teams[0]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([]);
  //     } else if (team._id.equals(teams[1]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([7, 8]);
  //     } else {
  //       expect(gameInBracketNumbers).toStrictEqual([2, 3, 4, 5, 6, 7, 8]);
  //     }
  //   }

  //   //
  //   // Add team2 and team3 to game 2, and make it a win for team2.
  //   // After this:
  //   //   *  team0, team3: there should be no games because they've been
  //   //      eliminated.
  //   //   *  team1, team2: the final and consolation final because they are
  //   //      through to the semi.
  //   //   *  Everyone else: the remaining two games in the first round,
  //   //      the second semi, and the final.
  //   //
  //   // The change in game score should also trigger some notifications.
  //   // team1 get told about their new opponent, and team2 get told about
  //   // qualifying.
  //   //
  //   notificationsMockReset();
  //   await changeTeamInTournamentGame(
  //     bracketGames[1],
  //     0,
  //     teams[2]._id.toString(),
  //     false
  //   );
  //   await changeTeamInTournamentGame(
  //     bracketGames[1],
  //     1,
  //     teams[3]._id.toString(),
  //     false
  //   );
  //   const scheduleGame1 = (
  //     await ScheduleGamesModel.find({
  //       gameId: bracketGames[1]._id,
  //     })
  //   )[0];
  //   expect(scheduleGame1?._id).toBeTruthy();
  //   await updateTournamentGameScore(
  //     scheduleGame1,
  //     teams[2]._id.toString(),
  //     teams[3]._id.toString(),
  //     10,
  //     9
  //   );

  //   {
  //     const nots = await pollForNotifications(4);
  //     expect(nots.length).toStrictEqual(4);
  //     const notsForTeam1 = nots.filter((not) =>
  //       not.groupId.includes(teams[1]._id.toString())
  //     );
  //     const notsForTeam2 = nots.filter((not) =>
  //       not.groupId.includes(teams[2]._id.toString())
  //     );
  //     const groupsForTeam1 = notsForTeam1.map((not) => not.groupId);
  //     groupsForTeam1.sort();
  //     const groupsForTeam2 = notsForTeam2.map((not) => not.groupId);
  //     groupsForTeam2.sort();
  //     expect(groupsForTeam1).toStrictEqual([
  //       `everyone${teams[1]._id}`,
  //       `psa${teams[1]._id}`,
  //     ]);
  //     expect(groupsForTeam2).toStrictEqual([
  //       `everyone${teams[2]._id}`,
  //       `psa${teams[2]._id}`,
  //     ]);
  //     for (const not of notsForTeam1) {
  //       expect(
  //         not.message.startsWith(
  //           "Your opponent for the next round will be Team 2."
  //         )
  //       ).toBeTruthy();
  //     }
  //     for (const not of notsForTeam2) {
  //       expect(
  //         not.message.startsWith(
  //           "You have made it through to the next round! Your opponent is Team 1."
  //         )
  //       ).toBeTruthy();
  //     }
  //   }

  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     if (team._id.equals(teams[0]._id) || team._id.equals(teams[3]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([]);
  //     } else if (
  //       team._id.equals(teams[1]._id) ||
  //       team._id.equals(teams[2]._id)
  //     ) {
  //       expect(gameInBracketNumbers).toStrictEqual([7, 8]);
  //     } else {
  //       expect(gameInBracketNumbers).toStrictEqual([3, 4, 6, 7, 8]);
  //     }
  //   }

  //   //
  //   // Add a placeholder game.
  //   // These are valid potential games for all teams, so the expected response
  //   // should be the same as above with this added. These games don't have
  //   // gameInBracketNumber set, so we're expecting this to show up as a -1.
  //   //
  //   // They don't show up when they're in draft mode, they have to be published
  //   // first.
  //   //
  //   const { venue, court } = await mockDbInsertVenueAndCourt(eventId.name);
  //   const placeholderScheduleGame = await createScheduleGamePlaceholder({
  //     eventId,
  //     venueId: venue._id,
  //     courtId: court._id,
  //     bracketId: (bracket as any)._id,
  //     date: new Date("2024-01-01T00:00:00Z"),
  //     timeslot: "12:00 pm",
  //     placeholderName: "Placeholder Game",
  //     placeholderNameTeam0: "Placeholder Team A",
  //     placeholderNameTeam1: "Placeholder Team B",
  //   });

  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     expect(gameInBracketNumbers.includes(-1)).toBeFalsy();
  //   }

  //   placeholderScheduleGame.status = "published";
  //   placeholderScheduleGame.publishedOn = Date.now();
  //   await placeholderScheduleGame.save();

  //   for (const team of teams) {
  //     const tournamentGames = await getPotentialTournamentGames(
  //       {
  //         eventId,
  //         teamIds: team._id,
  //       },
  //       dummyUserId.toString()
  //     );
  //     const gameInBracketNumbers = getGameInBracketNumbers(tournamentGames);
  //     if (team._id.equals(teams[0]._id) || team._id.equals(teams[3]._id)) {
  //       expect(gameInBracketNumbers).toStrictEqual([-1]);
  //     } else if (
  //       team._id.equals(teams[1]._id) ||
  //       team._id.equals(teams[2]._id)
  //     ) {
  //       expect(gameInBracketNumbers).toStrictEqual([-1, 7, 8]);
  //     } else {
  //       expect(gameInBracketNumbers).toStrictEqual([-1, 3, 4, 6, 7, 8]);
  //     }

  //     const placeholder: any = tournamentGames.find((game: any) => game.isPlaceholder);
  //     expect(placeholder).toBeDefined();
  //     expect(placeholder.tournamentName).toStrictEqual("Placeholder Game");
  //     expect(placeholder.teams[0].name).toStrictEqual("Placeholder Team A");
  //     expect(placeholder.teams[1].name).toStrictEqual("Placeholder Team B");
  //   }
  // });
});

/**
 *
 * @param games
 * @return {number[]}
 */
function getGameInBracketNumbers(games: any[]) {
  const gameInBracketNumbers = new Set();
  for (const game of games) {
    if (game.isPlaceholder) {
      expect(game.gameInBracketNumber).toBeUndefined();
      expect(game.gameInRoundNumber).toBeUndefined();
      expect(game.groupId).toBeUndefined();
      expect(game.roundId).toBeUndefined();
      expect(game.number).toBeUndefined();
      gameInBracketNumbers.add(-1);
    } else {
      gameInBracketNumbers.add(game.gameInBracketNumber);
    }
  }
  const result = [...gameInBracketNumbers];
  result.sort();
  return result;
}

async function insertEventDivisionBracket(
  label: string,
  teamCount: number,
  bracketOptions: any,
  expectedRoundCount: number | bigint,
  expectedGameCount: number | bigint
) {
  const { event, division } = await mockDbInsertEventAndDivision(label);
  const eventId = event._id;
  const divisionId = division._id;
  const teams = await mockDbInsertTeams(teamCount, { eventId, divisionId });

  const bracket: any = await createBracketAndPopulate({
    eventId,
    divisionId,
    name: label,
    ...bracketOptions,
  });
  const bracketId = bracket?._id;
  expect(bracketId).toBeTruthy();
  const bracketGames = await GameModel.find({
    bracketId,
  });
  expect(bracketGames.length).toStrictEqual(expectedGameCount);

  const gameInBracketNumbers = new Set();
  for (const game of bracketGames) {
    expect(game.bracketId).toStrictEqual(bracketId);
    const roundNumber = await getBracketRoundNumber(bracket._id, game.roundId);
    expect(roundNumber).toBeLessThanOrEqual(expectedRoundCount);
    const group = bracket.groups.find((g: any) => g._id.toString() === game.groupId);
    const gameInBracketNumber = calcGameInBracketNumber(
      bracket,
      group,
      roundNumber,
      game.number
    );
    expect(gameInBracketNumber).toBeLessThanOrEqual(expectedGameCount);
    gameInBracketNumbers.add(gameInBracketNumber);
  }
  expect(gameInBracketNumbers.size).toStrictEqual(expectedGameCount);

  bracket.publishedOn = Date.now();
  await bracket.save();

  return {
    event,
    division,
    teams,
    bracket,
    bracketGames,
  };
}

async function insertScheduleGame({ eventId, divisionId, bracket, game }: {
  eventId: any;
  divisionId: any;
  bracket: any;
  game: any;
}) {
  const {
    _id: gameId,
    bracketId,
    groupId,
    roundId,
    opponent1,
    opponent2,
    number: gameInRoundNumber,
  } = game;

  const gameData = {
    eventid: eventId,
    divisionid: divisionId,
    date: new Date("2024-01-01T00:00:00Z"),
    startTime: "12:00 pm",
    endTime: "01:00 pm",
    status: "published",
    publishedOn: Date.now(),
    teams: [
      {
        teamid: opponent1.id,
        home: true,
      },
      {
        teamid: opponent2._id,
      },
    ],
    bracket,
    bracketId,
    groupId,
    roundId,
    gameId,
    gameInRoundNumber,
  };
  await addBracketFieldsToGames([gameData], {
    deleteBracketFieldAfterwards: true, abbreviatedName: false
  });
  const scheduleGame = new ScheduleGamesModel(gameData);
  await scheduleGame.save();

  return scheduleGame;
}

/**
 * Notification sending is async wrt updateTournamentGameScore, so poll
 * for that to happen.
 */
async function pollForNotifications(expectedCount: number) {
  for (let i = 0; i < 50; i++) {
    const nots = notificationsMockGet();
    if (nots.length >= expectedCount) {
      return nots;
    }
    await sleepAsync(0.2);
  }
  return [];
}

/**
 * Get the number of the given round in the given bracket.
 * @param bracketId
 * @param roundId
 * @returns {Promise<*>}
 */
async function getBracketRoundNumber(bracketId: any, roundId: any) {
  const bracket = await BracketModel.findById(bracketId).select("rounds");
  return bracket?.rounds?.find((x: any) => x._id.equals(roundId))?.number;
}
