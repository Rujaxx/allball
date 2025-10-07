const TeamInviteModel = require("../modules/teams/teamRole.model").default;
const ChatGroupsModel = require("../modules/chatGroups/chatGroups.model");
const { sendAnnouncement } = require("./cometChat.helper");
const FcmNotification = require("./fcmNotification");
const mongoose = require("mongoose");
const moment = require("moment");
const { notificationTeamName } = require("../../common/helpers/string-utils");
const logger = require("../../../app-config/utills/winston.util");

const sendPnOfEditPublishedGames = async ({ teamsArray, oldGame, newGame }) => {
  try {
    let startTime = performance.now();
    // eslint-disable-next-line no-console
    console.log("sendPnOfEditPublishedGames", newGame?._id, Date.now());
    let changedValues = compareInputFields(newGame, oldGame, teamsArray);
    let isPnSent = false;
    // if all input values are changed
    if (
      changedValues.isHomeTeamChange &&
      changedValues.isAwayTeamChange &&
      changedValues.isDateChange &&
      changedValues.isCourtChange &&
      changedValues.isVenueChange &&
      changedValues.isTimeChanged
    ) {
      isPnSent = true;
      await bothOldTeamsCancelledNotification(oldGame, newGame);
      await newTeamsNotification(teamsArray, newGame);
    }

    // if both teams are changed with other inputs
    if (
      changedValues.isHomeTeamChange &&
      changedValues.isAwayTeamChange &&
      !isPnSent &&
      (changedValues.isDateChange ||
        changedValues.isCourtChange ||
        changedValues.isVenueChange ||
        changedValues.isTimeChanged)
    ) {
      await bothOldTeamsCancelledNotification(oldGame, newGame);
      await newTeamsNotification(teamsArray, newGame);
    }

    // if both teams are changed only
    if (
      changedValues.isHomeTeamChange &&
      changedValues.isAwayTeamChange &&
      !changedValues.isDateChange &&
      !changedValues.isCourtChange &&
      !changedValues.isVenueChange &&
      !changedValues.isTimeChanged
    ) {
      await bothOldTeamsCancelledNotification(oldGame, newGame);
      await newTeamsNotification(teamsArray, newGame);
    }

    // when teams are not changed but either of other inputs changed -- it is working
    if (
      !changedValues.isHomeTeamChange &&
      !changedValues.isAwayTeamChange &&
      (changedValues.isDateChange ||
        changedValues.isCourtChange ||
        changedValues.isVenueChange ||
        changedValues.isTimeChanged)
    ) {
      await otherInputChangeExceptTeams(teamsArray, oldGame, newGame);
    }
    // when homeTeam is changed with other's value except awayteam -- it is working
    if (
      changedValues.isHomeTeamChange &&
      !changedValues.isAwayTeamChange &&
      (changedValues.isDateChange ||
        changedValues.isCourtChange ||
        changedValues.isVenueChange ||
        changedValues.isTimeChanged)
    ) {
      await addedNewTeam(teamsArray[0], newGame);
      await unchangedTeamWithOtherValuesChanged(
        teamsArray[1],
        oldGame,
        newGame
      );
      await opponentsTeamRemoved(oldGame.teams[0].teamid, oldGame, newGame);
    }

    // when awayTeam is changed with other's value except hometeam -- it is working
    if (
      !changedValues.isHomeTeamChange &&
      changedValues.isAwayTeamChange &&
      (changedValues.isDateChange ||
        changedValues.isCourtChange ||
        changedValues.isVenueChange ||
        changedValues.isTimeChanged)
    ) {
      await addedNewTeam(teamsArray[1], newGame);
      await opponentsTeamRemoved(oldGame.teams[1].teamid, oldGame, newGame);
      await unchangedTeamWithOtherValuesChanged(
        teamsArray[0],
        oldGame,
        newGame
      );
    }

    // when only homeTeam change -- it is working
    if (
      changedValues.isHomeTeamChange &&
      !changedValues.isAwayTeamChange &&
      !changedValues.isDateChange &&
      !changedValues.isCourtChange &&
      !changedValues.isVenueChange &&
      !changedValues.isTimeChanged
    ) {
      await opponentsTeamRemoved(oldGame.teams[0].teamid, oldGame, newGame);
      await addedNewTeam(teamsArray[0], newGame);
      await unchangedTeam(teamsArray[1], oldGame, newGame);
    }

    // when only awayTeam change -- it is  working
    if (
      changedValues.isAwayTeamChange &&
      !changedValues.isHomeTeamChange &&
      !changedValues.isDateChange &&
      !changedValues.isCourtChange &&
      !changedValues.isVenueChange &&
      !changedValues.isTimeChanged
    ) {
      await opponentsTeamRemoved(oldGame.teams[1].teamid, oldGame, newGame);
      await addedNewTeam(teamsArray[1], newGame);
      await unchangedTeam(teamsArray[0], oldGame, newGame);
    }
    // eslint-disable-next-line no-console
    console.log(
      "sendPnOfEditPublishedGames",
      newGame?._id,
      performance.now() - startTime,
      Date.now()
    );
  } catch (error) {
    logger.error("editScheduleGamePn.helper.sendPnOfEditPublishedGames:", {
      error,
    });
  }
};

function compareInputFields(reqBody, oldGame, teamsArray) {
  reqBody = JSON.parse(JSON.stringify(reqBody));
  teamsArray = JSON.parse(JSON.stringify(teamsArray));
  const oldTeamA = oldGame.teams[0].teamid;
  const oldTeamB = oldGame.teams[1].teamid;

  const isHomeTeamChange =
    oldTeamA && teamsArray.indexOf(oldTeamA.toString()) === -1;
  const isAwayTeamChange =
    oldTeamB && teamsArray.indexOf(oldTeamB.toString()) === -1;
  const lastDropDate = oldGame.date.toISOString();
  const splitLastDate = lastDropDate.split("T");
  const isDateChange = !moment(splitLastDate[0]).isSame(
    reqBody.date.split("T")[0]
  );
  const gameCourtId =
    oldGame.courtid?._id?.toString() || oldGame.courtid.toString();
  const inputCourtId =
    reqBody.courtid?._id?.toString() || reqBody.courtid?.toString();
  const isCourtChange = gameCourtId !== inputCourtId;
  const gameVenueId =
    oldGame.venueid?._id?.toString() || oldGame.venueid?.toString();
  const inputVenueId =
    reqBody.venueid?._id?.toString() || reqBody.venueid?.toString();
  const isVenueChange = gameVenueId !== inputVenueId;
  const publishedTimeslot = oldGame.timeslot.toString();
  const isTimeChanged =
    publishedTimeslot !== reqBody.customInputTimeSlot?.toString() &&
    publishedTimeslot !== reqBody.timeslot?.toString();
  return {
    isHomeTeamChange: isHomeTeamChange,
    isAwayTeamChange: isAwayTeamChange,
    isDateChange: isDateChange,
    isCourtChange: isCourtChange,
    isVenueChange: isVenueChange,
    isTimeChanged: isTimeChanged,
  };
}

const bothOldTeamsCancelledNotification = async (
  oldGame, // old game
  newGame // new game
) => {
  const homeTeam = oldGame.teams[0].teamid;
  const awayTeam = oldGame.teams[1].teamid;
  const allTeamMembers = await getAllTeamMembers([homeTeam, awayTeam]);
  const teamOneGroups = await getChatGroups(homeTeam);
  const teamTwoGroups = await getChatGroups(awayTeam);
  const teamOneName = notificationTeamName(
    oldGame.leftTeamId[0].appTeamName,
    oldGame.leftTeamId[0].eventTeamName
  );
  const teamTwoName = notificationTeamName(
    oldGame.rightTeamId[0].appTeamName,
    oldGame.rightTeamId[0].eventTeamName
  );
  const commonMessage = cancelledMessage(oldGame);

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  const teamTwoMessage = `${teamTwoName}${commonMessage}`;

  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);
  await sendGroupAnnouncement(teamTwoGroups, teamTwoMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      homeTeam,
      newGame._id.toString(),
      teamOneMessage
    );
    sendNotifications(
      allTeamMembers,
      awayTeam,
      newGame._id.toString(),
      teamTwoMessage
    );
  }
};

const newTeamsNotification = async (teamsArray, newGame) => {
  const allTeamMembers = await getAllTeamMembers(teamsArray);
  const teamOneGroups = await getChatGroups(teamsArray[0]);
  const teamTwoGroups = await getChatGroups(teamsArray[1]);
  const commonMessage = newGameMessage(newGame);

  const teamOneName = notificationTeamName(
    newGame.leftTeamId[0].appTeamName,
    newGame.leftTeamId[0].eventTeamName
  );
  const teamTwoName = notificationTeamName(
    newGame.rightTeamId[0].appTeamName,
    newGame.rightTeamId[0].eventTeamName
  );

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  const teamTwoMessage = `${teamTwoName}${commonMessage}`;

  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);
  await sendGroupAnnouncement(teamTwoGroups, teamTwoMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      teamsArray[0],
      newGame._id.toString(),
      teamOneMessage
    );
    sendNotifications(
      allTeamMembers,
      teamsArray[1],
      newGame._id.toString(),
      teamTwoMessage
    );
  }
  return true;
};

const otherInputChangeExceptTeams = async (teamsArray, oldGame, newGame) => {
  const allTeamMembers = await getAllTeamMembers(teamsArray);

  const teamOneGroups = await getChatGroups(teamsArray[0]);
  const teamTwoGroups = await getChatGroups(teamsArray[1]);

  const teamOneName = notificationTeamName(
    newGame.leftTeamId[0].appTeamName,
    newGame.leftTeamId[0].eventTeamName
  );
  const teamTwoName = notificationTeamName(
    newGame.rightTeamId[0].appTeamName,
    newGame.rightTeamId[0].eventTeamName
  );
  const commonMessage = `, your game in the ${
    newGame.event.name
  } event scheduled on ${moment(oldGame.date).format("MMMM")} ${moment(
    oldGame.date
  ).format("DD")} at ${oldGame.startTime} at ${oldGame.venueid.venueName}, ${
    oldGame.courtid.courtName
  } has been changed to ${moment(newGame.date).format("MMMM")} ${moment(
    newGame.date
  ).format("DD")} at ${newGame.startTime} at ${newGame.venueid.venueName}, ${
    newGame.courtid.courtName
  }.`;

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  const teamTwoMessage = `${teamTwoName}${commonMessage}`;

  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);
  await sendGroupAnnouncement(teamTwoGroups, teamTwoMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      teamsArray[0],
      newGame._id.toString(),
      teamOneMessage
    );
    sendNotifications(
      allTeamMembers,
      teamsArray[1],
      newGame._id.toString(),
      teamTwoMessage
    );
  }
  return true;
};

const opponentsTeamRemoved = async (team, oldGame, newGame) => {
  const allTeamMembers = await getAllTeamMembers([team]);
  const teamOneGroups = await getChatGroups(team);

  const teamDetails =
    oldGame.rightTeamId[0]?._id == team.toString()
      ? oldGame.rightTeamId[0]
      : oldGame.leftTeamId[0];
  const teamOneName = notificationTeamName(
    teamDetails.appTeamName,
    teamDetails.eventTeamName
  );
  const message = cancelledMessage(oldGame);
  const teamOneMessage = `${teamOneName}${message}`;
  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      team,
      newGame._id.toString(),
      teamOneMessage
    );
  }
};

const addedNewTeam = async (team, newGame) => {
  const allTeamMembers = await getAllTeamMembers([team]);
  const teamOneGroups = await getChatGroups(team);
  const teamDetails =
    newGame.rightTeamId[0]?._id == team.toString()
      ? newGame.rightTeamId[0]
      : newGame.leftTeamId[0];
  const teamOneName = notificationTeamName(
    teamDetails.appTeamName,
    teamDetails.eventTeamName
  );

  const commonMessage = newGameMessage(newGame);

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      team,
      newGame._id.toString(),
      teamOneMessage
    );
  }
};

const unchangedTeam = async (team, oldGame, newGame) => {
  const allTeamMembers = await getAllTeamMembers([team]);
  const teamOneGroups = await getChatGroups(team);
  const teamDetails =
    oldGame.rightTeamId[0]?._id == team.toString()
      ? oldGame.rightTeamId[0]
      : oldGame.leftTeamId[0];
  const teamOneName = notificationTeamName(
    teamDetails.appTeamName,
    teamDetails.eventTeamName
  );
  let commonMessage = `, your opponent scheduled for your game on ${moment(
    oldGame.date
  ).format("MMMM")} ${moment(oldGame.date).format("DD")} at ${
    oldGame.startTime
  } at ${
    oldGame.venueid.venueName
  } has changed. Please check your Schedule tab for more details.`;

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      team,
      newGame._id.toString(),
      teamOneMessage
    );
  }
};

const unchangedTeamWithOtherValuesChanged = async (team, oldGame, newGame) => {
  let allTeamMembers = await getAllTeamMembers([team]);
  const teamOneGroups = await getChatGroups(team);
  const teamDetails =
    oldGame.rightTeamId[0]?._id == team.toString()
      ? oldGame.rightTeamId[0]
      : oldGame.leftTeamId[0];
  const teamOneName = notificationTeamName(
    teamDetails.appTeamName,
    teamDetails.eventTeamName
  );
  const commonMessage = `, your game in the ${
    newGame.event.name
  } event scheduled on ${moment(oldGame.date).format("MMMM")} ${moment(
    oldGame.date
  ).format("DD")} at ${oldGame.startTime} at ${oldGame.venueid.venueName}, ${
    oldGame.courtid.courtName
  } has been changed to ${moment(newGame.date).format("MMMM")} ${moment(
    newGame.date
  ).format("DD")} at ${newGame.startTime} at ${newGame.venueid.venueName}, ${
    newGame.courtid.courtName
  }.`;

  const teamOneMessage = `${teamOneName}${commonMessage}`;
  await sendGroupAnnouncement(teamOneGroups, teamOneMessage);

  if (allTeamMembers.length > 0) {
    sendNotifications(
      allTeamMembers,
      team,
      newGame._id.toString(),
      teamOneMessage
    );
  }
};

/**
 * Retrieves information about all team members belonging to specified teams.

 * This function asynchronously retrieves team member information using Mongoose aggregation framework.
 * It takes an array of team IDs (`teams`) and performs the following steps:
 * 
 * 1. Finds all `TeamInviteModel` documents where `teamId` is included in the provided `teams` array and their status is "Accepted" and `isDeleted` is false.
 * 2. Performs a lookup on the `users` collection using the `profileId` from the matched `TeamInviteModel` documents.
 * 3. Filters users who are not deleted and have a valid FCM token.
 * 4. Performs another lookup on the `notificationpreferences` collection for each user, filtering for preferences related to "events_game" notification type.
 * 5. Extracts the relevant preference setting for each user (if any).
 * 6. Unwinds the nested arrays and sets default values for missing FCM tokens and notification preferences.
 * 7. Filters users based on the `isActive` property within the preference setting (ensuring they want to receive notifications).
 * 8. Unwinds the `userData` array (containing user information) and projects only desired fields (`userData`, `teamId`, and `profileId`).
 * 
 * In case of errors during the aggregation process, logs the error and returns an empty array.

 * @param {Array<string>} teams - An array of team IDs (represented as strings).
 * @returns {Promise<Array<Object>>} - A Promise that resolves to an array of objects, each containing information about a team member:
 *   - `userData` (Object): User data from the `users` collection.
 *   - `teamId` (string): ID of the team the member belongs to.
 *   - `profileId` (string): ID of the user's profile.
 */
const getAllTeamMembers = async (teams) => {
  try {
    return await TeamInviteModel.aggregate([
      {
        $match: {
          teamId: {
            $in: teams.map((x) => mongoose.Types.ObjectId(x)),
          },
          status: "Accepted",
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "profileId",
          foreignField: "profiles",
          as: "userData",
          pipeline: [
            {
              $match: {
                isDelete: false,
                fcmToken: {
                  $ne: "",
                },
              },
            },
            {
              $lookup: {
                from: "notificationpreferences",
                localField: "_id",
                foreignField: "accountId",
                as: "setting",
                pipeline: [
                  {
                    $addFields: {
                      preferenceSetting: {
                        $filter: {
                          input: "$notificationPreferences",
                          as: "setting",
                          cond: {
                            $eq: ["$$setting.pnType", "events_game"],
                          },
                        },
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$setting",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                fcmToken: {
                  $ifNull: ["$fcmToken", ""],
                },
                preferenceSetting: {
                  $ifNull: ["$setting.preferenceSetting", [{ isActive: true }]],
                },
              },
            },
            {
              $addFields: {
                isActiveStatus: {
                  $first: "$preferenceSetting.isActive",
                },
              },
            },
            {
              $match: {
                isActiveStatus: true,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          userData: 1,
          teamId: 1,
          profileId: 1,
        },
      },
    ]);
  } catch (error) {
    logger.error("editScheduleGamePn.helper.getAllTeamMembers:", { error });
    return [];
  }
};

/**
 * Retrieves chat groups associated with a specific team.
 * @param {string} team - The ID of the team.
 * @returns {Promise<Array<Object>>} - A Promise that resolves to an array of objects, each containing a `groupId` property.
 */
const getChatGroups = async (team) => {
  return await ChatGroupsModel.find({
    groupId: `psa${team.toString()}`,
    teamId: team,
  })
    .select("groupId")
    .lean();
};

/**
 * Sends an announcement to specific team groups.
 *
 * @param {Array<Object>} teamGroups - An array of objects, each representing a team group.
 *   - Each group object should have a property named `groupId` of type `string`.
 * @param {string} message - The announcement message to be sent.
 *
 * @returns {Promise<void>} - Resolves after the announcement is sent (or if there are no groups).
 */
const sendGroupAnnouncement = async (teamGroups, message) => {
  const groupIds = teamGroups.map((x) => x.groupId);
  if (groupIds.length > 0) {
    await sendAnnouncement(groupIds, message);
  }
};

/**
 * Sends notifications to all team members.
 *
 * @param {Array<Object>} allTeamMembers - An array of objects, each representing a team member.
 * @param {string} team - The name of the team.
 * @param {string} gameId - The ID of the game.
 * @param {string} message - The notification message to be sent.
 */
const sendNotifications = (allTeamMembers, team, gameId, message) => {
  for (let member of allTeamMembers) {
    const sentFcms = new Set();
    if (
      member.userData.fcmToken &&
      member.userData.fcmToken != "" &&
      team == member.teamId.toString()
    ) {
      if (!sentFcms.has(member.userData.fcmToken)) {
        FcmNotification(message, [member.userData.fcmToken], {
          url: `allball://event/${gameId}/game`,
          teamId: team.toString(),
          eventType: "game",
          pnType: "events",
          eventId: gameId.toString(),
          profileId: member.profileId.toString(),
        });
        sentFcms.add(member.userData.fcmToken);
      }
    }
  }
};

/**
 * Generates a message string for a cancelled game.
 * @param {Object} oldGame - An object representing a new game.
 * @returns {string} - A formatted message string describing the new game.
 */
const cancelledMessage = (oldGame) => {
  return `, the game that was scheduled for ${moment(oldGame.date).format(
    "MMMM"
  )} ${moment(oldGame.date).format("DD")} at ${oldGame.startTime} at ${
    oldGame.venueid.venueName
  } has been cancelled.`;
};

/**
 * Generates a message string for a new game.
 * @param {Object} newGame - An object representing a new game.
 * @returns {string} - A formatted message string describing the new game.
 */
const newGameMessage = (newGame) => {
  return ` has a new game scheduled on ${moment(newGame.date).format(
    "MMMM"
  )} ${moment(newGame.date).format("DD")} at ${newGame.startTime} at ${
    newGame.venueid.venueName
  } in the ${
    newGame.event.name
  } event. Go to your schedule to see details and RSVP now!`;
};

module.exports = {
  sendPnOfEditPublishedGames,
  compareInputFields,
};
