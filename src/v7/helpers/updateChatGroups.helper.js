const TeamRoleModel = require(".././modules/teams/teamRole.model").default;
const { addMemberToGroupAccordingToRole } = require("./cometChat.helper");
const logger = require("../../../app-config/utills/winston.util");

const updateChatGroups = async () => {
  try {
    let teamRoles = await TeamRoleModel.find({
      isDeleted: false,
      profileId: { $exists: true },
      status: "Accepted",
    })
      .select("teamId profileId role")
      .lean();
    for (let teamRole of teamRoles) {
      addMemberToGroupAccordingToRole({
        teamId: teamRole.teamId,
        role: teamRole.role,
        userId: teamRole.profileId,
      });
    }
  } catch (error) {
    logger.error(`helpers.updateChatGroups.updateChatGroups: internal error`, {
      error,
    });
  }
};

module.exports = {
  updateChatGroups,
};
