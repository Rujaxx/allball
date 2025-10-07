import { sendResponse } from "../../helpers/requestHandler.helper";
import coachEvent from "../coachEvent/coachEvent.model";
import coachEventInvite from "./coachEventInvitation.model";
import { LIMIT } from "../../config/pagination.config";
import TeamModel from "../teams/team.model";
import TeamRoleModel from "../teams/teamRole.model";
import ProfileModel from "../profile/profile.modal";
import EventModel from "../event/event.model";
import OrganizationModel from "../organization/organization.model";
import mongoose, { isValidObjectId, PipelineStage } from "mongoose";
import moment from "moment";
import COACH_EVENT_DATA from "../../seeder/coachEvent.seeder";
import COACH_EVENT_GAME_RULES from "../../seeder/coachEventGameRules.seeder";
import ScheduleGames from "../schedulegames/schedulegames.model";
import AccountModel from "../../modules/userAuth/user.model";
import GameInvite from "./gameEventInvitation.model";
import FcmNotification from "../../helpers/fcmNotification";
import StaffEventInvite from "../staff/eventInvite.model";
import ScheduleGameRSVP from "../staff/scheduleGameStaffRSVP";
import NotificationModel from "../notification/notification.model.js";
import NotificationTemplateModel from "../notification/notificationTemplate";
import VenueModel from "../venue/venue.model";
import CourtModel from "../court/court.model";
import StaffRequirementModel from "../schedulegames/staffRequirements.model";
import DivisionModel from "../division/division.model";
import UserApiVersion from "../userDetails/userApiVersion.model";
import StaffShiftModel from "../staff/staffShift.model";

import { utcToZonedTime } from "date-fns-tz";
import { getHeadingBoxLabels } from "../../helpers/scoreboard.helper";
import {
  teamRegisteredName,
  projectTeamRegisteredName,
} from "../../helpers/teamRegisteredName.helper.js";
import {
  makeGroupFirst,
  makeSimpleProject,
} from "../../../common/helpers/mongo-utils";
import {
  utcToGmtConvert,
  utcToGmtConvertSingleDate,
} from "../../helpers/utcToGmt";
import {
  sendCoachInvitations,
  acceptCoachInvitation,
  declineCoachInvitation,
} from "../../helpers/sendCoachEventInvitations";
import {
  getUpcomingMatchCond,
} from "../../../common/invites/invite-helpers.js";
import {
  createPracticeGameInvitations,
  createAllInvitationsForTeamInvite,
} from "../../helpers/createGameInvitations";

import {
  getNextHourTimeDuration,
} from "../../helpers/timeslotDuration.helper";
import {
  getUpdatedCoachEvent,
} from "../../helpers/acceptDeclineSingleEvent";

import {
  lookupCalendarHistoryScoresStages,
} from "../../../common/calendar/calendar-helpers";
import {
  addBracketFieldsToGames,
  lookupBracketStages,
} from "../../../common/modules/brackets/bracketLookups";
import {
  makeLookupOpponentsStages,
} from "../../../common/modules/game/game.helper";
import {
  getTeamRoleIds,
  getTeamRolesToSendPN,
} from "../../../common/modules/teams/team-helpers";
import {
  getAllEventPipeline,
  getAllEventPastPipeline,
  getAllEventPracticeCount,
  getAllEventGameCount,
  getPracticeEvents,
  getAllEventPipelineForChat,
  getUpcomingEventsRsvpCount,
  getTeamWiseUpcomingEventRsvpCount,
  getGameEvents,
} from "../../helpers/getAllEvent.helper";
import {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} from "../schedulegames/schedulegames-model-helpers";
import {
  getQuarterAndLookupStatsAsGameSummaryStage,
  getQuarterUpdateStatTypeId,
  makeLookupStatsAsGameSummaryStage,
} from "../../../common/stats/stats-helpers";
import { validateMongoObjectId } from "../../validationSchema/rules";
import {
  createUserCalendarEventsForCoachInvites,
  createUserCalendarEventsForGameInvites,
} from "../userCalendarEvent/userCalendarEvent.controller.js";
import { allUpcommingRecurringEvents } from "../../helpers/getAllUpcommingEvent.helper";
import {
  EVENT_QUARTERS,
  EVENT_QUARTERS_ONE_PERIOD,
  EVENT_QUARTERS_TWO_HALF,
  COACH_PRACTICE_GAME_EVENT,
  PLAYER_STATS_SAMPLE_RESPONSE,
  DEFAULT_TIMEZONE_OBJECT,
  EVENT_DELETE_PERMISSION_ROLES,
  RSVP_REASONS,
} from "../../config/constants";
import {
  syncGamesToCalendar,
  syncTeamsToCalendar,
} from "../../../common/modules/calendar/calendarEventSync.js";

import logger from "../../../../app-config/utills/winston.util";
import {
  capitalizeFirstLetter,
} from "../../../common/helpers/string-utils";
import {
  appendTimestamp,
  hasInvalidDates,
} from "../../../common/helpers/time-format.js";
import { ValidatedRequest } from "../../routes";
import { Response, NextFunction } from "express";
import { checkIfReelsExist } from "../../../common/helpers/clipBuilder-helper";
import {
  getPotentialTournamentGamesStored,
} from "../../../common/modules/brackets/bracketGames";
/**
 * @method seederSaveCoachEventData
 * @description Save coach event into application
 * @returns {Object}
 */
export const seederSaveCoachEventData = async () => {
  try {
    const coachEventData = await coachEvent.countDocuments();
    if (coachEventData === 0) {
      await coachEvent.create(COACH_EVENT_DATA);
    }
  } catch (error) {
    logger.error(error);
  }
};

const makeEventMessage = (
  eventType: string,
  updatedEarliestData: any,
  updatedNewData: any,
  type: string,
  teamName: string,
) => {
  switch (type) {
    case "update":
      return `The ${eventType} that was scheduled for ${capitalizeFirstLetter(teamName)} on ${moment(
        updatedEarliestData.updatedDate
      ).format("MMMM")} ${moment(updatedEarliestData.updatedDate).format(
        "DD"
      )} at ${updatedEarliestData.updateStartTime} - ${updatedEarliestData.updateEndTime
        } has been moved to ${moment(updatedNewData.updatedDate).format(
          "MMMM"
        )} ${moment(updatedNewData.updatedDate).format("DD")} at ${updatedNewData.updateStartTime
        } - ${updatedNewData.updateEndTime}.`;
    case "delete":
      return `The ${eventType} that was scheduled for ${capitalizeFirstLetter(teamName)} on ${moment(
        updatedEarliestData.updatedDate
      ).format("MMMM")} ${moment(updatedEarliestData.updatedDate).format(
        "DD"
      )} at ${updatedEarliestData.updateStartTime} has been cancelled.`;
    default:
      return "";
  }
};

async function sendPN(
  game: { myTeam: any; teams: any[]; timestampDate: any; startTimestamp: any; endTimestamp: any; },
  eventType: string,
  req: ValidatedRequest,
  updatedDate: any,
  updatedStartTime: any,
  updatedEndTime: string,
  type?: string | undefined,
  updatedGame?: { pushNotificationMessage: any; } | undefined,
  team?: any
) {
  try {
    const condition: mongoose.FilterQuery<any> = {
      isDeleted: false,
      profileId: { $ne: new mongoose.Types.ObjectId(req.user.id) },
    };

    condition.teamId =
      eventType === "practice" || eventType === "activity"
        ? new mongoose.Types.ObjectId(game.myTeam)
        : {
          $in: game.teams.map((team) => new mongoose.Types.ObjectId(team.teamid)),
        };

    const allTeamMembers = await getTeamRolesToSendPN(condition, {
      $filter: {
        input: "$notificationPreferences",
        as: "setting",
        cond: {
          $eq: ["$$setting.pnType", eventType == "game" ? "events_game" : "events"],
        },
      },
    });
    if (allTeamMembers.length < 1) {
      return;
    }
    let updatedEarliestData, updatedNewData;
    if (eventType == "practice" || eventType == "activity") {
      const notificationSendedTokens = new Set();
      for (const member of allTeamMembers) {
        //This will convert all saved date's according to user timezone.
        updatedEarliestData = utcToGmtConvert(
          game.timestampDate,
          game.startTimestamp,
          game.endTimestamp,
          member.timezone?.value
        );

        //This will convert all newly updated date's according to user timezone.
        if (type == "update") {
          updatedNewData = utcToGmtConvert(
            updatedDate,
            updatedStartTime,
            updatedEndTime,
            member.timezone?.value
          );
        }

        if (
          (!notificationSendedTokens.has(member.fcmToken) &&
            member.preferenceSetting.length < 1) ||
          (!notificationSendedTokens.has(member.fcmToken) &&
            member.preferenceSetting.length > 0 &&
            member.preferenceSetting[0].isActive)
        ) {
          const messageType = type === "update" ? "update" : "delete";
          const message = makeEventMessage(
            eventType,
            updatedEarliestData,
            updatedNewData,
            messageType,
            member.teamData.name
          );
          const url =
            type === "update"
              ? `allball://event/${req.params.id}/${eventType}`
              : `allball://event/`;

          FcmNotification(
            updatedGame?.pushNotificationMessage ? `${message} ${updatedGame.pushNotificationMessage?.trim()}` : message,
            [member.fcmToken],
            {
              url: url,
              teamId: member.teamId.toString(),
              pnType: "events",
              eventType,
              eventId: req.params.id ? req.params.id : "",
              profileId: member.profileId.toString(),
            }
          );
          notificationSendedTokens.add(member.fcmToken);
        }
      }
    } else {
      // practice game notification
      const teamOneFcmTokens = new Set();
      const teamTwoFcmTokens = new Set();
      for (let member of allTeamMembers) {
        //This will convert all saved date according to user timezone.
        updatedEarliestData = utcToGmtConvert(
          game.timestampDate,
          game.startTimestamp,
          game.endTimestamp,
          member.timezone?.value
        );

        //This will convert all newly updated date's according to user timezone.
        if (type == "update") {
          updatedNewData = utcToGmtConvert(
            updatedDate,
            updatedStartTime,
            updatedEndTime,
            member.timezone?.value
          );
        }
        const isTeamOneMember =
          game.teams[0].teamid.toString() === member.teamId.toString();
        const teamTokens = isTeamOneMember
          ? teamOneFcmTokens
          : teamTwoFcmTokens;

        if (
          (!teamTokens.has(member.fcmToken) &&
            member.preferenceSetting.length < 1) ||
          (!teamTokens.has(member.fcmToken) &&
            member.preferenceSetting.length > 0 &&
            member.preferenceSetting[0].isActive)
        ) {
          const eventTypeMessage = makeEventMessage(
            eventType,
            updatedEarliestData,
            updatedNewData,
            type === "update" ? "update" : "delete",
            member.teamData.name
          );

          FcmNotification(eventTypeMessage, [member.fcmToken], {
            url:
              type === "update"
                ? `allball://event/${req.params.id}/${eventType}`
                : `allball://event/`,
            teamId: member.teamId.toString(),
            pnType: "events",
            eventType,
            eventId: req.params.id ? req.params.id : "",
            profileId: member.profileId.toString(),
          });
          teamTokens.add(member.fcmToken);
        }
      }
    }
    return;
  } catch (err: any) {
    logger.error(`coachEvent.controller.sendPN: internal error`, {
      err,
    });
    throw new Error(err);
  }
}

let getGuardians = async (recipient: string, eventType: string) => {
  try {
    let guardians = await ProfileModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(recipient),
          isDelete: false,
        },
      },
      {
        $project: {
          _id: 1,
          relatedProfile: {
            $filter: {
              input: "$relatedProfile",
              as: "profile",
              cond: {
                $eq: ["$$profile.relationship", "Guardian"],
              },
            },
          },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "relatedProfile._id",
          foreignField: "_id",
          as: "parentData",
          pipeline: [
            {
              $match: {
                isDelete: false
              }
            },
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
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
                                  $eq: ["$$setting.pnType", eventType == "game" ? "events_game" : "events"],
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
                      fcmToken: 1,
                      timezone: 1,
                      preferenceSetting: {
                        $ifNull: ["$setting.preferenceSetting", [{ isActive: true }]],
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                fcmToken: {
                  $ifNull: ["$accountData.fcmToken", ""],
                },
                timezone: {
                  $ifNull: ["$accountData.timezone", DEFAULT_TIMEZONE_OBJECT],
                },
                preferenceSetting: {
                  $ifNull: ["$accountData.preferenceSetting", []],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$parentData",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);

    return guardians;
  } catch (err: any) {
    logger.error(err);
    throw new Error(err);
  }
};

let pendingRSVPmembers = async (table: string, role: string, condition: mongoose.FilterQuery<any>, userId: string, eventType: string) => {
  try {
    let roles;
    if (role == "coach") {
      roles = ["coach", "manager", "assistantCoach", "programManager"]
    } else {
      roles = [role]
    };
    let pipeline = [
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teamInvite",
          foreignField: "_id",
          as: "teamRole",
          pipeline: [
            {
              $match: {
                role: { $in: roles },
                profileId: { $ne: new mongoose.Types.ObjectId(userId) },
              },
            },
            {
              $project: {
                profileId: 1,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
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
                                        $eq: ["$$setting.pnType", eventType == "game" ? "events_game" : "events"],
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
                            timezone: 1,
                            fcmToken: 1,
                            preferenceSetting: {
                              $ifNull: ["$setting.preferenceSetting", [{ isActive: true }]],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      timezone: {
                        $ifNull: [
                          "$accountData.timezone",
                          DEFAULT_TIMEZONE_OBJECT,
                        ],
                      },
                      fcmToken: { $ifNull: ["$accountData.fcmToken", ""] },
                      preferenceSetting: {
                        $ifNull: ["$accountData.preferenceSetting", []],
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
                preserveNullAndEmptyArrays: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamRole",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          _id: 1,
          recipient: "$teamRole.profileId",
          teamId: 1,
          profileData: "$teamRole.profileData",
        },
      },
    ];

    let getEventPendingInvites = [];

    if (table == "GameInvite") {
      getEventPendingInvites = await GameInvite.aggregate(pipeline);
      return getEventPendingInvites;
    }

    getEventPendingInvites = await coachEventInvite.aggregate(pipeline);

    return getEventPendingInvites;
  } catch (err: any) {
    logger.error(err);
    throw new Error(err);
  }
};

const makePendingRsvpMessage = (data: any) => {
  const {
    coachNamePrefix,
    eventType,
    firstName,
    lastName,
    currentDate,
    startTime,
    type,
    teamName,
    divisionName,
  } = data;

  const commonText = `${coachNamePrefix} wants to know if ${capitalizeFirstLetter(firstName)} ${capitalizeFirstLetter(lastName)} can make it to the ${eventType} on ${currentDate} at ${moment(
    startTime
  ).format("h:mm a")}. Tap here to RSVP right now!”`;
  switch (type) {
    case "practice":
      return commonText;
    case "division":
      return `${teamName} - ${divisionName}: ${commonText}`;
    default:
      return `${teamName}: ${commonText}`;
  }
};
/**
 * @method sendSmsToPendingRsvpMembers
 * @description Send sms & PN to pending event rsvp into application
 * @returns {Object}
 */
export const sendPnToPendingRsvpMembers = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let getEventPendingInvites, getEvent;
    let data = req.body;
    //team coach
    const getTeamCoachs = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new mongoose.Types.ObjectId(data.teamId),
          role: "coach",
          status: "Accepted",
          isDeleted: false,
        },
      },
      {
        $project: {
          profileId: 1,
          role: 1,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "user",
          pipeline: [
            {
              $project: {
                firstName: 1,
                lastName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$user",
          preserveNullAndEmptyArrays: true,
        },
      },
    ]);
    const getTeamCoach = getTeamCoachs[0];

    //If team does not have coach, then sending logged in user name in text message.
    const loggedInProfile = await ProfileModel.findById(req.user.id).lean();
    const coachNamePrefix = getTeamCoach
      ? `Coach ${capitalizeFirstLetter(getTeamCoach.user.firstName) +
      " " +
      capitalizeFirstLetter(getTeamCoach.user.lastName)
      }`
      : `${capitalizeFirstLetter(loggedInProfile.firstName) +
      " " +
      capitalizeFirstLetter(loggedInProfile.lastName)
      }`;

    if (data.eventType == "practice" || data.eventType == "activity") {
      //get event for date & time
      getEvent = await coachEvent
        .findById(data.eventId)
        .lean()
        .select(["date", "startTime", "timestampDate", "startTimestamp"]);

      if (!getEvent) {
        return sendResponse(res, false, 400, "Coach event not found.");
      }

      const matchCond = {
        coachEvent: new mongoose.Types.ObjectId(data.eventId),
        status: "Maybe",
      };
      getEventPendingInvites = await pendingRSVPmembers(
        "coachEventInvite",
        data.role,
        matchCond,
        req.user.id,
        data.eventType,
      );

      const notificationSendedTokens: string[] = [];
      for (let invite of getEventPendingInvites) {
        //change UTC saved date according to user timezone and send PN
        let currentDate = utcToGmtConvertSingleDate(
          getEvent.timestampDate,
          invite.profileData.timezone.value
        );

        let startTime = utcToGmtConvertSingleDate(
          getEvent.startTimestamp,
          invite.profileData.timezone.value
        );

        currentDate = moment(currentDate).format("MM-DD-YY");

        const Message = makePendingRsvpMessage({
          coachNamePrefix,
          eventType: data.eventType,
          firstName: invite.profileData.firstName,
          lastName: invite.profileData.lastName,
          currentDate,
          startTime,
          type: "practice",
        });

        if (
          (invite.profileData.fcmToken && !notificationSendedTokens.includes(invite.profileData.fcmToken) &&
            invite.profileData.preferenceSetting[0].isActive)
        ) {
          FcmNotification(Message, [invite.profileData.fcmToken], {
            url: `allball://event/${data.eventId}/${data.eventType}`,
            teamId: data.teamId.toString(),
            pnType: "events",
            eventType: data.eventType,
            eventId: data.eventId.toString(),
            profileId: invite.profileData._id.toString(),
          });
          notificationSendedTokens.push(invite.profileData.fcmToken);
        }
        //sending PN to guardians
        const guardiansFcmToken: string[] = [];
        const guardians = await getGuardians(invite.recipient, data.eventType);

        for (const guardian of guardians) {
          if (
            (guardian.parentData.fcmToken && !guardiansFcmToken.includes(guardian.parentData.fcmToken) &&
              guardian.parentData.preferenceSetting[0].isActive)
          ) {
            //change UTC saved date according to user timezone and send PN
            let currentDate = utcToGmtConvertSingleDate(
              getEvent.timestampDate,
              guardian.parentData.timezone.value
            );

            const startTime = utcToGmtConvertSingleDate(
              getEvent.startTimestamp,
              guardian.parentData.timezone.value
            );

            currentDate = moment(currentDate).format("MM-DD-YY");

            const guardianMessage = makePendingRsvpMessage({
              coachNamePrefix,
              eventType: data.eventType,
              firstName: invite.profileData.firstName,
              lastName: invite.profileData.lastName,
              currentDate,
              startTime,
              type: "practice",
            });

            FcmNotification(guardianMessage, [guardian.parentData.fcmToken], {
              url: `allball://event/${data.eventId}/${data.eventType}`,
              teamId: data.teamId.toString(),
              pnType: "events",
              eventType: data.eventType,
              eventId: data.eventId.toString(),
              profileId: guardian.parentData._id.toString(),
            });
            guardiansFcmToken.push(guardian.parentData.fcmToken);
          }
        }
      }
    } else {
      getEvent = await ScheduleGames.findById(data.eventId)
        .lean()
        .select([
          "date",
          "startTime",
          "teams",
          "divisionid",
          "timestampDate",
          "startTimestamp",
        ]);

      if (!getEvent) {
        return sendResponse(res, false, 400, "Game event not found.");
      }

      const matchCond = {
        calendarEventId: new mongoose.Types.ObjectId(data.eventId),
        status: "Maybe",
      };
      const getEventPendingInvites = await pendingRSVPmembers(
        "GameInvite",
        data.role,
        matchCond,
        req.user.id,
        data.eventType,
      );

      const division = await DivisionModel.findById(getEvent.divisionid).lean();
      const notificationSendedTokens: string[] = [];
      for (const invite of getEventPendingInvites) {
        let currentDate, startTime;
        const team = await TeamModel.findById(invite.teamId).lean();
        //change UTC saved date according to user timezone and send PN
        currentDate = utcToGmtConvertSingleDate(
          getEvent.timestampDate,
          invite.profileData.timezone.value
        );

        startTime = utcToGmtConvertSingleDate(
          getEvent.startTimestamp,
          invite.profileData.timezone.value
        );

        currentDate = moment(currentDate).format("MM-DD-YY");
        const Message = division
          ? makePendingRsvpMessage({
            coachNamePrefix,
            eventType: data.eventType,
            firstName: invite.profileData.firstName,
            lastName: invite.profileData.lastName,
            currentDate,
            startTime,
            type: "division",
            teamName: team.name,
            divisionName: division.divisionName,
          })
          : makePendingRsvpMessage({
            coachNamePrefix,
            eventType: data.eventType,
            firstName: invite.profileData.firstName,
            lastName: invite.profileData.lastName,
            currentDate,
            startTime,
            type: "",
            teamName: team.name,
          });

        if (
          (invite.profileData.fcmToken && !notificationSendedTokens.includes(invite.profileData.fcmToken) &&
            invite.profileData.preferenceSetting[0].isActive)
        ) {
          FcmNotification(Message, [invite.profileData.fcmToken], {
            url: `allball://event/${data.eventId}/${data.eventType}`,
            teamId: data.teamId.toString(),
            pnType: "events",
            eventType: data.eventType,
            eventId: data.eventId.toString(),
            profileId: invite.profileData._id.toString(),
          });
          notificationSendedTokens.push(invite.profileData.fcmToken);
        }

        //sending PN to guardians
        const guardiansFcmToken: string[] = [];
        const guardians = await getGuardians(invite.recipient, data.eventType);

        for (const guardian of guardians) {
          if (
            (guardian.parentData.fcmToken && !guardiansFcmToken.includes(guardian.parentData.fcmToken) &&
              guardian.parentData.preferenceSetting[0].isActive)
          ) {
            //change UTC saved date according to user timezone and send PN
            let currentDate = utcToGmtConvertSingleDate(
              getEvent.timestampDate,
              guardian.parentData.timezone.value
            );

            let startTime = utcToGmtConvertSingleDate(
              getEvent.startTimestamp,
              guardian.parentData.timezone.value
            );

            currentDate = moment(currentDate).format("MM-DD-YY");
            const guardianMessage = division
              ? makePendingRsvpMessage({
                coachNamePrefix,
                eventType: data.eventType,
                firstName: invite.profileData.firstName,
                lastName: invite.profileData.lastName,
                currentDate,
                startTime,
                type: "division",
                teamName: team.name,
                divisionName: division.divisionName,
              })
              : makePendingRsvpMessage({
                coachNamePrefix,
                eventType: data.eventType,
                firstName: invite.profileData.firstName,
                lastName: invite.profileData.lastName,
                currentDate,
                startTime,
                type: "",
                teamName: team.name,
              });

            FcmNotification(guardianMessage, [guardian.parentData.fcmToken], {
              url: `allball://event/${data.eventId}/${data.eventType}`,
              teamId: data.teamId.toString(),
              pnType: "events",
              eventType: data.eventType,
              eventId: data.eventId.toString(),
              profileId: guardian.parentData._id.toString(),
            });
            guardiansFcmToken.push(guardian.parentData.fcmToken);
          }
        }

      }
    }
    return sendResponse(res, true, 200, "Notifications sent successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const createEvents = async (req: ValidatedRequest, res: Response) => {
  try {
    let teamId = new mongoose.Types.ObjectId("636b5be78d7e12217ab69147");
    let userIds = [
      {
        profileId: new mongoose.Types.ObjectId("63a96ef6d97ba9ccec903fe2"),
        role: "player",
      },
    ];
    createAllInvitationsForTeamInvite(req, teamId, userIds);
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};

const getStaffRegisterLeaguesCount = async (req: ValidatedRequest, res: Response, condition: any) => {
  try {
    let myLeagues = await EventModel.aggregate([
      {
        $match: {
          isDeleted: false,
          status: "active",
          ...condition
        },
      },
      {
        $lookup: {
          from: "eventinvites",
          let: { eventID: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffId", new mongoose.Types.ObjectId(req.user.id as string)],
                    },
                    {
                      $eq: ["$eventId", "$$eventID"],
                    },
                    {
                      $eq: ["$rsvp", "registered"],
                    },
                  ],
                },
              },
            },
          ],
          as: "registrationData",
        },
      },
      {
        $unwind: {
          path: "$registrationData",
        },
      },
      {
        $project: {
          endDateTimezone: 1,
          logo: 1,
        },
      },
    ]);

    return myLeagues;
  } catch (err: any) {
    logger.error(err);
    return sendResponse(res, true, 500, "Internal Server Error", err);
  }
};

/**
 * @method getHomePageDetails
 * @description Get Home Page into application
 * @returns {Object}
 */
export const getHomePageDetails = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let getGames = [];
    let getEvents = [];
    let pendingShiftCount = 0;
    const getUser = await ProfileModel.findById(req.user.id);
    if (!getUser) return sendResponse(res, false, 404, "User not found.");
    //save req user version
    await UserApiVersion.create({
      userId: getUser.accountId,
      apiVersion: req.baseUrl,
    });
    // my invitations
    let invitaions = await TeamRoleModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              { $eq: ["$mobileNumber", req.user.phone] },
              { $eq: ["$status", "Pending"] },
              { $eq: ["$isDeleted", false] },
            ],
          },
        },
      },
      {
        $project: {
          teamId: 1,
          mobileNumber: 1,
          status: 1,
          role: 1,
        },
      },
    ]);

    let staffInvites = await StaffEventInvite.aggregate([
      {
        $lookup: {
          from: "profiles",
          localField: "staffId",
          foreignField: "_id",
          as: "profileData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    "$accountId",
                    new mongoose.Types.ObjectId(getUser.accountId),
                  ],
                },
              },
            },
          ],
        },
      },
      { $match: { profileData: { $ne: [] } } },
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$rsvp", "invited"],
              },
              // {
              //   $eq: ["$staffId", mongoose.Types.ObjectId(req.user.id)],
              // },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "events",
          let: {
            eventId: "$eventId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$_id", "$$eventId"],
                    },
                    {
                      $gte: ["$endDateTimezone", new Date(updatedDate)],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                name: 1,
              },
            },
          ],
          as: "gameData",
        },
      },
      { $match: { gameData: { $ne: [] } } },
      {
        $unwind: {
          path: "$gameData",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);

    // Create an filter to potentially limit event queries by organization
    let eventOrganizationFilter: mongoose.FilterQuery<any> = {};

    // Check if user has a Registered Opportunity list
    // getUser contains authenticated user information
    if (getUser.registeredOrganizations?.length > 0) {
      const registeredOrganizationIds = getUser.registeredOrganizations.map(
        (org: any) => org.id
      );

      const relatedOrganizations = await OrganizationModel.find({
        _id: { $in: registeredOrganizationIds },
      })
        .lean()
        .select(["exclusiveMarketingStatus"]);

      let allOrgsAreExclusive = true;
      for (const organization of relatedOrganizations) {
        if (organization.exclusiveMarketingStatus === "Non-exclusive") {
          allOrgsAreExclusive = false;
          break;
        }
      }

      // Since all the registered orgs for this user are exclusive,
      // limit the events we will return to those related to these orgs
      if (allOrgsAreExclusive) {
        eventOrganizationFilter.organizationid = {
          $in: registeredOrganizationIds,
        };
      }
    } else {
      // If the user has no registered organizations then we do not want to show any events yet
      // This filter will cause the event query to not return anything since it doesn't match the ID format
      eventOrganizationFilter.organizationid = "111111111111111111111111";
    }

    // All Leagues

    let leagueCondition: mongoose.FilterQuery<any> = {
      isDeleted: false,
      status: "active",
      isAllLeagues: true,
      ...eventOrganizationFilter,
    };

    let newStartDate = moment(updatedDate).add(15, "days");
    let newEndDate = moment(updatedDate).subtract(15, "days");

    leagueCondition.eventMarketingStartDateTimezone = {
      $lte: new Date(newStartDate.toString()),
    };

    leagueCondition.endDateTimezone = {
      $gte: new Date(newEndDate.toString()),
    };

    leagueCondition.isAllLeagues = true;
    let allLeagues = await EventModel.find({ ...leagueCondition })
      .lean()
      .select(["endDateTimezone", "startDateTimezone"]);

    // my Leagues
    let myLeagues: any[] | any = [];
    let myLeaguesLogo = [];
    let checkIfVirtualTeam;
    //added virtual team check to give my league count
    if (req.query.teamId) {
      checkIfVirtualTeam = await TeamModel.findById(req.query.teamId);
      if (checkIfVirtualTeam && checkIfVirtualTeam.organizationAdded == true) {
        myLeagues = await getStaffRegisterLeaguesCount(req, res, {
          endDate: {
            $gte: new Date(newEndDate.toISOString().split("T")[0] + "z"),
          },
        });

        if (req.query.withNewShiftFlow || req.query.withNewShiftFlow == "true") {
          getGames = await StaffShiftModel.aggregate([
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: [
                        "$assignedStaffId",
                        new mongoose.Types.ObjectId(req.user.id),
                      ],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $gte: [
                        "$startDateTime",
                        new Date(
                          utcToZonedTime(new Date(), req.headers.timezone as string)
                        ),
                      ],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventId",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          new mongoose.Types.ObjectId(
                            checkIfVirtualTeam.organizationid
                          ),
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      logo: 1,
                      eventType: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "staffshiftrsvps",
                localField: "_id",
                foreignField: "staffShiftId",
                as: "shiftRSVP",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                    },
                  },
                  {
                    $project: {
                      status: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$shiftRSVP",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                status: { $ifNull: ["$shiftRSVP.status", "Pending"] },
              },
            },
          ]);

          if (getGames.length > 0) {
            for (let Shift of getGames) {
              if (Shift.status == "Pending") {
                ++pendingShiftCount;
              }
            }
          }
        } else {
          getGames = await ScheduleGameRSVP.aggregate([
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: [
                        "$staffId",
                        new mongoose.Types.ObjectId(req.user.id as string),
                      ],
                    },
                    {
                      $eq: ["$gameStatus", "published"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "schedulegames",
                let: { scheduleDate: "$scheduleDate", eventId: "$eventid" },
                as: "shiftData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$date", "$$scheduleDate"],
                          },
                          {
                            $eq: ["$eventid", "$$eventId"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        eventid: "$eventid",
                        date: "$date",
                      },
                      eventid: {
                        $first: "$eventid",
                      },
                      venueid: {
                        $first: "$venueid",
                      },
                      teams: {
                        $first: "$teams",
                      },
                      date: {
                        $first: "$date",
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "events",
                      localField: "eventid",
                      foreignField: "_id",
                      as: "eventData",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $eq: [
                                "$organizationid",
                                new mongoose.Types.ObjectId(
                                  checkIfVirtualTeam.organizationid
                                ),
                              ],
                            },
                          },
                        },
                        {
                          $project: {
                            name: 1,
                            logo: 1,
                            eventType: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$eventData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
              },
            },
            {
              $match: { shiftData: { $ne: [] } },
            },
            {
              $unwind: { path: "$shiftData" },
            },
            getUpcomingMatchCond(updatedDate),
          ]);

          if (getGames.length > 0) {
            for (let Shift of getGames) {
              if (Shift.status == "Maybe") {
                ++pendingShiftCount;
              }
            }
          }
        }
      } else {
        myLeagues = await EventModel.aggregate([
          {
            $match: {
              isDeleted: false,
              status: "active",
              endDate: {
                $gte: new Date(newEndDate.toISOString().split("T")[0] + "z"),
              },
            },
          },
          {
            $lookup: {
              from: "eventregistrations",
              let: { eventId: "$_id" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: [
                            "$team",
                            new mongoose.Types.ObjectId(
                              req.query.teamId as string
                            ),
                          ],
                        },
                        {
                          $eq: ["$event", "$$eventId"],
                        },
                      ],
                    },
                  },
                },
              ],
              as: "registrationData",
            },
          },
          {
            $unwind: {
              path: "$registrationData",
            },
          },
          {
            $project: {
              endDate: 1,
              endDateTimezone: 1,
              logo: 1,
            },
          },
        ]);
      }

      myLeaguesLogo = myLeagues.map((event: any) => event.logo);
      myLeagues = myLeagues ? myLeagues.length : 0;
    } else {
      myLeagues = 0;
    }
    let condition: mongoose.FilterQuery<any> = {};
    condition.isDeleted = false;
    condition.eventType = { $nin: ["game"] };
    if (req.query.teamId) condition.myTeam = req.query.teamId;
    let loggedInUserTeamInvite = await TeamRoleModel.findOne({
      profileId: req.user.id,
      teamId: req.query.teamId,
      isDeleted: false,
      status: "Accepted",
    });

    condition.date = {
      $gte: new Date(updatedDate),
    };

    getEvents = await coachEvent.aggregate([
      {
        $match: {
          $and: [
            {
              date: {
                $gte: new Date(updatedDate.split("T")[0] + "z"),
              },
            },
            {
              isDeleted: false,
            },
            {
              eventType: { $nin: ["game"] },
            },
            {
              myTeam: new mongoose.Types.ObjectId(req.query.teamId as string),
            },
          ],
        },
      },
      getUpcomingMatchCond(updatedDate),
    ]);

    // eslint-disable-next-line no-unused-vars
    let eventIds = [];
    // eslint-disable-next-line no-unused-vars
    for (let [index, i] of getEvents.entries()) {
      eventIds.push(i._id);
    }
    // finding pending PSVP of my event
    let coachEventInviteCondition: mongoose.FilterQuery<any> = {
      coachEvent: { $in: eventIds },
      // recipient: req.user.id,
      status: "Maybe",
    };
    if (loggedInUserTeamInvite) {
      coachEventInviteCondition.teamInvite = loggedInUserTeamInvite._id;
    }

    let pendingMyEventRSVP = await coachEventInvite.find(
      coachEventInviteCondition
    );

    let publishedGames = await ScheduleGames.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $in: [
                  new mongoose.Types.ObjectId(req.query.teamId as string),
                  "$teams.teamid",
                ],
              },
              {
                $eq: ["$status", "published"],
              },
            ],
          },
        },
      },
      {
        $match: {
          timestampDate: {
            $gte: new Date(updatedDate.split("T")[0] + "z"),
          },
        },
      },
      getUpcomingMatchCond(updatedDate),
    ]);

    let GameRsvps = [];
    let pendingPublishedGameRSVP = 0;
    for (let game of publishedGames) {
      //check for game invitation exist if not create
      if (loggedInUserTeamInvite) {
        let checkRSVP = await GameInvite.findOne({
          calendarEventId: game._id,
          teamInvite: loggedInUserTeamInvite._id,
          teamId: req.query.teamId,
        });

        if (!checkRSVP) {
          // if (loggedInUserTeamInvite) {
          let rsvpObj = {
            recipient: req.user.id,
            calendarEventId: game._id,
            teamId: req.query.teamId,
            teamInvite: loggedInUserTeamInvite._id,
          };
          pendingPublishedGameRSVP++;
          GameRsvps.push(rsvpObj);
          // }
        } else {
          if (checkRSVP.status == "Maybe") {
            pendingPublishedGameRSVP++;
          }
        }
      }
    }
    if (GameRsvps.length > 0) {
      await GameInvite.create(GameRsvps);
    }
    let myEventCounts = publishedGames.length + getEvents.length;
    let myEventsPendingRSVP =
      pendingPublishedGameRSVP + pendingMyEventRSVP.length;

    // Opportunities to play
    const opportunityToPlay = await EventModel.aggregate([
      {
        $match: {
          isDeleted: false,
          status: "active",
          openTo: "Public",
          eventMarketingStartDateTimezone: {
            $lte: new Date(updatedDate.split("T")[0] + "T23:59:59.641Z"),
          },
          eventLateFeeRegistrationDeadlineTimezone: {
            $gte: new Date(updatedDate.split("T")[0] + "Z"),
          },
          ...eventOrganizationFilter,
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "event",
          as: "isRegistered",
          pipeline: [
            {
              $match: {
                team: new mongoose.Types.ObjectId(req.query.teamId as string),
                isDeleted: false,
              },
            },
          ],
        },
      },
      {
        $match: { isRegistered: { $eq: [] } },
      },
    ]);

    let staffCondition = {
      isDeleted: false,
      status: "active",
      // openTo: "Public", //commented to sync OTW list and V6
      $or: [
        {
          isHiringEventStaff: true,
          advertiseEventStaffStartDateTimezone: {
            $lte: new Date(updatedDate.split("T")[0] + "T23:59:59.641Z"),
          }, //new logic
          advertiseEventStaffEndDateTimezone: {
            $gte: new Date(updatedDate.split("T")[0] + "Z"),
          },
        },
        {
          isHiringStaff: true,
          advertiseRefStartDateTimezone: {
            $lte: new Date(updatedDate.split("T")[0] + "T23:59:59.641Z"),
          }, //new logic
          advertiseRefEndDateTimezone: {
            $gte: new Date(updatedDate.split("T")[0] + "Z"),
          },
        },
      ],
    };

    let opportunityToWork = await EventModel.aggregate([
      {
        $match: { ...staffCondition },
      },
      {
        $project: {
          _id: 1,
        },
      },
      {
        $lookup: {
          from: "eventinvites",
          localField: "_id",
          foreignField: "eventId",
          as: "checkStaffRegistered",
          pipeline: [
            {
              $match: {
                staffId: new mongoose.Types.ObjectId(req.user.id),
                rsvp: "registered",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          registeredCount: {
            $size: "$checkStaffRegistered",
          },
        },
      },
      {
        $match: {
          registeredCount: {
            $eq: 0,
          },
        },
      },
    ]);
    const teamIds = req.query.teamIdsForPendingRsvp as string
    if (teamIds) {
      myEventsPendingRSVP = await getUpcomingEventsRsvpCount(teamIds.split(","), req.user.id, updatedDate)
    }

    req.query.userId = req.user.id;
    const teamWiseRsvpData = await getTeamWiseUpcomingEventRsvpCount(req, res, next, updatedDate);
    let result: any = {
      myEvents: myEventCounts,
      opportunityToPlay: opportunityToPlay.length,
      opportunityToWork: opportunityToWork.length,
      myLeagues: myLeagues,
      allLeagues: allLeagues.length,
      pendingInvitations: invitaions.length + staffInvites.length,
      myEventsPendingRSVP,
      myLeaguesLogo,
      teamWiseRsvpData,
    };
    if (checkIfVirtualTeam?.organizationAdded == true) {
      let myEventCounts = publishedGames.length + getEvents.length;
      result = {
        myEvents: myEventCounts,
        opportunityToPlay: opportunityToPlay.length,
        opportunityToWork: opportunityToWork.length,
        myLeagues: myLeagues,
        allLeagues: allLeagues.length,
        pendingInvitations: invitaions.length + staffInvites.length,
        myShifts: getGames.length,
        myEventsPendingRSVP: pendingShiftCount,
        myLeaguesLogo,
        teamWiseRsvpData,
      };
    }

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Home page details fetched successfully.",
        totalRecords: 0,
        data: result
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Home page details fetched successfully.",
      result
    );
  } catch (error) {
    console.log(error)
    logger.error(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description             Create a new coach event into application
 */
export const createCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let homeTeam = false,
      awayTeam = false,
      newTeam,
      gameEntry: any = {},
      result;
    //added to convert 24 hrs time to 12 hrs
    // eslint-disable-next-line no-unused-vars
    const [startTime, startTimeModifier] = req.validated.startTime.split(" ");
    // eslint-disable-next-line no-unused-vars
    const [endTime, endTimeModifier] = req.validated.endTime.split(" ");
    if (!startTimeModifier) {
      req.validated.startTime = moment(req.validated.startTime, [
        "HH:mm",
      ]).format("hh:mm a");
    }

    if (!endTimeModifier) {
      req.validated.endTime = moment(req.validated.endTime, ["HH:mm"]).format(
        "hh:mm a"
      );
    }
    const profileData = await ProfileModel.findOne({ _id: req.user.id });
    req.validated.createdBy = profileData._id;
    req.validated.coachId = profileData._id;
    const checkMemberOfTeam = await TeamRoleModel.findOne({
      profileId: req.user.id,
      teamId: req.validated.myTeam,
      status: "Accepted",
      isDeleted: false,
    });

    if (!checkMemberOfTeam) {
      return sendResponse(res, false, 404, "You have already left the team.");
    }
    const myTeam = await TeamModel.findOne({
      _id: req.validated.myTeam,
    }).lean();

    req.validated.location.type
      ? req.validated.location.type
      : (req.validated.location.type = "Point");

    //handled for temporary basis
    // eslint-disable-next-line no-unused-vars
    let [dateFormat, timeFormat, offsetFormat] =
      req.body.startTimestamp.split(" ");

    if (offsetFormat == "GMT") {
      let startTime = moment(req.body.startTime, ["hh:mm a"]).format("HH:mm");

      req.body.startTimestamp =
        moment(req.body.date).format("YYYY-MM-DD") +
        " " +
        startTime +
        ":00 " +
        req.headers.offset;

      let endTime = moment(req.body.endTime, ["hh:mm a"]).format("HH:mm");

      req.body.endTimestamp =
        moment(req.body.date).format("YYYY-MM-DD") +
        " " +
        endTime +
        ":00 " +
        req.headers.offset;
    }
    //to convert client timestamp date to utc
    req.validated.date = new Date(req.body.startTimestamp).toISOString();

    req.validated.startTimestamp = new Date(
      req.body.startTimestamp
    ).toISOString();
    req.validated.endTimestamp = new Date(req.body.endTimestamp).toISOString();

    req.validated.timestampDate = req.validated.startTimestamp;

    if (req.validated.eventType != "game") {
      result = await coachEvent.create(req.validated);
      await sendCoachInvitations(req, result);
    } else {
      newTeam = await TeamModel.create({
        name: req.validated.opponentTeam,
        forPracticeGame: true,
      });
      req.validated.opponentTeamId = newTeam._id;
      COACH_PRACTICE_GAME_EVENT.name = req.validated.eventName;
      COACH_PRACTICE_GAME_EVENT.location = req.body.location;

      //get user timezone
      COACH_PRACTICE_GAME_EVENT.timezone = req.validated.timezone
        ? req.validated.timezone
        : DEFAULT_TIMEZONE_OBJECT;
      let practiceEvent = await EventModel.create(COACH_PRACTICE_GAME_EVENT);
      let createVenue = await VenueModel.findOneAndUpdate(
        {
          venueName: req.validated.landmarkLocation
            ? req.validated.landmarkLocation
            : "Practice Venue",
          "venueLocation.coordinates": req.body.location.coordinates,
          venueAddress: {
            address: req.validated.address.street,
            city: req.validated.address.city,
            state: req.validated.address.state,
            zipCode: req.validated.address.zip,
            formattedAddress: req.validated.address.formattedAddress
          },
          isDelete: true,
        },
        {
          $set: {
            venueName: req.validated.landmarkLocation
              ? req.validated.landmarkLocation
              : "Practice Venue",
            "venueLocation.coordinates": req.body.location.coordinates,
            venueAddress: {
              address: req.validated.address.street,
              city: req.validated.address.city,
              state: req.validated.address.state,
              zipCode: req.validated.address.zip,
              formattedAddress: req.validated.address.formattedAddress
            },
            isDelete: true,
          },
        },
        { upsert: true, new: true }
      );

      let createCourt = await CourtModel.findOneAndUpdate(
        {
          courtName: req.validated.courtName,
          venueId: createVenue._id,
          isDelete: true,
        },
        {
          $set: {
            courtName: req.validated.courtName,
            venueId: createVenue._id,
            isDelete: true,
          },
        },
        {
          upsert: true,
          new: true,
        }
      );

      let newStaffRequirement = await StaffRequirementModel.create({
        date: req.validated.date,
        eventid: practiceEvent._id,
        courtid: req.body.courtid ? req.body.courtid : createCourt._id,
      });
      //home away now comes from FE parameter

      if (req.validated.homeMyTeam) homeTeam = true;
      else awayTeam = true;

      gameEntry = {
        eventid: practiceEvent._id,
        teams: [
          {
            teamid: req.validated.myTeam,
            home: homeTeam,
          },
          {
            teamid: req.validated.opponentTeamId,
            home: awayTeam,
          },
        ],
        date: req.validated.date,
        timestampDate: req.validated.date,
        startTimestamp: req.validated.startTimestamp,
        endTimestamp: req.validated.endTimestamp,
        timezone: req.validated.timezone,
        timeslot: req.validated.startTime,
        venueid: createVenue._id,
        courtid: req.body.courtid ? req.body.courtid : createCourt._id,
        startTime: req.validated.startTime,
        endTime: req.validated.endTime,
        arrivalTime: req.validated.arrivalTime,
        isPracticeGame: true,
        status: "published",
        teamsDetails: [
          {
            teamId: req.validated.myTeam,
            preGameNotes: req.validated.prePractice
              ? req.validated.prePractice
              : "",
            postGameNotes: req.validated.postPractice
              ? req.validated.postPractice
              : "",
            coachId: req.user.id,
          },
          {
            teamId: newTeam._id,
            preGameNotes: "",
            postGameNotes: "",
          },
        ],
        pairname: "",
        homeMyTeam: req.validated.homeMyTeam,
        eventName: req.validated.eventName,
        publishedOn: new Date(),
        pushNotification: req.validated.pushNotification,
        pushNotificationMessage: req.validated.pushNotificationMessage,
        staffRequirementdetail: newStaffRequirement._id,
        createdBy: req.user.id,
        recurring: req.validated.recurring,
      };

      result = await ScheduleGames.create(gameEntry);
      //added to create game rsvp on create game
      await createPracticeGameInvitations([result]);
    }

    if (req.validated.recurring?.repeat) {
      const availableDays = req.validated.recurring.weekdays;
      const startDate = new Date(req.body.startTimestamp).toISOString();
      //commented becouse it will change end date when changing to UTC
      // const endDate = new Date(req.body.recurring.endDate).toISOString();
      const endDate = req.body.recurring.endDate.split(" ")[0];
      const weeks = req.validated.recurring.weeks;
      if (weeks === 0) {
        return sendResponse(
          res,
          true,
          422,
          "Please enter a valid value, weeks should be greater than 0"
        );
      }
      let arry = [];
      // eslint-disable-next-line no-unused-vars
      let [dateCheck, timeCheck, offset] = req.body.startTimestamp.split(" ");
      for (let day of availableDays) {
        let collect = await transformDate({
          date: startDate,
          offset,
          day,
          step: weeks,
          modifier: "week",
          req: req,
        });
        arry.push(collect);
      }
      const dates: string[] = await generateDateRange(arry, endDate, weeks, "week", "YYYY-MM-DD", req.headers.timezone);
      if (dates.length > 0) {
        // let insertCoachEvent = []
        // eslint-disable-next-line no-unused-vars
        let [date, timestamp] = req.validated.date.split("T");
        // eslint-disable-next-line no-unused-vars
        let [startDate, startTimestamp] =
          req.validated.startTimestamp.split("T");
        // eslint-disable-next-line no-unused-vars
        let [endDate, endTimestamp] = req.validated.endTimestamp.split("T");

        if (
          req.validated.eventType == "practice" ||
          req.validated.eventType == "activity"
        ) {
          for (let singleDate of dates) {
            singleDate = singleDate.split("z")[0] + "T" + timestamp;
            req.validated.date = new Date(singleDate);
            req.validated.timestampDate = new Date(singleDate);
            req.validated.startTimestamp = new Date(
              singleDate.split("T")[0] + "T" + startTimestamp
            );
            req.validated.endTimestamp = new Date(
              singleDate.split("T")[0] + "T" + endTimestamp
            );
            req.validated.parentEvent = result._id;
            //handeled same day event creation, becouse of main event and recurrning event
            if (
              req.validated.timestampDate.toISOString().split("T")[0] !=
              result.timestampDate.toISOString().split("T")[0]
            ) {
              let invites = await coachEvent.create(req.validated);
              sendCoachInvitations(req, invites);
            }
          }
        } else {
          for (let singleDate of dates) {
            singleDate = singleDate.split("z")[0] + "T" + timestamp;
            gameEntry.date = new Date(singleDate);
            gameEntry.timestampDate = new Date(singleDate);
            gameEntry.startTimestamp = new Date(
              singleDate.split("T")[0] + "T" + startTimestamp
            );
            gameEntry.endTimestamp = new Date(
              singleDate.split("T")[0] + "T" + endTimestamp
            );
            gameEntry.parentEvent = result._id;
            //handeled same day event creation, becouse of main event and recurrning event
            if (
              gameEntry.timestampDate.toISOString().split("T")[0] !=
              result.timestampDate.toISOString().split("T")[0]
            ) {
              let gameData = await ScheduleGames.create(gameEntry);
              createPracticeGameInvitations([gameData]);
            }
          }
        }
      }
    }
    //(req.validated.eventType == "game")
    //send push notification to all team members given in myTeam
    if (req.validated.pushNotification == true) {
      let allTeamMembers = await TeamRoleModel.find({
        teamId: req.validated.myTeam,
        profileId: { $ne: req.user.id },
        status: "Accepted",
      }).select(["profileId"]);
      let notificationSendedTokens: string[] = [];
      for (let member of allTeamMembers) {
        let profile = await ProfileModel.findById(member.profileId);
        if (profile) {
          let user = await AccountModel.findById(profile.accountId).select([
            "fcmToken",
          ]);
          if (
            user?.fcmToken &&
            !notificationSendedTokens.includes(user.fcmToken)
          ) {
            notificationSendedTokens.push(user.fcmToken);
          }
        }
      }

      let eventId = result.id;
      if (req.validated.eventType == "game") {
        eventId = result.id;
      }
      if (notificationSendedTokens.length > 0) {
        let defaultMessage = `A new event has been added to ${myTeam.name}'s schedule. Open All Ball now to see more details.`;
        FcmNotification(
          result.pushNotificationMessage
            ? result.pushNotificationMessage
            : defaultMessage,
          notificationSendedTokens,
          {
            url: `allball://event/${eventId}/${req.validated.eventType}`,
            teamId: req.validated.myTeam,
          }
        );
      }
    }
    //result commented in response as previous coachEvent table response is returening in game type also
    return sendResponse(res, true, 200, "Event created successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description             Create a bulk coach event into application
 */
export const createBulkCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let homeTeam = false,
      awayTeam = false,
      newTeam,
      gameEntry: any = {},
      result;
    //added to convert 24 hrs time to 12 hrs
    // eslint-disable-next-line no-unused-vars
    const [startTime, startTimeModifier] = req.validated.startTime.split(" ");
    // eslint-disable-next-line no-unused-vars
    const [endTime, endTimeModifier] = req.validated.endTime.split(" ");
    if (!startTimeModifier) {
      req.validated.startTime = moment(req.validated.startTime, [
        "HH:mm",
      ]).format("hh:mm a");
    }

    if (!endTimeModifier) {
      req.validated.endTime = moment(req.validated.endTime, ["HH:mm"]).format(
        "hh:mm a"
      );
    }
    req.validated.createdBy = req.user.id;
    req.validated.coachId = req.user.id;

    req.validated.location.type
      ? req.validated.location.type
      : (req.validated.location.type = "Point");

    //handled for temporary basis
    // eslint-disable-next-line no-unused-vars
    let [dateFormat, timeFormat, offsetFormat] =
      req.body.startTimestamp.split(" ");

    if (offsetFormat == "GMT") {
      let startTime = moment(req.body.startTime, ["hh:mm a"]).format("HH:mm");

      req.body.startTimestamp =
        moment(req.body.date).format("YYYY-MM-DD") +
        " " +
        startTime +
        ":00 " +
        req.headers.offset;

      let endTime = moment(req.body.endTime, ["hh:mm a"]).format("HH:mm");

      req.body.endTimestamp =
        moment(req.body.date).format("YYYY-MM-DD") +
        " " +
        endTime +
        ":00 " +
        req.headers.offset;
    }

    req.validated.timezone = req.validated.timezone ? req.validated.timezone : {
      value: req.headers.timezone,
      label: `(${req.headers.offset})`,
    };

    for (let team of req.validated.myTeams) {
      //to convert client timestamp date to utc
      req.validated.date = new Date(req.body.startTimestamp).toISOString();
      req.validated.startTimestamp = new Date(
        req.body.startTimestamp
      ).toISOString();
      req.validated.endTimestamp = new Date(
        req.body.endTimestamp
      ).toISOString();

      req.validated.timestampDate = req.validated.startTimestamp;
      req.validated.myTeam = team;
      const myTeam = await TeamModel.findOne({
        _id: req.validated.myTeam,
      }).lean();

      if (req.validated.eventType != "game") {
        result = await coachEvent.create(req.validated);
        await sendCoachInvitations(req, result);
      } else {
        newTeam = await TeamModel.create({
          name: req.validated.opponentTeam,
          forPracticeGame: true,
        });
        req.validated.opponentTeamId = newTeam._id;
        COACH_PRACTICE_GAME_EVENT.name = req.validated.eventName;
        COACH_PRACTICE_GAME_EVENT.location = req.body.location;

        COACH_PRACTICE_GAME_EVENT.timezone = {
          value: req.validated.timezone ? req.validated.timezone.value : req.headers.timezone,
          label: req.validated.timezone ? req.validated.timezone.label : `(${req.headers.offset})`
        };
        let practiceEvent = await EventModel.create(COACH_PRACTICE_GAME_EVENT);
        let createVenue = await VenueModel.findOneAndUpdate(
          {
            venueName: req.validated.landmarkLocation
              ? req.validated.landmarkLocation
              : "Practice Venue",
            "venueLocation.coordinates": req.body.location.coordinates,
            venueAddress: {
              address: req.validated.address.street,
              city: req.validated.address.city,
              state: req.validated.address.state,
              zipCode: req.validated.address.zip,
              formattedAddress: req.validated.address?.formattedAddress,
            },
            isDelete: true,
          },
          {
            $set: {
              venueName: req.validated.landmarkLocation
                ? req.validated.landmarkLocation
                : "Practice Venue",
              "venueLocation.coordinates": req.body.location.coordinates,
              venueAddress: {
                address: req.validated.address.street,
                city: req.validated.address.city,
                state: req.validated.address.state,
                zipCode: req.validated.address.zip,
                formattedAddress: req.validated.address?.formattedAddress,
              },
              isDelete: true,
            },
          },
          { upsert: true, new: true }
        );

        let createCourt = await CourtModel.findOneAndUpdate(
          {
            courtName: req.validated.courtName,
            venueId: createVenue._id,
            isDelete: true,
          },
          {
            $set: {
              courtName: req.validated.courtName,
              venueId: createVenue._id,
              isDelete: true,
            },
          },
          {
            upsert: true,
            new: true,
          }
        );

        let newStaffRequirement = await StaffRequirementModel.create({
          date: req.validated.date,
          eventid: practiceEvent._id,
          courtid: req.body.courtid ? req.body.courtid : createCourt._id,
        });
        //home away now comes from FE parameter

        if (req.validated.homeMyTeam) homeTeam = true;
        else awayTeam = true;

        gameEntry = {
          eventid: practiceEvent._id,
          teams: [
            {
              teamid: req.validated.myTeam,
              home: homeTeam,
            },
            {
              teamid: req.validated.opponentTeamId,
              home: awayTeam,
            },
          ],
          date: req.validated.date,
          timestampDate: req.validated.date,
          startTimestamp: req.validated.startTimestamp,
          endTimestamp: req.validated.endTimestamp,
          timezone: req.validated.timezone,
          timeslot: req.validated.startTime,
          venueid: createVenue._id,
          courtid: req.body.courtid ? req.body.courtid : createCourt._id,
          startTime: req.validated.startTime,
          endTime: req.validated.endTime,
          arrivalTime: req.validated.arrivalTime,
          isPracticeGame: true,
          status: "published",
          teamsDetails: [
            {
              teamId: req.validated.myTeam,
              preGameNotes: req.validated.prePractice
                ? req.validated.prePractice
                : "",
              postGameNotes: req.validated.postPractice
                ? req.validated.postPractice
                : "",
              coachId: req.user.id,
            },
            {
              teamId: newTeam._id,
              preGameNotes: "",
              postGameNotes: "",
            },
          ],
          pairname: "",
          homeMyTeam: req.validated.homeMyTeam,
          eventName: req.validated.eventName,
          publishedOn: new Date(),
          pushNotification: req.validated.pushNotification,
          pushNotificationMessage: req.validated.pushNotificationMessage,
          staffRequirementdetail: newStaffRequirement._id,
          createdBy: req.user.id,
          recurring: req.validated.recurring,
        };

        result = await ScheduleGames.create(gameEntry);
        //added to create game rsvp on create game
        await createPracticeGameInvitations([result]);
      }

      if (req.validated.recurring?.repeat) {
        const availableDays = req.validated.recurring.weekdays;
        const startDate = new Date(req.body.startTimestamp).toISOString();
        //commented becouse it will change end date when changing to UTC
        // const endDate = new Date(req.body.recurring.endDate).toISOString();
        const endDate = req.body.recurring.endDate.split(" ")[0];
        const weeks = req.validated.recurring.weeks;
        if (weeks === 0) {
          return sendResponse(
            res,
            true,
            422,
            "Please enter a valid value, weeks should be greater than 0"
          );
        }
        let arry = [];
        // eslint-disable-next-line no-unused-vars
        let [dateCheck, timeCheck, offset] = req.body.startTimestamp.split(" ");
        for (let day of availableDays) {
          let collect = await transformDate({
            date: startDate,
            offset,
            day,
            step: weeks,
            modifier: "week",
            req: req,
          });
          arry.push(collect);
        }
        const dates = await generateDateRange(arry, endDate, weeks, "week", "YYYY-MM-DD", req.headers.timezone);
        if (dates.length > 0) {
          // let insertCoachEvent = []
          // eslint-disable-next-line no-unused-vars
          let [date, timestamp] = req.validated.date.split("T");
          // eslint-disable-next-line no-unused-vars
          let [startDate, startTimestamp] =
            req.validated.startTimestamp.split("T");
          // eslint-disable-next-line no-unused-vars
          let [endDate, endTimestamp] = req.validated.endTimestamp.split("T");

          if (
            req.validated.eventType == "practice" ||
            req.validated.eventType == "activity"
          ) {
            for (let singleDate of dates) {
              singleDate = singleDate.split("z")[0] + "T" + timestamp;
              req.validated.date = new Date(singleDate);
              req.validated.timestampDate = new Date(singleDate);
              req.validated.startTimestamp = new Date(
                singleDate.split("T")[0] + "T" + startTimestamp
              );
              req.validated.endTimestamp = new Date(
                singleDate.split("T")[0] + "T" + endTimestamp
              );
              req.validated.parentEvent = result._id;
              //handeled same day event creation, becouse of main event and recurrning event
              if (
                req.validated.timestampDate.toISOString().split("T")[0] !=
                result.timestampDate.toISOString().split("T")[0]
              ) {
                let invites = await coachEvent.create(req.validated);
                sendCoachInvitations(req, invites);
              }
            }
          } else {
            for (let singleDate of dates) {
              singleDate = singleDate.split("z")[0] + "T" + timestamp;
              gameEntry.date = new Date(singleDate);
              gameEntry.timestampDate = new Date(singleDate);
              gameEntry.startTimestamp = new Date(
                singleDate.split("T")[0] + "T" + startTimestamp
              );
              gameEntry.endTimestamp = new Date(
                singleDate.split("T")[0] + "T" + endTimestamp
              );
              gameEntry.parentEvent = result._id;
              //handeled same day event creation, becouse of main event and recurrning event
              if (
                gameEntry.timestampDate.toISOString().split("T")[0] !=
                result.timestampDate.toISOString().split("T")[0]
              ) {
                let gameData = await ScheduleGames.create(gameEntry);
                createPracticeGameInvitations([gameData]);
              }
            }
          }
        }
      }
      //(req.validated.eventType == "game")
      //send push notification to all team members given in myTeam
      if (req.validated.pushNotification == true) {
        let allTeamMembers = await getTeamRolesToSendPN({
          teamId: new mongoose.Types.ObjectId(req.validated.myTeam),
          profileId: { $ne: new mongoose.Types.ObjectId(req.user.id) },
          status: "Accepted",
          isDeleted: false,
        }, {
          $filter: {
            input: "$notificationPreferences",
            as: "setting",
            cond: {
              $eq: ["$$setting.pnType", req.validated.eventType == "game" ? "events_game" : "events"],
            },
          },
        })
        let notificationSendedTokens: string[] = [];
        let eventId = result.id;
        for (let member of allTeamMembers) {
          if (
            !notificationSendedTokens.includes(member.fcmToken) && member.preferenceSetting.length < 1 || !notificationSendedTokens.includes(member.fcmToken) && member.preferenceSetting.length > 0 && member.preferenceSetting[0].isActive
          ) {
            let convertedDate = utcToGmtConvert(
              req.validated.timestampDate,
              req.validated.startTimestamp,
              req.validated.endTimestamp,
              member.timezone?.value
            );

            let teamName = capitalizeFirstLetter(myTeam.name);
            if (req.validated.eventType == "game") {
              teamName = `${capitalizeFirstLetter(
                myTeam.name
              )} versus ${capitalizeFirstLetter(req.validated.opponentTeam)}`;
            }
            let defaultMessage = `A new ${capitalizeFirstLetter(
              req.validated.eventType
            )} has been added to your calendar for ${teamName} on ${moment(
              convertedDate.updatedDate
            ).format("MMMM")} ${moment(convertedDate.updatedDate).format(
              "DD"
            )} ${convertedDate.updateStartTime} at ${capitalizeFirstLetter(
              req.validated.address.name
                ? req.validated.address.name
                : req.validated.address.street
            )}.`;
            FcmNotification(
              result.pushNotificationMessage
                ? `${defaultMessage} ${result.pushNotificationMessage?.trim()}` 
                : defaultMessage,
              [member.fcmToken],
              {
                url: `allball://event/${eventId}/${req.validated.eventType}`,
                teamId: req.validated.myTeam,
                pnType: "events",
                eventType: req.validated.eventType,
                eventId,
                profileId: member.profileId.toString(),
              }
            );

            notificationSendedTokens.push(member.fcmToken);
          }
        }
      }
    }
    //result commented in response as previous coachEvent table response is returening in game type also
    return sendResponse(res, true, 200, "Event created successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

async function getDaysBetwwenDates(getUserCalendarStatus: { notificationTimestamp: moment.MomentInput; }) {
  let eventDate = moment(getUserCalendarStatus.notificationTimestamp).format(
    "YYYY-MM-DD"
  );
  let currentDate: any = new Date();
  currentDate = moment(currentDate).format("YYYY-MM-DD");
  const date1 = new Date(eventDate);
  const date2 = new Date(currentDate);
  const diffInTime = date2.getTime() - date1.getTime();
  const diffInDays = diffInTime / (1000 * 3600 * 24);
  return diffInDays;
}

/**
 * @method checkIfEventExistsForTeam
 * @description            check if team exists
 * @returns {Object}
 */
export const checkIfEventExistsForTeam = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const updatedStartDate = new Date(req.body.startTimestamp);
    const updatedEndDate = new Date(req.body.endTimestamp);

    if (!mongoose.Types.ObjectId.isValid(req.body.teamId)) {
      return sendResponse(res, false, 400, "Incorrect teamId.");
    }

    const teamId = new mongoose.Types.ObjectId(req.body.teamId as string);

    const practiceCondition: mongoose.FilterQuery<any> = {
      isDeleted: false,
      myTeam: teamId,
      $and: [
        {
          startTimestamp: {
            $lte: new Date(updatedStartDate),
          },
        },
        {
          endTimestamp: {
            $gte: new Date(updatedEndDate),
          },
        },
      ],
    };

    const gameCondition: mongoose.FilterQuery<any> = {
      "teams.teamid": teamId,
      $and: [
        {
          startTimestamp: {
            $lte: new Date(updatedStartDate),
          },
        },
        {
          endTimestamp: {
            $gte: new Date(updatedEndDate),
          },
        },
      ],
      status: "published",
    };

    if (req.body.type === "update") {
      if (mongoose.Types.ObjectId.isValid(req.body.eventId)) {
        const eventId = new mongoose.Types.ObjectId(req.body.eventId as string);
        practiceCondition._id = {
          $ne: eventId,
        };
        gameCondition._id = {
          $ne: eventId,
        };
      }
    }

    // Check if practice or activity exists
    const checkSameTeamEventCreated = await coachEvent.aggregate([
      {
        $match: { ...practiceCondition },
      },
    ]);

    // Check if game exists
    const getGameEvent = await ScheduleGames.aggregate([
      {
        $match: {
          ...gameCondition,
        },
      },
    ]);

    if (checkSameTeamEventCreated.length > 0 || getGameEvent.length > 0) {
      return sendResponse(res, true, 200, "OK", {
        isEventExists: true,
        message:
          "It looks like your team may have a scheduling conflict. Would you like to proceed?",
      });
    }

    return sendResponse(res, true, 200, "OK", {
      isEventExists: false,
      message: "No events are scheduling together.",
    });
  } catch (error) {
    logger.error(
      "coachEvent.controller.checkIfEventExistsForTeam: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * Get all coach created Events.
 *
 * @param {number} req.query.limit Number of records per page
 * @param {number} req.query.page Page number
 * @returns {Promise<Object>}
 */
export const getAllCoachEvents = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    const page = req.query.page ? parseInt(req.query.page as string) : 1;
    const skipData = limit * (page - 1);

    let pipeline: PipelineStage[],
      eventCount = 0,
      result = [],
      eventTypeFilter = [],
      laterDaysStatus = false;

    const date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let teamIds: mongoose.Types.ObjectId[] = []
    if ((req.query.teamId as string).includes("%2C")) {
      req.query.teamId = (req.query.teamId as string).split("%2C");
    } else {
      req.query.teamId = (req.query.teamId as string).split(",");
    }
    if ((req.query.teamId as string[]).length > 0) {
      teamIds = req.query.teamId.map((id:any) => new mongoose.Types.ObjectId(id));
      req.query.teamInviteId = await getTeamRoleIds(
        teamIds,
        req.user.id
      );
    }

    if (req.query.gameType === "all") {
      eventTypeFilter = ["practice", "activity"];
    } else if (req.query.gameType === "practice") {
      eventTypeFilter = ["practice"];
    } else {
      eventTypeFilter = ["activity"];
    }

    // for multiple teamIds
    const teamCondition = {
      teamId: { $in: teamIds },
      $or: [{ status: "Accepted" }, { status: "Pending" }],
      isDeleted: false,
      role: "player",
    };
    const totalTeamMembers = await TeamRoleModel.countDocuments(teamCondition);
    const userId = req.user.id
    if (req.query.gameType === "all") {
      if (req.query.type === "upcoming") {
        pipeline = await getAllEventPipeline(
          req,
          eventTypeFilter,
          limit,
          skipData,
          updatedDate,
          req.headers.timezone as string,
          teamIds,
          [],
          userId
        ) as PipelineStage[];
      } else {
        pipeline = await getAllEventPastPipeline(
          req,
          eventTypeFilter,
          limit,
          skipData,
          updatedDate,
          req.headers.timezone as string,
          teamIds,
          userId
        ) as PipelineStage[];
      }

      result = await coachEvent.aggregate(pipeline);
      //event count
      const practiceCount = await getAllEventPracticeCount(
        req,
        eventTypeFilter,
        updatedDate,
        teamIds,
      );
      const gameCount = await getAllEventGameCount(req, updatedDate,teamIds,[]);
      eventCount = practiceCount + gameCount;
    }
    // practice type
    else if (
      req.query.gameType === "practice" ||
      req.query.gameType === "activity"
    ) {
      // practice events
      result = await getPracticeEvents(
        req,
        eventTypeFilter,
        skipData,
        limit,
        updatedDate,
        req.headers.timezone as string,
        teamIds,
        userId
      );
      eventCount = result.length ? result[0].totalCount : 0
    }
    // Game type
    else {
      result = await getGameEvents(
        req,
        limit,
        skipData,
        updatedDate,
        req.headers.timezone as string,
        teamIds,
        [],
        userId
      );
      eventCount = result.length ? result[0].totalCount : 0
    }

    await addBracketFieldsToGames(result, {
      deleteBracketFieldAfterwards: true,
    });

    //calculate events calendar parameter
    let notificationTemplate = await NotificationTemplateModel.findOne({
      notificationTitle: "Event calendar reminder",
      deliveryType: "inApp",
    });

    let getUserCalendarStatus;
    if (notificationTemplate) {
      getUserCalendarStatus = await NotificationModel.findOne({
        notificationTemplate: notificationTemplate._id,
        profileId: req.user.id,
      });
    }

    if (getUserCalendarStatus) {
      // for calendar later status
      let days = await getDaysBetwwenDates(getUserCalendarStatus);
      if (days > 7) {
        laterDaysStatus = true;
      }
    }
    const response = {
      // This has previously been in the response with a typo, so we put it
      // in twice for now so that old clients don't break. This can be
      // removed once the clients have been updated.
      totalTeaMembers: totalTeamMembers,
      totalTeamMembers,
      events: result,
      eventsCalendarStatus: getUserCalendarStatus
        ? getUserCalendarStatus.notificationStatus
        : "",
      laterDaysStatus: laterDaysStatus,
    };

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1" || req.route.path == "/getOfflineData/bucket3") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Events fetch successfully.",
        totalRecords: eventCount,
        data: response,
        teamId: req.query.teamId,
        type: req.query.type,
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Events fetch successfully.",
      response,
      eventCount
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const getEventsOfGivenIds = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let updatedTeamIds: mongoose.Types.ObjectId[] = [];
    let multipleTeamInviteIds: mongoose.Types.ObjectId[] = [];

    if (!req.query.eventId) {
      return sendResponse(res, false, 422, "Event Id is required.");
    }

    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team Id is required.");
    }
    let eventIds: string[] = []
    if ((req.query.eventId as string).includes("%2C")) {
      eventIds = (req.query.eventId as string).split("%2C");
    } else {
      eventIds = (req.query.eventId as string).split(",");
    }
    let events = eventIds.map((event) =>
      new mongoose.Types.ObjectId(event)
    );

    if ((req.query.teamId as string).includes("%2C")) {
      req.query.teamId = (req.query.teamId as string).split("%2C");
    } else {
      req.query.teamId = (req.query.teamId as string).split(",");
    }
    if ((req.query.teamId as string[]).length > 0) {
      req.query.teamId.map(async (teamId:any) => {
        updatedTeamIds.push(new mongoose.Types.ObjectId(teamId));
        let currentTeamMember = await TeamRoleModel.findOne({
          teamId: teamId,
          profileId: req.user.id,
          status: "Accepted",
          isDeleted: false,
        });
        if (currentTeamMember) {
          multipleTeamInviteIds.push(currentTeamMember._id as mongoose.Types.ObjectId);
        }
      });
    }
    req.query.teamId = updatedTeamIds as unknown as string[];
    req.query.teamInviteId = multipleTeamInviteIds as unknown as string[];

    //commented becouse of we are getting event id so, no need of game type
    const eventTypeFilter = ["practice", "activity"];

    const pipeline: PipelineStage[] = await getAllEventPipelineForChat(
      req,
      events,
      eventTypeFilter,
      limit,
      skipData
    ) as unknown as PipelineStage[];

    const result = await coachEvent.aggregate(pipeline);
    await addBracketFieldsToGames(result, {
      deleteBracketFieldAfterwards: true,
    });
    const response = {
      events: result,
    };
    const eventCount = result[0]?.total ? result[0]?.total : 0;
    return sendResponse(
      res,
      true,
      200,
      "Events fetch successfully.",
      response,
      eventCount
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

// Get team members for offline stat traking in game details
async function getOfflineStatTeamMembers(calendarEventId: string) {
  let pipeline = [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(calendarEventId),
      },
    },
    {
      $project: {
        teams: 1,
        eventid: 1,
      },
    },
    {
      $unwind: {
        path: "$teams",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "teams",
        let: {
          team: "$teams.teamid",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$team"],
              },
            },
          },
          {
            $project: {
              name: 1,
            },
          },
          {
            $lookup: {
              from: "teamroles",
              let: {
                teamId: "$team",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$teamId", "$$team"],
                        },
                        {
                          $eq: ["$role", "guestPlayer"],
                        },
                        {
                          $eq: ["$isDeleted", false],
                        },
                        {
                          $eq: [
                            "$calendarEventId",
                            new mongoose.Types.ObjectId(calendarEventId),
                          ],
                        },
                        {
                          $in: [
                            "$status",
                            ["Accepted", "Pending"]
                          ]
                        }
                      ],
                    },
                  },
                },
                {
                  $project: {
                    _id: 1,
                    name: { $ifNull: ["$name", ""] },
                    jersey: { $ifNull: ["$jersey", ""] },
                    profileImage: { $ifNull: ["$profileImage", ""] },
                  },
                },
              ],
              as: "guestPlayers",
            },
          },
          {
            $lookup: {
              from: "teamroles",
              let: {
                teamId: "$team",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$teamId", "$$team"],
                        },
                        {
                          $eq: ["$role", "player"],
                        },
                        {
                          $eq: ["$isDeleted", false],
                        },
                        {
                          $in: [
                            "$status",
                            ["Accepted", "Pending"]
                          ]
                        }
                      ],
                    },
                  },
                },
                {
                  $project: {
                    _id: 1,
                    jersey: 1,
                    name: 1,
                    profileId: 1,
                  },
                },
                {
                  $lookup: {
                    from: "profiles",
                    localField: "profileId",
                    foreignField: "_id",
                    as: "profileData",
                  },
                },

                {
                  $unwind: {
                    path: "$profileData",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    _id: 1,
                    jersey: 1,
                    profileImage: {
                      $ifNull: ["$profileData.profileImage", ""],
                    },
                    name: {
                      $ifNull: [
                        {
                          $concat: [
                            "$profileData.firstName",
                            " ",
                            "$profileData.lastName",
                          ],
                        },
                        "$name",
                      ],
                    },
                  },
                },
              ],
              as: "permanentPlayers",
            },
          },
        ],
        as: "teamsDetails",
      },
    },
    {
      $unwind: {
        path: "$teamDetails",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $group: {
        _id: "$_id",
        teamsData: {
          $push: {
            $arrayElemAt: ["$teamsDetails", 0],
          },
        },
      },
    },
  ];
  const getGameTeamMembers = await ScheduleGames.aggregate(pipeline);
  return getGameTeamMembers;
}

// Get game setting for offline stat traking in game details
async function getDefaultGameSettingForOfflineStat(eventId: mongoose.Types.ObjectId) {
  let gameSettingObj = {};
  let getEventSetting = await EventModel.findById(eventId)
    .lean()
    .select([
      "periods",
      "periodLength",
      "freeThrows",
      "variances",
      "timeouts",
      "fullTimeoutsPer",
      "thirtySecTimeoutsPer",
      "timeoutsPerSpecific",
      "fullTimeoutsPerSpecific",
      "thirtySecTimeoutsPerSpecific",
      "clockStoppage",
      "halftimeLength",
      "shotClock",
      "foulingOut",
      "variancesSec",
      "fullCourtPress",
      "technicalFouls",
    ]);
  if (getEventSetting) {
    gameSettingObj = {
      periodType: getEventSetting.periods,
      periodLength: getEventSetting.periodLength,
      freeThrows: getEventSetting.freeThrows,
      variances: getEventSetting.variances,
      overtimeTimeouts: parseInt(getEventSetting.timeouts),
      fullOverTimeouts: getEventSetting.fullTimeoutsPer,
      thirtySecondOverTimeouts: getEventSetting.thirtySecTimeoutsPer,
      timeoutType: getEventSetting.timeoutsPerSpecific,
      fullTimeouts: getEventSetting.fullTimeoutsPerSpecific,
      thirtySecondTimeouts: getEventSetting.thirtySecTimeoutsPerSpecific,
      clockStoppage: getEventSetting.clockStoppage,
      halftimeLength: getEventSetting.halftimeLength,
      shotClock: getEventSetting.shotClock,
      foulingOut: getEventSetting.foulingOut,
      variancesSec: getEventSetting.variancesSec,
      fullCourtPress: getEventSetting.fullCourtPress,
      technicalFouls: getEventSetting.technicalFouls,
    };
  }

  return gameSettingObj;
}

function combineDateAndTime(dateStr: Object, timeStr: Object) {
  // Combine date and time into a single string
  const combinedStr = `${dateStr} ${timeStr}`;

  // Parse the combined string into a Moment object
  const combinedMoment = moment(combinedStr, 'YYYY-MM-DD HH:mm:ss');

  // Format the result as needed
  return combinedMoment.format(); // Defaults to ISO 8601 format
}

/**
 * @method getCoachEventById
 * @query {objectId} id     Event Id to get Event data
 * @description             Get coach created Event By Id from the application
 * @returns {Object}
 */
export const getCoachEventById = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let laterDaysStatus = false,
      periods;
    if (!req.query.id) {
      return sendResponse(res, false, 422, "Id is required");
    }

    const lookupStatsAsGameSummaryStage: any =
      await getQuarterAndLookupStatsAsGameSummaryStage();
    const pipelineForAllTeamMembers = [
      {
        $match: {
          isDeleted: false,
          status: "Accepted",
        },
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
                name: 1,
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$profile",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: { $ifNull: ["$profile._id", "$_id"] },
          userId: { $ifNull: ["$profile._id", ""] },
          teamRoleId: { $ifNull: ["$_id", ""] },
          teamId: { $ifNull: ["$teamId", ""] },
          name: {
            $ifNull: [
              {
                $concat: ["$profile.firstName", " ", "$profile.lastName"],
              },
              "$name",
            ],
          },
          profileImage: { $ifNull: ["$profile.profileImage", ""] },
          role: 1,
        },
      },
    ];
    if (req.query.gameType == "practice" || req.query.gameType == "activity") {
      const getCoachEventById = await coachEvent.findById(req.query.id).lean();
      if (!getCoachEventById) {
        return sendResponse(res, false, 404, "Coach Event Not Found");
      }
      let currentDate = new Date();

      let result = await coachEvent.aggregate([
        {
          $match: {
            _id: new mongoose.Types.ObjectId(req.query.id as string),
            isDeleted: false,
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "myTeam",
            foreignField: "teamId",
            as: "allTeamMembers",
            pipeline: pipelineForAllTeamMembers,
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "invites",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "userInvites",
                  pipeline: [
                    {
                      $match: {
                        isDeleted: false,
                      },
                    },
                    {
                      $lookup: {
                        from: "profiles",
                        localField: "profileId",
                        foreignField: "_id",
                        as: "profileData",
                        pipeline: [
                          {
                            $project: {
                              name: {
                                $concat: ["$firstName", " ", "$lastName"],
                              },
                              profileImage: 1,
                              _id: 1,
                            },
                          },
                        ],
                      },
                    },
                    {
                      $unwind: {
                        path: "$profileData",
                        preserveNullAndEmptyArrays: true,
                      },
                    },
                    {
                      $project: {
                        teamId: 1,
                        name: { $ifNull: ["$profileData.name", "$name"] },
                        profileImage: {
                          $ifNull: ["$profileData.profileImage", ""],
                        },
                        userId: { $ifNull: ["$profileData._id", ""] },
                        role: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$userInvites",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  status: { $ifNull: ["$status", ""] },
                  role: { $ifNull: ["$userInvites.role", "$role"] },
                  name: { $ifNull: ["$userInvites.name", ""] },
                  profileImage: { $ifNull: ["$userInvites.profileImage", ""] },
                  reason: { $ifNull: ["$reason", ""] },
                  _id: { $ifNull: ["$userInvites.userId", ""] },
                  teamId: "$userInvites.teamId",
                  userId: { $ifNull: ["$userInvites.userId", ""] },
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "eventInviteData",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        isDeleted: false,
                      },
                    },
                    {
                      $project: {
                        role: 1,
                        profileId: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  userId: {
                    $ifNull: ["$teamRole.profileId", "$teamRole._id"],
                  },
                  role: "$teamRole.role",
                  status: 1,
                  reason: {
                    $ifNull: ["$reason", ""],
                  },
                },
              },
              {
                $group: {
                  _id: {
                    userId: "$userId",
                    role: "$role",
                  },
                  coachInviteId: {
                    $first: "$_id",
                  },
                  userId: {
                    $first: "$userId",
                  },
                  role: {
                    $first: "$role",
                  },
                  status: {
                    $first: "$status",
                  },
                  reason: {
                    $first: "$reason",
                  },
                },
              },
              {
                $project: {
                  _id: "$coachInviteId",
                  userId: 1,
                  role: 1,
                  status: 1,
                  reason: 1,
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "coachId",
            foreignField: "_id",
            as: "coachId",
            pipeline: [
              {
                $project: {
                  name: { $concat: ["$firstName", " ", "$lastName"] },
                  profileImage: { $ifNull: ["$profileImage", ""] },
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$coachId",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "createdBy",
            foreignField: "_id",
            as: "gameCreatorDetails",
            pipeline: [
              {
                $project: {
                  name: 1,
                }
              }
            ]
          }
        },
        {
          $unwind: {
            path: "$gameCreatorDetails",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            eventName: "$eventName",
            eventLogo: { $ifNull: ["$eventLogo", ""] },
            eventId: "$_id",
            gameCreatorName: "$gameCreatorDetails.name",
            rsvpReasons: RSVP_REASONS,
          },
        },
      ]);
      result[0].pushNotificationMessage
        ? result[0].pushNotificationMessage
        : "";
      result[0].currentDate = currentDate;

      //event calendar
      let notificationTemplate = await NotificationTemplateModel.findOne({
        notificationTitle: "Event calendar reminder",
        deliveryType: "inApp",
      }).lean();

      let getUserCalendarStatus;
      if (notificationTemplate) {
        getUserCalendarStatus = await NotificationModel.findOne({
          notificationTemplate: notificationTemplate._id,
          profileId: req.user.id,
        }).lean();
      }

      if (getUserCalendarStatus) {
        // for calendar later status
        let days = await getDaysBetwwenDates(getUserCalendarStatus);
        if (days > 7) {
          laterDaysStatus = true;
        }
      }
      (result[0].eventsCalendarStatus = getUserCalendarStatus
        ? getUserCalendarStatus.notificationStatus
        : ""),
        (result[0].laterDaysStatus = laterDaysStatus);

      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket2" || req.route.path == "/getOfflineData/bucket3") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "Coach event fetch successfully.",
          totalRecords: 0,
          data: result[0]
        };
      }
      return sendResponse(
        res,
        true,
        200,
        "Coach event fetch successfully.",
        result[0]
      );
    }
    const getGameEventById = await ScheduleGames.findById(req.query.id).lean();
    if (!getGameEventById) {
      return sendResponse(res, false, 404, "Game Event Not Found");
    }

    const gameStartDateTime =
      new Date(combineDateAndTime(
        getGameEventById.date.toISOString().split("T")[0],
        moment(getGameEventById.startTime, ["hh:mm a"]).format("HH:mm:ss")
      ));
    const gameEndDateTime =
      new Date(combineDateAndTime(
        getGameEventById.date.toISOString().split("T")[0],
        moment(getGameEventById.endTime, ["hh:mm a"]).format("HH:mm:ss")
      ));

    // The original comment said "to create teamDetails object so update
    // first".
    //
    // Don't do this for bracket games, because we have games with
    // placeholders (i.e. no team ID yet) so it doesn't work.
    //
    // I also don't see why this is a good idea for non-bracket games
    // (this is a getter!) but leaving that behavior alone for now.
    if (!getGameEventById.bracketId && !getGameEventById.teamsDetails?.length) {
      let teamsDetails = [
        { teamId: new mongoose.Types.ObjectId(getGameEventById.teams[0].teamid) },
        { teamId: new mongoose.Types.ObjectId(getGameEventById.teams[1].teamid) },
      ];
      await ScheduleGames.updateOne(
        {
          _id: req.query.id,
        },
        {
          $set: { teamsDetails },
        }
      );
    }
    //game details
    let loggedInUser = await ProfileModel.findById(req.user?.id).lean();
    const gameInviteFilter = loggedInUser?.selectedTeam ? 
      [{
        $match:{
          teamId: new mongoose.Types.ObjectId(
            loggedInUser.selectedTeam as string
          )
        }
      }]:[]
    
    const getScheduleGamePipeline: PipelineStage[] = [
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.id as string),
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teams.teamid",
          foreignField: "teamId",
          as: "allTeamMembers",
          pipeline: pipelineForAllTeamMembers,
        },
      },
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: { teamObj: "$teams", eventId: "$eventid" },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            ...teamRegisteredName(),
            {
              $project: {
                ...projectTeamRegisteredName(),
                logo: 1,
                teamid: "$_id",
                home: "$$teamObj.home",
                score: "$$teamObj.score",
                won: "$$teamObj.won",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teams: {
            $arrayElemAt: ["$teams", 0],
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$teams.teamid",
          },
          foreignField:"teamId",
          localField:"teams.teamid",
          pipeline: [
            {
              $match: {
                profileId:new mongoose.Types.ObjectId(req.user?.id as string),
                isDeleted: false
              },
            },
            {
              $project: {
                role: 1,
              },
            },
          ],
          as: "teaminvites",
        },
      },
      {
        $addFields: {
          myTeamRole: {
            $function: {
              body: function (teaminvites: any) {
                if (teaminvites.length == 0) {
                  return "";
                } else if (teaminvites.length > 1) {
                  let roles = ["coach", "programManager"];
                  let role = "";
                  for (let invite of teaminvites) {
                    if (roles.includes(invite.role)) {
                      return invite.role;
                    } else {
                      role = invite.role;
                    }
                  }
                  return role;
                } else {
                  return teaminvites[0].role;
                }
              },
              args: ["$teaminvites"],
              lang: "js",
            },
          },
        },
      },
      {
        $addFields: {
          "teams.loginUserRole": {
            $ifNull: ["$myTeamRole", ""],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          ...makeGroupFirst([
            "eventid",
            "pairname",
            "divisionid",
            "date",
            "timezone",
            "timeslot",
            "timestampDate",
            "startTimestamp",
            "endTimestamp",
            "venueid",
            "courtid",
            "status",
            "autoschedule",
            "teamsDetails",
            "videoUrl",
            "videoUrlStatus",
            "updatedAt",
            ...scheduleGamesModelExhibitionFields,
            ...scheduleGamesModelPlaceholderFields,
            ...scheduleGamesModelTournamentsFields,
          ]),
          isPracticeGame: {
            $first: { $ifNull: ["$isPracticeGame", false] },
          },
          startTime: {
            $first: {
              $ifNull: ["$startTime", ""],
            },
          },
          endTime: {
            $first: {
              $ifNull: ["$endTime", ""],
            },
          },
          recurring: {
            $first: {
              $ifNull: ["$recurring", {}],
            },
          },
          arrivalTime: {
            $first: {
              $ifNull: ["$arrivalTime", "15 minutes before"],
            },
          },
          createdBy: {
            $first: {
              $ifNull: ["$createdBy", ""],
            },
          },
          createdAt: {
            $first: {
              $ifNull: ["$createdAt", ""],
            },
          },
          isGameCompleted: {
            $first: {
              $ifNull: ["$isGameCompleted", false],
            },
          },
          isGameTie: {
            $first: {
              $ifNull: ["$isGameTie", false],
            },
          },
          pushNotification: {
            $first: {
              $ifNull: ["$pushNotification", false],
            },
          },
          pushNotificationMessage: {
            $first: {
              $ifNull: ["$pushNotificationMessage", ""],
            },
          },
          homeMyTeam: {
            $first: {
              $ifNull: ["$homeMyTeam", false],
            },
          },
          eventName: {
            $first: {
              $ifNull: ["$eventName", ""],
            },
          },
          isMobileCoachUpdatedScore: {
            $first: {
              $ifNull: ["$isMobileCoachUpdatedScore", ""],
            },
          },
          allTeamMembers: {
            $first: { $ifNull: ["$allTeamMembers", []] },
          },
        },
      },
      {
        $lookup: {
          from: "gameinvites",
          localField: "_id",
          foreignField: "calendarEventId",
          as: "invitations",
          pipeline: [
            {
              $lookup: {
                from: "teamroles",
                localField: "teamInvite",
                foreignField: "_id",
                as: "teamRole",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                    },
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
                            name: 1,
                            firstName: 1,
                            lastName: 1,
                            profileImage: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$profile",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      _id: { $ifNull: ["$profile._id", "$_id"] },
                      userId: { $ifNull: ["$profile._id", ""] },
                      teamRoleId: { $ifNull: ["$_id", ""] },
                      name: {
                        $ifNull: [
                          {
                            $concat: [
                              "$profile.firstName",
                              " ",
                              "$profile.lastName",
                            ],
                          },
                          "$name",
                        ],
                      },
                      firstName: { $ifNull: ["$profile.firstName", "$name"] },
                      lastName: { $ifNull: ["$profile.lastName", ""] },
                      profileImage: { $ifNull: ["$profile.profileImage", ""] },
                      role: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$teamRole",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                profileImage: {
                  $ifNull: ["$teamRole.profileImage", ""],
                },
                role: { $ifNull: ["$teamRole.role", ""] },
                name: {
                  $ifNull: ["$teamRole.name", ""],
                },
                status: {
                  $ifNull: ["$status", ""],
                },
                reason: {
                  $ifNull: ["$reason", ""],
                },
                teamId: { $ifNull: ["$teamId", ""] },
                _id: { $ifNull: ["$teamRole._id", ""] },
                teamRoleId: { $ifNull: ["$teamRole.teamRoleId", ""] },
                userId: { $ifNull: ["$teamRole.userId", ""] },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "gameinvites",
          localField: "_id",
          foreignField: "calendarEventId",
          as: "eventInviteData",
          pipeline: [
            ...gameInviteFilter,
            {
              $lookup: {
                from: "teamroles",
                localField: "teamInvite",
                foreignField: "_id",
                as: "teamRole",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                    },
                  },
                  {
                    $project: {
                      role: 1,
                      profileId: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$teamRole",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                userId: {
                  $ifNull: ["$teamRole.profileId", "$teamRole._id"],
                },
                role: "$teamRole.role",
                status: 1,
                reason: {
                  $ifNull: ["$reason", ""],
                },
              },
            },
            {
              $group: {
                _id: {
                  userId: "$userId",
                  role: "$role",
                },
                gameInviteId: {
                  $first: "$_id",
                },
                ...makeGroupFirst(["userId", "role", "status", "reason"]),
              },
            },
            {
              $project: {
                _id: "$gameInviteId",
                userId: 1,
                role: 1,
                status: 1,
                reason: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueid",
          pipeline: [
            {
              $project: {
                venueName: {
                  $ifNull: ["$venueName", ""],
                },
                venueAddress: {
                  $ifNull: ["$venueAddress", ""],
                },
                venueLocation: 1,
                venue: "$_id",
                _id: 0,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueid",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "courtid",
          pipeline: [
            {
              $project: {
                courtName: {
                  $ifNull: ["$courtName", ""],
                },
                _id: 1,
                exteriorPhotos: {
                  $ifNull: ["$exteriorPhotos", ""],
                },
                courtFloorPhotos: {
                  $ifNull: ["$courtFloorPhotos", ""],
                },
                gymPhotos: {
                  $ifNull: ["$gymPhotos", ""],
                },
                locationAndParkingInstructions: {
                  $ifNull: ["$locationAndParkingInstructions", ""],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$courtid",
          preserveNullAndEmptyArrays: true,
        },
      },
      //event
      {
        $lookup: {
          from: "events",
          localField: "eventid",
          foreignField: "_id",
          as: "eventid",
          pipeline: [
            {
              $project: {
                location: 1,
                allowPlayerProfilePictures: {
                  $ifNull: ["$allowPlayerProfilePictures", true],
                },
                name: 1,
                logo: 1,
                organizationid: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventid",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          "eventid.location": "$venueid.venueLocation",
        },
      },
      //To check mobile admin access
      {
        $lookup: {
          from: "mobileadmins",
          let: { organizationId: "$eventid.organizationid" },
          foreignField:"organizationId",
          localField:"eventid.organizationid",
          pipeline: [
            {
              $match: {
                isDeleted:false,
                phone:req.user?.phone
              },
            },
          ],
          as: "mobileAdminCheck",
        },
      },
      {
        $addFields: {
          isEventAdminForMobile: {
            $cond: {
              if: {
                $eq: ["$mobileAdminCheck", []],
              },
              then: false,
              else: true,
            },
          },
        },
      },
      //Unwind team details to get seperated data
      {
        $unwind: {
          path: "$teamsDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      //coach details
      {
        $lookup: {
          from: "profiles",
          let: { coachId: "$teamsDetails.coachId" },
          foreignField:"_id",
          localField:"teamsDetails.coachId",
          pipeline: [
            {
              $match: { $expr: { $eq: ["$_id", "$$coachId"] } },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
          as: "teamsDetails.coachId",
        },
      },
      {
        $unwind: {
          path: "$teamsDetails.coachId",
          preserveNullAndEmptyArrays: true,
        },
      },
      //post coach id
      {
        $lookup: {
          from: "profiles",
          let: { coachId: "$teamsDetails.postCoachId" },
          foreignField:"_id",
          localField:"teamsDetails.postCoachId",
          pipeline: [
            {
              $match: { $expr: { $eq: ["$_id", "$$coachId"] } },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
          as: "teamsDetails.postCoachId",
        },
      },
      {
        $unwind: {
          path: "$teamsDetails.postCoachId",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "profiles",
          let: { offensiveId: "$teamsDetails.offensive" },
          foreignField:"_id",
          localField:"teamsDetails.offensive",
          pipeline: [
            {
              $match: { $expr: { $eq: ["$_id", "$$offensiveId"] } },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
          as: "teamsDetails.offensive",
        },
      },
      {
        $unwind: {
          path: "$teamsDetails.offensive",
          preserveNullAndEmptyArrays: true,
        },
      },
      //defensive details
      {
        $lookup: {
          from: "profiles",
          let: { defensiveId: "$teamsDetails.defensive" },
          foreignField:"_id",
          localField:"teamsDetails.defensive",
          pipeline: [
            {
              $match: { $expr: { $eq: ["$_id", "$$defensiveId"] } },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
          as: "teamsDetails.defensive",
        },
      },
      {
        $lookup: {
          from: "videos",
          localField: "_id",
          foreignField: "calendarEventId",
          as: "gameVideos",
        },
      },
      {
        $addFields: {
          videos: {
            $size: "$gameVideos",
          },
        },
      },
      {
        $unwind: {
          path: "$teamsDetails.defensive",
          preserveNullAndEmptyArrays: true,
        },
      },
      //group
      {
        $group: {
          _id: "$_id",
          ...makeGroupFirst([
            "videos",
            "startTimestamp",
            "endTimestamp",
            "eventid",
            "pairname",
            "isEventAdminForMobile",
            "teams",
            "timeslot",
            "venueid",
            "createdAt",
            "courtid",
            "status",
            "invitations",
            "videoUrl",
            "videoUrlStatus",
            "timezone",
            ...scheduleGamesModelExhibitionFields,
            ...scheduleGamesModelPlaceholderFields,
            ...scheduleGamesModelTournamentsFields,
          ]),
          teamsDetails: { $push: "$teamsDetails" },
          date: { $first: "$timestampDate" },
          eventInviteData: { $first: { $ifNull: ["$eventInviteData", []] } },
          isPracticeGame: {
            $first: { $ifNull: ["$isPracticeGame", false] },
          },
          startTime: {
            $first: {
              $ifNull: ["$startTime", ""],
            },
          },
          recurring: {
            $first: {
              $ifNull: ["$recurring", {}],
            },
          },
          endTime: {
            $first: {
              $ifNull: ["$endTime", ""],
            },
          },
          arrivalTime: {
            $first: {
              $ifNull: ["$arrivalTime", "15 minutes before"],
            },
          },
          createdBy: {
            $first: {
              $ifNull: ["$createdBy", ""],
            },
          },
          pushNotificationMessage: {
            $first: {
              $ifNull: ["$pushNotificationMessage", ""],
            },
          },
          isGameCompleted: {
            $first: {
              $ifNull: ["$isGameCompleted", false],
            },
          },
          isGameTie: {
            $first: {
              $ifNull: ["$isGameTie", false],
            },
          },
          pushNotification: {
            $first: {
              $ifNull: ["$pushNotification", false],
            },
          },
          homeMyTeam: {
            $first: {
              $ifNull: ["$homeMyTeam", false],
            },
          },
          eventName: {
            $first: {
              $ifNull: ["$eventName", ""],
            },
          },

          isMobileCoachUpdatedScore: {
            $first: {
              $ifNull: ["$isMobileCoachUpdatedScore", ""],
            },
          },
          divisionid: {
            $first: {
              $ifNull: ["$divisionid", ""],
            },
          },
          allTeamMembers: {
            $first: { $ifNull: ["$allTeamMembers", []] },
          },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "createdBy",
          foreignField: "_id",
          as: "gameCreatorDetails",
          pipeline: [
            {
              $project: {
                name: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$gameCreatorDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "organizations",
          localField: "eventid.organizationid",
          foreignField: "_id",
          as: "organizationDetails",
          pipeline: [
            {
              $project: {
                name: "$nameOfOrganization",
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$organizationDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "staffshifts",
          let: { venue: "$venueid.venue", courtId: "$courtid._id" },
          localField: "eventid._id",
          foreignField: "eventId",
          as: "staffShifts",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$venueId", "$$venue"],
                    },
                    {
                      $eq: ["$subvenueId", "$$courtId"],
                    },
                    {
                      $gte: [new Date(gameStartDateTime), "$startDateTime"],
                    },
                    {
                      $lt: [new Date(gameStartDateTime), "$endDateTime"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "staffshiftrsvps",
                localField: "_id",
                foreignField: "staffShiftId",
                as: "rsvpData",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$rsvpData",
              },
            },
            {
              $project: {
                startDateTime: {
                  $ifNull: ["$rsvpData.proposedStartTime", "$startDateTime"],
                },
                endDateTime: {
                  $ifNull: ["$rsvpData.proposedEndTime", "$endDateTime"],
                },
                status: "$rsvpData.status",
                assignedStaffId: 1,
                staffType: 1,
              },
            },
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $gte: [new Date(gameStartDateTime), "$startDateTime"],
                    },
                    {
                      $lt: [new Date(gameStartDateTime), "$endDateTime"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "assignedStaffId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $project: {
                      name: 1,
                      profileImage: 1,
                      firstName: 1,
                      lastName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
              },
            },
            {
              $project: {
                name: "$profileData.name",
                profileImage: "$profileData.profileImage",
                firstName: "$profileData.firstName",
                lastName: "$profileData.lastName",
                staffType: 1,
                status: 1,
              },
            },
          ],
        },
      },
      lookupStatsAsGameSummaryStage,
      ...lookupBracketStages,
      {
        $project: {
          ...makeSimpleProject([
            "_id",
            "teamsDetails",
            "staffShifts",
            "bracket",
            "eventid",
            "isEventAdminForMobile",
            "pairname",
            "teams",
            "date",
            "startTimestamp",
            "endTimestamp",
            "timeslot",
            "venueid",
            "courtid",
            "status",
            "invitations",
            "videoUrl",
            "eventInviteData",
            "isPracticeGame",
            "startTime",
            "endTime",
            "arrivalTime",
            "createdBy",
            "pushNotificationMessage",
            "isGameCompleted",
            "isGameTie",
            "pushNotification",
            "homeMyTeam",
            "isMobileCoachUpdatedScore",
            "divisionid",
            ...scheduleGamesModelExhibitionFields,
            ...scheduleGamesModelPlaceholderFields,
            ...scheduleGamesModelTournamentsFields,
          ]),
          eventName: { $ifNull: ["$eventid.name", "$eventName"] },
          eventLogo: { $ifNull: ["$eventid.logo", ""] },
          eventId: "$eventid._id",
          timezone: { $ifNull: ["$timezone", {}] },
          videoUrlStatus: {
            $cond: {
              if: {
                $gt: ["$videos", 0],
              },
              then: true,
              else: false,
            },
          },
          gameCreatorName: {
            $ifNull: [
              {
                $cond: {
                  if: {
                    $eq: ["$isPracticeGame", true],
                  },
                  then: "$gameCreatorDetails.name",
                  else: "$organizationDetails.name",
                },
              },
              "",
            ],
          },
          createdAt: 1,
          recurring: 1,
          statRecordStatus: {
            $cond: {
              if: {
                $eq: ["$gameSummary", []],
              },
              then: false,
              else: true,
            },
          },
          allTeamMembers: { $ifNull: ["$allTeamMembers", []] },
        },
      },
      {
        $addFields: {
          rsvpReasons: RSVP_REASONS,
        },
      },
    ];

    const scheduledGames = await ScheduleGames.aggregate(
      getScheduleGamePipeline
    );
    const getGameData = scheduledGames[0];
    await addBracketFieldsToGames([getGameData], {
      deleteBracketFieldAfterwards: true,
      abbreviatedName: true,
    });
    if (!getGameData.eventName) {
      let getEvent = await EventModel.findById(getGameEventById.eventid)
        .lean()
        .select(["name"]);
      getGameData.eventName = getEvent.name;
    }

    //time duration
    let { startTime, endTime } = await getNextHourTimeDuration(
      getGameData.timeslot
    );
    //arrival time
    // let arrivalTime = await getArrivalTime(getGameData.timeslot);
    // getGameData.currentDate = new Date();
    // getGameData.arrivalTime = getGameData.arrivalTime
    //   ? getGameData.arrivalTime
    //   : arrivalTime;
    getGameData.startTime = getGameData.startTime
      ? getGameData.startTime
      : startTime;
    getGameData.endTime = getGameData.endTime ? getGameData.endTime : endTime;

    //event calendar
    let notificationTemplate = await NotificationTemplateModel.findOne({
      notificationTitle: "Event calendar reminder",
      deliveryType: "inApp",
    }).lean();

    let getUserCalendarStatus;
    if (notificationTemplate && req.user?.id) {
      getUserCalendarStatus = await NotificationModel.findOne({
        notificationTemplate: notificationTemplate._id,
        profileId: req.user.id,
      }).lean();
    }

    if (getUserCalendarStatus) {
      // for calendar later status
      let days = await getDaysBetwwenDates(getUserCalendarStatus);
      if (days > 7) {
        laterDaysStatus = true;
      }
    }

    (getGameData.eventsCalendarStatus = getUserCalendarStatus
      ? getUserCalendarStatus.notificationStatus
      : ""),
      (getGameData.laterDaysStatus = laterDaysStatus);

    // Get quarters
    const getEventSetting = await EventModel.findById(getGameEventById?.eventid)
      .lean()
      .select(["periods"]);

    if (getEventSetting?.periods == "4 Quarter") periods = EVENT_QUARTERS;
    else if (getEventSetting?.periods == "1 Period")
      periods = EVENT_QUARTERS_ONE_PERIOD;
    else periods = EVENT_QUARTERS_TWO_HALF;

    getGameData.quartersDetail = periods;

    // Get stat permamnet & temp players
    let getGameTeamMembers = await getOfflineStatTeamMembers(
      req.query.id as string
    );
    getGameData.teamMembers = getGameTeamMembers[0];

    // get game setting for offlineStat
    let defaultGameSetting = await getDefaultGameSettingForOfflineStat(
      getGameEventById?.eventid
    );
    getGameData.defaultGameSetting = defaultGameSetting;

    //get box score keys
    getGameData.headingBoxScoreKeys = await getHeadingBoxLabels();
    getGameData.stats = PLAYER_STATS_SAMPLE_RESPONSE;

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket2" || req.route.path == "/getOfflineData/bucket3" || req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Game event fetch successfully.",
        totalRecords: 0,
        data: getGameData
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Game event fetch successfully.",
      getGameData
    );
  } catch (err: any) {
    logger.error("coachEvent.controller.getCoachEventById: internal error",
      {
        err,
      });
    next(err)
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             Update coach created event into the application
 */
export const updateCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    //added to convert 24 hrs time to 12 hrs
    // eslint-disable-next-line no-unused-vars
    const [startTime, startTimeModifier] = req.validated.startTime.split(" ");
    // eslint-disable-next-line no-unused-vars
    const [endTime, endTimeModifier] = req.validated.endTime.split(" ");
    if (!startTimeModifier) {
      req.validated.startTime = moment(req.validated.startTime, [
        "HH:mm",
      ]).format("hh:mm a");
    }

    if (!endTimeModifier) {
      req.validated.endTime = moment(req.validated.endTime, ["HH:mm"]).format(
        "hh:mm a"
      );
    }
    let newOpponentTeam;
    req.validated.updatedBy = req.user.id;

    req.validated.timezone = req.validated.timezone ? req.validated.timezone : {
      value: req.headers.timezone,
      label: `(${req.headers.offset})`,
    };
    //handled for temporary basis
    // eslint-disable-next-line no-unused-vars
    const [dateFormat, timeFormat, offsetFormat] =
      req.validated.startTimestamp.split(" ");

    if (offsetFormat == "GMT") {
      const startTime = moment(req.validated.startTime, ["hh:mm a"]).format(
        "HH:mm"
      );

      req.validated.startTimestamp =
        moment(req.validated.date).format("YYYY-MM-DD") +
        " " +
        startTime +
        ":00 " +
        req.headers.offset;

      const endTime = moment(req.validated.endTime, ["hh:mm a"]).format(
        "HH:mm"
      );

      req.validated.endTimestamp =
        moment(req.validated.date).format("YYYY-MM-DD") +
        " " +
        endTime +
        ":00 " +
        req.headers.offset;
    }

    //to convert client timestamp date to utc
    req.validated.startTimestamp = new Date(
      req.validated.startTimestamp
    ).toISOString();
    req.validated.endTimestamp = new Date(
      req.validated.endTimestamp
    ).toISOString();
    req.validated.timestampDate = req.validated.date =
      req.validated.startTimestamp;
    const DateCheck = hasInvalidDates({
      timestampDate: req.validated.timestampDate,
      startTimestamp: req.validated.startTimestamp,
      endTimestamp: req.validated.endTimestamp,
    });
    if (DateCheck) {
      throw new Error(`Invalid date found at- ${DateCheck}`);
    }
    let data = req.validated;
    //saved updated date for reference to use furter, as we unset this from data in multiple event updation to not create same date event.
    const timestampDate = req.validated.timestampDate;
    const user = await ProfileModel.findById(req.user.id).lean();

    if (data.eventType == "practice" || data.eventType == "activity") {
      const getEvent = await coachEvent.findOne({ _id: req.params.id }).lean();
      if (!getEvent) return sendResponse(res, false, 404, "Event not found");

      let allEvents: any[] = [];
      if (req.body.updateRecurringEvents) {
        //Check if updated event is parent event or recurring
        let parentEventId = "";
        if (getEvent.parentEvent && getEvent.parentEvent != null) {
          parentEventId = getEvent.parentEvent;
        } else {
          parentEventId = getEvent._id;
        }

        await validateMongoObjectId(parentEventId);
        //Update all upcoming events

        allEvents = await allUpcommingRecurringEvents(
          parentEventId,
          "practice",
          req,
          getEvent.date,
          next
        ) as any[];

        allEvents.push(getEvent._id);
      } else {
        allEvents.push(req.params.id);
      }

      let getAllEvents = await coachEvent
        .find({ _id: { $in: allEvents } })
        .select(["endTimestamp", "startTimestamp", "timestampDate"]);

      //unshift editing event to first position in array to not loose date, timestampDate from data
      getAllEvents.unshift(getEvent);
      for (let event of getAllEvents) {
        //append startTimestamp and endTimestamp according to event date
        data.startTimestamp = appendTimestamp(
          req.body.updateRecurringEvents ? event.timestampDate : req.validated.timestampDate,
          data.startTimestamp
        );

        data.endTimestamp = appendTimestamp(
          req.body.updateRecurringEvents ? event.endTimestamp : req.validated.endTimestamp, //Changed to endTimestamp fron timestampDate, It causing issue if end time change;
          data.endTimestamp
        );

        if (event._id.toString() != getEvent._id.toString()) {
          //delete date from given data to not update same date in all recurring events
          delete data.date;
          delete data.timestampDate;
        }
        await coachEvent.updateOne(
          { _id: event._id },
          {
            $set: data,
          }
        );
      }
      //if resetRSVP true reset all rsvp data
      if (data.resetRsvp) {
        await coachEventInvite.updateMany(
          { coachEvent: { $in: allEvents } },
          {
            $set: {
              status: "Maybe",
              reason: "",
            },
          }
        );
        await createUserCalendarEventsForCoachInvites(allEvents);
      }
      //sending PN
      if (req.validated.pushNotification == true) {
        let updatedEvent = await coachEvent.findOne({ _id: req.params.id });
        await sendPN(
          getEvent,
          data.eventType,
          req,
          data.timestampDate || timestampDate,
          data.startTimestamp,
          data.endTimestamp,
          "update",
          updatedEvent,
          user.selectedTeam
        );
      }
      syncGamesToCalendar(allEvents);
    } else {
      if (!data.opponentTeam)
        return sendResponse(res, false, 404, "opponentTeam is required");
      const getGameEvent = await ScheduleGames.findOne({
        _id: req.params.id,
      }).lean();
      if (!getGameEvent)
        return sendResponse(res, false, 404, "Game Event not found");

      //For opponentTeam
      const getOpponentTeam = await TeamModel.findOne({
        _id: getGameEvent.teams[1].teamid,
      });

      let allEvents: any[] = [];
      if (req.body.updateRecurringEvents) {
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
        ) as any[];

        allEvents.push(getGameEvent._id);
      } else {
        allEvents.push(req.params.id);
      }

      if (getOpponentTeam.name != data.opponentTeam) {
        newOpponentTeam = await TeamModel.create({
          name: data.opponentTeam,
          forPracticeGame: true,
        });

        await ScheduleGames.updateMany(
          {
            _id: { $in: allEvents },
            "teams.teamid": { $in: [getGameEvent.teams[1].teamid] },
          },
          {
            $set: {
              "teams.$.teamid": newOpponentTeam._id,
            },
          }
        );
      }

      syncGamesToCalendar(allEvents);
      //update prePractice

      let getAllEvents = await ScheduleGames.find({
        _id: { $in: allEvents },
      }).select(["endTimestamp", "startTimestamp", "timestampDate"]);

      //unshift editing game to first position in array to not loose date, timestampDate from data
      getAllEvents.unshift(getGameEvent);
      for (let event of getAllEvents) {
        data.startTimestamp = appendTimestamp(
          req.body.updateRecurringEvents ? event.timestampDate : req.validated.timestampDate,
          data.startTimestamp
        );

        data.endTimestamp = appendTimestamp(
          req.body.updateRecurringEvents ? event.endTimestamp : req.validated.endTimestamp,
          data.endTimestamp
        );

        if (event._id.toString() != getGameEvent._id.toString()) {
          //delete date from given data to not update same date in all recurring events
          delete data.date;
          delete data.timestampDate;
        }
        await ScheduleGames.updateOne(
          {
            _id: event._id,
            "teams.teamid": { $in: [getGameEvent.teams[0].teamid] },
          },
          {
            $set: {
              "teamsDetails.$.preGameNotes": data.prePractice,
              ...data,
            },
          }
        );
      }

      // update eventName in event
      if (data.eventName) {
        await EventModel.updateOne(
          {
            _id: getGameEvent.eventid,
          },
          {
            $set: {
              name: data.eventName,
            },
          }
        );
      }
      //update existing court if courtid saved in game
      if (data.eventName && getGameEvent.courtid) {
        await CourtModel.updateOne(
          {
            _id: getGameEvent.courtid,
          },
          {
            $set: {
              courtName: data.courtName,
            },
          }
        );
      }

      // update home away parameter
      await ScheduleGames.updateMany(
        {
          _id: { $in: allEvents },
          "teams.teamid": {
            $in: [new mongoose.Types.ObjectId(getGameEvent.teams[0].teamid as string)],
          },
        },
        {
          $set: { "teams.$.home": data.homeMyTeam ? true : false },
        }
      );
      await ScheduleGames.updateMany(
        {
          _id: { $in: allEvents },
          "teams.teamid": {
            $in: [new mongoose.Types.ObjectId(getGameEvent.teams[1].teamid as string)],
          },
        },
        {
          $set: { "teams.$.home": data.homeMyTeam ? false : true },
        }
      );

      //if resetRSVP true reset all rsvp data for this game event
      if (data.resetRsvp) {
        await GameInvite.updateMany(
          { calendarEventId: { $in: allEvents } },
          {
            $set: {
              status: "Maybe",
              reason: ""
            },
          }
        );
        await createUserCalendarEventsForGameInvites(allEvents);
      }
      syncGamesToCalendar(allEvents);
      //update venue location & address
      if (data.location) {
        let checkVenueLocation = await VenueModel.findOne({
          venueName: data.landmarkLocation,
          isDelete: true,
        })
          .lean()
          .select(["_id", "veneuName"]);

        if (checkVenueLocation) {
          data.address = {
            address: data.address.street,
            city: data.address.city,
            state: data.address.state,
            zipCode: data.address.zip,
            formattedAddress: data.address.formattedAddress
          };
          // let id= "651065d1a04ed88c772e41e2"  //checkVenueLocation?._id
          await VenueModel.updateOne(
            { _id: checkVenueLocation?._id },
            {
              $set: {
                venueName: data.landmarkLocation,
                "venueLocation.coordinates": data.location.coordinates,
                venueAddress: data.address,
              },
            }
          );
        } else {
          checkVenueLocation = await VenueModel.create({
            venueName: data.landmarkLocation,
            "venueLocation.coordinates": data.location.coordinates,
            venueAddress: {
              address: data.address.street,
              city: data.address.city,
              state: data.address.state,
              zipCode: data.address.zip,
              formattedAddress: data.address?.formattedAddress
            },
            isDelete: true,
          });
        }

        await ScheduleGames.updateMany(
          {
            _id: { $in: allEvents },
          },
          {
            $set: { venueid: checkVenueLocation?._id },
          }
        );
      }

      // sync calendars after update
      syncGamesToCalendar(allEvents);
      //sending PN
      if (req.validated.pushNotification == true) {
        let updatedEvent = await ScheduleGames.findOne({ _id: req.params.id });
        await sendPN(
          getGameEvent,
          "game",
          req,
          data.timestampDate || timestampDate,
          data.startTimestamp || data.timeslotTimestamp,
          data.endTimestamp,
          "update",
          updatedEvent,
          user.selectedTeam
        );
      }
    }
    return sendResponse(res, true, 200, "Event updated successfully");
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             Update coach created event into the application
 */
export const updateEventNotes = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let data = req.body;
    const getCoachEvent = await coachEvent.findById(data.eventId);
    if (!getCoachEvent)
      return sendResponse(res, false, 404, "Coach event not found.");

    await coachEvent.updateOne(
      { _id: data.eventId },
      {
        $set: {
          prePractice: data.prePractice
            ? data.prePractice
            : getCoachEvent.prePractice,
          postPractice: data.postPractice
            ? data.postPractice
            : getCoachEvent.postPractice,
        },
      },
      { new: true }
    );
    return sendResponse(res, true, 200, "Notes updated successfully.");
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method deleteCoachEvent
 * @param {objectId} id     Event Id to delete event
 * @description             Delete coach created event into the application
 * @returns {message}
 */
export const deleteCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    await coachEvent.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          isDeleted: true,
        },
      },
      { new: true }
    );
    return sendResponse(res, true, 200, "Event deleted successfully.");
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method acceptCoachEvent
 * @param {objectId} id     Event Id to update data in coach created event
 * @description             player updating coach created event for going into the application
 * @returns {message}
 */
export const acceptCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let userId = req.user.id;
    if (req.body.userId) userId = req.body.userId;
    if (Array.isArray(userId)) {
      await acceptCoachInvitation(req, res, next, userId);
    } else {
      if (req.body.gameType == "practice" || req.body.gameType == "activity") {
        const getCoachEvent = await coachEvent.findById(req.body.eventId);
        if (!getCoachEvent)
          return sendResponse(res, true, 404, "Coach event not found.");

        // Already Accepted User
        let userAlreadyAccepted = await coachEventInvite
          .findOne({
            coachEvent: req.body.eventId,
            recipient: userId,
          })
          .lean();

        //check if alrady has user in not-going or mayBe array
        await coachEvent.findOneAndUpdate(
          { _id: req.body.eventId, "notGoing.id": { $in: userId } },
          { $pull: { notGoing: { id: userId } } }
        );

        await coachEvent.findOneAndUpdate(
          { _id: req.body.eventId, mayBe: { $in: userId } },
          { $pull: { mayBe: userId } }
        );

        if (!userAlreadyAccepted) {
          const createCoachInvite = {
            createdBy: userId,
            recipient: userId,
            invitedBy: userId,
            coachEvent: req.body.eventId,
          };
          await coachEventInvite.create(createCoachInvite);
        }
        await coachEvent.updateOne(
          { _id: req.body.eventId },
          {
            $addToSet: {
              going: userId,
            },
          },
          { new: true }
        );

        await coachEventInvite.findOneAndUpdate(
          {
            coachEvent: req.body.eventId,
            recipient: userId,
          },
          {
            $set: { status: "Going", updatedBy: userId },
          }
        );
        req.body.requestType = "accepted";
        let updatedEvent = await getUpdatedCoachEvent(req);
        return sendResponse(
          res,
          true,
          200,
          "User accepted the event successfully.",
          { coachEvent: updatedEvent[0] }
        );
      }

      let getGameEventById = await GameInvite.findOne({
        calendarEventId: req.body.eventId,
        recipient: userId,
      });
      if (!getGameEventById) {
        return sendResponse(res, false, 404, "Game event invitation not found");
      }
      await GameInvite.updateOne(
        {
          calendarEventId: req.body.eventId,
          recipient: userId,
        },
        {
          $set: {
            calendarEventId: req.body.eventId,
            recipient: userId,
            status: "Going",
            updatedBy: userId,
          },
        }
      );
      req.body.requestType = "accepted";
      let updatedEvent = await getUpdatedCoachEvent(req);
      return sendResponse(
        res,
        true,
        200,
        "User accepted the event successfully.",
        { gameEvent: updatedEvent[0] }
      );
    }
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method rejectCoachEvent
 * @param {objectId} id     Event Id to update data in coach created event
 * @description             player updating coach created event for not-going into the application
 * @returns {message}
 */
export const rejectCoachEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let userId = req.user.id;
    if (req.body.userId) userId = req.body.userId;

    if (Array.isArray(userId)) {
      await declineCoachInvitation(req, res, next, userId);
    } else {
      if (req.body.gameType == "practice" || req.body.gameType == "activity") {
        const getCoachEvent = await coachEvent.findById(req.body.eventId);
        if (!getCoachEvent)
          return sendResponse(res, true, 404, "Coach event not found.");

        //check if alrady has user in going or mayBe array

        await coachEvent.findOneAndUpdate(
          { _id: req.body.eventId, going: { $in: userId } },
          { $pull: { going: userId } }
        );

        await coachEvent.findOneAndUpdate(
          { _id: req.body.eventId, mayBe: { $in: userId } },
          { $pull: { mayBe: userId } }
        );
        let declineObj = {
          id: userId,
          reason: req.body.reason,
        };

        // Check Invite status
        let invite = await coachEventInvite
          .findOne({
            coachEvent: req.body.eventId,
            recipient: userId,
          })
          .lean();

        if (!invite) {
          const createCoachInvite = {
            createdBy: userId,
            recipient: userId,
            invitedBy: userId,
            coachEvent: req.body.eventId,
          };
          await coachEventInvite.create(createCoachInvite);
        }
        await coachEvent.updateOne(
          { _id: req.body.eventId },
          {
            $push: {
              notGoing: declineObj,
            },
          },
          { new: true }
        );

        await coachEventInvite.findOneAndUpdate(
          {
            coachEvent: req.body.eventId,
            recipient: userId,
          },
          {
            $set: {
              status: "Not Going",
              reason: req.body.reason,
              updatedBy: userId,
            },
          }
        );
        req.body.requestType = "declined";
        let updatedEvent = await getUpdatedCoachEvent(req);
        syncGamesToCalendar([req.body.eventId]);

        return sendResponse(
          res,
          true,
          200,
          "User rejected the event invitation successfully.",
          { coachEvent: updatedEvent[0] }
        );
      }
      //decline game invitations
      const getGameEventById = await GameInvite.findOne({
        scheduleId: req.body.eventId,
        recipient: userId,
      });
      if (!getGameEventById) {
        return sendResponse(res, false, 404, "Game event invitation not found");
      }
      await GameInvite.updateOne(
        {
          calendarEventId: req.body.eventId,
          recipient: userId,
        },
        {
          $set: {
            calendarEventId: req.body.eventId,
            recipient: userId,
            status: "Not Going",
            reason: req.body.reason,
            updatedBy: userId,
          },
        }
      );
      req.body.requestType = "declined";
      let updatedEvent = await getUpdatedCoachEvent(req);
      return sendResponse(
        res,
        true,
        200,
        "User rejected the event invitation successfully.",
        { gameEvent: updatedEvent[0] }
      );
    }
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method respondToCoachEvents
 * @param {objectId} id     Event Id to update data in coach created event
 * @description             player updating coach created event for going into the application
 * @returns {message}
 */
export const respondToCoachEvents = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let acceptedIds, rejectedIds;
    if (req.body.acceptedIds) {
      acceptedIds = req.body.acceptedIds;
    }
    if (!Array.isArray(acceptedIds)) {
      return sendResponse(
        res,
        true,
        422,
        "Please send array of accepted userids"
      );
    }

    if (req.body.rejectedIds) {
      rejectedIds = req.body.rejectedIds;
    }

    if (!Array.isArray(rejectedIds)) {
      return sendResponse(
        res,
        true,
        422,
        "Please send array of rejected userids"
      );
    }

    if (rejectedIds.length > 0 && acceptedIds.length < 1) {
      let result = await declineCoachInvitation(req, res, next, rejectedIds);
      if (result !== undefined) {
        const award = (
          result as {
            event: any;
            award: { msg: string; fanPoints: number };
            rsvpDetails: any[];
          }
        ).award;

        const event = (
          result as {
            event: any;
            award: { msg: string; fanPoints: number };
            rsvpDetails: any[];
          }
        ).event;

        const rsvpDetails = (
          result as {
            event: any;
            award: { msg: string; fanPoints: number };
            rsvpDetails: any[];
          }
        ).rsvpDetails;
        syncGamesToCalendar([req.body.eventId])
        return sendResponse(
          res,
          true,
          200,
          "User rejected the event invitation successfully.",
          { event, rsvpDetails },
          0,
          award
        );
      }
    }

    let award = {
      msg: "No fan points earned!",
      fanPoints: 0,
    };
    const checkFanAward = await declineCoachInvitation(
      req,
      res,
      next,
      rejectedIds
    );
    if (checkFanAward) {
      award = (
        checkFanAward as {
          event: any;
          award: { msg: string; fanPoints: number };
        }
      ).award;
    }
    await acceptCoachInvitation(req, res, next, acceptedIds, award);

    syncGamesToCalendar([req.body.eventId])
  } catch (err: any) {
    logger.error(`respondToCoachEvents error: ${err}`);
    next();
  }
};

/**
 * @method undoCoachEventStatus
 * @param {objectId} eventid  Event Id to update data in coach created event
 * @description             Undo the invitation of that user into the application
 * @returns {message}
 */
export const undoCoachEventStatus = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let memberId = req.body.memberId;
    let coachCondition: mongoose.FilterQuery<any> = {},
      coachInviteCondition: mongoose.FilterQuery<any> = {},
      updateEventCondition: mongoose.FilterQuery<any> = {};
    const getCoachEvent = await coachEvent.findById(req.body.eventId);
    if (!getCoachEvent)
      return sendResponse(res, true, 404, "Coach event not found.");

    // Check Invite status
    const checkInvite = await coachEventInvite
      .findOne({
        coachEvent: req.body.eventId,
        recipient: memberId,
      })
      .lean();

    if (!checkInvite)
      return sendResponse(res, false, 400, `The event invitation not found.`);

    if (req.body.newStatus == "Maybe")
      return sendResponse(
        res,
        false,
        400,
        `Please accept or decline the invitation.`
      );

    if (req.body.newStatus == "Going") {
      let declineObj = {
        id: memberId,
      };

      coachCondition.notGoing = declineObj;
      updateEventCondition.going = memberId;
      coachInviteCondition = {
        status: "Going",
        reason: "",
        updatedBy: req.user.id,
      };
    } else if (req.body.newStatus == "Not Going") {
      if (!req.body.reason)
        return sendResponse(res, false, 422, "Declined reason is required.");
      coachCondition.going = memberId;
      updateEventCondition.notGoing = {
        id: memberId,
        reason: req.body.reason,
      };
      coachInviteCondition = {
        status: "Not Going",
        reason: req.body.reason,
        updatedBy: req.user.id,
      };
    }

    await coachEvent.updateOne(
      { _id: req.body.eventId },
      {
        $pull: { ...coachCondition },
      },
      { new: true }
    );

    await coachEvent.updateOne(
      { _id: req.body.eventId },
      {
        $push: { ...updateEventCondition },
      },
      { new: true }
    );

    await coachEventInvite.findOneAndUpdate(
      {
        coachEvent: req.body.eventId,
        recipient: memberId,
      },
      {
        $set: {
          ...coachInviteCondition,
        },
      }
    );
    return sendResponse(
      res,
      true,
      200,
      "User updated the event invitation successfully."
    );
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getCoachGameRules
 * @description                Get Rules for coach events into the application
 * @returns {message}
 */
export const getCoachGameRules = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    return sendResponse(
      res,
      true,
      200,
      "Coach event game rules fetch successfully.",
      COACH_EVENT_GAME_RULES
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

// recurring events
const generateDateRange = async (
  from: string[] | any,
  to: string[] | any,
  step: number = 1,
  modifier: string = "day",
  format = "YYYY-MM-DD",
  timezone: string | any,
) => {
  try {
    const dates = [];
    for (let single of from) {
      if (typeof single != "string") {
        single = single.toISOString();
      } else {
        // eslint-disable-next-line no-self-assign
        single = single;
      }
      if (typeof to != "string") {
        to = to.toISOString();
      } else {
        // eslint-disable-next-line no-self-assign
        to = to;
      }

      // always pass date as DD-MM-YYYY without z in moment
      let currentDate: any = moment(single);
      // const lastDate = moment(to);
      let clientDate = utcToZonedTime(single, timezone);
      //as to not changed to UTC, converting single date to client timezone.
      while (moment(clientDate).format(format) <= to) {
        dates.push(currentDate.format(format) + "z");
        currentDate = currentDate.add(step, modifier);
        clientDate = new Date(currentDate)
        clientDate = utcToZonedTime(clientDate, timezone);
      }
    }
    return dates;
  } catch (error: any) {
    logger.error(error);
    return [];
  }
};

const transformDate = async ({
  date,
  day,
  offset = "-07:00",
  step,
  modifier,
  req,
}: {
  date: string,
  day: string,
  offset: string,
  step: string,
  modifier: string,
  req: ValidatedRequest,
}) => {
  try {
    let startDate: string = date;
    let fromdate: any = moment(startDate);
    // fromdate.add(1, "days");
    while (fromdate.utcOffset(offset).format("d") != day) {
      if (fromdate.utcOffset(offset).format("dddd") == "Saturday") {
        //if last day of week then, added step for recurring
        fromdate = fromdate.add(step, modifier);
        //assign date to start of week
        fromdate = moment(fromdate).day("Sunday").week(moment(fromdate).week());
        let startTime = moment(req.body.startTime, ["hh:mm a"]).format("HH:mm");
        fromdate =
          moment(fromdate).format("YYYY-MM-DD") +
          " " +
          startTime +
          ":00 " +
          req.headers.offset;
        fromdate = moment(new Date(fromdate).toISOString());
      } else {
        fromdate.add(1, "days");
      }
    }
    const nextDay = fromdate;
    return new Date(nextDay);
  } catch (error) {
    logger.error(error);
    return error;
  }
};
/**
 * @method getAllGameEvents
 * @param {objectId} teamId     team id to applay filter
 * @description                 get all game events (published from web app)
 * @returns {message}
 */
export const getAllGameEvents = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let date = new Date();
    let updatedDate: any = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);
    let currentTime = moment(date).format("HH:mm");
    let condition: mongoose.FilterQuery<any> = {};
    const teamsMatchCondition: mongoose.FilterQuery<any> = {
      status: "published"
    }

    let sortCond: mongoose.FilterQuery<any> = {
      date: 1,
      STARTIME: 1,
    };
    req.query.year ? (condition.year = parseInt(req.query.year as string)) : {};
    req.query.month ? (condition.month = parseInt(req.query.month as string)) : {};

    if (req.query.year || req.query.month) {
      sortCond = {
        date: 1,
        STARTIME: 1,
      };
    }

    // This filter added for my league screen to return event specific games else will return all games
    req.query.eventId
      ? (condition.eventid = new mongoose.Types.ObjectId(req.query.eventId as string))
      : {};

    const quarterUpdateStatTypeId = await getQuarterUpdateStatTypeId();
    let teamId = req.query.teamId
    let teamIds: string[] = [];
    let mongoTeamIds: mongoose.Types.ObjectId[] = [];
    if ((teamId as string).includes("%2C")) {
      teamIds = (teamId as string).split("%2C");
    } else if (teamId && (teamId as string).includes(",")) {
      teamIds = (teamId as string).split(",");
    } else {
      teamIds = [teamId as string];
    }

    if ((teamIds as string[]).length > 0) {
      mongoTeamIds = teamIds.map((id) => new mongoose.Types.ObjectId(id));
    }
    teamsMatchCondition["teams.teamid"] = { $in: mongoTeamIds }

    if (req.query.type === "all") {
      const pipeline: PipelineStage[] = [
        {
          $match: teamsMatchCondition
        },
        ...minutesOffsetNYStage(req.headers.timezone as string),
        {
          $addFields: {
            STARTIME: {
              $function: {
                body: function (startTime: string) {
                  if (startTime) {
                    const [time, modifier] = startTime.split(" ");

                    let [hours, minutes] = time.split(":");

                    if (hours === "12") {
                      hours = "00";
                    }

                    if (modifier.toLowerCase() === "pm") {
                      hours = parseInt(hours, 10) + 12 + "";
                    }

                    return `${hours}:${minutes}`;
                  }
                },
                args: ["$startTime"],
                lang: "js",
              },
            },
          },
        },
        {
          $match: { ...condition },
        },
        {
          $setWindowFields: {
            output: {
              publishedGameCount: { $count: {} }
            }
          }
        },
        {
          $sort: sortCond,
        },
        { $skip: skipData },
        { $limit: limit },
        ...makeGetAllGameEventsPipelineStart(
          quarterUpdateStatTypeId,
        ),
      ];

      let publishedGames = await ScheduleGames.aggregate(pipeline);

      const publishedGameCount = publishedGames.length > 0 ? publishedGames[0].publishedGameCount : 0
      publishedGames = publishedGames.map(modifyGetAllGameEvents)
      await addBracketFieldsToGames(publishedGames, {
        deleteBracketFieldAfterwards: true,
      });

      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1" || req.route.path == "/getOfflineData/bucket2") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "Games fetched successfully.",
          totalRecords: publishedGameCount,
          data: publishedGames,
          teamId: req.query.teamId,
          from: "getAllGameEvents"
        };
      }

      return sendResponse(
        res,
        true,
        200,
        "Games fetched successfully.",
        publishedGames,
        publishedGameCount
      );
    } else {
      // TODO: Not sure whether we actually use the else on the mobile keeping it for now
      const pipeline: PipelineStage[] = [
        {
          $match: teamsMatchCondition
        },
        {
          $match: {
            date: {
              $lte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
            },
          },
        },
        {
          $addFields: {
            NEWSTARTIME: {
              $function: {
                body: `function (startTime) {
                  if (startTime) {
                    const [time, modifier] = startTime.split(" ");

                    let [hours, minutes] = time.split(":");

                    if (hours === "12") {
                      hours = "00";
                    }

                    if (modifier.toLowerCase() === "pm") {
                      hours = parseInt(hours, 10) + 12;
                    }

                    return hours+":"+minutes;
                  }
                }`,
                args: ["$timeslot"],
                lang: "js",
              },
            },
          },
        },
        {
          $match: {
            $or: [
              {
                date: {
                  $lt: new Date(updatedDate.toISOString().split("T")[0] + "z"),
                },
              },
              {
                $and: [
                  {
                    date: {
                      $eq: new Date(
                        updatedDate.toISOString().split("T")[0] + "z"
                      ),
                    },
                  },
                  {
                    NEWSTARTIME: {
                      $lt: currentTime,
                    },
                  },
                ],
              },
            ],
          },
        },
        ...minutesOffsetNYStage(req.headers.timezone as string),
        {
          $match: { ...condition },
        },
        {
          $setWindowFields: {
            output: {
              publishedGameCount: { $count: {} }
            }
          }
        },
        {
          $sort: {
            date: 1,
          },
        },
        { $skip: skipData },
        { $limit: limit },
        ...makeGetAllGameEventsPipelineStart(
          quarterUpdateStatTypeId,
        ),
      ];
      let pastPublishedGames = await ScheduleGames.aggregate(pipeline);

      const pastPublishedGameCount = pastPublishedGames.length > 0 ? pastPublishedGames[0].publishedGameCount : 0
      pastPublishedGames = pastPublishedGames.map(modifyGetAllGameEvents)

      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "Games fetched successfully.",
          totalRecords: pastPublishedGameCount,
          data: pastPublishedGames,
        };
      }

      return sendResponse(
        res,
        true,
        200,
        "Games fetched successfully.",
        pastPublishedGames,
        pastPublishedGameCount
      );
    }
  } catch (err: any) {
    logger.error(err);
    next(err);
  }
};

function makeGetAllGameEventsPipelineStart(
  quarterUpdateStatTypeId: mongoose.Types.ObjectId,
): PipelineStage[] {
  return [
    {
      $addFields: { teamScores: "$teams" },
    },
    ...checkIfReelsExist(),
    {
      $lookup: {
        from: "teams",
        let: { eventId: "$eventid" },
        localField: "teams.teamid",
        foreignField: "_id",
        as: "teams",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              ...projectTeamRegisteredName(),
              logo: 1,
            },
          },
        ],
      },
    },
    makeLookupStatsAsGameSummaryStage(quarterUpdateStatTypeId) as PipelineStage,
    ...lookupCalendarHistoryScoresStages,
    {
      $lookup: {
        from: "videos",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "gameVideos",
      },
    },
    {
      $addFields: {
        videos: {
          $size: "$gameVideos",
        },
      },
    },
    ...lookupBracketStages,
    {
      $lookup: {
        from: 'games', 
        localField: 'gameId', 
        foreignField: '_id', 
        as: 'gameModelData'
      }
    }, {
      $unwind: {
        path: '$gameModelData', 
        preserveNullAndEmptyArrays: true
      }
    },
    ...makeLookupOpponentsStages(),
    eventsProjectStage,
    {
      $lookup: {
        from: "statsessions",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "gameDefaultSessions",
        pipeline: [
          {
            $match: {
              isDefault: true
            }
          },
          {
            $project: {
              _id: 1,
            }
          },
          {
            $limit: 1
          }
        ]
      }
    },
    {
      $lookup: {
        from: "statsessions",
        let: {
          teams: "$teams"
        },
        localField: "_id",
        foreignField: "calendarEventId",
        as: "gameConfirmSessions",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $gt: [
                      { $size: { $ifNull: [{ $setIntersection: ["$statConfirmedTeamId", "$$teams._id"] }, []]} },
                      0
                    ]
                  },
                  {
                    $ne: ["$status", "paused"]
                  }
                ]
              }
            }
          },
          {
            $project: {
              _id: 1,
            }
          }
        ]
      }
    },
    {
      $addFields: {
        gameSessions: {
          $cond: {
            if: {
              $lt: [{$size: "$gameConfirmSessions"}, 1]
            },
            then: "$gameDefaultSessions",
            else: "$gameConfirmSessions"
          }
        }
      }
    },
    {
      $lookup: {
        from: "stats",
        let: {
          sessions: "$gameSessions",
          teams: "$teams"
        },
        localField: "_id",
        foreignField: "calendarEventId",
        as: "statsData",
        pipeline: [
          {
            $match: {
              $expr: {
                $in: [
                  "$userStatEntrySession",
                  "$$sessions._id"
                ]
              }
            }
          },
          {
            $lookup: {
              from: "stattypes",
              localField: "statTypeId",
              foreignField: "_id",
              as: "statType",
              pipeline: [
                {
                  $match: {
                    uniqueKey: {
                      $in: [
                        "onePoints",
                        "twoPoints",
                        "thirdPoints"
                      ]
                    }
                  }
                },
                {
                  $project: {
                    uniqueKey: 1,
                    pointValue: 1
                  }
                }
              ]
            }
          },
          {
            $unwind: {
              path: "$statType"
            }
          },
  
          {
            $group: {
              _id: {
                teamId: "$teamId",
                userStatEntrySession:
                  "$userStatEntrySession"
              },
              score: {
                $sum: "$statType.pointValue"
              }
            }
          },
          {
            $group: {
              _id: "$_id.userStatEntrySession",
              gameScores: {
                $push: {
                  teamId: "$_id.teamId",
                  score: "$score"
                }
              }
            }
          },
          {
            $project: {
              teams: {
                $map: {
                  input: "$$teams",
                  as: "team",
                  in: {
                    $mergeObjects: [
                      "$$team",
                      {
                        score: {
                          $arrayElemAt: [
                            {
                              $filter: {
                                input:
                                  "$gameScores",
                                as: "score",
                                cond: {
                                  $eq: [
                                    "$$score.teamId",
                                    "$$team._id"
                                  ]
                                } // Match team ID
                              }
                            },
                            0 // Get the first matching score
                          ]
                        }
                      }
                    ]
                  }
                }
              }
            }
          },
          {
            $addFields: {
              teams: {
                $map: {
                  input: "$teams",
                  as: "team",
                  in: {
                    $mergeObjects: [
                      "$$team",
                      {
                        score: {
                          $ifNull: [
                            "$$team.score.score",
                            0
                          ] // Default to 0 if not present
                        }
                      }
                    ]
                  }
                }
              }
            }
          },
          {
            $project: {
              sessionId: "$_id",
              teams: "$teams",
            }
          },
        ]
      }
    },
  ];
}

const eventsProjectStage = {
  $project: {
    ...makeSimpleProject([
      "pairname",
      "teams",
      "teamScores",
      "gameData",
      "publishedOn",
      "eventid",
      "newDate",
      "isGameCompleted",
      "isGameTie",
      "timeslot",
      "bracket",
      "opponent1",
      "opponent2",
      "liveStreamStatus",
      "publishedGameCount",
      "gameModelData",
      ...scheduleGamesModelExhibitionFields,
      ...scheduleGamesModelPlaceholderFields,
      ...scheduleGamesModelTournamentsFields,
    ]),
    date: "$timestampDate",
    startTime: {
      $ifNull: ["$startTime", ""],
    },
    arrivalTime: {
      $ifNull: ["$arrivalTime", "15 minutes before"],
    },
    endTime: {
      $ifNull: ["$endTime", ""],
    },
    year: { $year: "$newDate" },
    month: { $month: "$newDate" },
    day: { $dayOfMonth: "$newDate" },
    videoUrlStatus: {
      $cond: {
        if: {
          $gt: ["$videos", 0],
        },
        then: true,
        else: false,
      },
    },
    statRecordStatus: {
      $cond: {
        if: {
          $eq: ["$gameSummary", []],
        },
        then: false,
        else: true,
      },
    },
    reelsStatus: {
      $cond: {
        if: {
          $eq: ["$reelsData", []],
        },
        then: false,
        else: true,
      },
    },
    selectedStatScores: {
      $ifNull: ["$calendarHistoryScores.teamsScores", []],
    },
    isMobileCoachUpdatedScore: 1,
  },
};

const minutesOffsetNYStage = (timezone: string) => {
  return [{
    $addFields: {
      minutesOffsetNY: {
        $dateToString: {
          date: "$timestampDate",
          timezone,
        },
      },
    },
  },
  {
    $addFields: {
      newDate: { $dateFromString: { dateString: "$minutesOffsetNY" } },
    },
  },
  {
    $addFields: {
      year: { $year: "$newDate" },
      month: { $month: "$newDate" },
      day: { $dayOfMonth: "$newDate" },
      date: "$timestampDate",
      startTime: {
        $ifNull: ["$startTime", ""],
      },
    }
  }]
}

const getAllEventIds = async (event: any, type: string, req: ValidatedRequest, next: NextFunction) => {
  try {
    //Check if updated event is parent event or recurring
    let parentEventId = event.parentEvent ? event.parentEvent : event._id;
    //Update all upcoming events
    return await allUpcommingRecurringEvents(
      parentEventId,
      type,
      req,
      event.date,
      next
    );
  } catch (err: any) {
    logger.error(`coachEvent.controller.getAllEventIds: internal error`, {
      err,
    });
    next(err);
  }
};
const checkUserPermissions = async (event: any, eventType: string, userId: mongoose.Types.ObjectId) => {
  try {
    // allow if created by user
    if(userId.toString() == event.createdBy?.toString()) {
      return true;
    }

    const teamId =
      eventType == "practice" ? event.myTeam : event.teams[0].teamid;
    const loggedInUserRole = await TeamRoleModel.findOne({
      profileId: userId,
      status: "Accepted",
      teamId: teamId,
      isDeleted: false,
      role: { $in: EVENT_DELETE_PERMISSION_ROLES },
    }).lean();

    if (loggedInUserRole) {
      return true;
    }

    //check if root user
    const profile = await ProfileModel.findById(userId)
      .populate([
        {
          path: "accountId",
          select: ["isAdmin"],
        },
      ])
      .lean();

    if (profile.accountId?.isAdmin) {
      return true;
    }

    return false;
  } catch (err: any) {
    logger.error(
      `coachEvent.controller.checkUserPermissions: internal error`,
      {
        err,
      }
    );
    return false;
  }
};
export const deleteCoachCreatedEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.query.eventId) {
      return sendResponse(res, false, 422, `Event id required.`);
    }
    validateMongoObjectId(req.query.eventId);

    if (!req.query.eventType) {
      return sendResponse(res, false, 422, `Event type required.`);
    }

    let allEvents: mongoose.Types.ObjectId[] = [];
    if (
      req.query.eventType == "practice" ||
      req.query.eventType == "activity"
    ) {
      const deletingEvent = await coachEvent
        .findOne({
          _id: req.query.eventId,
        })
        .lean();

      if (!deletingEvent) {
        return sendResponse(res, false, 404, `Event not found.`);
      }
      if (
        !(await checkUserPermissions(deletingEvent, "practice", req.user.id))
      ) {
        return sendResponse(
          res,
          false,
          401,
          `You are not authorised to delete the event.`
        );
      }
      if (
        (req.query.updateRecurringEvents as any) == true ||
        req.query.updateRecurringEvents == "true"
      ) {
        const eventIds = await getAllEventIds(deletingEvent, "practice", req, next);

        if (eventIds) {
          allEvents = eventIds
        }
        allEvents.push(deletingEvent._id);
      } else {
        allEvents.push(deletingEvent._id);
      }

      const deletingEvents = await coachEvent
      .find({
        _id: { $in: allEvents },
      })
      .lean();

      await coachEvent.deleteMany({ _id: { $in: allEvents } }).lean();
      //sending PN
      if((req.query.sendPushNotification as any) == true ||
      req.query.sendPushNotification == "true"){
        await sendPN(
          deletingEvent,
          req.query.eventType,
          req,
          deletingEvent.timestampDate,
          deletingEvent.startTimestamp,
          "delete",
          "",
          { pushNotificationMessage: req.body.pushNotificationMessage ? req.body.pushNotificationMessage : "" },
          deletingEvent.myTeam,
        );
      }
      await coachEventInvite
        .deleteMany({ coachEvent: { $in: allEvents } })
        .lean();
        syncTeamsToCalendar(deletingEvents.map((event: any) => event.myTeam))
    } else {
      const game = await ScheduleGames.findOne({
        _id: req.query.eventId,
      }).lean();

      if (!game) {
        return sendResponse(res, false, 404, `Event not found.`);
      }

      if (!(await checkUserPermissions(game, "game", req.user.id))) {
        return sendResponse(
          res,
          false,
          401,
          `You are not authorised to delete the event.`
        );
      }
      if (
        (req.query.updateRecurringEvents as any) == true ||
        req.query.updateRecurringEvents == "true"
      ) {
        const eventIds = await getAllEventIds(game, "game", req, next);
        if (eventIds) {
          allEvents = eventIds
        }
      }
      allEvents.push(game._id);

      let allGames = await ScheduleGames.find({ _id: { $in: allEvents } }).lean();
      await ScheduleGames.deleteMany({ _id: { $in: allEvents } }).lean();
      await GameInvite.deleteMany({
        calendarEventId: { $in: allEvents },
      }).lean();
      let findRealTeams = await TeamRoleModel.aggregate([
        {
          $match: {
            teamId: {
              $in: allGames.flatMap(game => game?.teams?.map((team: { teamid: any; }) => new mongoose.Types.ObjectId(team?.teamid)))
            }
          }
        }
      ])
      syncTeamsToCalendar(findRealTeams.map((team: any) => team.teamId));
      //sending PN
      if((req.query.sendPushNotification as any) == true ||
      req.query.sendPushNotification == "true"){
        await sendPN(
          game,
          req.query.eventType as string,
          req,
          game.date,
          game.timeslot,
          "delete",
          "",
          { pushNotificationMessage: req.body.pushNotificationMessage ? req.body.pushNotificationMessage : "" },
          game.teams[0].teamid
        );
      }
    }
    return sendResponse(res, true, 200, `Event deleted successfully.`);
  } catch (error) {
    logger.error(
      `coachEvent.controller.deleteCoachCreatedEvent: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

export const getMyGames = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let teams: mongoose.Types.ObjectId[] = [];
    let types: string[] = [];

    if (typeof req.query.teamId == "string" && req.query.teamId) {
      req.query.teamId = req.query.teamId.split(",");
      req.query.teamId.map(async (teamId:any) => {
        teams.push(new mongoose.Types.ObjectId(teamId));
      });
    }

    if (typeof req.query.type == "string" && req.query.type) {
      req.query.type = req.query.type.split(",");
      req.query.type.map(async (type:any) => {
        types.push(type.trim());
      });
    }

    let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    if (!types.includes("game")) {
      let result = await coachEvent.aggregate([
        {
          $match: {
            $and: [
              {
                timestampDate: {
                  $gte: new Date(updatedDate.split("T")[0] + "z"),
                },
              },
              {
                isDeleted: false,
              },
              {
                eventType: {
                  $in: types,
                },
              },
              {
                myTeam: {
                  $in: teams,
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "invite",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  recipient: new mongoose.Types.ObjectId(req.user.id),
                  $or: [
                    {
                      status: "Going",
                    },
                    {
                      status: "Maybe",
                    },
                  ],
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$invite",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "myTeam",
            foreignField: "_id",
            as: "teamData",
            pipeline: [
              {
                $project: makeSimpleProject(["name", "logo"]),
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamData",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $project: {
            eventType: 1,
            eventName: 1,
            date: "$timestampDate",
            startTime: "$startTimestamp",
            startTimestamp: "$startTimestamp",
            endTime: "$endTimestamp",
            endTimestamp: "$endTimestamp",
            prePractice: 1,
            address: {
              $concat: [
                "$address.street",
                " ",
                "$address.city",
                " ",
                "$address.state",
                " ",
                "zip",
              ],
            },
            arrivalTime: {
              $ifNull: ["$arrivalTime", "15 minutes before"],
            },
            teamName: "$teamData.name",
            teamLogo: "$teamData.logo",
          },
        },
      ]);

      return sendResponse(
        res,
        true,
        200,
        "Practice events fetch successfully.",
        result
      );
    } else {
      let result = await coachEvent.aggregate([
        {
          $match: {
            $and: [
              {
                timestampDate: {
                  $gte: new Date(updatedDate.split("T")[0] + "z"),
                },
              },
              {
                isDeleted: false,
              },
              {
                eventType: {
                  $in: types,
                },
              },
              {
                myTeam: {
                  $in: teams,
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "invite",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  recipient: new mongoose.Types.ObjectId(req.user.id),
                  $or: [
                    {
                      status: "Going",
                    },
                    {
                      status: "Maybe",
                    },
                  ],
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$invite",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "myTeam",
            foreignField: "_id",
            as: "teamData",
            pipeline: [
              {
                $project: {
                  name: 1,
                  logo: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamData",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $project: {
            eventType: 1,
            eventName: 1,
            date: "$timestampDate",
            startTime: "$startTimestamp",
            startTimestamp: "$startTimestamp",
            endTime: "$endTimestamp",
            endTimestamp: "$endTimestamp",
            prePractice: 1,
            address: { $concat: ["$address.city", " ", "$address.street"] },
            arrivalTime: {
              $ifNull: ["$arrivalTime", "15 minutes before"],
            },
            teamName: "$teamData.name",
            teamLogo: "$teamData.logo",
          },
        },
        {
          $unionWith: {
            coll: "schedulegames",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $or: [
                          {
                            $in: [{ $first: "$teams.teamid" }, teams],
                          },
                          {
                            $in: [{ $last: "$teams.teamid" }, teams],
                          },
                        ],
                      },
                      {
                        $eq: ["$status", "published"],
                      },
                    ],
                  },
                },
              },
              {
                $match: {
                  timestampDate: {
                    $gte: new Date(updatedDate.split("T")[0] + "z"),
                  },
                },
              },
              {
                $lookup: {
                  from: "gameinvites",
                  localField: "_id",
                  foreignField: "calendarEventId",
                  as: "currentUserStatus",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: [
                                "$recipient",
                                new mongoose.Types.ObjectId(req.user.id as string),
                              ],
                            },
                            {
                              $in: ["$teamId", teams],
                            },
                            {
                              $or: [
                                {
                                  $eq: ["$status", "Going"],
                                },
                                {
                                  $eq: ["$status", "Maybe"],
                                },
                              ],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $lookup: {
                        from: "teams",
                        localField: "teamId",
                        foreignField: "_id",
                        as: "teamData",
                        pipeline: [
                          {
                            $project: {
                              name: 1,
                              logo: 1,
                            },
                          },
                        ],
                      },
                    },
                    {
                      $unwind: {
                        path: "$teamData",
                        preserveNullAndEmptyArrays: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$currentUserStatus",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $project: {
                        name: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$eventData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $lookup: {
                  from: "venues",
                  localField: "venueid",
                  foreignField: "_id",
                  as: "venueData",
                  pipeline: [
                    {
                      $project: {
                        venueAddress: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$venueData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $lookup: {
                  from: "teams",
                  let: {
                    eventId: "$eventid",
                  },
                  localField: "teams.teamid",
                  foreignField: "_id",
                  as: "teams",
                  pipeline: [
                    ...teamRegisteredName(),
                    {
                      $project: {
                        name: {
                          $ifNull: [
                            "$eventRegisterData.registeredName",
                            "$name",
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              {
                $project: {
                  eventType: "game",
                  teams: 1,
                  eventName: "$eventData.name",
                  date: "$timestampDate",
                  startTime: "$startTimestamp",
                  startTimestamp: "$startTimestamp",
                  endTimestamp: "$endTimestamp",
                  endTime: "$endTimestamp",
                  arrivalTime: {
                    $ifNull: ["$arrivalTime", "15 minutes before"],
                  },
                  prePractice: { $first: "$teamsDetails.preGameNotes" },
                  address: "$venueData.venueAddress.address",
                  teamName: {
                    $ifNull: ["$currentUserStatus.teamData.name", ""],
                  },
                  teamLogo: {
                    $ifNull: ["$currentUserStatus.teamData.logo", ""],
                  },
                },
              },
            ],
          },
        },
      ]);
      return sendResponse(
        res,
        true,
        200,
        "All games fetch successfully.",
        result
      );
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getUserProfilesForRsvp
 * @param {objectId} teamId     team id to applay filter for user profiles
 * @description                 get all user profiles for RSVP poppup in UI
 * @returns {message}
 */
export const getUserProfilesForRsvp = async (req: ValidatedRequest, res: Response) => {
  if (!req.query.teamId)
    return sendResponse(res, false, 422, "Team Id is required.");
  let getParentProfiles = await ProfileModel.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user.id),
      },
    },
    {
      $project: {
        _id: 1,
        relatedProfile: {
          $filter: {
            input: "$relatedProfile",
            as: "profile",
            cond: {
              $eq: ["$$profile.relationship", "Guardian"],
            },
          },
        },
      },
    },
    {
      $lookup: {
        from: "profiles",
        localField: "relatedProfile._id",
        foreignField: "_id",
        as: "parentData",
        pipeline: [
          {
            $match: {
              _id: {
                $ne: new mongoose.Types.ObjectId(req.user.id),
              },
            },
          },
          {
            $project: {
              firstName: 1,
              lastName: 1,
              profileImage: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$parentData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "teamroles",
        let: {
          profileId: "$parentData._id",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$profileId", "$$profileId"],
                  },
                  {
                    $eq: ["$teamId", new mongoose.Types.ObjectId(req.query.teamId as string)],
                  },
                  {
                    $eq: ["$isDeleted", false],
                  },
                  {
                    $ne: ["$status", "Declined"],
                  },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              role: 1,
            },
          },
        ],
        as: "teamData",
      },
    },
    {
      $match: {
        teamData: {
          $ne: [],
        },
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $project: {
        _id: "$parentData._id",
        firstName: "$parentData.firstName",
        lastName: "$parentData.lastName",
        profileImage: "$parentData.profileImage",
        role: "$teamData.role",
      },
    },
  ]);

  let getKidProfiles = await ProfileModel.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user.id),
      },
    },
    {
      $project: {
        _id: 1,
        relatedProfile: {
          $filter: {
            input: "$relatedProfile",
            as: "profile",
            cond: {
              $ne: ["$$profile.relationship", "Guardian"],
            },
          },
        },
      },
    },
    {
      $lookup: {
        from: "profiles",
        localField: "relatedProfile._id",
        foreignField: "_id",
        as: "kidData",
        pipeline: [
          {
            $match: {
              _id: {
                $ne: new mongoose.Types.ObjectId(req.user.id),
              },
            },
          },
          {
            $project: {
              firstName: 1,
              lastName: 1,
              profileImage: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$kidData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "teamroles",
        let: {
          profileId: "$kidData._id",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$profileId", "$$profileId"],
                  },
                  {
                    $eq: ["$teamId", new mongoose.Types.ObjectId(req.query.teamId as string)],
                  },
                  {
                    $eq: ["$isDeleted", false],
                  },
                  {
                    $ne: ["$status", "Declined"],
                  },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              role: 1,
            },
          },
        ],
        as: "teamData",
      },
    },
    {
      $match: {
        teamData: {
          $ne: [],
        },
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: false,
      },
    },

    {
      $project: {
        _id: "$kidData._id",
        firstName: "$kidData.firstName",
        lastName: "$kidData.lastName",
        profileImage: "$kidData.profileImage",
        role: "$teamData.role",
      },
    },
  ]);

  let getUser = await ProfileModel.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user.id),
      },
    },
    {
      $project: {
        firstName: 1,
        lastName: 1,
        profileImage: 1,
      },
    },
    {
      $lookup: {
        from: "teamroles",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$profileId", new mongoose.Types.ObjectId(req.user.id as string)],
                  },
                  {
                    $eq: ["$teamId", new mongoose.Types.ObjectId(req.query.teamId as string)],
                  },
                  {
                    $eq: ["$isDeleted", false],
                  },
                  {
                    $ne: ["$status", "Declined"],
                  },
                ],
              },
            },
          },
          {
            $project: {
              _id: 1,
              role: 1,
            },
          },
        ],
        as: "teamData",
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        firstName: 1,
        lastName: 1,
        profileImage: 1,
        role: {
          $ifNull: ["$teamData.role", ""],
        },
      },
    },
  ]);

  return sendResponse(res, true, 200, "User profiles fetched successfully.", {
    parentDetail: getParentProfiles,
    kidDetail: getKidProfiles,
    loginUserDetail: getUser[0],
  });
};

/**
 * @method modifyGetAllGameEvents
 * @param {object} game    schedulegame object
 * @description            modifies game if isMobileCoachUpdatedScore selectedStatScores are not present replaces  selectedStatScores with teamScores
 * @returns {object}
 */
const modifyGetAllGameEvents = (game:any) => {
    if ( //only checking for selectedStatScores as if calendareventhistories record not exist we are getting selectedStatScores = [], this is happened in both isMobileCoachUpdatedScore true/false
      !game.selectedStatScores.length
    ) {
      let teamScores = game.statsData[0] ? game.statsData[0].teams : [];
      if(teamScores[0] && teamScores[1]) {
        game.selectedStatScores = teamScores.map(
          (currElement: any, index: number) => {
            currElement.teamId = currElement._id;
            currElement.awayScore = index
              ? teamScores[0].score
              : teamScores[1].score;
            return currElement;
          }
        );
      }
    }
    delete game.statsData;
    delete game.gameDefaultSessions;
    delete game.gameConfirmSessions;
    delete game.gameSessions;
    return game
}


/**
 * New api for schedule list mobile screen
 *
 * @param {number} req.query.limit Number of records per page
 * @param {number} req.query.page Page number
 * @returns {Promise<Object>}
 */
export const getScheduleList = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    const page = req.query.page ? parseInt(req.query.page as string) : 1;
    const skipData = limit * (page - 1);

    let pipeline: PipelineStage[],
      eventCount = 0,
      result = [],
      eventTypeFilter = [],
      laterDaysStatus = false;

    const date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let teamIds: mongoose.Types.ObjectId[] = []

    if ((req.body.teamIds as string[]).length > 0) {
      teamIds = req.body.teamIds.filter((id: string) => isValidObjectId(id)).map((id: string) => new mongoose.Types.ObjectId(id));
      req.query.teamId = req.body.teamIds
      req.query.teamInviteId = await getTeamRoleIds(
        teamIds,
        req.user.id
      );
    }
    
    eventTypeFilter = ["practice", "activity"];

    if (req.query.gameType == "practice") {
      eventTypeFilter = ["practice"];
    } 
    if (req.query.gameType == "activity")  {
      eventTypeFilter = ["activity"];
    }

    // for multiple teamIds
    const teamCondition = {
      teamId: { $in: teamIds },
      $or: [{ status: "Accepted" }, { status: "Pending" }],
      isDeleted: false,
      role: "player",
    };
    const totalTeamMembers = await TeamRoleModel.countDocuments(teamCondition);
    let potentialGames = [];
    let potentialGameIds: mongoose.Types.ObjectId[] = [];
    const isPast = req.query.type == "past"
    const userId = req.query.userId || req.user.id;
    if (!isPast && (req.query.gameType == "potential" || req.query.gameType == "all")) {
      potentialGames = await getPotentialTournamentGamesStored(
        { teamIds: req.body.teamIds.join(",") }, req.user.id)
      potentialGameIds = potentialGames.length ? potentialGames.map((x: { _id: string }) => new mongoose.Types.ObjectId(x._id)) : []
    }
    switch (req.query.gameType) {
      case ("game"): {
        result = await getGameEvents(
          req,
          limit,
          skipData,
          updatedDate,
          req.headers.timezone as string,
          teamIds,
          [],
          userId
        )
        eventCount = result.length ? result[0].totalCount : 0
        break;
      }
      case ("potential"):{
        result = potentialGames.filter((x: { endTimestamp: moment.MomentInput; }) => {
          const isAfter = moment(x.endTimestamp).isAfter(moment(date));
          return isAfter;
        }).sort((a: { startTimestamp: moment.MomentInput; }, b: { startTimestamp: moment.MomentInput; }) => {
          return moment(a.startTimestamp).isBefore(moment(b.startTimestamp)) ? -1 : 1;
        });
        eventCount = result.length
        break;
      }
      case ("activity"):
      case ("practice"): {
        result = await getPracticeEvents(
          req,
          eventTypeFilter,
          skipData,
          limit,
          updatedDate,
          req.headers.timezone as string,
          teamIds,
          userId,
        )
        eventCount = result.length ? result[0].totalCount : 0
        break;
      }
      default: {
        pipeline = isPast ? await getAllEventPastPipeline(
          req,
          eventTypeFilter,
          limit,
          skipData,
          updatedDate,
          req.headers.timezone as string,
          teamIds,
          userId,
        ) as PipelineStage[] :
          await getAllEventPipeline(
            req,
            eventTypeFilter,
            limit,
            skipData,
            updatedDate,
            req.headers.timezone as string,
            teamIds,
            potentialGameIds,
            userId
          ) as PipelineStage[]
        result = await coachEvent.aggregate(pipeline);
        const practiceCount = await getAllEventPracticeCount(
          req,
          eventTypeFilter,
          updatedDate,
          teamIds,
        );
        const gameCount = await getAllEventGameCount(req, updatedDate,teamIds, potentialGameIds);
        eventCount = practiceCount + gameCount;
      }
    }

    await addBracketFieldsToGames(result, {
      deleteBracketFieldAfterwards: true,
    });

    //calculate events calendar parameter
    let notificationTemplate = await NotificationTemplateModel.findOne({
      notificationTitle: "Event calendar reminder",
      deliveryType: "inApp",
    });

    let getUserCalendarStatus;
    if (notificationTemplate) {
      getUserCalendarStatus = await NotificationModel.findOne({
        notificationTemplate: notificationTemplate._id,
        profileId: req.user.id,
      });
    }

    if (getUserCalendarStatus) {
      // for calendar later status
      let days = await getDaysBetwwenDates(getUserCalendarStatus);
      if (days > 7) {
        laterDaysStatus = true;
      }
    }
    const response = {
      totalTeamMembers,
      events: result,
      eventsCalendarStatus: getUserCalendarStatus
        ? getUserCalendarStatus.notificationStatus
        : "",
      laterDaysStatus: laterDaysStatus,
    };

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1" || req.route.path == "/getOfflineData/bucket3") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Events fetch successfully.",
        totalRecords: eventCount,
        data: response,
        teamId: req.body.teamIds,
        type: req.query.type,
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Events fetch successfully.",
      response,
      eventCount
    );
  } catch (error) {
    logger.error("coachEvent.controller error:", {error})
    next(error);
  }
};