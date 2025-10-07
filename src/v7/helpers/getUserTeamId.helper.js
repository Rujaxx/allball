const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const ScheduleGamesModel = require("../modules/schedulegames/schedulegames.model").default;
const mongoose = require("mongoose");

async function addTeamidForUser(gameId, userId) {
  try {
    let teamOne, teamTwo;
    const scheduleGame = await ScheduleGamesModel.findOne({
      _id: mongoose.Types.ObjectId(gameId),
    })
      .lean()
      .select(["teams"]);

    if (scheduleGame) {
      teamOne = scheduleGame.teams[0].teamid;
      teamTwo = scheduleGame.teams[1].teamid;
      let getRecordedByOfteamOne = await TeamRoleModel.findOne({
        teamId: teamOne,
        profileId: userId,
        status: "Accepted",
        //isDeleted: false,
      })
        .lean()
        .select(["teamId"]);
      if (!getRecordedByOfteamOne) {
        let getRecordedByOfteamTwo = await TeamRoleModel.findOne({
          teamId: teamTwo,
          profileId: userId,
          status: "Accepted",
          //isDeleted: false,
        })
          .lean()
          .select(["teamId"]);
        if (getRecordedByOfteamTwo) {
          return getRecordedByOfteamTwo.teamId;
        } else {
          return Math.random() < 0.5 ? teamOne : teamTwo;
        }
      } else {
        return getRecordedByOfteamOne.teamId;
      }
    }
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
}

module.exports = {
  addTeamidForUser,
};
