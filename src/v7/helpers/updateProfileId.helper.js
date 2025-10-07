const EventInvite = require("../modules/coachEvent/coachEventInvitation.model").default;
const GameInvite = require("../modules/coachEvent/gameEventInvitation.model").default;
const logger = require("../../../app-config/utills/winston.util");

const updateProfileId = async (teamRoleId, profileId) => {
  try {
    await EventInvite.updateMany(
      {
        teamInvite: teamRoleId,
      },
      {
        $set: {
          recipient: profileId,
        },
      }
    );

    await GameInvite.updateMany(
      {
        teamInvite: teamRoleId,
      },
      {
        $set: {
          recipient: profileId,
        },
      }
    );

    return true;
  } catch (err) {
    logger.error(`helpers.updateProfileId.updateProfileId: internal error`, {
      err,
    });
  }
};

module.exports = {
  updateProfileId,
};
