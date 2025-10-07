const GameInvite = require("../modules/coachEvent/gameEventInvitation.model").default;
const CoachEventInvite = require("../modules/coachEvent/coachEventInvitation.model").default;
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const CoachEvent = require("../modules/coachEvent/coachEvent.model").default;
const ScheduleGameModel = require("../modules/schedulegames/schedulegames.model").default;
const mongoose = require("mongoose");

const createGameInvitations = async (publishedGames) => {
  try {
    let arr = new Array();
    let getTeamOne, getTeamTwo;

    for (let i = 0; i < publishedGames.length; i++) {
      if (publishedGames[i].isPracticeGame) {
        await createPracticeGameInvitations([publishedGames[i]]);
        continue;
      }

      let teamOneRoles = await TeamRoleModel.find({
        teamId: publishedGames[i].teams[0]._id,
        $or: [{ status: "Pending" }, { status: "Accepted" }],
        isDeleted: false,
        role: { $ne: "guestPlayer" },
      });
      if (teamOneRoles.length > 0) {
        for (let teamRole of teamOneRoles) {
          const checkGameInvite = await GameInvite.findOne({
            calendarEventId: publishedGames[i]._id,
            teamId: getTeamOne._id,
            teamInvite: teamRole._id,
          }).lean();

          if (!checkGameInvite) {
            const obj = {
              calendarEventId: publishedGames[i]._id,
              recipient: teamRole.profileId ? teamRole.profileId : "",
              teamId: getTeamOne._id,
              teamInvite: teamRole._id,
              role: teamRole.role,
            };
            arr.push(obj);
          }
        }
      }
      //team two game invitations created
      let teamTwoRoles = await TeamRoleModel.find({
        teamId: publishedGames[i].teams[1]._id,
        $or: [{ status: "Pending" }, { status: "Accepted" }],
        isDeleted: false,
        role: { $ne: "guestPlayer" },
      });
      if (teamTwoRoles.length > 0) {
        for (let teamRole of teamTwoRoles) {
          const checkGameInvite = await GameInvite.findOne({
            calendarEventId: publishedGames[i]._id,
            teamId: getTeamTwo._id,
            teamInvite: teamRole._id,
          }).lean();

          if (!checkGameInvite) {
            const obj = {
              calendarEventId: publishedGames[i]._id,
              recipient: teamRole.profileId ? teamRole.profileId : "",
              teamId: getTeamTwo._id,
              teamInvite: teamRole._id,
              role: teamRole.role,
            };
            arr.push(obj);
          }
        }
      }
      // }
    }
    await GameInvite.create(arr);
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

const createPracticeGameInvitations = async (publishedGames) => {
  try {
    let arr = new Array();

    for (let i = 0; i < publishedGames.length; i++) {
      let teamOneId = publishedGames[i].teams[0]?.teamid
        ? publishedGames[i].teams[0]?.teamid
        : publishedGames[i].teams[0]?._id;
      let teamTwoId = publishedGames[i].teams[1]?.teamid
        ? publishedGames[i].teams[1]?.teamid
        : publishedGames[i].teams[1]?._id;

      let getOneTeamInvites = await TeamRoleModel.find({
        teamId: teamOneId,
        $or: [{ status: "Pending" }, { status: "Accepted" }],
        isDeleted: false,
        role: { $ne: "guestPlayer" },
      });

      let getTwoTeamInvites = await TeamRoleModel.find({
        teamId: teamTwoId,
        $or: [{ status: "Pending" }, { status: "Accepted" }],
        isDeleted: false,
        role: { $ne: "guestPlayer" },
      });

      for (let j = 0; j < getOneTeamInvites.length; j++) {
        const checkGameInvite = await GameInvite.findOne({
          calendarEventId: publishedGames[i]._id,
          teamId: teamOneId,
          teamInvite: mongoose.Types.ObjectId(getOneTeamInvites[j]._id),
        }).lean();
        let obj = {};
        if (!checkGameInvite) {
          obj = {
            calendarEventId: publishedGames[i]._id,
            recipient: getOneTeamInvites[j].profileId
              ? getOneTeamInvites[j].profileId
              : "",
            teamId: teamOneId,
            role: getOneTeamInvites[j].role ? getOneTeamInvites[j].role : "",
            teamInvite: mongoose.Types.ObjectId(getOneTeamInvites[j]._id),
          };
        }
        arr.push(obj);
      }
      for (let k = 0; k < getTwoTeamInvites.length; k++) {
        const checkGameInvite = await GameInvite.findOne({
          calendarEventId: publishedGames[i]._id,
          teamId: teamTwoId,
          teamInvite: mongoose.Types.ObjectId(getTwoTeamInvites[k]._id),
        }).lean();
        let obj = {};
        if (!checkGameInvite) {
          obj = {
            calendarEventId: publishedGames[i]._id,
            recipient: getTwoTeamInvites[k].profileId
              ? getTwoTeamInvites[k].profileId
              : "",
            teamId: teamTwoId,
            role: getTwoTeamInvites[k].role ? getTwoTeamInvites[k].role : "",
            teamInvite: mongoose.Types.ObjectId(getTwoTeamInvites[k]._id),
          };
        }
        arr.push(obj);
      }
    }
    await GameInvite.create(arr);
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};
// all invitations
const createAllInvitationsForTeamInvite = async (req, teamId, userData) => {
  try {
    let coachAry = new Array();
    let gameAry = new Array();
    let updatedDate = new Date();
    const currentDate = new Date(updatedDate.toISOString().split("T")[0] + "z");
    //coach events
    const coachEvents = await CoachEvent.find({
      myTeam: { $in: [mongoose.Types.ObjectId(teamId)] },
      eventType: { $in: ["practice", "activity"] },
      date: { $gte: currentDate },
    });

    //published games
    const publishedGames = await ScheduleGameModel.find({
      "teams.teamid": { $in: [mongoose.Types.ObjectId(teamId)] },
      date: { $gte: currentDate },
    });

    //coachEvents invitations
    for (let i = 0; i < coachEvents.length; i++) {
      for (let j = 0; j < userData.length; j++) {
        let eventExists = await CoachEventInvite.findOne({
          coachEvent: coachEvents._id,
          teamInvite: mongoose.Types.ObjectId(userData[j].teamInvite),
        }).lean();
        let obj = {};
        if (!eventExists) {
          obj = {
            createdBy: req.user.id,
            recipient: userData[j].profileId ? userData[j].profileId : "",
            invitedBy: req.user.id,
            coachEvent: coachEvents[i]._id,
            role: userData[j].role,
            teamInvite: mongoose.Types.ObjectId(userData[j].teamInvite),
          };
          coachAry.push(obj);
        }
      }
    }

    //publishedEvents invitations
    for (let i = 0; i < publishedGames.length; i++) {
      for (let j = 0; j < userData.length; j++) {
        const checkGameInvite = await GameInvite.findOne({
          calendarEventId: publishedGames[i]._id,
          teamId: mongoose.Types.ObjectId(teamId),
          teamInvite: mongoose.Types.ObjectId(userData[j].teamInvite),
        }).lean();

        let obj = {};
        if (!checkGameInvite) {
          obj = {
            calendarEventId: publishedGames[i]._id,
            recipient: userData[j].profileId ? userData[j].profileId : "",
            teamId: mongoose.Types.ObjectId(teamId),
            role: userData[j].role,
            teamInvite: mongoose.Types.ObjectId(userData[j].teamInvite),
          };
          gameAry.push(obj);
        }
      }
    }
    await GameInvite.create(gameAry);
    await CoachEventInvite.create(coachAry);
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

const deleteRsvpGameEvent = async (req) => {
  try {
    //invitation decline get team get events get
    let getTeamInvite = await TeamRoleModel.findOne({
      _id: req.body.invitationId,
      profileId: req.user.id,
    }).lean();

    let getEvents = await ScheduleGameModel.find({
      "teams.teamid": { $in: [getTeamInvite.teamId] },
      isPracticeGame: true,
    }).lean();
    if (getEvents.length > 0) {
      for (let single of getEvents) {
        await GameInvite.deleteOne({
          recipient: req.user.id,
          calendarEventId: single._id,
        });
      }
    }
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

module.exports = {
  createGameInvitations,
  createPracticeGameInvitations,
  deleteRsvpGameEvent,
  createAllInvitationsForTeamInvite,
};
