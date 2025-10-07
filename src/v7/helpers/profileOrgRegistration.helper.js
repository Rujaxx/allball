const mongoose = require("mongoose");
const ProfileModel = require("../modules/profile/profile.modal");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const EventRegistrationModel = require("../modules/eventRegistration/eventRegistration.model").default;

/**
 * @method updateProfileRegisteredOrganizations
 * @param {Array[ProfileModel]} profiles Profiles to update
 * @param {Id} organizationId Organization to add to profile
 * @param {String} reasonAdded Context of why this org is being registered to profiles
 * @param {[{ id: Id, objectType: String }]} relatedRecords Array of objects related to this registration
 * @description     Updates a list of profiles' registeredOrganizations collections with a new Organization
 * @returns {{ success: Boolean, message: String }}  Will return an object with the status of each profile
 */
 async function updateProfileRegisteredOrganizations (profiles, organizationId, reasonAdded, relatedRecords = []) {
  let updateResults = {};
  let profileIdsToUpdate = [];

  for (const profile of profiles) {
    if (
      !profile.registeredOrganizations ||
      !Array.isArray(profile.registeredOrganizations) ||
      !profile.registeredOrganizations.find(org => org.id.equals(organizationId))
    ) {
      updateResults[profile._id.toString()] = {
        success: true,
        message: "User successfully registered to this organization"
      };
      profileIdsToUpdate.push(profile._id);
    } else {
      updateResults[profile._id.toString()] = {
        success: false,
        message: "User is already registered to this organization"
      };
    }
  }

  if (profileIdsToUpdate.length > 0) {
    await ProfileModel.updateMany(
      {
        _id: { $in: profileIdsToUpdate }
      },
      {
        $push: {
          registeredOrganizations: {
            id: organizationId,
            dateAdded: new Date(),
            reasonAdded: reasonAdded,
            relatedRecords: relatedRecords
          }
        }
      }
    );
  }

  return updateResults;
};


/**
 * @method registerTeamMembersToOrganization
 * @param {Id} teamId Team who's member profiles should be updated
 * @param {Id} organizationId Organization to add to profiles
 * @param {Id} eventId Event related to organization and team
 * @param {String} reasonAdded Why was this organization added to these profiles
 * @description     Finds all profiles related to a team and registers them to an organization
 * @returns {}
 */
async function registerTeamMembersToOrganization (teamId, organizationId, eventId, reasonAdded) {
  // Extract profiles of team members
  const teamRoles = await TeamRoleModel.aggregate([
    {
      $match: {
        teamId: teamId,
        status: "Accepted",
        isDeleted: false
      }
    },
    {
      $lookup: {
        from: "profiles",
        localField: "profileId",
        foreignField: "_id",
        as: "profile",
        pipeline: [
          {
            $project: {
              registeredOrganizations: 1
            }
          }
        ]
      }
    },
    {
      $unwind: {
        path: "$profile",
        preserveNullAndEmptyArrays: true,
      },
    },
  ]);

  // Update any profiles that are not already registered to the event's organization
  if (teamRoles.length > 0) {
    let profilesToUpdate = [];
    for (const teamRole of teamRoles) {
      if (!teamRole.profile) {
        continue;
      }
      if (
        !teamRole.profile.registeredOrganizations ||
        !Array.isArray(teamRole.profile.registeredOrganizations) ||
        !teamRole.profile.registeredOrganizations.find(org => org.id.equals(organizationId))
      ) {
        profilesToUpdate.push(teamRole.profile);
      }
    }

    if (profilesToUpdate.length > 0) {
      await updateProfileRegisteredOrganizations(
        profilesToUpdate,
        organizationId,
        reasonAdded,
        [
          { id: eventId, objectType: "event"},
          { id: teamRoles[0].teamId, objectType: "team"}
        ]
      );
    }
  }
}

/**
 * @method registerTeamMembersToOrganization
 * @param {Id} profileId Profile of user being added to team
 * @param {Id} teamId New team of profile
 * @description     Registers a profile to all the organizations associated with a team's registered events
 * @returns {}
 */
async function registerProfileToAllTeamOrganizations (profileId, teamId) {
  // Confirm that profile is actually a member of this team
  const relatedTeamRoles = await TeamRoleModel.find({
    profileId: profileId,
    teamId: teamId
  });

  if (relatedTeamRoles.length == 0) {
    throw new Error("user is not a member of team");
  }

  // Find which organizations this profile is already registered to
  const profileData = await ProfileModel.findById(profileId).select("registeredOrganizations");
  let existingOrganizations = [];
  if (profileData?.registeredOrganizations?.length > 0) {
    existingOrganizations = profileData.registeredOrganizations.map(org => mongoose.Types.ObjectId(org.id));
  }

  // Find all events this team is registered to
  const teamRegisteredEvents = await EventRegistrationModel.aggregate([
    {
      $match: {
        team: mongoose.Types.ObjectId(teamId),
        isDeleted: false
      }
    },
    {
      $lookup: {
        from: "events",
        localField: "event",
        foreignField: "_id",
        as: "eventDetail",
        pipeline: [
          {
            $project: {
              organizationid: 1
            }
          }
        ]
      }
    },
    {
      $unwind: {
        path: "$eventDetail",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        event: 1,
        eventDetail: 1
      }
    }
  ]);

  // Collect the organizations related to each registered event
  let newOrganizations = [];
  for (const registration of teamRegisteredEvents) {
    const organizationId = registration.eventDetail?.organizationid;

    if (!organizationId) {
      continue;
    }

    // Don't add an organization if it is already in the list or on this profile
    if (
      newOrganizations.find(org => org.id.equals(organizationId)) ||
      existingOrganizations.find(orgId => orgId.equals(organizationId))
    ) {
      continue;
    }

    newOrganizations.push({
      id: mongoose.Types.ObjectId(organizationId),
      reasonAdded: "user joined team registered to event",
      dateAdded: new Date(),
      relatedRecords: [
        {id: mongoose.Types.ObjectId(teamId), objectType: "team"},
        {id: mongoose.Types.ObjectId(registration.event), objectType: "event"}
      ]
    });
  }

  // Add all new organizations to given profile
  if (newOrganizations.length > 0) {
    await ProfileModel.updateOne(
      {
        _id: profileId
      },
      {
        $push: {
          registeredOrganizations: {
            $each: newOrganizations
          }
        }
      }
    );
  }
}

module.exports = {
  updateProfileRegisteredOrganizations,
  registerTeamMembersToOrganization,
  registerProfileToAllTeamOrganizations
};