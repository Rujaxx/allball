const {
  calculatePotentialGamesForBracket,
} = require("../modules/brackets/bracketManagement");

const ScheduleGamesModel =
  require("../../v7/modules/schedulegames/schedulegames.model").default;
const {
  updateTournamentGameScore,
} = require("../modules/brackets/bracketGames");

const GameModel = require("../../v7/modules/game/game.model").default;

const { sendAlertToSlack } = require("../modules/debugging/debugging-alerts");
const CalendarEventHistoryModel = require("../../v7/modules/scoreboard/calendarEventHistory.model");
const logger = require("../../../app-config/utills/winston.util");
const {
  checkIfGameIsCompleted,
} = require("../../v7/helpers/scoreboard.helper");
/**
 * Save the given score to the ScheduleGamesModel, and then update the
 * tournament bracket as necessary.
 *
 * Be careful here: team1Id / team2Id and team1Score / team2Score are in the
 * order that they were given to us by the frontend.  This is not necessarily
 * the order that they appear in the ScheduleGamesModel!  The UI always puts
 * the user's team first, regardless of whether they were home or away.
 * It is on us to make sure we get the scores the right way around.
 *
 * @param {ScheduleGamesModel} scheduleGame
 * @param {string} team1Id
 * @param {string} team2Id
 * @param {number} team1Score
 * @param {number} team2Score
 * @param {object} [flagsToSet] Extra flags to put in the ScheduleGamesModel.
 * Entries in here may be `isCoachUpdatedScore`, `isMobileCoachUpdatedScore`,
 * or similar.
 * @param {boolean} isTiedWinMode If this is set, then this is saved as a tie
 * in terms of the score, but with a win awarded to team1. Yes, the semantics
 * of this are a bit strange, but as far as I can tell it's only used in the UI
 * when the "score" is set to 0-0, so it's declaring a win for team1 without
 * setting the score specifically.
 * @return {Promise<void>}
 */
async function updateGameScore(
  scheduleGame,
  team1Id,
  team2Id,
  team1Score,
  team2Score,
  flagsToSet = {},
  isTiedWinMode = false,
  isMobileCoachScore = false,
  userId = null
) {
  const { _id: scheduleGameId, bracketId } = scheduleGame;

  let wonStatus1 = false;
  let wonStatus2 = false;
  let isGameTie = false;

  if (team1Score > team2Score) {
    wonStatus1 = true;
  } else if (team1Score < team2Score) {
    wonStatus2 = true;
  } else {
    isGameTie = true;
  }

  if (isTiedWinMode) {
    wonStatus1 = true;
    wonStatus2 = false;
  }
  /* As per the comment on below attached ticket,we have to update game as IsCompleted true
   * Only When game completes it's scheduled date and time, Otherwise it will be false.
   * https://app.asana.com/0/1204639409390002/1206849238941485/f
   */
  let isGameCompleted = checkIfGameIsCompleted(scheduleGame);

  for (const [teamId, score, wonStatus] of [
    [team1Id, team1Score, wonStatus1],
    [team2Id, team2Score, wonStatus2],
  ]) {
    await ScheduleGamesModel.updateOne(
      {
        _id: scheduleGameId,
        "teams.teamid": { $in: [teamId] },
      },
      {
        $set: {
          "teams.$.score": score,
          "teams.$.won": wonStatus,
          isGameCompleted: isGameCompleted,
          isGameTie,
          ...flagsToSet,
        },
      }
    );

    // consolation games don't have a groupId, so we need to update the game directly
    if (scheduleGame?.groupId === undefined) {
      await GameModel.updateOne(
        { _id: scheduleGame.gameId, "opponent1.id": teamId },
        {
          $set: {
            "opponent1.score": score,
            "opponent1.result": wonStatus ? "win" : "loss",
          },
        }
      );

      await GameModel.updateOne(
        { _id: scheduleGame.gameId, "opponent2.id": teamId },
        {
          $set: {
            "opponent2.score": score,
            "opponent2.result": wonStatus ? "win" : "loss",
          },
        }
      );
    }
  }
  /* To stop updating any coach scores  in case there is league operator scores already available*/
  let checkLeagueOperatorCount = 0;
  if (isMobileCoachScore) {
    checkLeagueOperatorCount = await CalendarEventHistoryModel.countDocuments({
      calendarEventId: scheduleGameId,
      role: "programStaff",
    });
  }
  if (
    bracketId &&
    checkLeagueOperatorCount == 0 &&
    scheduleGame.status !== "publishedDraft"
  ) {
    try {
      await updateTournamentGameScore(
        scheduleGame,
        team1Id,
        team2Id,
        team1Score,
        team2Score
      );

      if (userId) {
        calculatePotentialGamesForBracket(
          bracketId,
          scheduleGame.eventid,
          userId
        );
      }
    } catch (error) {
      const msg =
        "updateGameScore: failed to update tournament score; ignoring this so that we don't break other things, but the tournament will probably be out-of-date!";
      const meta = { bracketId, scheduleGameId, error };
      sendAlertToSlack("error", msg, undefined, meta);
      logger.error(msg, meta);
    }
  }
}

module.exports = {
  updateGameScore,
};
