import mongoose from "mongoose"
import {
    mockDbInsertEventAndDivision,
    mockDbInsertTeams,
    mockDbAddTeamRolesToTeam,
    mockDbInsertProfile,
    mockDbInsterScheduleGame
} from "../../../common/testDb/mockDb";
import { Team } from "../../../v7/modules/teams/team.model";
import { dripCampaignQuery } from "../dripCampaignReminders"

let conn: any

let teams: Team[]

beforeAll(async () => {
    conn = await mongoose.connect(`${process.env.MONGO_URI}/test`);
    const { event, division } = await mockDbInsertEventAndDivision("test");
    const eventId = event._id;
    const divisionId = division._id;
    teams = await mockDbInsertTeams(2, { eventId, divisionId });
});

afterAll(async () => {
    await conn.connection.db.dropDatabase();
    await mongoose.disconnect();
});

describe("Drip campaign reminders", () => {

    test("it should find invited people that don't have profiles", async () => {
        const start = new Date(new Date().getTime() - 36 * 60 * 60 * 1000);
        await mockDbInsterScheduleGame({
            teams: teams.map(t => { return { teamid: t._id, home: false, score: 0, won: false} }),
            startTime: start
        })
        const team1 = teams[0]
        const coach1 = await mockDbInsertProfile("coach")
        const player1 = await mockDbInsertProfile("player")
        const teamRoles = await mockDbAddTeamRolesToTeam(team1._id, [
            { profileId: coach1._id, role: "coach", status: "Pending" },
            { profileId: player1._id, role: "player", status: "Pending" },
            { role: "player", status: "Pending" },
        ])

        const timeAgo = new Date(new Date().getTime() - 24 * 60 * 60 * 1000);
        const rolesToNotify = await dripCampaignQuery({
            createdAt: { $gte: timeAgo }
        }, "dayAfterFirstGame")
        expect(rolesToNotify.length).toBe(1)
    })

})
