const TeamModel = require("../modules/teams/team.model").default;
const EventModel = require("../modules/event/event.model.js").default;
const OrganizationModel = require("../modules/organization/organization.model").default;

/**
 * @param {String} type   The type of object to generate an invite code for ("team", "event", "organization")
 * @description           Generates a unique invite code based on a particular type of entity
 */
const generateInviteCode = async (type) => {
  const lengthByType = {
    team: 6,
    event: 7,
    organization: 4
  };

  if (!(type in lengthByType)) {
    throw new Error("Unrecognized type. Must be 'team', 'event', or 'organizaton'.");
  }

  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const maxValidationAttempts = 10;

  let code;
  for (let i = 0; i < maxValidationAttempts; i++) {
    let testCode = "";
    for (let x = 0; x < lengthByType[type]; x++) {
      const randomIndex = Math.floor(Math.random() * charset.length);
      testCode += charset.charAt(randomIndex);
    }

    if (type === "team") {
      const matchingRecords = await TeamModel.find({
        teamJoinCode: testCode
      })
        .select(["_id"])
        .lean();

      if (matchingRecords.length === 0) {
        code = testCode;
        break;
      }
    }

    if (type === "event") {
      const matchingRecords = await EventModel.find({
        inviteCode: testCode
      })
        .select(["_id"])
        .lean();

      if (matchingRecords.length === 0) {
        code = testCode;
        break;
      }
    }

    if (type === "organization") {
      const matchingRecords = await OrganizationModel.find({
        inviteCode: testCode
      })
        .select(["_id"])
        .lean();

      if (matchingRecords.length === 0) {
        code = testCode;
        break;
      }
    }

  }

  if (!code) {
    throw new Error(`Was not able to create a unique invite code in ${maxValidationAttempts} attempts`);
  }

  return code;
}

module.exports = {
  generateInviteCode
};