/* eslint-disable no-console */
const moment = require("moment");

const { WORKER_THREADS_HANDLER } = require("../config/constants");
const { runWorker } = require("../utils/runworker");
const { sendAnnouncement } = require("./cometChat.helper");
const FcmNotification = require("./fcmNotification");
const {
  capitalizeFirstLetter,
  notificationTeamName,
} = require("../../common/helpers/string-utils");
const logger = require("../utils/winston.util").default;

const sendPN = async (
  teamName,
  teamId,
  divisionName,
  fcmTokens,
  eventName,
  date,
  startTime,
  gameId,
  isStaff,
  isBracketCall
) => {
  const loggingMeta = {
    teamName,
    teamId,
    divisionName,
    eventName,
    date,
    startTime,
    gameId,
    isStaff,
    isBracketCall,
  };

  try {
    const commonText = `: A new game has been scheduled on ${moment(
      date
    ).format("MMMM")} ${moment(date).format(
      "DD"
    )} at ${startTime}. Open All Ball now for more details!`;

    let text = `${capitalizeFirstLetter(teamName)}  - ${capitalizeFirstLetter(
      divisionName
    )} - ${capitalizeFirstLetter(eventName)}${commonText}`;

    const commonTextForBracketCell = ` has a new game scheduled at ${startTime} on ${moment(
      date
    ).format("MMMM")} ${moment(date).format(
      "DD"
    )} in the ${capitalizeFirstLetter(
      eventName
    )}. Please check your schedule tab to see the details`;

    const fcmObject = {
      url: `allball://event/${gameId}/game`,
      teamId: teamId ? teamId.toString() : "",
      eventType: "game",
      pnType: "events",
      eventId: gameId.toString(),
    };
    if (isStaff) {
      text = `${capitalizeFirstLetter(eventName)}${commonText}`;
      delete fcmObject.teamId;
    }

    if (isBracketCall) {
      text = `${capitalizeFirstLetter(teamName)}${commonTextForBracketCell}`;
    }

    for (let fcm of fcmTokens) {
      fcmObject.profileId = fcm.profileId ? fcm.profileId.toString() : "";
      FcmNotification(text, [fcm.fcmToken], fcmObject);
    }

    if (process.env.NODE_ENV !== "test") {
      logger.info(`publishGames.helper.sendPN: Notification sent`, loggingMeta);
    }
  } catch (error) {
    logger.error(`publishGames.helper.sendPN: Failed to send notification`, {
      ...loggingMeta,
      error,
    });
  }
};

const getFcmTokens = async (game) => {
  try {
    let fcmTokens = [];
    let teamOneFcmTokens = [];
    let teamTwoFcmTokens = [];
    let tempFcmTokens = [];
    let tempTeamOneFcmTokens = [];
    let tempTeamTwoFcmTokens = [];
    if (game.homeTeamRoles.length > 0) {
      for (let member of game.homeTeamRoles) {
        if (member.userData.fcmToken && member.userData.fcmToken != "") {
          if (!tempTeamOneFcmTokens.includes(member.userData.fcmToken)) {
            teamOneFcmTokens.push({
              fcmToken: member.userData.fcmToken,
              profileId: member.profileId,
            });
            tempTeamOneFcmTokens.push(member.userData.fcmToken);
          }
        }
      }
    }

    if (game.awayTeamRoles.length > 0) {
      for (let member of game.awayTeamRoles) {
        if (member.userData.fcmToken && member.userData.fcmToken != "") {
          if (!tempTeamTwoFcmTokens.includes(member.userData.fcmToken)) {
            teamTwoFcmTokens.push({
              fcmToken: member.userData.fcmToken,
              profileId: member.profileId,
            });
            tempTeamTwoFcmTokens.push(member.userData.fcmToken);
          }
        }
      }
    }

    if (game.staffData.length > 0) {
      for (let staff of game.staffData) {
        if (
          staff.userData.fcmToken &&
          !tempFcmTokens.includes(staff.userData.fcmToken)
        ) {
          fcmTokens.push({
            fcmToken: staff.userData.fcmToken,
            profileId: staff.profileId,
          });
          tempFcmTokens.push(staff.userData.fcmToken);
        }
      }
    }

    return {
      homeTeamFcm: teamOneFcmTokens,
      awayTeamFcm: teamTwoFcmTokens,
      staffFcm: fcmTokens,
    };
  } catch (err) {
    logger.error(err.message || "getFcmTokens helper failed");
  }
};

const sendAnnouncment = async (
  chatGroup,
  teamName,
  eventName,
  date,
  startTime
) => {
  try {
    await sendAnnouncement(
      chatGroup,
      `${teamName} has a new game scheduled at ${startTime} on ${moment(
        date
      ).format("MMMM")} ${moment(date).format(
        "DD"
      )} in the ${eventName} event. Go to your schedule to see details and RSVP now!`
    );
  } catch (err) {
    logger.error(err.message || "sendAnnouncment helper failed");
  }
};

const sendPNOnPublishedGame = async (games, isBracketCall, isHomeTeam) => {
  let startTime = performance.now();
  console.log("sendPNOnPublishedGame started", Date.now());
  if (games.length < 1) {
    return;
  }
  let final = games.length;
  if (final == 1) {
    let game = games[0];
    const homeTeamName = game.homeTeamData
      ? notificationTeamName(
          game.homeTeamData.appTeamName,
          game.homeTeamData.eventTeamName
        )
      : "";

    const awayTeamName = game.awayTeamData
      ? notificationTeamName(
          game.awayTeamData.appTeamName,
          game.awayTeamData.eventTeamName
        )
      : "";
    let fcmData = await getFcmTokens(game);
    const arrayOfParams = [
      game.eventData.name,
      game.date,
      game.startTime,
      game._id,
      false,
      isBracketCall,
    ];

    // this PN will work for edit team change in bracket game  for hometeam
    if (isHomeTeam) {
      if (isHomeTeam == "true") {
        await sendPN(
          homeTeamName,
          game.homeTeamData._id,
          game.homeDivision.divisionName,
          fcmData.homeTeamFcm,
          ...arrayOfParams
        );
        return final;
      }
      // this PN will work for edit team change in bracket game  for awayteam
      if (isHomeTeam == "false") {
        await sendPN(
          awayTeamName,
          game.awayTeamData._id,
          game.awayDivision.divisionName,
          fcmData.awayTeamFcm,
          ...arrayOfParams
        );
        return final;
      }
    }

    sendScheduleGamePNs(
      fcmData,
      game,
      homeTeamName,
      awayTeamName,
      isBracketCall
    );
  } else {
    final = await runWorker(WORKER_THREADS_HANDLER.publishPushNotification, {
      games: JSON.stringify(games),
      isBracketCall: JSON.stringify(isBracketCall),
    });
  }
  console.log(
    "sendPNOnPublishedGame ended",
    performance.now() - startTime,
    Date.now()
  );
  return final;
};

const sendScheduleGamePNs = async (
  fcmData,
  game,
  homeTeamName,
  awayTeamName,
  isBracketCall
) => {
  //home team fcm
  if (fcmData.homeTeamFcm.length > 0) {
    await sendPN(
      homeTeamName,
      game.homeTeamData._id,
      game.homeDivision.divisionName,
      fcmData.homeTeamFcm,
      game.eventData.name,
      game.date,
      game.startTime,
      game._id,
      false,
      isBracketCall
    );
  }

  let arrayOfParams = [game.eventData.name, game.date, game.startTime];
  //home team announcment
  if (game.homeTeamChatGroup.length > 0) {
    await sendAnnouncment(
      game.homeTeamChatGroup,
      homeTeamName,
      ...arrayOfParams
    );
  }

  //away team announcment
  if (game.awayTeamChatGroup.length > 0) {
    await sendAnnouncment(
      game.awayTeamChatGroup,
      awayTeamName,
      ...arrayOfParams
    );
  }

  //away team fcm
  if (fcmData.awayTeamFcm.length > 0) {
    await sendPN(
      awayTeamName,
      game.awayTeamData._id,
      game.awayDivision.divisionName,
      fcmData.awayTeamFcm,
      ...arrayOfParams,
      game._id,
      false,
      isBracketCall
    );
  }

  //staff fcm
  if (fcmData.staffFcm.length > 0) {
    await sendPN(
      "",
      "",
      "",
      fcmData.staffFcm,
      ...arrayOfParams,
      game._id,
      true,
      isBracketCall
    );
  }
};

module.exports = {
  sendPN,
  getFcmTokens,
  sendAnnouncment,
  sendPNOnPublishedGame,
  sendScheduleGamePNs,
};
