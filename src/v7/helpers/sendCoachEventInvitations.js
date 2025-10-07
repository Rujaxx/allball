/* eslint-disable no-empty */
const CoachInvite =
  require("../modules/coachEvent/coachEventInvitation.model").default;
const ProfileModel = require("../modules/profile/profile.modal");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const coachEvent = require("../modules/coachEvent/coachEvent.model").default;
const coachEventInvite =
  require("../modules/coachEvent/coachEventInvitation.model").default;
const GameInvite =
  require("../modules/coachEvent/gameEventInvitation.model").default;
const ScheduleGameModel =
  require("../modules/schedulegames/schedulegames.model").default;
const mongoose = require("mongoose");
const { sendResponse } = require("./requestHandler.helper");
const { addAward } = require("./fan.helper");
const {
  getUpdatedCoachEvent,
  getUpdatedRSVPDetail,
} = require("./acceptDeclineSingleEvent");
const { FAN_POINT_ACTIVITES } = require("../config/constants");
const FanPointActivityModel = require("../modules/fan/fanPointActivity.model");
const FanPointAwardModel = require("../modules/fan/fanPointAward.model");
const logger = require("../../../app-config/utills/winston.util");
const {
  syncGameDetailsToCalendars,
} = require("../../common/modules/calendar/calendarEventSync");
const validateMongoObjectId = require("../validationSchema/rules/validateMongoObjectId.rule");
const {
  allUpcommingRecurringEvents,
} = require("../helpers/getAllUpcommingEvent.helper");
const sendCoachInvitations = async (req, getCoachEventById) => {
  try {
    let arr = new Set();

    let getNewTeamInvites = await TeamRoleModel.find({
      teamId: getCoachEventById.myTeam,
      $or: [{ status: "Pending" }, { status: "Accepted" }],
      isDeleted: false,
      role: { $ne: "guestPlayer" },
    })
      .lean()
      .select(["profileId"]);
    for (let i = 0; i < getNewTeamInvites.length; i++) {
      let eventExists = await CoachInvite.findOne({
        coachEvent: getCoachEventById._id,
        teamInvite: getNewTeamInvites[i]._id,
      }).lean();
      if (!eventExists) {
        const obj = {
          createdBy: req.user.id,
          recipient: getNewTeamInvites[i].profileId
            ? getNewTeamInvites[i].profileId
            : "",
          invitedBy: req.user.id,
          coachEvent: getCoachEventById._id,
          role: getNewTeamInvites[i].role,
          teamInvite: getNewTeamInvites[i]._id,
        };
        arr.add(obj);
      }
    }
    let input = [...arr];
    await CoachInvite.create(input);
  } catch (error) {}
};

//update role in rsvp during accept team invite with updated role
const updateRoleInCoachEvent = async (role, team, req) => {
  const getCoachEvents = await coachEvent
    .find({ myTeam: team.teamId })
    .lean()
    .select(["_id"]);

  await CoachInvite.updateMany(
    { coachEvent: { $in: getCoachEvents }, recipient: req.user.id },
    {
      $set: {
        role: role,
      },
    },
    { new: true }
  );
};

//update role in rsvp during accept team invite with updated role
const updateRoleInGameEvent = async (role, team, req) => {
  let getGameEvents = await ScheduleGameModel.find({
    "teams.teamid": { $in: [mongoose.Types.ObjectId(team.teamId)] },
    isDeleted: false,
  })
    .lean()
    .select(["_id"]);

  await GameInvite.updateMany(
    { calendarEventId: { $in: getGameEvents }, recipient: req.user.id },
    {
      $set: {
        role: role,
      },
    },
    { new: true }
  );
};

const deleteRsvpCoachEvent = async (req) => {
  //invitation decline get team get events get
  let getTeamInvite = await TeamRoleModel.findOne({
    _id: req.body.invitationId,
    profileId: req.user.id,
  }).lean();

  let getEvents = await coachEvent
    .find({ myTeam: getTeamInvite.teamId })
    .lean()
    .select(["_id"]);

  if (getEvents.length > 0) {
    await CoachInvite.deleteMany({
      recipient: req.user.id,
      coachEvent: { $in: getEvents },
    });
  }
  //delete game rsvp
};

const addFanPointAwards = async (res, data) => {
  let { UserId, eventId, loggedInUser, award, teamId, gameType } = { ...data };
  let firstRSVPActivity = await FanPointActivityModel.findOne({
    name: FAN_POINT_ACTIVITES.FIRST_RSVP_SUBMISSION,
  })
    .select(["pointValue"])
    .lean();
  let checkIfFirstRSVP = {};
  // type != game

  if (gameType == "activity" || gameType == "practice") {
    let getCoachEvent = await coachEvent.findById(eventId);
    if (!getCoachEvent) {
      return sendResponse(res, true, 404, "Coach event not found.");
    }
    const eventName = getCoachEvent.eventName; // for practice activities its event name
    checkIfFirstRSVP = await FanPointAwardModel.findOne({
      fanPointActivityId: firstRSVPActivity._id,
      coachEventId: eventId,
    })
      .select(["_id"])
      .lean();

    if (!checkIfFirstRSVP && loggedInUser == UserId) {
      award = await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.FIRST_RSVP_SUBMISSION,
        coachEventId: eventId,
        teamId,
        eventName,
      });
    }

    // logged in user show pop up
    else if (loggedInUser == UserId) {
      award = await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.RSVP_SUBMISSION,
        coachEventId: eventId,
        teamId,
        eventName,
      });
    }

    // for all other users no pop up
    else {
      await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.RSVP_SUBMISSION,
        coachEventId: eventId,
        teamId,
        eventName,
      });
    }
  } else {
    const gameEvent = await ScheduleGameModel.findById(eventId);
    if (!gameEvent) {
      return sendResponse(res, true, 404, "Coach event not found.");
    }
    const eventName = gameEvent.pairname;
    checkIfFirstRSVP = await FanPointAwardModel.findOne({
      fanPointActivityId: firstRSVPActivity._id,
      calendarEventId: eventId,
    })
      .select(["_id"])
      .lean();

    if (!checkIfFirstRSVP && loggedInUser == UserId) {
      award = await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.FIRST_RSVP_SUBMISSION,
        calendarEventId: eventId,
        teamId,
        eventName,
      });
    }

    // logged in user show pop up
    else if (loggedInUser == UserId) {
      award = await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.RSVP_SUBMISSION,
        calendarEventId: eventId,
        teamId,
        eventName,
      });
    }

    // for all other users no pop up
    else {
      await addAward({
        fanId: UserId,
        activityName: FAN_POINT_ACTIVITES.RSVP_SUBMISSION,
        calendarEventId: eventId,
        teamId,
        eventName,
      });
    }
  }
  return award;
};

const acceptCoachInvitation = async (
  req,
  res,
  next,
  userId,
  rejectedFanAward
) => {
  try {
    let award = {
      msg: "No fan points earned!",
      fanPoints: 0,
    };
    let updatedEvent,
      rsvpDetails = [];
    if (req.body.gameType == "practice" || req.body.gameType == "activity") {
      const getCoachEvent = await coachEvent.findById(req.body.eventId);
      if (!getCoachEvent) {
        return sendResponse(res, true, 404, "Coach event not found.");
      }

      let allEvents = [];
      if (req.body.rsvpAllRecurringEvents) {
        //Check if updated event is parent event or recurring
        let parentEventId = "";
        if (getCoachEvent.parentEvent && getCoachEvent.parentEvent != null) {
          parentEventId = getCoachEvent.parentEvent;
        } else {
          parentEventId = getCoachEvent._id;
        }

        await validateMongoObjectId(parentEventId);
        //Update all upcoming events

        allEvents = await allUpcommingRecurringEvents(
          parentEventId,
          "practice",
          req,
          getCoachEvent.date,
          next
        );

        allEvents.push(getCoachEvent._id);
      } else {
        allEvents.push(req.body.eventId);
      }

      for (let event of allEvents) {
        // eslint-disable-next-line no-unused-vars
        for (let [index, UserId] of userId.entries()) {
          award = await addFanPointAwards(res, {
            gameType: req.body.gameType,
            teamId: req.body.teamId,
            UserId: UserId,
            eventId: event,
            loggedInUser: req.user.id,
            award: award,
          });
          let currentTeamMember = await TeamRoleModel.find({
            teamId: getCoachEvent.myTeam,
            profileId: UserId,
            isDeleted: false,
            $or: [
              {
                status: "Accepted",
              },
              {
                status: "Pending",
              },
            ],
            // not sure what to pending invites
          });
          for (let member of currentTeamMember) {
            let userAlreadyAccepted = await coachEventInvite
              .findOne({
                coachEvent: event,
                recipient: UserId,
                teamInvite: member._id,
              })
              .lean();

            if (!userAlreadyAccepted) {
              const createCoachInvite = {
                createdBy: UserId,
                recipient: UserId,
                invitedBy: UserId,
                coachEvent: event,
                teamInvite: member._id,
              };
              await coachEventInvite.create(createCoachInvite);
            }
          }
        }
      }
      // eslint-disable-next-line no-unused-vars
      for (let [index, UserId] of userId.entries()) {
        //check if already has user in not-going or mayBe array
        await coachEvent.updateMany(
          { _id: { $in: allEvents }, "notGoing.id": { $in: UserId } },
          { $pull: { notGoing: { id: userId } } }
        );

        await coachEvent.updateMany(
          { _id: { $in: allEvents }, mayBe: { $in: UserId } },
          { $pull: { mayBe: UserId } }
        );

        await coachEvent.updateMany(
          { _id: { $in: allEvents } },
          {
            $addToSet: {
              going: UserId,
            },
          },
          { new: true }
        );
        let currentTeamMember = await TeamRoleModel.find({
          teamId: getCoachEvent.myTeam,
          profileId: UserId,
          isDeleted: false,
          $or: [
            {
              status: "Accepted",
            },
            {
              status: "Pending",
            },
          ],
          // not sure what to pending invites
        });
        for (let member of currentTeamMember) {
          let coachEventCondition = {
            recipient: UserId,
            teamInvite: member._id, //added as currentTeamMember commented
          };

          await coachEventInvite.updateMany(
            { ...coachEventCondition, coachEvent: { $in: allEvents } },
            {
              $set: {
                ...coachEventCondition,
                status: "Going",
                updatedBy: req.user.id,
                reason: "",
              },
            }
          );
        }
      }

      let rsvpStatus = await coachEventInvite.findOne({
        coachEvent: req.body.eventId,
        recipient: req.user.id,
        isDeleted: false,
      });

      req.body.requestType = rsvpStatus.status;
      if (rsvpStatus.teamId) {
        req.query.teamId = rsvpStatus.teamId;
      }
      updatedEvent = await getUpdatedCoachEvent(req);
      rsvpDetails = await getUpdatedRSVPDetail(req, allEvents);

      if (updatedEvent.length < 1) {
        return sendResponse(res, false, 404, "Event not found.");
      }
      if (rejectedFanAward?.fanPoints > 0) {
        award = rejectedFanAward;
      }

      syncGameDetailsToCalendars({ userProfileId: userId });
      return sendResponse(
        res,
        true,
        200,
        "User accepted the event successfully.",
        { event: updatedEvent[0], rsvpDetails },
        0,
        award
      );
    } else {
      const getUser = await ProfileModel.findById(req.user.id).lean();
      let teamId;
      if (req.body.teamId) teamId = req.body.teamId;
      else teamId = getUser.selectedTeam;

      const getGameEvent = await ScheduleGameModel.findOne({
        _id: req.body.eventId,
      }).lean();
      if (!getGameEvent)
        return sendResponse(res, false, 404, "Game Event not found");

      let allEvents = [];
      if (req.body.rsvpAllRecurringEvents) {
        //Check if updated event is parent event or recurring
        let parentEventId = "";
        if (getGameEvent.parentEvent && getGameEvent.parentEvent != null) {
          parentEventId = getGameEvent.parentEvent;
        } else {
          parentEventId = getGameEvent._id;
        }

        await validateMongoObjectId(parentEventId);
        //Update all upcoming events

        allEvents = await allUpcommingRecurringEvents(
          parentEventId,
          "game",
          req,
          getGameEvent.timestampDate,
          next
        );

        allEvents.push(getGameEvent._id);
      } else {
        allEvents.push(req.body.eventId);
      }

      for (let event of allEvents) {
        req.body.eventId = event;
        // eslint-disable-next-line no-unused-vars
        for (let [index, UserId] of userId.entries()) {
          award = await addFanPointAwards(res, {
            gameType: req.body.gameType,
            teamId: req.body.teamId,
            UserId: UserId,
            eventId: req.body.eventId,
            loggedInUser: req.user.id,
            award: award,
          });
          let currentTeamRole = await TeamRoleModel.find({
            teamId: teamId,
            profileId: UserId,
            isDeleted: false,
            $or: [
              {
                status: "Accepted",
              },
              {
                status: "Pending",
              },
            ],
          });
          for (let member of currentTeamRole) {
            await GameInvite.updateOne(
              {
                calendarEventId: req.body.eventId,
                recipient: UserId,
                teamId: teamId,
                teamInvite: member._id,
              },
              {
                $set: {
                  calendarEventId: req.body.eventId,
                  recipient: UserId,
                  teamId: teamId,
                  teamInvite: member._id,
                  status: "Going",
                  reason: "",
                  updatedBy: req.user.id,
                },
              },
              { upsert: true }
            );
          }
        }

        if (req.body.eventId.toString() == getGameEvent._id.toString()) {
          let currentTeamRole = await TeamRoleModel.findOne({
            teamId: teamId,
            profileId: req.user.id,
            status: "Accepted",
            isDeleted: false, // is there need to add accepted check here IMP
          });

          let rsvpStatus = await GameInvite.findOne({
            calendarEventId: req.body.eventId,
            recipient: req.user.id,
            teamId: teamId,
            teamInvite: currentTeamRole._id,
            isDeleted: false,
          });

          req.body.requestType = rsvpStatus.status;
          if (rsvpStatus.teamId) {
            req.query.teamId = rsvpStatus.teamId;
          }
          updatedEvent = await getUpdatedCoachEvent(req);
          rsvpDetails = await getUpdatedRSVPDetail(req, allEvents);
          if (updatedEvent.length < 1) {
            return sendResponse(res, false, 404, "Event not found.");
          }

          if (rejectedFanAward?.fanPoints > 0) {
            award = rejectedFanAward;
          }
        }
      }

      syncGameDetailsToCalendars({ userProfileId: userId });
      return sendResponse(
        res,
        true,
        200,
        "User accepted the event successfully.",
        { event: updatedEvent[0], rsvpDetails },
        0,
        award
      );
    }
  } catch (error) {
    logger.error(
      `helpers.sendCoachEventInvitations.acceptCoachInvitation: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

const declineCoachInvitation = async (req, res, next, userId) => {
  try {
    let award = {
      msg: "No fan points earned!",
      fanPoints: 0,
    };
    let updatedEvent,
      rsvpDetails = [];
    if (req.body.gameType == "practice" || req.body.gameType == "activity") {
      const getCoachEvent = await coachEvent.findById(req.body.eventId);
      if (!getCoachEvent) {
        return sendResponse(res, true, 404, "Coach event not found.");
      }

      let allEvents = [];
      if (req.body.rsvpAllRecurringEvents) {
        //Check if updated event is parent event or recurring
        let parentEventId = "";
        if (getCoachEvent.parentEvent && getCoachEvent.parentEvent != null) {
          parentEventId = getCoachEvent.parentEvent;
        } else {
          parentEventId = getCoachEvent._id;
        }

        await validateMongoObjectId(parentEventId);
        //Update all upcoming events

        allEvents = await allUpcommingRecurringEvents(
          parentEventId,
          "practice",
          req,
          getCoachEvent.date,
          next
        );

        allEvents.push(getCoachEvent._id);
      } else {
        allEvents.push(req.body.eventId);
      }

      let newRsvp;
      for (let event of allEvents) {
        // eslint-disable-next-line no-unused-vars
        for (let [index, UserId] of userId.entries()) {
          award = await addFanPointAwards(res, {
            gameType: req.body.gameType,
            teamId: req.body.teamId,
            UserId: UserId,
            eventId: event,
            loggedInUser: req.user.id,
            award: award,
          });
          let currentTeamMember = await TeamRoleModel.find({
            teamId: getCoachEvent.myTeam,
            profileId: UserId,
            isDeleted: false,
            $or: [
              {
                status: "Accepted",
              },
              {
                status: "Pending",
              },
            ],
          });
          for (let member of currentTeamMember) {
            // Check Invite status
            let invite = await coachEventInvite
              .findOne({
                coachEvent: event,
                recipient: UserId,
                teamInvite: member._id,
              })
              .lean();

            if (!invite) {
              newRsvp.push({
                createdBy: req.user.id,
                recipient: UserId,
                invitedBy: UserId,
                coachEvent: event,
                teamInvite: member._id,
              });
            }
          }
        }
      }
      await coachEventInvite.create(newRsvp);
      // eslint-disable-next-line no-unused-vars
      for (let [index, UserId] of userId.entries()) {
        let declineObj = {
          id: UserId,
          reason: req.body.reason,
        };

        //check if already has user in going or mayBe array

        await coachEvent.updateMany(
          { _id: { $in: allEvents } },
          {
            $pull: {
              going: UserId,
              mayBe: UserId,
            },
          }
        );

        await coachEvent.updateMany(
          { _id: { $in: allEvents } },
          {
            $addToSet: {
              notGoing: declineObj,
            },
          },
          { new: true }
        );

        let currentTeamMember = await TeamRoleModel.find({
          teamId: getCoachEvent.myTeam,
          profileId: UserId,
          isDeleted: false,
          $or: [
            {
              status: "Accepted",
            },
            {
              status: "Pending",
            },
          ],
          // not sure what to pending invites
        });
        for (let member of currentTeamMember) {
          let coachEventCondition = {
            recipient: UserId,
            teamInvite: member._id, //added as currentTeamMember commented
          };

          await coachEventInvite.updateMany(
            { ...coachEventCondition, coachEvent: { $in: allEvents } },
            {
              $set: {
                ...coachEventCondition,
                status: "Not Going",
                reason: req.body.reason,
                updatedBy: UserId,
              },
            }
          );
        }
      }
      let rsvpStatus = await coachEventInvite.findOne({
        coachEvent: req.body.eventId,
        recipient: req.user.id,
        isDeleted: false,
      });

      req.body.requestType = rsvpStatus.status;
      if (rsvpStatus.teamId) {
        req.query.teamId = rsvpStatus.teamId;
      }

      updatedEvent = await getUpdatedCoachEvent(req);
      rsvpDetails = await getUpdatedRSVPDetail(req, allEvents);
      if (updatedEvent.length < 1) {
        return sendResponse(res, false, 404, "Event not found.");
      }
      return {
        event: updatedEvent[0],
        award,
        rsvpDetails,
      };
    }
    const getUser = await ProfileModel.findById(req.user.id).lean();
    let teamId;
    if (req.body.teamId) teamId = req.body.teamId;
    else teamId = getUser.selectedTeam;

    const getGameEvent = await ScheduleGameModel.findOne({
      _id: req.body.eventId,
    }).lean();
    if (!getGameEvent)
      return sendResponse(res, false, 404, "Game Event not found");

    let allEvents = [];
    if (req.body.rsvpAllRecurringEvents) {
      //Check if updated event is parent event or recurring
      let parentEventId = "";
      if (getGameEvent.parentEvent && getGameEvent.parentEvent != null) {
        parentEventId = getGameEvent.parentEvent;
      } else {
        parentEventId = getGameEvent._id;
      }

      await validateMongoObjectId(parentEventId);
      //Update all upcoming events

      allEvents = await allUpcommingRecurringEvents(
        parentEventId,
        "game",
        req,
        getGameEvent.timestampDate,
        next
      );

      allEvents.push(getGameEvent._id);
    } else {
      allEvents.push(req.body.eventId);
    }

    for (let event of allEvents) {
      // eslint-disable-next-line no-unused-vars
      for (let [index, UserId] of userId.entries()) {
        award = await addFanPointAwards(res, {
          gameType: req.body.gameType,
          teamId: req.body.teamId,
          UserId: UserId,
          eventId: event,
          loggedInUser: req.user.id,
          award: award,
        });
        //decline game invitations
        await GameInvite.updateMany(
          {
            calendarEventId: event,
            recipient: UserId,
            teamId: teamId,
            isDeleted: false,
          },
          {
            $set: {
              calendarEventId: event,
              recipient: UserId,
              teamId: teamId,
              status: "Not Going",
              reason: req.body.reason,
              updatedBy: UserId,
            },
          },
          { $upsert: true }
        );
      }
    }

    let rsvpStatus = await GameInvite.findOne({
      calendarEventId: req.body.eventId,
      recipient: req.user.id,
      teamId: teamId,
      isDeleted: false,
    });

    req.body.requestType = rsvpStatus.status;
    if (rsvpStatus.teamId) {
      req.query.teamId = rsvpStatus.teamId;
    }

    updatedEvent = await getUpdatedCoachEvent(req);
    rsvpDetails = await getUpdatedRSVPDetail(req, allEvents);

    if (updatedEvent.length < 1) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    return {
      event: updatedEvent[0],
      award,
      rsvpDetails,
    };
  } catch (error) {
    logger.error(
      `helpers.sendCoachEventInvitations.declineCoachInvitation: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

module.exports = {
  sendCoachInvitations,
  updateRoleInCoachEvent,
  updateRoleInGameEvent,
  deleteRsvpCoachEvent,
  acceptCoachInvitation,
  declineCoachInvitation,
};
