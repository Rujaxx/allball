const FanPointActivityModel = require("../modules/fan/fanPointActivity.model");
const FanPointAwardModel = require("../modules/fan/fanPointAward.model");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const ProfileModel = require("../modules/profile/profile.modal");
const ScheduleGameModel =
  require("../modules/schedulegames/schedulegames.model").default;
const TeamModel = require("../modules/teams/team.model").default;
const CoachEvent = require("../modules/coachEvent/coachEvent.model").default;
const logger = require("../../../app-config/utills/winston.util");

/**
 * Adds an award for a fan based on provided data.
 * @param {Object} data - Data containing fanId, activityName, and other optional parameters.
 * @returns {Promise<Object>} - Object containing a message and the earned fan points.
 */
exports.addAward = async function (data) {
  try {
    let {
      fanId,
      activityName,
      statSessionContributorId,
      videoId,
      calendarEventId,
      teamId,
      coachEventId,
      eventName,
    } = data;
    if (!fanId) {
      throw new Error("Fan Id is needed.");
    }
    let teams = [];
    let activity = await FanPointActivityModel.findOne({ name: activityName })
      .select(["_id", "pointValue"])
      .lean();
    if (!activity) {
      throw new Error("No such activity found.");
    }
    let point = 0;
    let fanPointActivityId = activity._id;

    // finding selected team of given profileId
    const profile = await ProfileModel.findOne({ _id: fanId })
      .select(["selectedTeam"])
      .lean();
    if (!profile) {
      throw new Error("No such profile found.");
    }
    if (!profile.selectedTeam) {
      throw new Error("No team selected for logged in profile.");
    }
    let selectedTeam;
    if (teamId) {
      selectedTeam = teamId;
    } else {
      selectedTeam = profile.selectedTeam;
    }

    // adding teams in  eventName to avoid showing deleted games
    if (calendarEventId) {
      let game = await ScheduleGameModel.findOne({ _id: calendarEventId })
        .select("teams")
        .lean();
      if (!game) {
        throw new Error("No teams found for this game.");
      }
      for (let x of game.teams) {
        let teamName = await TeamModel.findOne({ _id: x.teamid })
          .select("name")
          .lean();
        if (!teamName) {
          throw new Error("No team found.");
        }
        teamName = teamName.name;
        teams.push(teamName);
      }
      eventName = teams[0].toString() + " vs " + teams[1].toString();
    }

    // adding team in eventName to avoid showing deleted game
    if (coachEventId) {
      let practiceGame = await CoachEvent.findOne({ _id: coachEventId });
      if (!practiceGame) {
        throw new Error("No practice game found.");
      }
      practiceGame = practiceGame?.myTeam;
      let teamName = await TeamModel.findOne({ _id: practiceGame })
        .select("name")
        .lean();
      if (!teamName) {
        throw new Error("No team found.");
      }
      teamName = teamName.name;
      eventName = teamName;
    }

    if (!calendarEventId && !coachEventId && teamId) {
      let teamName = await TeamModel.findOne({ _id: teamId })
        .select("name")
        .lean();
      if (!teamName) {
        throw new Error("No team found.");
      }
      teamName = teamName?.name;
      eventName = teamName;
    }
    // finding team roles
    const teamRole = await TeamRoleModel.find({
      profileId: fanId,
      role: { $nin: ["player", "guestPlayer"] },
      teamId: selectedTeam,
      status: "Accepted",
      isDeleted: false,
    })
      .select(["_id"])
      .lean();

    if (teamRole.length < 1) {
      return {
        msg: "Fan points will be added only for non-players!",
        fanPoints: 0,
      };
    }

    for (let x of teamRole) {
      let fixedObj = {
        fanId: x._id,
        fanPointActivityId: fanPointActivityId,
        calendarEventId: calendarEventId,
        teamId: teamId,
        videoId: videoId,
        statSessionContributorId: statSessionContributorId,
        coachEventId: coachEventId,
        eventName: eventName,
      };

      let check = await FanPointAwardModel.findOne(fixedObj);

      if (check) {
        continue;
      } else {
        point = activity.pointValue;
        await FanPointAwardModel.create({
          fanId: x._id,
          fanPointActivityId: fanPointActivityId,
          statSessionContributorId: statSessionContributorId,
          videoId: videoId,
          calendarEventId: calendarEventId,
          teamId: teamId,
          coachEventId: coachEventId,
          eventName: eventName,
        });
      }
    }

    return {
      msg: `You have earned ${point} fan awards!`,
      fanPoints: point,
    };
  } catch (error) {
    logger.error(error);
    return {
      msg: `You have earned 0 fan awards!`,
      fanPoints: 0,
    };
  }
};

/**
 * Returns date condition based on provided start and end dates.
 * @param {Object} startDate - Start date.
 * @param {Object} endDate - End date.
 * @returns {Object} - Date condition.
 */
exports.getDateCondition = ({ startDate, endDate }) => {
  try {
    let dateCondition = {};
    if (startDate && startDate !== endDate) {
      dateCondition = {
        $and: [
          {
            createdAt: {
              $gte: new Date(`${startDate.split(" ")[0]}T00:00:00.000Z`),
            },
          },
          {
            createdAt: {
              $lte: new Date(`${endDate.split(" ")[0]}T23:59:59.999Z`),
            },
          },
        ],
      };
    }

    if (startDate && startDate === endDate) {
      dateCondition = {
        createdAt: {
          $gte: new Date(`${startDate.split(" ")[0]}T00:00:00.000Z`),
          $lte: new Date(`${startDate.split(" ")[0]}T23:59:59.999Z`),
        },
      };
    }
    return dateCondition;
  } catch (error) {
    logger.error(error);
    return {};
  }
};

/**
 * Returns type condition based on the provided type.
 * @param {string} type - Type of condition. This can rsvp, team media, game film etc.
 * @returns {Object} - Type condition.
 */
exports.getTypeCondition = (type) => {
  try {
    let condition = {};
    type = type.toLowerCase();
    switch (type) {
      case "rsvp":
        condition = {
          $or: [
            { "fanPointData.name": "RSVP_Submission" },
            { "fanPointData.name": "FirstRSVP_Submission" },
          ],
        };
        break;

      case "team media":
        condition = {
          $or: [
            { "fanPointData.name": "TeamPhotoAddition" },
            { "fanPointData.name": "TeamReelAddition" },
          ],
        };
        break;

      case "game film":
        condition = {
          $or: [
            { "fanPointData.name": "GameRecording" },
            { "fanPointData.name": "LiveStreamBroadcast" },
          ],
        };
        break;

      default:
        condition = {
          "fanPointData.name": "StatTaking",
        };
        break;
    }
    return condition;
  } catch (error) {
    logger.error(error);
    return {};
  }
};
