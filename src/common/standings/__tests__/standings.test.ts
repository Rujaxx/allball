import * as mongoose from 'mongoose'
import ScheduleGamesModel from "../../../v7/modules/schedulegames/schedulegames.model";

import {
  calculateTeamPointsForGames,
} from "../../../v7/helpers/teamPointsCalculation.helper";

import { getRecordTeamStandings } from "../standings.helper";

import {
  mockDbInsertSports,
  mockDbInsertEventAndDivision,
  // mockDbInsertDivision,
  mockDbInsertTeams,
  mockDbInsertPool,
} from "../../testDb/mockDb";

/*
* Will be used by the multi-division test once we figure that out
*/
// import EventRegistrationModel from '../../../v7/modules/eventRegistration/eventRegistration.model';
// import { getTeamStandingByEvent } from '../../modules/teams/team.controller';

let conn: any

beforeAll(async () => {

  // mongoMemoryServer = await mongoMemoryServerConnect();
  // const m = await mongoose.connect(process.env.MONGO_URI as string)
  conn = await mongoose.connect(`${process.env.MONGO_URI}/test`);

  mockDbInsertSports();

});
afterAll(async () => {
  await mongoose.disconnect()
});

describe("Standings", () => {
  test("winPercentage", async () => {
    // Standings are determined solely by Win Percentage and Point Differential
    // Head-to-head logic is not used

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.winPercentage"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(8, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 9],
      },
      {
        teams: [teams[1], teams[2]],
        score: [15, 2],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(8);
    expect(standings.teamsStandings?.length).toStrictEqual(8);
    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 9,
        PD: 1,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 24,
        PA: 12,
        PD: 12,
        winPercentage: 50,
      })
    );
    // Team 2 is bottom on PD.
    expect(standings.teamsStandings[7]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 1,
        wonCount: 0,
        lossCount: 1,
        tieCount: 0,
        PF: 2,
        PA: 15,
        PD: -13,
        winPercentage: 0,
      })
    );
  });

  test("tieBreaksHeadToHead", async () => {
    //
    // 0 beat 1
    // 0 beat 2
    // 0 lost to 4
    // 1 beat 2
    // 1 beat 3
    // Result: 100% win percentage for 4, clear 1st.
    // 66.67% win percentage for 0 and 1, 0 is 2nd on head-to-head
    // result between 0 and 1.
    //
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksHeadToHead"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[2]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[4]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[2]],
        score: [10, 9],
      },
      {
        teams: [teams[1], teams[3]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);
    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[4], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 9,
        PD: 1,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
        tiebreakWinPercentage: 100,
        poolId: "A",
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
        tiebreakWinPercentage: 0,
        poolId: "A",
      })
    );
  });

  test("tieBreaksHeadToHeadShuffled", async () => {
    //
    // Same as tieBreaksHeadToHead above, except with all the data shuffled
    // around.  This is to make sure that we're actually sorting correctly
    // and not just getting the answers we expect from the input order.
    //
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksHeadToHeadShuffled"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[3], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[3]],
        score: [9, 10],
      },
      {
        teams: [teams[3], teams[1]],
        score: [9, 10],
      },
      {
        teams: [teams[2], teams[4]],
        score: [9, 10],
      },
      {
        teams: [teams[4], teams[0]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);
    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 9,
        PD: 1,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[3], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
        tiebreakWinPercentage: 100,
        poolId: "A",
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[4], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
        tiebreakWinPercentage: 0,
        poolId: "A",
      })
    );
  });

  test("tieBreaksCircular", async () => {
    //
    // 0 beat 1
    // 1 beat 2
    // 2 beat 0
    //
    // This gives a cycle in head-to-head results, so should fall back to
    // PD.  The scores are set so that the order is [1, 0, 2].
    //
    // This also sets the score for 1 vs 2 to be a blowout. We should see
    // the PD capped.
    //
    
    // UPDATES:
    // This will no longer run through head-to-head sorting because there
    // was no team that beat every other team.
    // The result of this is that "tiebreakWinPercentage" is no longer calculated.
    // Teams are ordered based on their original PD sorting
    
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksCircular"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(3, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[1], teams[0]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[2]],
        score: [100, 10],
      },
      {
        teams: [teams[2], teams[0]],
        score: [10, 8],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(3);
    expect(standings.teamsStandings?.length).toStrictEqual(3);
    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 109,
        PA: 20,
        PD: 19,
        winPercentage: 50,
        // tiebreakWinPercentage: 50,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 18,
        PA: 19,
        PD: -1,
        winPercentage: 50,
        // tiebreakWinPercentage: 50,
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 20,
        PA: 108,
        PD: -18,
        winPercentage: 50,
        // tiebreakWinPercentage: 50,
      })
    );
  });

  test("tieBreaksMissingHeadToHeads", async () => {
    //
    // This is a scenario where teams are tied on win percentage, some have
    // head-to-head results, but not all of them.
    //
    // This is derived the "Think Swish / SH / CV / Emery" example discussed
    // with Bantam.
    //
    // 0 beat 1
    // 2 beat 3
    // The PD order is [0, 1, 2, 3].
    // Other games are added so that these 4 teams have the same 2-1 record:
    // 0 beat 4 and lost to 5.
    // 1 beat 4 and 5.
    // 2 beat 5 and lost to 4.
    // 3 beat 4 and 5.
    //
    // The arguable tie-break is whether the order is:
    //   a)  [0, 1, 2, 3] resolved on PD ignoring head-to-heads
    //   b)  [0, 2, 1, 3] resolved on head-to-group win-percentage
    //
    // The current algorithm resolves this as (a), because it does not
    // use the head-to-heads, because not everyone has played each other
    // (and one team hasn't beaten everyone).  This is a change from
    // earlier implementations, late Feb 2024.
    //

    // UPDATES:
    // This will continue to not use head-to-head but it is now because there
    // was no team that beat everyone else.  All teams playing against each other
    // is no longer a condition for entering a head-to-head matchup

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksMissingHeadToHeads"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(6, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[1], teams[0]],
        score: [10, 100],
      },
      {
        teams: [teams[3], teams[2]],
        score: [10, 15],
      },
      {
        teams: [teams[0], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[5]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[4]],
        score: [40, 9],
      },
      {
        teams: [teams[1], teams[5]],
        score: [20, 9],
      },
      {
        teams: [teams[2], teams[5]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[4]],
        score: [9, 10],
      },
      {
        teams: [teams[3], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[3], teams[5]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(6);
    expect(standings.teamsStandings?.length).toStrictEqual(6);

    const pds = Object.fromEntries(
      standings.teamsStandings.map((row: any) => [row._id, row.PD])
    );
    expect(pds[teams[0]._id]).toBeGreaterThan(pds[teams[1]._id]);
    expect(pds[teams[1]._id]).toBeGreaterThan(pds[teams[2]._id]);
    expect(pds[teams[2]._id]).toBeGreaterThan(pds[teams[3]._id]);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 119,
        PA: 29,
        PD: 20,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 70,
        PA: 118,
        PD: 11,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 34,
        PA: 29,
        PD: 5,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[3]).toStrictEqual(
      expectedStandings(teams[3], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 30,
        PA: 33,
        PD: -3,
        winPercentage: 66.67,
      })
    );
  });

  test("tieBreaksMissingHeadToHeadsPDReordered", async () => {
    //
    // This is a similar scenario to tieBreaksMissingHeadToHeads above,
    // but the PDs are a different order.  This one is interesting because
    // the team with the largest PD has lost one of the head-to-head games.
    //
    // 0 beat 1
    // 2 beat 3
    // The PD order is [3, 1, 0, 2].
    // Other games are added so that these 4 teams have the same 2-1 record:
    // 0 beat 4 and lost to 5.
    // 1 beat 4 and 5.
    // 2 beat 5 and lost to 4.
    // 3 beat 4 and 5.
    //
    // The arguable tie-break is whether the order is:
    //
    //   a)  [3, 1, 0, 2] resolved by PD order.
    //   b)  [0, 2, 3, 1] resolved on head-to-group win-percentage followed
    //                    by PD.
    //   c)  [0, 1, 2, 3] resolved "descriptive logic" below.
    //
    // Descriptive logic:
    //
    // 1st: 0: Beat 1 and have a higher PD than 2
    // 2nd: 1: Lost to 0 and have a higher PD than 2
    // 3rd: 2: Have a lower PD than 0 & 1 but beat 3
    // 4th: 3: Lost to 2 so even though they have the highest PD they
    //         have to be lower in the standings to 2.
    //
    // The current algorithm resolves this as (a), because it does not
    // use the head-to-heads, because not everyone has played each other
    // (and one team hasn't beaten everyone). This is the same resolution
    // strategy as tieBreaksMissingHeadToHeads.
    //
    // The "descriptive logic" section fails because it penalizes 2 for
    // having a low PD despite their good head-to-group, but doesn't
    // penalize 0 for having a low PD despite the equivalent head-to-group.
    // It is effectively a blend of "good head-to-head + good PD = winner"
    // which is appealing but currently our rules statements are that it's
    // head-to-head followed by PD, not a blend.
    //
    
    // UPDATES:
    // This will continue to not use head-to-head but it is now because there
    // was no team that beat everyone else.  All teams playing against each other
    // is no longer a condition for entering a head-to-head matchup

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksMissingHeadToHeadsPDReordered"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(6, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[1], teams[0]],
        score: [10, 20],
      },
      {
        teams: [teams[3], teams[2]],
        score: [10, 15],
      },
      {
        teams: [teams[0], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[5]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[4]],
        score: [40, 9],
      },
      {
        teams: [teams[1], teams[5]],
        score: [20, 9],
      },
      {
        teams: [teams[2], teams[5]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[4]],
        score: [9, 10],
      },
      {
        teams: [teams[3], teams[4]],
        score: [30, 9],
      },
      {
        teams: [teams[3], teams[5]],
        score: [30, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(6);
    expect(standings.teamsStandings?.length).toStrictEqual(6);

    const pds = Object.fromEntries(
      standings.teamsStandings.map((row: any) => [row._id, row.PD])
    );
    expect(pds[teams[3]._id]).toBeGreaterThan(pds[teams[1]._id]);
    expect(pds[teams[1]._id]).toBeGreaterThan(pds[teams[0]._id]);
    expect(pds[teams[0]._id]).toBeGreaterThan(pds[teams[2]._id]);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[3], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 70,
        PA: 33,
        PD: 35,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 70,
        PA: 38,
        PD: 21,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 39,
        PA: 29,
        PD: 10,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[3]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 34,
        PA: 29,
        PD: 5,
        winPercentage: 66.67,
      })
    );
  });

  test("tieBreaksOneClearWinner", async () => {
    //
    // From Josh:
    //
    // "If there is a 3 way tie and one team beat both the other teams - that
    // team is in. So if the other 2 teams didn’t play that’s ok - they both
    // lost to one of the tied teams."
    //
    // 0 beat 1
    // 0 beat 2
    // The PD order is [1, 2, 0].
    // Other games are added so that these 3 teams have the same 2-1 record:
    // 0 lost to 3.
    // 1 beat 3 and 4.
    // 2 beat 3 and 4.
    //
    // The arguable tie-break is whether the order is:
    //   a)  [0, 1, 2] resolved on head-to-group results followed by PD.
    //   b)  [1, 2, 0] resolved on PD ignoring head-to-heads because not all
    //                 teams have played each other.
    //
    // The current algorithm resolves this as (a), because it uses
    // head-to-group.
    //
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksOneClearWinner"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[2]],
        score: [10, 9],
      },
      {
        teams: [teams[0], teams[3]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[3]],
        score: [20, 9],
      },
      {
        teams: [teams[1], teams[4]],
        score: [20, 9],
      },
      {
        teams: [teams[2], teams[3]],
        score: [15, 9],
      },
      {
        teams: [teams[2], teams[4]],
        score: [15, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);

    const pds = Object.fromEntries(
      standings.teamsStandings.map((row: any) => [row._id, row.PD])
    );
    expect(pds[teams[1]._id]).toBeGreaterThan(pds[teams[2]._id]);
    expect(pds[teams[2]._id]).toBeGreaterThan(pds[teams[0]._id]);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
        tiebreakWinPercentage: 100,
        poolId: "A",
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 49,
        PA: 28,
        PD: 21,
        winPercentage: 66.67,
        tiebreakWinPercentage: 0,
        poolId: "A",
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 39,
        PA: 28,
        PD: 11,
        winPercentage: 66.67,
        tiebreakWinPercentage: 0,
        poolId: "A",
      })
    );
  });

  
  test("tieBreaksWinCount", async () => {
    //
    // Tests the "standings" optional parameter.
    // If standings is set to "includeWinCount" then ties between teams with the same 
    // winPercentage should be settled by comparing wonCount.
    //
    // 0 beat 1
    // 2 beat 3
    // 2 beat 4
    // Both 0 and 2 have the same win percentage and 0 has a larger PD.
    // However, 2 has more wins than 0, so 2 comes first while 0 comes second.
    //
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksWinCount"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 5],
      },
      {
        teams: [teams[2], teams[3]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[4]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "includeWinCount",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 2,
        wonCount: 2,
        lossCount: 0,
        tieCount: 0,
        PF: 20,
        PA: 18,
        PD: 2,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 5,
        PD: 5,
        winPercentage: 100,
      })
    );
  });

  test("tieBreaksWinCountHeadToHead", async () => {
    //
    // Similar to tieBreaksWinCount but with a head-to-head interaction thrown in.
    // If standings is set to "includeWinCount" then ties between teams with the same 
    // winPercentage should be settled by comparing wonCount even if a head-to-head 
    // would have given a different result.
    //
    // 0 beat 2
    // 1 beat 0
    // 2 beat 3
    // 2 beat 4
    // 5 beat 2
    // Both 0 and 2 have the same win percentage and 0 has a larger PD.
    // 0 also won a head-to-head against 2.
    // However, 2 has more wins than 0, so 2 comes before 0.
    //
    // Final order: [
    //  5: win% 100, higher PD
    //  1: win% 100, lower PD
    //  2: win% 50, lower PD, lower head-to-head, higher wonCount
    //  0: win% 50, higher PD, higher head-to-head, lower wonCount
    //  4: win% 0, higher PD
    //  3: win% 0, lower PD
    // ]
    //
    
    // UPDATES:
    // This will use wonCount rather than head-to-head even though 0 beat 2, 
    // the only other team in the 50% win% group

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksWinCountHeadToHead"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(6, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[2]],
        score: [10, 5],
      },
      {
        teams: [teams[1], teams[0]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[3]],
        score: [10, 8],
      },
      {
        teams: [teams[2], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[5], teams[2]],
        score: [10, 8],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "includeWinCount",
    } as any);

    expect(standings.totalCount).toStrictEqual(6);
    expect(standings.teamsStandings?.length).toStrictEqual(6);

    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 4,
        wonCount: 2,
        lossCount: 2,
        tieCount: 0,
        PF: 33,
        PA: 37,
        PD: -4,
        winPercentage: 50,
      })
    );
    expect(standings.teamsStandings[3]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 19,
        PA: 15,
        PD: 4,
        winPercentage: 50,
      })
    );
  });

  test("tieBreaksWinCountOff", async () => {
    //
    // Similar to tieBreaksWinCount but with "includeWinCount" turned off.
    // If standings is NOT set to "includeWinCount" then ties between teams with the same 
    // winPercentage should be settled by with PD or head-to-head comparisons.
    //
    // 0 beat 1
    // 2 beat 3
    // 2 beat 4
    // Both 0 and 2 have the same win percentage and 0 has a larger PD.
    // With "includeWinCount" turned off, 0 should come first with 2 next.
    // Because of PD, 1 should come in last.
    //

    // UPDATES:
    // This will not use head-to-head because 0 and 2 did not play eachother

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksWinCountOff"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 5],
      },
      {
        teams: [teams[2], teams[3]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[4]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 5,
        PD: 5,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 2,
        wonCount: 2,
        lossCount: 0,
        tieCount: 0,
        PF: 20,
        PA: 18,
        PD: 2,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[4]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 1,
        wonCount: 0,
        lossCount: 1,
        tieCount: 0,
        PF: 5,
        PA: 10,
        PD: -5,
        winPercentage: 0,
      })
    );
  });

  test("tieBreaksTwoHeadToHeadGames", async () => {
    //
    // Test Case: Head-to-Head Tie with Two Games Played Between Teams
    // Scenario: Teams 0 and 1 played twice and each won one game. Other teams 
    // have not impacted the head-to-head tiebreaker, so the next tiebreaker 
    // (point differential) will be used.
    //
    // Teams:
    // 0: Win % = 60%, PD = +10
    // 1: Win % = 60%, PD = +5
    // 2: Win % = 50%, PD = +6
    // Games:
    // 0 beat 1 (Game 1)
    // 1 beat 0 (Game 2)
    // 2 beat 1
    // Expected Final Standings:
    // 0 (1st, higher point differential)
    // 1 (2nd, lower point differential)
    // 2 (3rd)
    //

    // UPDATES:
    // This will continue to not use head-to-head but it is now because there
    // was no team that beat everyone else.  All teams playing against each other
    // is no longer a condition for entering a head-to-head matchup

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksTwoHeadToHeadGames"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(6, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [10, 9],
      },
      {
        teams: [teams[1], teams[0]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[1]],
        score: [10, 3],
      },
      // Extra games to get the win % and PD correct for teams 0, 1, and 2
      {
        teams: [teams[0], teams[3]],
        score: [20, 10],
      },
      {
        teams: [teams[1], teams[3]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[3]],
        score: [9, 10],
      },
      {
        teams: [teams[1], teams[4]],
        score: [10, 5],
      },
      {
        teams: [teams[1], teams[5]],
        score: [10, 4],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(6);
    expect(standings.teamsStandings?.length).toStrictEqual(6);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 39,
        PA: 29,
        PD: 10,
        winPercentage: 66.67,
        // tiebreakWinPercentage: 50,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 6,
        wonCount: 4,
        lossCount: 2,
        tieCount: 0,
        PF: 52,
        PA: 47,
        PD: 5,
        winPercentage: 66.67,
        // tiebreakWinPercentage: 50
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 2,
        wonCount: 1,
        lossCount: 1,
        tieCount: 0,
        PF: 19,
        PA: 13,
        PD: 6,
        winPercentage: 50,
      })
    );
  });

  test("tieBreaksHeadToHeadSameWinPercent", async () => {
    //
    // Test Case: Head-to-Head with Same Win Percentage Across Teams
    // Scenario: All three teams have the same win percentage. Team 0 has defeated Team 2, 
    // Team 2 has defeated Team 1, and Team 0 and Team 1 split their two games. The head-to-head 
    // tiebreaker will be applied to resolve the standings.

    // Teams:
    // 0: Win % = 60%, PD = +10
    // 1: Win % = 60%, PD = +5
    // 2: Win % = 60%, PD = +6

    // Games:
    // Game 1: Team 0 vs. Team 1
    // Score: 40-30

    // Game 2: Team 1 vs. Team 0
    // Score: 35-25

    // Game 3: Team 0 vs. Team 2
    // Score: 50-40

    // Game 4: Team 2 vs. Team 1
    // Score: 45-30

    // Expected Final Standings:
    // 0 (1st, beat 2 and split with 1)
    // 2 (2nd, beat 1)
    // 1 (3rd, lost to 2 and split with 0)
    //

    // UPDATES:
    // This will not use head-to-head because there
    // was no team that beat everyone else.  All teams playing against each other
    // is no longer a condition for entering a head-to-head matchup
    // The standings order will remain the same but now because 2 had a higher PD than 1
    // and not because 2 beat 1

    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksHeadToHeadSameWinPercent"
    );

    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(4, { eventId, divisionId });

    const gamesData = [
      {
        teams: [teams[0], teams[1]],
        score: [40, 30],
      },
      {
        teams: [teams[1], teams[0]],
        score: [35, 25],
      },
      {
        teams: [teams[0], teams[2]],
        score: [50, 40],
      },
      {
        teams: [teams[2], teams[1]],
        score: [45, 30],
      },
      // Extra games to get the win % and PD correct for teams 0, 1, and 2
      {
        teams: [teams[1], teams[3]],
        score: [10, 1],
      },
      {
        teams: [teams[1], teams[3]],
        score: [10, 5],
      },
      {
        teams: [teams[1], teams[3]],
        score: [10, 4],
      },
      {
        teams: [teams[2], teams[3]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(4);
    expect(standings.teamsStandings?.length).toStrictEqual(4);

    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[0], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 115,
        PA: 105,
        PD: 10,
        winPercentage: 66.67,
        // tiebreakWinPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[2], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 95,
        PA: 89,
        PD: 6,
        winPercentage: 66.67,
        // tiebreakWinPercentage: 50,
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 6,
        wonCount: 4,
        lossCount: 2,
        tieCount: 0,
        PF: 125,
        PA: 120,
        PD: 5,
        winPercentage: 66.67,
        // tiebreakWinPercentage: 33.33,
      })
    );
  });

  test("tieBreaksHeadToHeadDifferentPools", async () => {
    //
    // Confirms that head-to-head tie breaks are only calculatd in pools
    //

    // Pool A:
    //  - Team 0
    //  - Team 1
    //  - Team 2
    //  - Team 4
    // Pool B:
    //  - Team 3
    //
    // 3 beat 4
    // 3 beat 2
    // 3 lost to 1
    // 4 beat 2
    // 4 beat 0
    //
    // 0 = 0:1, win%: 0, PD: -1
    // 1 = 1:0, win%: 100, PD: 2
    // 2 = 0:2, win%: 0, PD: -2
    // 3 = 3:2, win%: 66.67, PD: 0
    // 4 = 3:2, win%: 66.67, PD: 1
    //
    // Result: 100% win percentage for 1, clear 1st.
    // 66.67% win percentage for 3 and 4
    // 3 beat 4 but, because they are in different pools, there is no
    // head-to-head so 4 goes first because of PD
    //
    const { event, division } = await mockDbInsertEventAndDivision(
      "Standings.tieBreaksHeadToHeadShuffled"
    );
    const eventId = event._id;
    const divisionId = division._id;
    const teams = await mockDbInsertTeams(5, { eventId, divisionId });
    // Any teams not in a pool are assumed to be in "Pool A" by default
    const pools = await mockDbInsertPool("B", { eventId, divisionId, teams:[teams[3]._id] });

    const gamesData = [
      {
        teams: [teams[3], teams[4]],
        score: [10, 9],
      },
      {
        teams: [teams[2], teams[3]],
        score: [9, 10],
      },
      {
        teams: [teams[3], teams[1]],
        score: [8, 10],
      },
      {
        teams: [teams[2], teams[4]],
        score: [9, 10],
      },
      {
        teams: [teams[4], teams[0]],
        score: [10, 9],
      },
    ];

    await insertGamesAndRecalc(gamesData, { eventId, divisionId });
    const standings = await getRecordTeamStandings({
      eventId,
      divisionId,
      standings: "",
    } as any);

    expect(standings.totalCount).toStrictEqual(5);
    expect(standings.teamsStandings?.length).toStrictEqual(5);
    expect(standings.teamsStandings[0]).toStrictEqual(
      expectedStandings(teams[1], {
        totalCount: 1,
        wonCount: 1,
        lossCount: 0,
        tieCount: 0,
        PF: 10,
        PA: 8,
        PD: 2,
        winPercentage: 100,
      })
    );
    expect(standings.teamsStandings[1]).toStrictEqual(
      expectedStandings(teams[4], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 29,
        PA: 28,
        PD: 1,
        winPercentage: 66.67,
      })
    );
    expect(standings.teamsStandings[2]).toStrictEqual(
      expectedStandings(teams[3], {
        totalCount: 3,
        wonCount: 2,
        lossCount: 1,
        tieCount: 0,
        PF: 28,
        PA: 28,
        PD: 0,
        winPercentage: 66.67,
      })
    );
  });

  /*
  * This does not currently work, but it's supposed to check two divisions with similar
  * Win % to ensure that each division is getting their own head-to-head checks
  * 
  * Leaving this here for now since we will want to revisit the creation of an
  * automated test that checks this scenario but I'm not sure how to make this work.
  * Some of this logic may be helpful when we revisit this.
  */
 
  // test("tiebreaksHeadToHeadDifferentDivisions", async () => {
  //   //
  //   // Test Case: Two Divisions, No Intra-Division Games
  //   // Scenario: Two divisions—one using numbered teams (0, 1, 2) 
  //   // and the other using lettered teams (A, B, C). No teams play 
  //   // another team in their own division. The standings will still 
  //   // follow the specified criteria within each division.
  //   //
  //   // Division 1 (Teams 0, 1, 2):
  //   //
  //   // Teams:
  //   // 0: Win % = 50%, PD = +5
  //   // 1: Win % = 50%, PD = +3
  //   // 2: Win % = 50%, PD = +7
  //   //
  //   // Games:
  //   // 0 beat A
  //   // B beat 0
  //   // 1 beat B
  //   // C beat 1
  //   // 2 beat C
  //   // A beat 2
  //   //
  //   // Expected Final Standings for Division 1:
  //   // 2 (1st, highest point differential)
  //   // 0 (2nd, higher point differential than 1)
  //   // 1 (3rd, lowest point differential)
  //   //
  //   // Division 2 (Teams A, B, C):
  //   // Teams:
  //   // A: Win % = 50%, PD = +2
  //   // B: Win % = 50%, PD = +4
  //   // C: Win % = 50%, PD = +1
  //   //
  //   // Games:
  //   // 0 beat A
  //   // B beat 0
  //   // 1 beat B
  //   // C beat 1
  //   // 2 beat C
  //   // A beat 2
  //   //
  //   // Expected Final Standings for Division 2:
  //   // B (1st, highest point differential)
  //   // A (2nd, higher point differential than C)
  //   // C (3rd, lowest point differential)
  //   //
  //   // Explanation: In both divisions, since no teams played within their own division, the point differential (PD) serves as the tiebreaker for teams with the same win percentage.
  //   //
  //   const { event, division: division1 } = await mockDbInsertEventAndDivision(
  //     "Standings.tiebreaksHeadToHeadDifferentDivisions"
  //   );
  //   const eventId = event._id;
  //   const division1Id = division1._id;
  //   const division1Teams = await mockDbInsertTeams(3, { eventId, divisionId: division1Id });
    
  //   const division2 = await mockDbInsertDivision("Standings.tiebreaksHeadToHeadDifferentDivisions.div2", { eventId });
  //   const division2Id = division2._id;
  //   const division2Teams = await mockDbInsertTeams(3, { eventId, divisionId: division2Id });
  //   console.log("+++++++++")
  //   // console.log(division1);
  //   // console.log(division2);
  //   // console.log(division1Teams);
  //   console.log(division2Teams);
  //   // const eventRegistrations = await EventRegistrationModel.find({event: eventId});
  //   // console.log(eventRegistrations);

  //   const gamesData = [
  //     {
  //       teams: [division1Teams[0], division2Teams[0]],
  //       score: [10, 6],
  //     },
  //     {
  //       teams: [division2Teams[1], division1Teams[0]],
  //       score: [10, 9],
  //     },
  //     {
  //       teams: [division1Teams[1], division2Teams[1]],
  //       score: [10, 7],
  //     },
  //     {
  //       teams: [division2Teams[2], division1Teams[1]],
  //       score: [10, 9],
  //     },
  //     {
  //       teams: [division1Teams[2], division2Teams[2]],
  //       score: [10, 5],
  //     },
  //     {
  //       teams: [division2Teams[0], division1Teams[2]],
  //       score: [10, 9],
  //     },
  //   ];
    
  //   // Insert all the games as though they are in the same division.
  //   // The teams are in different divisions so head-to-head should still work
  //   await insertGamesAndRecalc(gamesData, { eventId, divisionId: division1Id });

  //   const allGames = await ScheduleGamesModel.find({eventid: eventId});
  //   // console.log(">>>>>>>>>");
  //   // console.log(allGames);

  //   // const standings = await getRecordTeamStandings({
  //   //   eventId,
  //   //   divisionId: division1Id,
  //   //   standings: "",
  //   // } as any);

  //   // const standings = await getRecordTeamStandings({
  //   //   eventId,
  //   //   divisionId: division2Id,
  //   //   standings: "",
  //   // } as any);

  //   // console.log(standings);

  //   const result = await getTeamStandingByEvent(
  //     {query: { eventId: eventId.toString()}},
  //     {},
  //     null
  //   );
  //   console.log(result);

  //   // expect(standings.totalCount).toStrictEqual(6);
  //   // expect(standings.teamsStandings?.length).toStrictEqual(6);

  //   // expect(standings.teamsStandings[0]).toStrictEqual(
  //   //   expectedStandings(teams[0], {
  //   //     totalCount: 3,
  //   //     wonCount: 2,
  //   //     lossCount: 1,
  //   //     tieCount: 0,
  //   //     PF: 115,
  //   //     PA: 105,
  //   //     PD: 10,
  //   //     winPercentage: 66.67,
  //   //     tiebreakWinPercentage: 66.67,
  //   //   })
  //   // );
  //   // expect(standings.teamsStandings[1]).toStrictEqual(
  //   //   expectedStandings(teams[2], {
  //   //     totalCount: 3,
  //   //     wonCount: 2,
  //   //     lossCount: 1,
  //   //     tieCount: 0,
  //   //     PF: 95,
  //   //     PA: 89,
  //   //     PD: 6,
  //   //     winPercentage: 66.67,
  //   //     tiebreakWinPercentage: 50,
  //   //   })
  //   // );
  //   // expect(standings.teamsStandings[2]).toStrictEqual(
  //   //   expectedStandings(teams[1], {
  //   //     totalCount: 6,
  //   //     wonCount: 4,
  //   //     lossCount: 2,
  //   //     tieCount: 0,
  //   //     PF: 125,
  //   //     PA: 120,
  //   //     PD: 5,
  //   //     winPercentage: 66.67,
  //   //     tiebreakWinPercentage: 33.33,
  //   //   })
  //   // );
  // });
});

async function insertGamesAndRecalc(gamesData: { teams: any[]; score: number[]; }[], params: { eventId: any; divisionId: any; }) {
  const scheduleGames = await insertGames(gamesData, params);
  for (const scheduleGame of scheduleGames) {
    await calculateTeamPointsForGames(scheduleGame._id);
  }
  return scheduleGames;
}

async function insertGames(gamesData: { teams: any[]; score: number[]; }[], params: { eventId: any; divisionId: any; }) {
  const result = [];
  for (const data of gamesData) {
    const g = await insertGame(data, params);
    result.push(g);
  }
  return result;
}

async function insertGame(data: { teams: any; score: any; }, params: { eventId: any; divisionId: any; }) {
  const { teams, score } = data;
  const { eventId, divisionId } = params;
  const scheduleGame = new ScheduleGamesModel({
    eventid: eventId,
    divisionid: divisionId,
    date: new Date("2024-01-01T00:00:00Z"),
    startTime: "12:00 pm",
    endTime: "01:00 pm",
    isGameCompleted: true,
    isMobileCoachUpdatedScore: true,
    isGameTie: score[0] === score[1],
    isPracticeGame: false,
    isHomeExhibition: false,
    isAwayExhibition: false,
    status: "published",
    teams: [
      {
        teamid: teams[0]._id,
        home: true,
        score: score[0],
        won: score[0] > score[1],
      },
      {
        teamid: teams[1]._id,
        score: score[1],
        won: score[0] < score[1],
      },
    ],
  });
  await scheduleGame.save();
  return scheduleGame;
}

function expectedStandings(team: { _id: any; name: any; logo: any; }, params: { totalCount: number; wonCount: number; lossCount: number; tieCount: number; PF: number; PA: number; PD: number; winPercentage: number; tiebreakWinPercentage?: number; poolId?: string }) {
  return {
    _id: team._id,
    name: team.name,
    logo: team.logo,
    overrideWinPercentageMax: null,
    overrideWinPercentageMin: null,
    ...params,
  };
}