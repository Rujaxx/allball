const mongoose = require("mongoose");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const ProfileModel = require("../modules/profile/profile.modal");
const EventRegistration =
  require("../modules/eventRegistration/eventRegistration.model").default;
exports.checkIfAlreadyExists = async ({ name, role, mobileNumber, teamId }) => {
  let check =
    (await TeamRoleModel.findOne({
      name: name,
      role: role,
      mobileNumber: mobileNumber,
      teamId: teamId,
      isDeleted: false,
    })) ||
    (await TeamRoleModel.findOne({
      // name: name,
      role: role,
      mobileNumber: mobileNumber,
      status: "Declined",
      teamId: teamId,
      isDeleted: false,
    }));

  let ifMobileNumberExists = await TeamRoleModel.findOne({
    role: role,
    mobileNumber: mobileNumber,
    status: { $ne: "Declined" },
    teamId: teamId,
    isDeleted: false,
  });

  let profileName = "";
  if (ifMobileNumberExists && ifMobileNumberExists?.profileId != null) {
    let checkProfileName = await ProfileModel.findById(
      ifMobileNumberExists?.profileId
    ).select(["firstName", "lastName"]);

    if (checkProfileName) {
      profileName = `${checkProfileName.firstName} ${checkProfileName.lastName}`;
      profileName = profileName.trim().toLowerCase();

      if (profileName == name?.toLowerCase()) {
        check = ifMobileNumberExists;
      }
    }
  }
  if (check) return check;
  return false;
};

exports.updateStatusFromDeclinedToPending = async ({
  id,
  name,
  isMemberAddedFromWeb,
  status = "Pending",
  profileId = null,
}) => {
  let update = await TeamRoleModel.findOneAndUpdate(
    {
      _id: id,
    },
    {
      $set: {
        status,
        profileId,
        name,
        isMemberAddedFromWeb,
      },
    }
  );
  if (update) return true;
  return false;
};

exports.getProfileIdsOfATeamRoleWise = async (teamId, role) => {
  teamId = teamId.map((id) => mongoose.Types.ObjectId(id));
  let profiles = [];
  if (role.includes("everyone")) {
    profiles = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: { $in: teamId },
          profileId: { $exists: true },
          isDeleted: false,
          status: "Accepted",
        },
      },
      {
        $group: {
          _id: "$profileId",
        },
      },
    ]);
    profiles = profiles.map((obj) => obj._id);
    return profiles;
  } else {
    profiles = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: { $in: teamId },
          profileId: { $exists: true },
          isDeleted: false,
          status: { $ne: "Declined" },
          role: { $in: role },
        },
      },
      {
        $group: {
          _id: "$profileId",
        },
      },
    ]);
    profiles = profiles.map((obj) => obj._id);
    return profiles;
  }
};

exports.getTeamRegisteredName = async (teamId, eventId) => {
  try {
    let teamRegisteredName = await EventRegistration.findOne({
      team: teamId,
      event: eventId,
    })
      .lean()
      .select("registeredName");

    if (teamRegisteredName?.registeredName) {
      return teamRegisteredName.registeredName;
    }
    return "";
  } catch (err) {
    throw new Error(err);
  }
};
