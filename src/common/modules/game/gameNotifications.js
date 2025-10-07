const moment = require("moment/moment");
const mongoose = require("mongoose");
const ObjectId = mongoose.Types.ObjectId;

const GameModel = require("../../../v7/modules/game/game.model").default;
const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const TeamModel = require("../../../v7/modules/teams/team.model").default;

const { indexById } = require("../../helpers/dict-utils");
const { makeSimpleProject } = require("../../helpers/mongo-utils");
const { sendAlertToSlack } = require("../debugging/debugging-alerts");
const {
  getFcmTokensForTeams,
  sendChatToTeamAnnouncements,
  sendNotificationToTeamEveryone,
} = require("../../notifications/notifications");
const { notificationTeamName } = require("../../helpers/string-utils");

const logger = require("../../../../app-config/utills/winston.util");

const NotificationCode = Object.freeze({
  NextTournamentGameNoOpponent: "NextTournamentGameNoOpponent",
  NextTournamentGameWithOpponent: "NextTournamentGameWithOpponent",
  TournamentGameOpponent: "TournamentGameOpponent",
  CorrectionNoLongerPlaying: "CorrectionNoLongerPlaying",
  CorrectionOpponentHasChanged: "CorrectionOpponentHasChanged",
  CorrectionOpponentTBD: "CorrectionOpponentTBD",
});

class Notification {
  /**
   * @type string
   */
  code;

  /**
   * @type string
   */
  teamId;

  /**
   * @type GameModel
   */
  game;

  /**
   * @type ScheduleGamesModel|undefined
   */
  scheduleGame;

  /**
   * The opponent team to mention in this notification.
   *
   * Note that `GameModel.opponentTeam` is the pairing with
   * `GameModel.homeTeam` (it would be better if it was called `awayTeam`).
   * This field is different, it gives the opponent to `this.teamId`,
   * regardless of who is home or away.
   *
   * @type string
   */
  opponentTeamId;

  constructor(data) {
    this.code = data.code;
    this.teamId = data.teamId;
    this.game = data.game;
    this.scheduleGame = data.scheduleGame;
    this.opponentTeamId = data.opponentTeamId;
  }
}

/**
 * Note that all the given games must be part of a single event (e.g.
 * this is from updating a tournament bracket). The notifications that are
 * sent include the team's registered name and those are looked up wrt a
 * specific event.
 *
 * @param gameIds {string[]}
 * @param scheduleGameIds {string[]}
 * @param eventId {string}
 * @return {Promise<void>}
 */
async function sendNotificationsForChangedGames(
  gameIds,
  scheduleGameIds,
  eventId
) {
  if (!eventId) {
    logger.error(
      "sendNotificationsForChangedGames: eventId is not set. Refusing to send notifications because this might leak team names."
    );
    return;
  }

  const notificationsToSend = await calcNotificationsForChangedGames(
    gameIds,
    scheduleGameIds
  );
  if (notificationsToSend.length > 0) {
    await sendNotifications(notificationsToSend, eventId);
    await saveSentNotifications(notificationsToSend);
  }
}

/**
 * @param nots {Notification[]}
 * @param eventId {string}
 * @return {Promise<void>}
 */
async function sendNotifications(nots, eventId) {
  const teamIds = [
    ...new Set(
      nots.flatMap((n) => [n.teamId, n.opponentTeamId]).filter(Boolean)
    ),
  ];

  const fcmTokens = await getFcmTokensForTeams(teamIds);

  const teams = await getTeams(teamIds, eventId);
  const teamsById = indexById(teams);

  for (const not of nots) {
    const msg = makeMessage(not, teamsById);
    const scheduleGameId = not.scheduleGame?._id.toString();
    const teamId = not.teamId;
    const loggingMeta = {
      code: not.code,
      gameId: not.game._id.toString(),
      scheduleGameId,
      teamId,
      opponentTeamId: not.opponentTeamId,
    };
    try {
      const url = scheduleGameId
        ? `allball://event/${scheduleGameId}/game`
        : undefined;
      await sendChatToTeamAnnouncements(teamId, msg);
      await sendNotificationToTeamEveryone(teamId, fcmTokens[teamId], msg, url);
      if (process.env.NODE_ENV !== "test") {
        logger.info(`gameNotifications: Notification sent`, loggingMeta);
      }
    } catch (error) {
      logger.error(`gameNotifications: Failed to send notification`, {
        ...loggingMeta,
        error,
      });
    }
  }
}

/**
 * @param nots {Notification[]}
 * @return {Promise<void>}
 */
async function saveSentNotifications(nots) {
  const gamesToSave = {};
  for (const not of nots) {
    const { code, game, teamId, opponentTeamId } = not;
    const newSentNotifications = new Map(
      game.sentNotifications?.entries() || []
    );
    const sent = newSentNotifications.get(teamId) || [];
    newSentNotifications.set(teamId, [
      ...sent,
      {
        code,
        opponentTeamId,
      },
    ]);
    game.sentNotifications = newSentNotifications;
    gamesToSave[game._id.toString()] = game;
  }

  for (const [gameId, game] of Object.entries(gamesToSave)) {
    try {
      await game.save();
    } catch (error) {
      const msg = "gameNotifications: Failed to save Game.sentNotifications";
      const meta = {
        gameId,
        error,
      };
      sendAlertToSlack("error", msg, undefined, meta);
      logger.error(msg, meta);
    }
  }
}

/**
 * @param teamIds {string[]}
 * @param eventId {string}
 * @return {Promise<{_id: ObjectId, name: string}[]>} The name is the event
 * registered name, if the team has one.
 */
function getTeams(teamIds, eventId) {
  const pipeline = [
    {
      $match: {
        _id: { $in: teamIds.map(ObjectId) },
      },
    },
    {
      $lookup: {
        from: "eventregistrations",
        let: {
          teamId: "$_id",
        },
        as: "eventregistrations",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$team", "$$teamId"],
                  },
                  {
                    $eq: ["$event", ObjectId(eventId)],
                  },
                ],
              },
            },
          },
          {
            $project: makeSimpleProject(["registeredName"]),
          },
        ],
      },
    },
    {
      $project: {
        name: {
          $ifNull: [{ $first: "$eventregistrations.registeredName" }, "$name"],
        },
        appTeamName: "$name",
        eventTeamName: "$registeredData.registeredName",
      },
    },
  ];

  return TeamModel.aggregate(pipeline);
}

/**
 * @param not {Notification}
 * @param teamsById {{[teamId: string]: {_id: ObjectId, name: string}}}
 * @return {string}
 */
function makeMessage(not, teamsById) {
  const { code, scheduleGame, opponentTeamId } = not;

  const scheduleGameStr = scheduleGame
    ? `The game is scheduled for ${moment(scheduleGame.date).format(
        "MMMM"
      )} ${moment(scheduleGame.date).format("DD")} at ${
        scheduleGame.startTime
      }.`
    : "The game is not yet scheduled.";

  const oppoTeam = opponentTeamId ? teamsById[opponentTeamId] : undefined;
  const oppoTeamName = oppoTeam?.name
    ? notificationTeamName(oppoTeam.appTeamName, oppoTeam.eventTeamName)
    : undefined;

  switch (code) {
    case NotificationCode.NextTournamentGameNoOpponent:
      return `You have made it through to the next round! Your opponent has not yet qualified, we will notify you when they do. ${scheduleGameStr}`;
    case NotificationCode.NextTournamentGameWithOpponent:
      return `You have made it through to the next round! Your opponent is ${oppoTeamName}. ${scheduleGameStr}`;
    case NotificationCode.TournamentGameOpponent:
      return `Your opponent for the next round will be ${oppoTeamName}. ${scheduleGameStr}`;
    case NotificationCode.CorrectionNoLongerPlaying:
      return `Correction! Your tournament game has changed. Check the Schedule for details.`;
    case NotificationCode.CorrectionOpponentHasChanged:
      return `Correction! Your opponent for the next tournament game is now ${oppoTeamName}. ${scheduleGameStr}`;
    case NotificationCode.CorrectionOpponentTBD:
      return `Correction! Your opponent for the next tournament game is still pending, we will notify you when they qualify. ${scheduleGameStr}`;
  }
}

/**
 * @param gameIds {string[]}
 * @param scheduleGameIds {string[]}
 * @return {Promise<Notification[]>}
 */
async function calcNotificationsForChangedGames(gameIds, scheduleGameIds) {
  const handledGameIds = new Set();
  const handledScheduleGameIds = new Set();
  const notificationsToSend = [];

  for (const scheduleGameId of scheduleGameIds) {
    if (handledScheduleGameIds.has(scheduleGameId)) {
      continue;
    }
    handledScheduleGameIds.add(scheduleGameId);
    const scheduleGame = await ScheduleGamesModel.findById(scheduleGameId);
    if (!scheduleGame) {
      logger.warn(
        `calcNotificationsForChangedGames: ScheduleGame disappeared`,
        {
          scheduleGameId,
        }
      );
      continue;
    }

    const { gameId, isGameCompleted } = scheduleGame;
    if (!gameId) {
      continue;
    }
    handledGameIds.add(gameId.toString());
    if (isGameCompleted) {
      continue;
    }
    const n = await calcNotificationsForChangedGame(gameId, scheduleGame);
    notificationsToSend.push(...n);
  }
  for (const gameId of gameIds) {
    if (handledGameIds.has(gameId)) {
      continue;
    }
    handledGameIds.add(gameId);
    const n = await calcNotificationsForChangedGame(gameId);
    notificationsToSend.push(...n);
  }

  return notificationsToSend;
}

/**
 * @param gameId {string}
 * @param scheduleGame {ScheduleGamesModel | undefined}
 * @return {Promise<Notification[]>}
 */
async function calcNotificationsForChangedGame(
  gameId,
  scheduleGame = undefined
) {
  const game = await GameModel.findById(gameId).populate("bracketId").exec();
  if (!game) {
    logger.warn(`calcNotificationsForChangedGame: Game disappeared`, {
      gameId,
    });
    return [];
  }

  const { bracketId, homeTeam, opponentTeam } = game;

  const notificationsToSend = [];
  if (bracketId) {
    for (const teamId of [homeTeam, opponentTeam]) {
      if (!teamId) {
        continue;
      }
      const n = calcNotificationForChangedTournamentGame(
        game,
        scheduleGame,
        teamId
      );
      if (n) {
        notificationsToSend.push(n);
      }
    }

    const n = calcCorrectionsNoLongerPlaying(game, scheduleGame);
    notificationsToSend.push(...n);
  }

  return notificationsToSend;
}

/**
 * @param game {GameModel}
 * @param scheduleGame {ScheduleGamesModel | undefined}
 * @param teamIdObj {ObjectId}
 * @return {Notification | undefined}
 */
function calcNotificationForChangedTournamentGame(
  game,
  scheduleGame,
  teamIdObj
) {
  const {
    bracketId: bracket,
    roundId,
    homeTeam: team1Id,
    opponentTeam: team2Id,
    sentNotifications,
  } = game;
  const { rounds } = bracket;
  const teamId = teamIdObj.toString();
  const opponentTeamIdObj = teamIdObj.equals(team1Id) ? team2Id : team1Id;
  const opponentTeamId = opponentTeamIdObj?.toString();
  const sentNots = sentNotifications?.get(teamId.toString()) || [];
  const sent = new Set(sentNots.map((n) => n.code));

  const roundNumber = rounds.find((r) => r._id.equals(roundId))?.number;
  if (roundNumber > 1) {
    // Games beyond round 1 get notifications for when they win and move to
    // the next game, or their opponent does the same and is now known.
    if (team1Id && team2Id) {
      if (
        sent.has(NotificationCode.NextTournamentGameWithOpponent) ||
        sent.has(NotificationCode.TournamentGameOpponent)
      ) {
        if (!hasSentOpposition(sentNots, opponentTeamId)) {
          return new Notification({
            code: NotificationCode.CorrectionOpponentHasChanged,
            game,
            scheduleGame,
            teamId,
            opponentTeamId,
          });
        }
      } else if (sent.has(NotificationCode.NextTournamentGameNoOpponent)) {
        return new Notification({
          code: NotificationCode.TournamentGameOpponent,
          game,
          scheduleGame,
          teamId,
          opponentTeamId,
        });
      } else {
        return new Notification({
          code: NotificationCode.NextTournamentGameWithOpponent,
          game,
          scheduleGame,
          teamId,
          opponentTeamId,
        });
      }
    } else if (teamIdObj.equals(team1Id) || teamIdObj.equals(team2Id)) {
      if (!sent.has(NotificationCode.NextTournamentGameNoOpponent)) {
        return new Notification({
          code: NotificationCode.NextTournamentGameNoOpponent,
          game,
          scheduleGame,
          teamId,
        });
      }
    }
  }

  return undefined;
}

/**
 * @param sentNots {{code: string, opponentTeamId?: string}[]}
 * @param opponentTeamId {string}
 * @return {boolean}
 */
function hasSentOpposition(sentNots, opponentTeamId) {
  if (!sentNots?.length) {
    return false;
  }
  for (let i = sentNots.length - 1; i >= 0; i--) {
    const n = sentNots[i];
    if (!n.opponentTeamId) {
      continue;
    }
    return n.opponentTeamId === opponentTeamId;
  }
  return false;
}

/**
 * @param game {GameModel}
 * @param scheduleGame {ScheduleGamesModel | undefined}
 * @return {Notification[]}
 */
function calcCorrectionsNoLongerPlaying(game, scheduleGame) {
  const { homeTeam: team1Id, opponentTeam: team2Id, sentNotifications } = game;

  if (!sentNotifications) {
    return [];
  }

  const result = [];
  for (const teamId of sentNotifications.keys()) {
    if (teamId === team1Id?.toString() || teamId === team2Id?.toString()) {
      continue;
    }

    const sentNots = sentNotifications?.get(teamId) || [];
    const sent = new Set(sentNots.map((n) => n.code));
    if (
      sent.size > 0 &&
      !sent.has(NotificationCode.CorrectionNoLongerPlaying)
    ) {
      result.push(
        new Notification({
          code: NotificationCode.CorrectionNoLongerPlaying,
          game,
          scheduleGame,
          teamId,
        })
      );
    }
  }

  return result;
}

module.exports = {
  sendNotificationsForChangedGames,
};
