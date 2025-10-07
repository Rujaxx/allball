require("dotenv").config();
const axios = require("axios");
const _ = require("lodash");
const ChatGroup = require(".././modules/chatGroups/chatGroups.model");
const logger = require("../../../app-config/utills/winston.util");
const headers = {
  accept: "application/json",
  "content-type": "application/json",
  apikey: process.env.REST_API_KEY,
};
const baseUrl = `https://${process.env.APP_ID}.api-${process.env.REGION}.cometchat.io/v3`;
/**
 * Generates group IDs for different roles associated with a team.
 * @param {string} teamId - The unique identifier of the team.
 * @returns {Object} - An object containing group IDs for various roles associated with the team.
 * @property {string} playerGroupId - The group ID for players of the team.
 * @property {string} guardianGroupId - The group ID for guardians of the team.
 * @property {string} coachGroupId - The group ID for coaches of the team.
 * @property {string} everyoneGroupId - The group ID for everyone associated with the team.
 * @property {string} announcementGroupId - The group ID for announcements related to the team.
 */
const group = (teamId) => {
  return {
    playerGroupId: "players" + teamId,
    guardianGroupId: "guardians" + teamId,
    coachGroupId: "coaches" + teamId,
    everyoneGroupId: "everyone" + teamId,
    announcementGroupId: "psa" + teamId,
  };
};

/**
 * Makes a request to the Comet Chat API using the provided options.
 * @async
 * @param {Object} options - The options for the API request.
 * @param {string} options.method - The HTTP method for the request (e.g., "GET", "POST", "PUT", "DELETE").
 * @param {string} options.url - The URL of the Comet Chat API endpoint.
 * @param {Object} [options.headers] - The headers to be included in the request.
 * @param {Object} [options.data] - The data to be sent with the request (for POST or PUT requests).
 * @returns {Promise<any>} - A promise that resolves with the response data from the Comet Chat API.
 */
const callCometChat = async (options) => {
  if (process.env.NODE_ENV == "local" || process.env.NODE_ENV === "test") {
    return;
  }
  try {
    const response = await axios.request(options);
    return response.data;
  } catch (error) {
    logger.error("Comet Chat API Error:", { error: error.response.data });
  }
};

/**
 * Sends a message to a group on Comet Chat.
 * @async
 * @param {string[]} groupIdS - An array of group IDs to which the message will be sent.
 * @param {string} message - The text message to be sent.
 * @returns {Promise<Object>} - A promise that resolves with the response from the Comet Chat API if successful, or rejects with an error if an error occurs.
 * @throws {Error} Throws an error if there's an internal error during the message sending process.
 */
async function sendAnnouncement(guids, text) {
  if (process.env.NODE_ENV == "local" || process.env.NODE_ENV === "test") {
    return;
  }
  try {
    const options = {
      method: "POST",
      maxBodyLength: Infinity,
      url: `${baseUrl}/messages`,
      headers,
      data: JSON.stringify({
        receiverType: "group",
        category: "message",
        type: "text",
        data: { text },
        multipleReceivers: { guids },
      }),
    };
    await callCometChat(options);
  } catch (err) {
    return err;
  }
}

/**
 * Registers a user to Comet Chat.
 * @async
 * @param {Object} userDetails - Details of the user to register.
 * @param {string} userDetails.userId - The unique identifier of the user.
 * @param {string} userDetails.name - The name of the user.
 */
const registerUser = async ({ userId, name }) => {
  try {
    const options = {
      method: "POST",
      url: `${baseUrl}/users`,
      headers,
      data: { uid: userId, name },
    };

    await callCometChat(options);
  } catch (error) {
    logger.error(
      "cometChat.helper.registerUser: error in register user to comet chat."
    );
  }
};

/**
 * Checks if a user is registered with Comet Chat.
 * @async
 * @param {string} memberId - The unique identifier of the member.
 * @returns {boolean} - True if the user is registered, false otherwise.
 */
const checkIfUserIsRegistered = async (memberId) => {
  try {
    let isRegistered = false;
    const options = {
      method: "GET",
      url: `${baseUrl}/users/${memberId.toString()}`,
      headers,
    };

    const response = await callCometChat(options);
    if (response) {
      isRegistered = true;
    }
    return isRegistered;
  } catch (err) {
    logger.error("cometChat.helper.checkIfUserIsRegistered: internal error.");
  }
};

/**
 * Creates a new group in Comet Chat.
 * @async
 * @param {Object} groupDetails - Details of the group to create.
 * @param {string} groupDetails.guid - The unique identifier of the group.
 * @param {string} groupDetails.name - The name of the group.
 * @param {Array} groupDetails.organizationId - The IDs of the organization associated with the group.
 */
const createGroup = async ({ guid, name, organizationId = [] }) => {
  try {
    const options = {
      method: "POST",
      url: `${baseUrl}/groups`,
      headers,
      data: {
        guid,
        name,
        type: "public",
        metadata: { tags: organizationId },
        tags: organizationId,
      },
    };

    await callCometChat(options);
  } catch (err) {
    logger.error("cometChat.helper.createGroup: internal error.");
  }
};

/**
 * Adds members to a group in Comet Chat.
 * @async
 * @param {Object} options - Options for adding members to the group.
 * @param {string} options.groupId - The unique identifier of the group.
 * @param {Array} options.participantsArray - Array of participant IDs to add to the group.
 * @param {Array} options.adminsArray - Array of admin IDs for the group.
 * @param {boolean} options.isWebRequest - Indicates whether the request is from a web client.
 */
const addMemberToGroup = async ({
  groupId,
  participantsArray,
  adminsArray,
  isWebRequest = false,
}) => {
  try {
    if (!isWebRequest) {
      for (const userId of participantsArray) {
        const checkRegistration = await checkIfUserIsRegistered(userId);
        if (!checkRegistration) {
          const user = await ProfileModel.findById(userId)
            .lean()
            .select(["firstName", "lastName"]);
          if (user) {
            const name = user.firstName + " " + user.lastName;
            await registerUser({ userId, name });
          }
        }
      }
    }

    const axiosRequestArray = [];
    const participantArrayChunks = _.chunk(participantsArray, 25);
    for (const participantArrayChunk of participantArrayChunks) {
      const options = {
        method: "POST",
        url: `${baseUrl}/groups/${groupId}/members`,
        headers,
        data: { admins: adminsArray, participants: participantArrayChunk },
      };

      axiosRequestArray.push(callCometChat(options));
    }
    await Promise.allSettled(axiosRequestArray);
  } catch (err) {
    logger.error("cometChat.helper.addMemberToGroup: internal error.");
  }
};

/**
 * Removes a member from a group in Comet Chat.
 * @async
 * @param {Object} options - Options for removing a member from the group.
 * @param {string} options.groupId - The unique identifier of the group.
 * @param {string} options.memberId - The unique identifier of the member to remove.
 */
const removeMemberFromGroup = async ({ groupId, memberId }) => {
  try {
    const checkIfMember = await checkIfMemberOfGroup({ memberId, groupId });
    if (checkIfMember) {
      const options = {
        method: "DELETE",
        url: `${baseUrl}/groups/${groupId}/members/${memberId}`,
        headers,
      };
      await callCometChat(options);
    } else
      logger.info(
        `cometChat.helper.removeMemberFromGroup: Member with memberId ${memberId} is not part of group ${groupId}`
      );
  } catch (err) {
    logger.error("cometChat.helper.removeMemberFromGroup: internal error.");
  }
};

/**
 * Deletes a group from Comet Chat.
 * @async
 * @param {string} groupId - The unique identifier of the group to delete.
 */
const deleteGroup = async (groupId) => {
  try {
    const options = {
      method: "DELETE",
      url: `${baseUrl}/groups/${groupId}`,
      headers,
    };

    await callCometChat(options);
  } catch (err) {
    logger.error("cometChat.helper.deleteGroup: internal error.");
  }
};

/**
 * Checks if a member is part of a group in Comet Chat.
 * @async
 * @param {Object} options - Options for checking group membership.
 * @param {string} options.memberId - The unique identifier of the member.
 * @param {string} options.groupId - The unique identifier of the group.
 * @returns {Promise<boolean>} - A promise that resolves to true if the member is part of the group, false otherwise.
 * @throws {Error} Throws an error if there's an internal error during the process.
 */
const checkIfMemberOfGroup = async ({ memberId, groupId }) => {
  try {
    memberId = memberId.toString();
    let members = [];
    let isMember = false;
    const options = {
      method: "GET",
      url: `${baseUrl}/groups/${groupId}/members`,
      headers,
    };

    await axios
      .request(options)
      .then(function (response) {
        if (response.data) {
          members = response.data.data;
          for (const x of members) {
            if (x.uid.toString() == memberId) {
              isMember = true;
            }
          }
        }
      })
      .catch((err) => {
        logger.error("cometChat.helper.checkIfMemberOfGroup: internal error.", {
          err: err.response.data,
        });
      });
    return isMember;
  } catch (err) {
    logger.error("cometChat.helper.checkIfMemberOfGroup: internal error.", {
      err,
    });
  }
};

/**
 * Creates five groups for a team in Comet Chat.
 * @async
 * @param {Object} teamDetails - Details of the team to create groups for.
 * @param {string} teamDetails.id - The unique identifier of the team.
 */
const createFiveGroupsForTeam = async (id) => {
  try {
    await Promise.allSettled([
      createGroup({
        guid: "psa" + id,
        name: "Announcements",
        organizationId: [id, "teamAndLeaguesAnnouncements"],
      }),
      createGroup({
        guid: "everyone" + id,
        name: "Everyone",
        organizationId: [id],
      }),
      createGroup({
        guid: "guardians" + id,
        name: "All Guardians",
        organizationId: [id],
      }),
      createGroup({
        guid: "coaches" + id,
        name: "All Coaches",
        organizationId: [id],
      }),
      createGroup({
        guid: "players" + id,
        name: "All Players",
        organizationId: [id],
      }),
    ]);
  } catch (err) {
    logger.error("cometChat.helper.createFiveGroupsForTeam: internal error.");
  }
};

/**
 * Adds a member to groups based on their role within a team.
 * @async
 * @param {Object} options - Options for adding a member to groups based on their role.
 * @param {string} options.teamId - The unique identifier of the team.
 * @param {string} options.role - The role of the member within the team.
 * @param {string} options.userId - The unique identifier of the user to add to groups.
 */
const addMemberToGroupAccordingToRole = async ({ teamId, role, userId }) => {
  try {
    const events = await EventRegistration.find({ team: teamId })
      .select(["event"])
      .lean();

    const promiseArray = [];
    if (events.length) {
      for (const x of events) {
        const groupId = "league_group" + x.event.toString();
        promiseArray.push(
          addMemberToGroup({
            groupId,
            participantsArray: [userId],
          })
        );
      }
    }

    teamId = teamId.toString();
    userId = userId.toString();

    //add member to everyone group
    promiseArray.push(
      addMemberToGroup({
        groupId: "everyone" + teamId,
        participantsArray: [userId],
      })
    );

    //add member to announcement group
    promiseArray.push(
      addMemberToGroup({
        groupId: "psa" + teamId,
        participantsArray: [userId],
      })
    );

    //player group
    if (role == "player") {
      promiseArray.push(
        addMemberToGroup({
          groupId: "players" + teamId,
          participantsArray: [userId],
        })
      );
    }

    //guardian group
    if (role == "guardian") {
      promiseArray.push(
        addMemberToGroup({
          groupId: "guardians" + teamId,
          participantsArray: [userId],
        })
      );
    }

    //If role is coach,its added in all five groups
    if (
      role == "coach" ||
      role == "assistantCoach" ||
      role == "programManager"
    ) {
      promiseArray.push(
        addMemberToGroup({
          groupId: "coaches" + teamId,
          participantsArray: [userId],
        })
      );

      promiseArray.push(
        addMemberToGroup({
          groupId: "guardians" + teamId,
          participantsArray: [userId],
        })
      );

      promiseArray.push(
        addMemberToGroup({
          groupId: "players" + teamId,
          participantsArray: [userId],
        })
      );
    }

    await Promise.allSettled(promiseArray);
  } catch (err) {
    logger.error(
      "cometChat.helper.addMemberToGroupAccordingToRole: internal error."
    );
  }
};

/**
 * Leaves all groups associated with a team for a specific member.
 * @async
 * @param {Object} options - Options for leaving all groups.
 * @param {string} options.teamId - The unique identifier of the team.
 * @param {string} options.memberId - The unique identifier of the member.
 */
const leaveAllGroups = async ({ teamId, memberId }) => {
  try {
    const promiseArray = [];
    const events = await EventRegistration.find({ team: teamId })
      .select(["event"])
      .lean();
    if (events && events.length) {
      for (const x of events) {
        const groupId = "league_group" + x.event.toString();
        const checkIfMember = await checkIfMemberOfGroup({
          memberId,
          groupId,
        });
        if (checkIfMember)
          promiseArray.push(removeMemberFromGroup({ groupId, memberId }));
      }
    }

    teamId = teamId.toString();
    memberId = memberId.toString();

    let allGroups = await ChatGroup.find({ teamId }).lean().select("groupId");
    allGroups = allGroups.map((x) => x.groupId);
    for (const groupId of allGroups) {
      promiseArray.push(
        removeMemberFromGroup({
          groupId,
          memberId,
        })
      );
    }

    await Promise.allSettled(promiseArray);
  } catch (err) {
    logger.error("cometChat.helper.leaveAllGroups: internal error.");
  }
};

/**
 * Leaves groups associated with a team based on the role of a member.
 * @async
 * @param {Object} options - Options for leaving groups based on role.
 * @param {string} options.teamId - The unique identifier of the team.
 * @param {string} options.memberId - The unique identifier of the member.
 * @param {string} options.role - The role of the member.
 */
const leaveRoleWise = async ({ teamId, memberId, role }) => {
  try {
    //player group
    if (role == "player") {
      await removeMemberFromGroup({
        groupId: "players" + teamId,
        memberId,
      });
    }

    //guardian group
    if (role == "guardian") {
      await removeMemberFromGroup({
        groupId: "guardians" + teamId,
        memberId,
      });
    }

    //If role is coach
    if (
      role == "coach" ||
      role == "assistantCoach" ||
      role == "programManager"
    ) {
      await removeMemberFromGroup({
        groupId: "coaches" + teamId,
        memberId,
      });
    }
  } catch (err) {
    logger.error("cometChat.helper.leaveRoleWise: internal error.");
  }
};

/**
 * Leaves groups associated with a team based on the role of a member.
 * @async
 * @param {Object} options - Options for leaving groups based on role.
 * @param {string} options.teamId - The unique identifier of the team.
 * @param {string} options.memberId - The unique identifier of the member.
 * @param {string} options.role - The role of the member.
 * @param {string} options._id - The role id of the member.
 */
const leaveGroupAccordingToRole = async ({ _id, teamId, memberId, role }) => {
  try {
    // check if profile present as other roles -if yes remove from groups role wise
    const checkIfProfileHasMoreThanOneTeamRole = await TeamRoleModel.find({
      teamId,
      profileId: memberId,
      isDeleted: false,
      status: "Accepted",
      _id: { $ne: _id },
    })
      .lean()
      .select(["_id", "role"]);

    // if any one role is coach, assistantCoach or program manager and role to be removed is player or gaurdian then don't remove from any group
    const roles = checkIfProfileHasMoreThanOneTeamRole.map(
      (teamrole) => teamrole.role
    );
    if (checkIfProfileHasMoreThanOneTeamRole.length == 0) {
      // else remove from all groups
      await leaveAllGroups({ teamId, memberId });
      return;
    }

    if (
      checkIfProfileHasMoreThanOneTeamRole.length > 0 &&
      (roles.includes("coach") ||
        roles.includes("assistantCoach") ||
        roles.includes("programManager")) &&
      (role == "player" || role == "guardian")
    ) {
      return;
    }
    if (checkIfProfileHasMoreThanOneTeamRole.length > 0) {
      await leaveRoleWise({ teamId, memberId, role });
      return;
    }
  } catch (err) {
    logger.error("cometChat.helper.leaveGroupAccordingToRole: internal error.");
  }
};

/**
 * Creates chat groups associated with a team.
 * @async
 * @param {string} teamId - The unique identifier of the team.
 */
const createChatGroups = async (teamId) => {
  try {
    teamId = teamId.toString();

    const arr = Object.values(group(teamId));
    const objectArr = [];
    for (const groupId of arr) {
      objectArr.push({
        teamId,
        groupId,
      });
    }
    await ChatGroup.create(objectArr);
  } catch (error) {
    logger.error("cometChat.helper.createChatGroups: internal error.");
  }
};

/**
 * Creates a chat group for a team during league registration.
 * @async
 * @param {Object} options - Options for creating a chat group during league registration.
 * @param {string} options.groupId - The unique identifier of the group.
 * @param {string} options.eventId - The unique identifier of the event.
 */
const createChatGroupForTeamDuringLeagueRegistration = async ({
  groupId,
  eventId,
}) => {
  try {
    await ChatGroup.create({ eventId, groupId });
  } catch (error) {
    logger.error(
      "cometChat.helper.createChatGroupForTeamDuringLeagueRegistration: internal error."
    );
  }
};

/**
 * Handles group membership changes due to role updates within a team.
 * @async
 * @param {Object} options - Options for handling group membership changes.
 * @param {string} options.teamId - The unique identifier of the team.
 * @param {string} options.memberId - The unique identifier of the member.
 * @param {string} options.oldRole - The previous role of the member.
 * @param {string} options.newRole - The new role of the member.
 */
const groupChangeDueToRoleUpdate = async ({
  teamId,
  memberId,
  oldRole,
  newRole,
}) => {
  try {
    teamId = teamId.toString();
    memberId = memberId.toString();

    const playerGroupId = "players" + teamId;
    const coachGroupId = "coaches" + teamId;
    const guardianGroupId = "guardians" + teamId;
    switch (oldRole) {
      case "player": {
        await removeMemberFromGroup({
          groupId: playerGroupId,
          memberId,
        });
        break;
      }
      case "guardian": {
        await removeMemberFromGroup({
          groupId: guardianGroupId,
          memberId,
        });
        break;
      }
      case "programManager":
      case "coach":
      case "assistantCoach": {
        await removeMemberFromGroup({
          groupId: guardianGroupId,
          memberId,
        });
        await removeMemberFromGroup({
          groupId: playerGroupId,
          memberId,
        });
        await removeMemberFromGroup({
          groupId: coachGroupId,
          memberId,
        });
        break;
      }
    }

    switch (newRole) {
      case "player": {
        await addMemberToGroup({
          groupId: playerGroupId,
          participantsArray: [memberId],
        });
        break;
      }
      case "guardian": {
        await addMemberToGroup({
          groupId: guardianGroupId,
          participantsArray: [memberId],
        });
        break;
      }
      case "programManager":
      case "coach":
      case "assistantCoach": {
        await addMemberToGroup({
          groupId: coachGroupId,
          participantsArray: [memberId],
        });

        await addMemberToGroup({
          groupId: guardianGroupId,
          participantsArray: [memberId],
        });

        await addMemberToGroup({
          groupId: playerGroupId,
          participantsArray: [memberId],
        });
        break;
      }
    }
  } catch (err) {
    logger.error(
      "cometChat.helper.groupChangeDueToRoleUpdate: internal error."
    );
  }
};

module.exports = {
  createGroup,
  addMemberToGroup,
  removeMemberFromGroup,
  deleteGroup,
  createFiveGroupsForTeam,
  addMemberToGroupAccordingToRole,
  leaveGroupAccordingToRole,
  createChatGroups,
  groupChangeDueToRoleUpdate,
  checkIfMemberOfGroup,
  createChatGroupForTeamDuringLeagueRegistration,
  registerUser,
  checkIfUserIsRegistered,
  sendAnnouncement,
};

//NOTE : To avoid circular dependency warning we have required this file at last
const EventRegistration =
  require(".././modules/eventRegistration/eventRegistration.model").default;
const ProfileModel = require(".././modules/profile/profile.modal");
const TeamRoleModel = require(".././modules/teams/teamRole.model").default;
