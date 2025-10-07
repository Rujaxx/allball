import mongoose from "mongoose"
import {
    mockDbInsertEventAndDivision,
    mockDbInsertTeams,
    mockDbInsertLibraries,
    mockDbAddTeamRolesToTeam,
    mockDbInsertProfile,
    mockDbInsertTeamLibrary } from "../../../../common/testDb/mockDb";
import TeamLibraryModel from '../../library/teamLibrary.model';
import TeamModel, { Team } from "../team.model";
import TeamRoleModel, { TeamRole } from "../teamRole.model";
import { cloneTeam, cloneLibrary } from '../cloneTeam';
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

describe("cloneLibrary", () => {
    test("it should have the same library", async () => {
        const libraries = await mockDbInsertLibraries(5)
        for (const library of libraries) {
            await mockDbInsertTeamLibrary(library._id, teams[0]._id, "library")
        }
        const oldTeamLibraries = await TeamLibraryModel.find({teamIds: teams[0]._id})
        expect(oldTeamLibraries.length).toEqual(5)
        await cloneLibrary(teams[0]._id, teams[1]._id)
        const newTeamLibraries = await TeamLibraryModel.find({teamIds: teams[1]._id})
        expect(newTeamLibraries.length).toEqual(5)
    })

})

const getTeamRoleByProfileId = (profileId: mongoose.Types.ObjectId, teamRoles: TeamRole[]) => {
    const teamRole =  teamRoles.find(tr => tr.profileId?.toString() === profileId.toString())
    return teamRole!._id
}

describe("cloneTeam", () => {

    test("it should have the selected players", async () => {
        const team1 = teams[0]
        const coach1 = await mockDbInsertProfile("coach")
        const player1 = await mockDbInsertProfile("player")
        const player2 = await mockDbInsertProfile("player")
        const teamRoles = await mockDbAddTeamRolesToTeam(team1._id, [
            { profileId: coach1._id, role: "coach", status: "Accepted" },
            { profileId: player1._id, role: "player", status: "Accepted" },
            { profileId: player2._id, role: "player", status: "Pending" },
        ])
        console.log("TR", teamRoles)
        await cloneTeam(coach1._id, team1._id, teams[1], [{ teamRoleId: getTeamRoleByProfileId(coach1._id, teamRoles), roleType: "coach"}], false)
        const newTeamRoles = await TeamRoleModel.find({teamId: teams[1]._id})
        expect(newTeamRoles.length).toBe(1)
    })

    test("it should add the new team members to the team with the correct role", async () => {

        const team1 = teams[0]
        const coach1 = await mockDbInsertProfile("coach")
        const player1 = await mockDbInsertProfile("player")
        const assistantCoach = await mockDbInsertProfile("assistantCoach")
        const { event, division } = await mockDbInsertEventAndDivision("test");
        const eventId = event._id;
        const divisionId = division._id;
        const teams2 = await mockDbInsertTeams(1, { eventId, divisionId });
        const team2 = teams2[0]
        const teamRoles = await mockDbAddTeamRolesToTeam(team1._id, [
            { profileId: coach1._id, role: "coach", status: "Accepted" },
            { profileId: player1._id, role: "player", status: "Accepted" },
            { profileId: assistantCoach._id, role: "assistantCoach", status: "Pending" },
        ])

        await cloneTeam(coach1._id, team1._id, team2, [
            { teamRoleId: getTeamRoleByProfileId(coach1._id, teamRoles), roleType: "coach"},
            { teamRoleId: getTeamRoleByProfileId(player1._id, teamRoles), roleType: "player" },
            { teamRoleId: getTeamRoleByProfileId(assistantCoach._id, teamRoles), roleType: "programManager" }
        ], false)
        const newTeamRoles = await TeamRoleModel.find({teamId: team2._id})
        expect(newTeamRoles.length).toBe(3)
        const programManager = await TeamRoleModel.find({teamId: team2._id, profileId: assistantCoach._id})
        expect(programManager[0].role).toBe("programManager");
        const team2Updated = await TeamModel.findOne({_id: team2._id});
        expect(team2Updated.coaches.length).toBe(1)
        expect(team2Updated.players.length).toBe(1)
        expect(team2Updated.supportingCast.length).toBe(1)
    })
})
