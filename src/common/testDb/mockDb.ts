import mongoose from "mongoose";

import CourtModel from "../../v7/modules/court/court.model";
import DivisionModel from "../../v7/modules/division/division.model";
import PoolModel from "../../common/modules/pools/pool.model";
import EventModel from "../../v7/modules/event/event.model";
import EventRegistrationModel from "../../v7/modules/eventRegistration/eventRegistration.model";
import SportModel from "../../v7/modules/scoreboard/sport.model";
import TeamModel from "../../v7/modules/teams/team.model";
import TeamRoleModel from "../../v7/modules/teams/teamRole.model";
import VenueModel from "../../v7/modules/venue/venue.model";
import LibrariesModel from "../../v7/modules/library/library.model";
import TeamLibrariesModel from "../../v7/modules/library/teamLibrary.model";
import ProfileModel from "../../v7/modules/profile/profile.modal";
import UserModel from "../../v7/modules/userAuth/user.model";
import ScheduleGamesModel from "../../v7/modules/schedulegames/schedulegames.model";

import sportsSeedData from "../../v7/seeder/sport.seeder";

export async function mockDbInsterScheduleGame(data: {
  teams: any,
  createdAt?: Date,
  startTime?: Date,
  endTime?: Date,
  name?: string,
  eventid?: mongoose.Types.ObjectId,
  date?: Date,
  divisionid?: mongoose.Types.ObjectId,
  publishedOn?: Date,
  status?: string
} ) {
  assertConnectedToMockDb();
  if (!data.date) {
    data.date = new Date();
  }
  if (!data.endTime) {
    data.endTime = new Date(new Date().getTime() + 24 * 60 * 60 * 1000);
  }
  if (!data.eventid) {
    const { event, division } = await mockDbInsertEventAndDivision("test")
    data.eventid = event._id
    data.divisionid = division._id
  }
  if (!data.createdAt) {
    const now = new Date()
    data.createdAt = now
  }
  if (!data.publishedOn) {
    data.publishedOn = new Date()
    data.status = "published"
  }
  const scheduleGame = await ScheduleGamesModel.create(data)
  return scheduleGame
}

export async function mockDbInsertSports() {
  assertConnectedToMockDb();

  for (const data of sportsSeedData) {
    await SportModel.create(data);
  }
}

export async function mockDbInsertEventAndDivision(name: string) {
  assertConnectedToMockDb();

  const sport = SportModel.findOne({
    uniqueKey: "basketBall",
  });

  const event = await EventModel.create({
    name,
    sport: (sport as unknown as any)._id,
  });

  const division = await DivisionModel.create({
    divisionName: `${name}.division`,
    eventId: event._id,
  });

  return { event, division };
}

export async function mockDbInsertDivision(name: string, params: { eventId: any; }) {
  const { eventId } = params;
  assertConnectedToMockDb();

  const division = await DivisionModel.create({
    divisionName: `${name}.division`,
    eventId: eventId,
  });

  return division;
}

export async function mockDbInsertPool(name: string, params: { divisionId: any; eventId: any; teams: any[] }) {
  assertConnectedToMockDb();
  const { divisionId, eventId, teams } = params;

  const pool = await PoolModel.create({
    poolName: name,
    divisionId: divisionId,
    eventId: eventId,
    teams: teams,
    isDeleted: false,
  });

  return pool;
}

export async function mockDbInsertVenueAndCourt(name: string) {
  assertConnectedToMockDb();

  const venue = await VenueModel.create({
    name: `${name}.venue`,
  });
  const court = await CourtModel.create({
    name: `${name}.court`,
  });

  return { court, venue };
}

export async function mockDbInsertTeams(n: number, params: { divisionId: any; eventId: any; }) {
  assertConnectedToMockDb();
  const { divisionId, eventId } = params;

  const result = [];
  for (let i = 0; i < n; i++) {
    const t = await TeamModel.create({
      name: `Team ${i}`,
    });
    result.push(t);

    await EventRegistrationModel.create({
      team: t._id,
      event: eventId,
      division: divisionId,
    });
  }
  return result;
}

export async function mockDbInsertProfile(name: string, phone?: string) {
  const profile = await ProfileModel.create({
    name
  })
  await UserModel.create({
    profiles: [profile._id],
    phone: phone
  });
  return profile
}

export async function mockDbAddTeamRolesToTeam(teamId: mongoose.Types.ObjectId, roles: { profileId?: mongoose.Types.ObjectId, role: string, status: string }[]) {
  const newRoles = roles.map(role => ({
    profileId: role?.profileId,
    role: role.role,
    status: role.status,
    teamId: teamId
  }));
  const results = await TeamRoleModel.insertMany(newRoles)
  for (const teamRole of results) {
    if (teamRole.status === "Accepted") {
      await ProfileModel.findByIdAndUpdate(teamRole.profileId, {
        $addToSet: {
            teamRoles: teamRole._id
        }
      })
    }
  }
  return results
}

export async function mockDbInsertLibraries(n: number) {
  assertConnectedToMockDb();
  const result = [];
  for (let i = 0; i < n; i++) {
    const t = await LibrariesModel.create({
      name: `Library ${i}`,
    });
    result.push(t);
  }
  return result;
}

export async function mockDbInsertTeamLibrary(libraryId: mongoose.Types.ObjectId, teamId: mongoose.Types.ObjectId, name: string) {
  assertConnectedToMockDb();
  const teamLibrary = await TeamLibrariesModel.create({
    name, libraryId, teamIds: [teamId]
  })
  return teamLibrary
}

export function assertConnectedToMockDb() {
  const { host, name } = mongoose.connection;
  if (host !== "127.0.0.1" || name !== "test") {
    // eslint-disable-next-line
    debugger;
  }
}
