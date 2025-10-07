const TeamInviteModel = require("../modules/teams/teamRole.model").default;

async function getMyRoleFromTeam(teamId, userId) {
  let result = await TeamInviteModel.findOne({
    teamId: teamId,
    profileId: userId,
  });
  return result?.role;
}

module.exports = {
  getMyRoleFromTeam,
};
