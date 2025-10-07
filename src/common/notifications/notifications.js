const { mapValues } = require("lodash/object");

const TeamInviteModel = require("../../v7/modules/teams/teamRole.model").default;

const { indexByProperty } = require("../helpers/dict-utils");
const {
  makeSimpleProject,
  makeConditionFromQueryParams,
  makeLookupUnwind,
} = require("../helpers/mongo-utils");

const postFcmNotification = require("../../v7/helpers/fcmNotification");
const postMessageToGroups = require("../../v7/helpers/cometChat.helper");

const logger = require("../../../app-config/utills/winston.util");

/**
 * If this is set to be a list, then notifications will not be sent, they'll
 * be recorded here instead.
 *
 * This is used for unit tests to track which notifications were triggered.
 *
 * @type {any[]|undefined}
 */
let mockNotifications = undefined;

async function getFcmTokensForTeams(teamIds) {
  const pipeline = [
    {
      $match: makeConditionFromQueryParams({
        teamId: teamIds,
        status: "Accepted",
        isDeleted: false,
      }),
    },
    ...makeLookupUnwind("users", "profileId", "profiles", "userData"),
    {
      $project: makeSimpleProject(["teamId", "userData.fcmToken"]),
    },
  ];
  const allTeamMembers = await TeamInviteModel.aggregate(pipeline);

  return mapValues(
    indexByProperty(allTeamMembers, (x) => x.teamId),
    (l) => l.map((x) => x?.userData?.fcmToken).filter(Boolean)
  );
}

/**
 * Send an announcement to the CometChat announcements (PSA) channel for
 * the specified team.
 *
 * @param teamId {string}
 * @param message {string}
 * @return {Promise<void>}
 */
function sendChatToTeamAnnouncements(teamId, message) {
  const groupId = `psa${teamId}`;
  return sendChatToGroup(groupId, message);
}

/**
 * Send an announcement to the CometChat "Everyone" channel for
 * the specified team. Send a push notification to match, iff fcmTokens is
 * non-empty and URL is set.
 *
 * @param teamId {string}
 * @param fcmTokens {string[]|undefined}
 * @param message {string}
 * @param url {string|undefined}
 * @return {Promise<void>}
 */
async function sendNotificationToTeamEveryone(teamId, fcmTokens, message, url) {
  const groupId = `everyone${teamId}`;
  await sendChatToGroup(groupId, message);
  if (url && fcmTokens?.length > 0) {
    await sendFcmNotification(message, fcmTokens, {
      url,
      teamId,
    });
  }
}

async function sendChatToGroup(groupId, message) {
  if (typeof mockNotifications !== "undefined") {
    mockNotifications.push({ groupId, message });
    return;
  }

  if (process.env.REST_API_KEY) {
    await postMessageToGroups([groupId], message);
  } else {
    logger.info("sendChatToGroup", {
      groupId,
      chatMessage: message,
    });
  }
}

async function sendFcmNotification(message, tokens, payload) {
  if (process.env.FIREBASE_REST_API_KEY) {
    await postFcmNotification(message, tokens, payload);
  } else {
    logger.info("sendFcmNotification", {
      chatMessage: message,
      payload,
    });
  }
}

/**
 * @return {any[]}
 */
function notificationsMockGet() {
  return mockNotifications || [];
}

function notificationsMockReset() {
  mockNotifications = [];
}

module.exports = {
  getFcmTokensForTeams,
  notificationsMockGet,
  notificationsMockReset,
  sendChatToTeamAnnouncements,
  sendNotificationToTeamEveryone,
};
