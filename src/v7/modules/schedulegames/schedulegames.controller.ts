/* eslint-disable no-console */
/* eslint-disable no-prototype-builtins */
import mongoose, { PipelineStage, isValidObjectId } from "mongoose";
import moment from "moment";
import ScheduleGamesModel from "./schedulegames.model";
import {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} from "./schedulegames-model-helpers";
import StaffRequirementModel from "./staffRequirements.model";
import DivisionModel from "../division/division.model";
import VenueModel from "../venue/venue.model";
import CourtModel from "../court/court.model";
import TeamModel from "../teams/team.model";
import TeamRoleModel from "../teams/teamRole.model";
import EventInviteModel from "../staff/eventInvite.model";
import GeneralRestrictionModel from "../eventSchedule/generalRestriction.model";
import RestrictionStatusModel from "./restrictionmodule/restrictionStatus.model";
import StaffPayModel from "../staff/staffPay.model";
import EventModel from "../event/event.model";
import CourtsAvailabilityModel from "../court/courtAvailability.model";
import GameModel from "../game/game.model";
import BracketModel from "../../../common/modules/brackets/bracket.model";
import ManualSchedulerSettingsModel from "../eventSchedule/manualSchedulerSettings.model";
import {
  makeGroupFirst,
  makeSimpleProject,
  makeSortSkipLimitStages,
} from "../../../common/helpers/mongo-utils";
import {
  addBracketFieldsToGames,
  lookupBracketStages,
} from "../../../common/modules/brackets/bracketLookups";
import {
  calcGameInBracketNumber,
  calcParentGames,
  makeNameFromBracketLocationOrOverrides,
} from "../../../common/modules/brackets/bracketUtils";
import {
  makeLookupOpponentsStages,
} from "../../../common/modules/game/game.helper";
import {
  updateTournamentRestrictions,
} from "../../../common/modules/game/gameScheduling";
import {
  createScheduleGamePlaceholder,
  getPublishedGames,
  getRegisterNameLookup,
} from "../../../common/modules/game/scheduleGame.helper";
import {
  updateGameScore,
} from "../../../common/standings/gameScoreUpdates";
import { lookupVenueStages } from "../../../common/venues/venue-helpers";
import ScheduleGameStaffRsvpModel from "../staff/scheduleGameStaffRSVP";
import AutoSchedulerSettingsModel from "../eventSchedule/autoSchedulerSettings.model";
import EventRegistrationModel from "../eventRegistration/eventRegistration.model";

import {
  upperTimeLimit,
  WORKER_THREADS_HANDLER,
  NUMBER_OF_THREADS,
  MINIMUM_GAME_LIMIT,
} from "../../config/constants";
import * as gameController from "../game/game.controller";
import eventScheduleController from "../eventSchedule/eventSchedule.controller";
import { GameEmitter, staffEmitter } from "../../sockets/gamesocket";
import {
  incrementTimeSane,
  reduceTime,
} from "../../helpers/incrementTime";
import { sendResponse } from "../../helpers/requestHandler.helper";
import {
  perWeekAssistantHepler,
  getPerWeekGames,
} from "../../helpers/autofillPerWeekPerTeam.helper";
import {
  createPracticeGameInvitations,
} from "../../helpers/createGameInvitations";
import {
  schedulegameRestrictionsHelper,
  countBasedRestrictions,
} from "../../helpers/schedulegamesRestrictions.helper";
import {
  getDivisionStaffCount,
  staffScheduleData,
  updateStaffCount,
  updateStaffRequirements,
  getAvailableCourts,
  updateGameToCompleted,
  getGameResult,
  validateConfictingTimings,
  teamBasedRestrictions,
} from "../../helpers/scheduleMatch.helper";
import GAME_DATA from "../../seeder/scheduleGame.seeder";
import {
  deleteScheduleMatchHelper,
} from "../../helpers/deleteScheduleMatch.helper";
import { createScoresHistory, sendPNOnUpdateScore } from "../../helpers/scoreboard.helper";
import { getCourtAvailability } from "../../helpers/courtData.helper";
import {
  getPairName,
} from "../../helpers/getScheduledPairName";
import {
  getUnscheduleCount,
  getSinglePair,
} from "../../helpers/trayGamesHelper";
import { sendPNOnPublishedGame } from "../../helpers/publishGames.helper";
import {
  draftModeHelper,
  gameWithoutPublishedDraftExists,
  latestEditCheckForPublishedDraft,
  addToGameHistory,
} from "../../helpers/draftMode.helper";
import {
  sendPnOfEditPublishedGames,
  compareInputFields,
} from "../../helpers/editScheduleGamePn.helper";
import {
  updateTournamentGameScore,
} from "../../../common/modules/brackets/bracketGames";

import eventHighlighterModel from "../eventHighlighter/eventHighlighter.model";
import logger from "../../../../app-config/utills/winston.util";
import { runWorker } from "../../utils/runworker";
import {
  indexById,
  indexByProperty,
} from "../../../common/helpers/dict-utils";
import _ from "lodash";
import {
  syncGamesToCalendar,
  syncTeamsToCalendar,
} from "../../../common/modules/calendar/calendarEventSync.js";
import { ValidatedRequest } from "../../routes";
import { Response, NextFunction } from "express";
import { calculatePotentialGamesForBracket } from "../../../common/modules/brackets/bracketManagement";

/**
 * @method seederSaveGameData
 * @description Save game for static stats tracker demo into application
 * @returns
 */
const seederSaveScheduleGameData = async () => {
  try {
    const gameData = await ScheduleGamesModel.countDocuments();
    if (gameData == 0) {
      await ScheduleGamesModel.create(GAME_DATA);
    }
  } catch (error) {
    logger.error(
      "schedulegames.controller.seederSaveScheduleGameData internal:error",
      { error }
    );
  }
};

/**
 * @param {date,timeslot,courtId,pairname,teams,divisionid,venueid,eventid,isHomeExhibition,isAwayExhibition} req
 * @param {*} res
 * @param {*} next
 * @description  Drag and drop functionality in which pair of two team will be stored in gameschedule model
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A50191
 */
const schedulegame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const {
      tournamentGameId,
      isPlaceholder,
      placeholderName,
      placeholderNameTeam0,
      placeholderNameTeam1,
    } = req.validated.lastDropedSlot || {};

    const tournamentGame =
      tournamentGameId && isValidObjectId(tournamentGameId)
        ? await GameModel.findById(tournamentGameId)
        : undefined;
    if (tournamentGameId && !tournamentGame) {
      return sendResponse(res, false, 422, "Invalid tournamentGameId");
    }
    const event = await EventModel.findById(req.validated.eventid).select("_id gameDuration organizationId").lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    const teamsArray = req.validated.teams;
    const team1Id = teamsArray[0];
    const team2Id = teamsArray[1];
    const [team1, team2] = await Promise.all([
      team1Id ? TeamModel.findById(team1Id).select("_id isPlaceholder address localSchoolName location").lean() : Promise.resolve(undefined),
      team2Id ? TeamModel.findById(team2Id).select("_id isPlaceholder address localSchoolName location").lean() : Promise.resolve(undefined),
    ]);
    if ((team1Id && !team1) || (team2Id && !team2)) {
      return sendResponse(res, false, 400, "Incorrect team id.");
    }
    if (!tournamentGameId && !isPlaceholder && (!team1 || !team2)) {
      return sendResponse(res, false, 422, "Team IDs are required");
    }
    const [courtCheck, venueCheck, divisionCheck] = await Promise.all([
      CourtModel.findById(req.validated.courtid).select("_id courtName").lean(),
      VenueModel.findById(req.validated.venueid).select("_id venueName").lean(),
      DivisionModel.findById(req.validated.divisionid).select("_id divisionGameDuration").lean(),
    ]);

    if (!courtCheck) {
      return sendResponse(res, false, 400, "Incorrect court id.");
    }
    if (!venueCheck) {
      return sendResponse(res, false, 400, "Incorrect venue id.");
    }
    if (!divisionCheck) {
      return sendResponse(res, false, 400, "Incorrect division id.");
    }

    let { gameDuration } = event;
    gameDuration = req.validated.gameDuration || divisionCheck.divisionGameDuration || gameDuration
    const condition: mongoose.FilterQuery<any> = {};
    let createGameObj = req.validated;
    let checkIfPublished;
    let result;
    let affectedGameIds: any[] = [];
    let getGame;
    if (req.body.lastDropedSlot?.gameId) {
      let validateGameId = mongoose.Types.ObjectId.isValid(
        req.body.lastDropedSlot.gameId
      );
      getGame = await ScheduleGamesModel.findOne({
        _id: req.body.lastDropedSlot?.gameId,
      }).lean();
      if (validateGameId) {
        condition._id = { $ne: req.body.lastDropedSlot.gameId };
      }
    }

    let availableCourts = await getAvailableCourts(
      courtCheck._id,
      event.organizationid,
      req.validated.date
    );
    if (
      availableCourts.length >= 1 &&
      availableCourts[0]?.datesAvailable.length === 0
    ) {
      return sendResponse(
        res,
        false,
        400,
        "The court is not available at the selected time."
      );
    }

    req.validated.gridTimeSlot = req.validated.gridTimeSlot || req.validated.timeslot;

    let isNotSameGame = true;
    if (getGame) {
      const changedValues = compareInputFields(
        req.validated,
        getGame,
        teamsArray
      );
      if (
        !Object.values(changedValues).includes(true) &&
        getGame.teams[0].teamid.toString() == teamsArray[0] &&
        getGame.teams[1].teamid.toString() == teamsArray[1]
      ) {
        isNotSameGame = false;
      }
    }
    if (!isNotSameGame && getGame && getGame.gameDuration == gameDuration) {
      result = getGame;
      const results = await getGameResult(result._id);
      if (results) {
        result = results[0];
      }
      result.affectGameStatuses = [];
      result.oldStaffRequirementDetail = null;
      result.getDeletedPair = await getSinglePair(
        result.eventid,
        result.teams[0],
        result.teams[1]
      );
      const totalCount = await getUnscheduleCount(req.validated.eventid);
      result.deletedGameId = result._id;
      return sendResponse(
        res,
        true,
        200,
        "Slot booked succesfully.",
        result,
        totalCount
      );
    }

    // Check if the teams on the new game are already scheduled for another game at the requested time
    const proposedTimeSlot = req.body.customInputTimeSlot
      ? req.body.customInputTimeSlot
      : req.validated.timeslot;

    // First check if either of the teams that were added is a "placeholder" team and if so, remove it from the list of teams
    let teamIds = [];
    if (team1 && !team1.isPlaceholder) {
      teamIds.push(team1._id);
    }
    if (team2 && !team2.isPlaceholder) {
      teamIds.push(team2._id);
    }

    // If this game has at least one non-placeholder team or it is a tournament game,
    // check to make sure that there are no conflicting games at this date and time
    if (teamIds.length > 0 || tournamentGameId) {
      const filterForProposedSlot = {
        date: req.validated.date,
        // Change preference to check teamids length first to avoid scheduling of teams at same time
        ...(teamIds.length > 0
          ? { "teams.teamid": { $in: teamIds } }
          : tournamentGameId
            ? {
              gameId: tournamentGameId,
            }
            : {}),
        eventid: req.validated.eventid,
        isPracticeGame: false,
        ...condition,
      };

      const findAllGamesOnDay = await ScheduleGamesModel.find(filterForProposedSlot).lean();

      let check = validateConfictingTimings(findAllGamesOnDay, proposedTimeSlot, gameDuration, req.validated.eventid)
      if (check) {
        let dateFormat = new Date(req.validated.date);

        // Methods on Date Object will convert from UTC to users timezonene
        // Set minutes to current minutes (UTC) + User local time UTC offset

        dateFormat.setMinutes(
          dateFormat.getMinutes() + dateFormat.getTimezoneOffset()
        );

        // Now we can use methods on the date obj without the timezone conversion

        return sendResponse(
          res,
          false,
          400,
          `Game is already scheduled for given teams on ${dateFormat.toDateString()} between ${check.startTime} and ${check.endTime}.`
        );
      }
    }

    // Check if the venue and court of the new game is already scheduled at the requested time
    const allGames = await ScheduleGamesModel.find(
      {
        date: req.validated.date,
        courtid: req.validated.courtid,
        organizationid: event.organizationid,
        isPracticeGame: false,
        ...condition,
      }
    )

    let checkAgain = validateConfictingTimings(allGames, proposedTimeSlot, gameDuration, req.validated.eventid)
    if (checkAgain) {
      const getEventName = await EventModel.findOne({ _id: checkAgain.eventid }).lean()
      const eventString = getEventName?.name ?? `Other Event`
      return sendResponse(
        res,
        false,
        400,
        `A match for ${eventString} is scheduled between ${checkAgain.startTime} and ${checkAgain.endTime}. If this match is not visible, please refresh your screen.`
      );
    }

    // if slot is available but status is publishedDraft and user wants to change position/ edit gmaes then delete previous game and then schedule it
    const checkStaffRequirement = await staffScheduleData({
      date: req.validated.date,
      courtid: req.validated.courtid,
      eventid: req.validated.eventid,
    });
    let staffRequirementId, allotedStaffForSchedule;
    if (checkStaffRequirement) {
      staffRequirementId = checkStaffRequirement._id;
    } else {
      // insert staff requiirement data into model
      allotedStaffForSchedule = 0;
      let staffrequirementCount: any = await getDivisionStaffCount(
        req.validated.divisionid
      );
      let obj = {
        eventid: req.validated.eventid,
        staffrequiredcount: parseInt(staffrequirementCount.staffCount),
        refereecount: parseInt(staffrequirementCount.referees),
        scorekeepercount: parseInt(staffrequirementCount.statMgrs),
        clockmanagercount: parseInt(staffrequirementCount.clockMgrs),
        allotedstaff: allotedStaffForSchedule,
        courtid: req.validated.courtid,
        venueid: req.validated.venueid,
        date: req.validated.date,
      };
      let staffrequirementData = await StaffRequirementModel.create(obj);
      staffRequirementId = staffrequirementData._id;
    }
    req.validated.staffRequirementdetail = staffRequirementId;

    result = await gameWithoutPublishedDraftExists(createGameObj);
    if (req.body.lastDropedSlot?.gameId) {
      let lastDroppedSlot = req.body.lastDropedSlot;
      condition.isMoved = false;
      const draftGameOutput = await draftModeHelper({
        condition,
        lastDroppedSlot,
        createGameObj,
      });
      if (!result) {
        result = draftGameOutput?.result;
        req.validated = draftGameOutput?.createGameObj;
      }
      checkIfPublished = draftGameOutput?.checkIfPublished;
    }
    if (!result && !req.body.lastDropedSlot?.date) {
      req.validated = await latestEditCheckForPublishedDraft(createGameObj);
    }
    req.validated.teams = [
      { teamid: team1Id?.toString(), home: true },
      { teamid: team2Id?.toString() },
    ];
    req.validated.startTime = req.validated.timeslot;
    req.validated.endTime = incrementTimeSane(
      req.validated.timeslot, gameDuration
    );
    req.validated.gameDuration = gameDuration
    const [team1Reg, team2Reg] = await Promise.all([
      team1Id
        ? EventRegistrationModel.findOne({
            event: req.validated.eventid,
            team: team1Id,
          }).lean()
        : Promise.resolve(null),
      team2Id
        ? EventRegistrationModel.findOne({
            event: req.validated.eventid,
            team: team2Id,
          }).lean()
        : Promise.resolve(null),
    ]);
    req.validated.awayDivisionid =
      req.body.awayDivisionid || team2Reg?.division;
    req.validated.isPairUp = req.body.isPairUp;
    req.validated.isPlaceholder = isPlaceholder;
    req.validated.placeholderName = placeholderName;
    req.validated.placeholderNameTeam0 = placeholderNameTeam0;
    req.validated.placeholderNameTeam1 = placeholderNameTeam1;

    if (!result) {
      const newScheduledGame = {
        ...(req.validated || {}),
      };
      const tournamentGameId = req.body.lastDropedSlot?.tournamentGameId;
      if (tournamentGameId && isValidObjectId(tournamentGameId)) {
        const game = await GameModel.findById(tournamentGameId).select([
          "bracketId",
          "groupId",
          "roundId",
          "number",
          "meta",
          "consolationGame",
        ]);
        const { bracketId, groupId, roundId, number } = game;
        const isMappedConsolation = game.consolationGame && groupId == undefined;
        newScheduledGame.isMappedConsolation = isMappedConsolation
        if (bracketId) {
          const bracket = await BracketModel.findById(bracketId);
          const group = !isMappedConsolation ? bracket?.groups?.find((g: any) => g._id.equals(groupId)) : 4;
          const round = !isMappedConsolation ? bracket?.rounds?.find((r: any) => r._id.equals(roundId)) : 1;
          if (!bracket) {
            return sendResponse(
              res,
              false,
              422,
              "Bracket is missing (deleted?)"
            );
          }
          if ((!isPlaceholder && !isMappedConsolation) && (!group || !round)) {
            return sendResponse(
              res,
              false,
              422,
              "Group / round is missing (deleted?)"
            );
          }
          newScheduledGame.gameId = tournamentGameId;
          newScheduledGame.bracketId = bracketId;
          if (group && round) {
            const groupNumber = group.number;
            const roundNumber = round.number;
            newScheduledGame.groupId = groupId;
            newScheduledGame.roundId = roundId;
            newScheduledGame.gameInRoundNumber = number;
            newScheduledGame.groupNumber = groupNumber;
            newScheduledGame.roundNumber = roundNumber;
            newScheduledGame.roundCount = !isMappedConsolation ? bracket.rounds.filter(
              (r: any) => r.groupId.toString() === groupId.toString()
            ).length : 1;
            newScheduledGame.gameInBracketNumber = !isMappedConsolation ? calcGameInBracketNumber(
              bracket,
              group,
              roundNumber,
              number
            ) : 1;
          }
        }
      }

      result = await ScheduleGamesModel.create(newScheduledGame);
      if (req.body.copyGame && getGame) {
        await copyGameScores(getGame, result, req.user.id)
      }
      result.isMappedConsolation = newScheduledGame.isMappedConsolation 
    }
    await addToGameHistory(result);

    let unschedule: any = {};
    let getDeletedPair: any;
    if (result && checkIfPublished) {
      unschedule = await deleteScheduleMatchHelper(
        [checkIfPublished],
        checkIfPublished?.status
      );
      getDeletedPair = await getSinglePair(
        checkIfPublished.eventid,
        checkIfPublished.teams[0],
        checkIfPublished.teams[1]
      );
      if (getDeletedPair) {
        getDeletedPair.isPairUp = checkIfPublished.isPairUp;
        if (!checkIfPublished.isPairUp && checkIfPublished.status != "draft") {
          getDeletedPair.isPairUp = true;
        }
        if (
          req.body.manual &&
          teamsArray.includes(checkIfPublished.teams[0].teamid.toString()) &&
          teamsArray.includes(checkIfPublished.teams[1].teamid.toString())
        ) {
          //deliberately sending false so that it doesn't get added back to tray;
          getDeletedPair.isPairUp = false;
        }
      }
    }
    createPracticeGameInvitations([result]);
    if (checkStaffRequirement) {
      // update alloted staff to schedule
      await updateStaffRequirements(checkStaffRequirement._id);
    }

    if (unschedule?.affectedGameIds?.length) {
      affectedGameIds = affectedGameIds.concat(unschedule.affectedGameIds);
    }
    const manualAssistantOn = req.body.hasOwnProperty("manualAssistantOn")
      ? req.body.manualAssistantOn
      : false;
    if (team1Reg && team2Reg) {
      affectedGameIds = await schedulegameRestrictionsHelper({
        eventid: req.params.event,
        gameDuration,
        result,
        team1,
        team2,
        condition,
        affectedGameIds,
        teamsArray,
        team1Reg,
        team2Reg,
        manualAssistantOn,
      } as any);
    }

    if (result.bracketId && !result.isPlaceholder && !result.isMappedConsolation) {
      const gs = await updateTournamentRestrictions(result, req);
      affectedGameIds.push(...gs);
    }

    const results = await getGameResult(result._id);
    if (results) {
      result = results[0];
    }
    let affectGameStatuses = [];
    if (affectedGameIds.length > 0) {
      affectGameStatuses = await getAffetcedGames(affectedGameIds);
    }
    result.affectGameStatuses = affectGameStatuses;
    result.oldStaffRequirementDetail = unschedule.staffRequirementdetail;
    result.getDeletedPair = getDeletedPair;
    result.deletedGameId = req.body.lastDropedSlot?.gameId;
    return sendResponse(
      res,
      true,
      200,
      "Slot booked succesfully.",
      result,
    );
  } catch (err) {
    logger.error("schedulegames.controller.schedulegame: internal error", {
      error: err,
    });
    next(err);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Get list of scheduled games grouped by division
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getScheduleCountDivisionWise = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let condition: mongoose.FilterQuery<any> = {
      eventid: new mongoose.Types.ObjectId(req.validated.eventid),
    };

    if (req.query.mode === "published") {
      condition.status = "published";
    }
    if (req.query.mode === "draft") {
      condition.isMoved = false;
    }
    let result = await ScheduleGamesModel.aggregate([
      {
        $match: condition,
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
          },
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                          // {
                          //   $eq: [
                          //     "$division",
                          //     "$$divisionid",
                          //   ],
                          // },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      registeredName: "$registeredName",
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $project: {
                orgname: "$eventdata.registeredName",
                name: { $ifNull: ["$eventdata.registeredName", "$name"] },
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teams",
        },
      },
      {
        $group: {
          _id: {
            team: "$teams",
          },
          divisionid: {
            $first: "$divisionid",
          },
          count: {
            $sum: 1,
          },
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "divisionid",
          foreignField: "_id",
          as: "divisionDetails",
          pipeline: [
            {
              $project: {
                divisionName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$divisionDetails",
        },
      },
      {
        $addFields: {
          "_id.team.total": "$count",
          "_id.team.filtered": "$count",
        },
      },
      {
        $group: {
          _id: "$divisionDetails",
          teams: {
            $push: "$_id.team",
          },
        },
      },
      {
        $set: {
          teams: {
            $sortArray: {
              input: "$teams",
              sortBy: { total: -1 },
            },
          },
        },
      },
      {
        $project: {
          _id: "$_id._id",
          divisionName: "$_id.divisionName",
          teams: "$teams",
        },
      },
      {
        $sort: {
          divisionName: 1,
        },
      },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Schedule fetched succesfully.",
      result
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.getScheduleCountDivisionWise internal:error",
      { error }
    );
    next(error);
  }
};
/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Get list of scheduled games grouped by division
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getGameListing = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  const passthroughFields = [
    "divisionid",
    "date",
    "timeslot",
    "gridTimeSlot",
    "venueid",
    "courtid",
    "status",
    "isMoved",
    "previousPublishedGameId",
    "manual",
    "gameDuration",
    ...scheduleGamesModelExhibitionFields,
    ...scheduleGamesModelPlaceholderFields,
    ...scheduleGamesModelTournamentsFields,
  ];

  try {
    const condition: mongoose.FilterQuery<any> = {};
    condition.eventid = new mongoose.Types.ObjectId(req.params.event);

    if (isValidObjectId(req.query.division)) {
      condition.divisionid = new mongoose.Types.ObjectId(req.query.division as string);
    }

    if (isValidObjectId(req.query.venue)) {
      condition.venueid = new mongoose.Types.ObjectId(req.query.venue as string);
    }

    if (isValidObjectId(req.query.team)) {
      // Assuming teams is an embedded array within your schema
      condition["teams.teamid"] = new mongoose.Types.ObjectId(req.query.team as string);
    }

    if (req.query.status) {
      condition.status = req.query.status;
    }

    if (req.query.date) {
      if (typeof req.query.date !== 'string') {
        return sendResponse(res, false, 400, "date query must be a string of format MM-DD-YYYY");
      }

      // Expect date to come in format "MM-DD-YYYY"
      const [month, day, year] = req.query.date.split("-").map((part: string) => parseInt(part));
      if (!month || !day || !year) {
        return sendResponse(res, false, 400, "date query must be a string of format MM-DD-YYYY");
      }

      const startDate = new Date(Date.UTC(year, month - 1, day));
      const endDate = new Date(Date.UTC(year, month - 1, day + 1));

      condition.date = { $gte: startDate, $lt: endDate };
    }

    const sortOrder: mongoose.FilterQuery<any> = {
      startTimestamp: 1,
    };

    let skipLimit: PipelineStage[] = [];
    // Parsing the limit should be removed when the proper data will be passed from FE. Receiving value of limit as String "70?mode=undefined" instead of integer 70
    if (parseInt(req.query.limit as string) > 0) {
      const limit = parseInt(req.query.limit as string);
      const page = parseInt(req.query.limit as string) > 0 ? parseInt(req.query.page as string) : 1;
      const skip = limit * (page - 1);
      skipLimit = makeSortSkipLimitStages(sortOrder, skip, limit);
    }
    const pipeline: PipelineStage[] = [
      {
        $match: condition,
      },
      ...skipLimit,
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
            calendarEventId: "$_id",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      registeredName: "$registeredName",
                      minimumGamePerteam: 1,
                      division:1
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $lookup: {
                from: "calendareventhistories",
                as: "calendarHistoryScores",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ["$calendarEventId", "$$calendarEventId"] },
                          // { $eq: ["$role", "programStaff"] },
                        ],
                      },
                    },
                  },
                  {
                    $sort: {
                      createdAt: -1,
                    },
                  },
                  { $limit: 1 },
                  { $project: { _id: 0, teamsScores: 1 } },
                ],
              },
            },
            {
              $unwind: {
                preserveNullAndEmptyArrays: true,
                path: "$calendarHistoryScores",
              },
            },
            {
              $addFields: {
                "calendarHistoryScores.teamsScores": {
                  $map: {
                    input: "$calendarHistoryScores.teamsScores",
                    as: "teamScore",
                    in: {
                      $mergeObjects: [
                        "$$teamScore",
                        {
                          won: {
                            $cond: {
                              if: {
                                $eq: [
                                  "$$teamScore.score",
                                  {
                                    $max: "$calendarHistoryScores.teamsScores.score",
                                  },
                                ],
                              },
                              then: true,
                              else: false,
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
            {
              $addFields: {
                "calendarHistoryScores.filteredTeamsScores": {
                  $filter: {
                    input: "$calendarHistoryScores.teamsScores",
                    as: "teamScore",
                    cond: {
                      $eq: ["$$teamScore.teamId", "$_id"],
                    },
                  },
                },
              },
            },
            {
              $addFields: {
                calendarHistoryScores:
                  "$calendarHistoryScores.filteredTeamsScores",
              },
            },
            {
              $project: {
                orgname: "$name",
                name: {
                  $ifNull: ["$eventdata.registeredName", "$name"],
                },
                logo: 1,
                teamRegistrationId: "$eventdata._id",
                teamid: "$$teamObj.teamid",
                teamDivision: "$eventdata.division",
                home: "$$teamObj.home",
                score: {
                  $ifNull: [
                    {
                      $arrayElemAt: ["$calendarHistoryScores.score", 0],
                    },
                    "$$teamObj.score",
                  ],
                },
                won: {
                  $ifNull: [
                    {
                      $arrayElemAt: ["$calendarHistoryScores.won", 0],
                    },
                    "$$teamObj.won",
                  ],
                },
                minimumGamePerteam: {
                  $ifNull: ["$eventdata.minimumGamePerteam", 0],
                },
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
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          ...makeGroupFirst([
            ...passthroughFields,
            "eventid",
            "pairname",
            "autoschedule",
            "teamsDetails",
            "createdAt",
            "videoUrl",
            "startTime",
            "endTime",
            "videoUrlStatus",
            "updatedAt",
            "staffRequirementdetail",
            "mobileOverRide",
            "startTimestamp",
          ]),
        },
      },
      ...lookupVenueStages(),
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "court",
          pipeline: [
            {
              $project: {
                courtName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$court",
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffRequirementdetail",
          pipeline: [
            {
              $project: {
                staffrequiredcount: 1,
                allotedstaff: 1,
                refereecount: {
                  $cond: {
                    if: { $gt: ["$refereecount", "$publishedRefereecount"] },
                    then: "$refereecount",
                    else: "$publishedRefereecount",
                  },
                },
                scorekeepercount: {
                  $cond: {
                    if: {
                      $gt: ["$scorekeepercount", "$publishedScorekeepercount"],
                    },
                    then: "$scorekeepercount",
                    else: "$publishedScorekeepercount",
                  },
                },
                clockmanagercount: {
                  $cond: {
                    if: {
                      $gt: [
                        "$clockmanagercount",
                        "$publishedClockmanagercount",
                      ],
                    },
                    then: "$clockmanagercount",
                    else: "$publishedClockmanagercount",
                  },
                },
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffRequirementdetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...lookupBracketStages as PipelineStage[],
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.referee", []],
            },
          },
          as: "registeredReferee",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.scorekeeper", []],
            },
          },
          as: "registeredScorekeeper",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.clockmanager", []],
            },
          },
          as: "registeredClockmanager",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $addFields: {
          difference: {
            $function: {
              body: function (timeSlot: string, gridTimeSlot: string) {
                if (!gridTimeSlot) {
                  return 0;
                }
                let splitTimeSlot = timeSlot.split(" ");
                let gridSplitTimeSlot = gridTimeSlot.split(" ");
                let timeslot: any = new Date(
                  new Date().toLocaleDateString().replace(/-/g, "/") +
                  " " +
                  splitTimeSlot[0] +
                  ":00"
                );
                let gridTime: any = new Date(
                  new Date().toLocaleDateString().replace(/-/g, "/") +
                  " " +
                  gridSplitTimeSlot[0] +
                  ":00"
                );
                return Math.floor(Math.abs(timeslot - gridTime) / 1000 / 60);
              },
              args: ["$timeslot", "$gridTimeSlot"],
              lang: "js",
            },
          },
        },
      },
      ...makeLookupOpponentsStages() as PipelineStage[],
      {
        $project: {
          ...makeSimpleProject([
            ...passthroughFields,
            "publishedOn",
            "startTimestamp",
            "teams",
            "bracket",
            "difference",
            "opponent1",
            "opponent2",
            "startTime",
            "endTime",
          ]),
          venueName: "$venue.venueName",
          courtName: "$court.courtName",
          mobileOverRide: {
            $ifNull: ["$mobileOverRide", ""],
          },
          isMoved: { $ifNull: ["$isMoved", false] },
          previousPublishedGameId: {
            $ifNull: ["$previousPublishedGameId", ""],
          },
          refereeDetail: {
            total: "$staffRequirementdetail.refereecount",
            registered: {
              $size: {
                $filter: {
                  input: "$registeredReferee",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registeredReferee",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registeredReferee",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
          },
          clockmanagerDetail: {
            total: "$staffRequirementdetail.clockmanagercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registeredClockmanager",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registeredClockmanager",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registeredClockmanager",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
          },
          scorekeeperDetail: {
            total: "$staffRequirementdetail.scorekeepercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registeredScorekeeper",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registeredScorekeeper",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registeredScorekeeper",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
          },
        },
      },
      {
        $sort: sortOrder,
      },
    ];
    const result = await ScheduleGamesModel.aggregate(pipeline);
    await addBracketFieldsToGames(result, {
      abbreviatedName: false,
      deleteBracketFieldAfterwards: true,
    });
    if (req.query.mode === "draft") {
      condition.isMoved = false;
    }
    if (req.query.mode === "published") {
      condition.status = "published";
    }

    const countGames = await ScheduleGamesModel.countDocuments({
      ...condition,
    });

    delete condition.isMoved;
    const totalCounts = await ScheduleGamesModel.countDocuments(condition);

    return sendResponse(
      res,
      true,
      200,
      "Game list fetched successfully.",
      result,
      countGames,
      null, // added so that fanpoint will be null in helper
      totalCounts
    );
  } catch (error) {
    logger.error("schedulegames.controller.getGameListing internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  getGameFiltersForDate
 * Returns lists of all the unique divisions, venues, and teams for games scheduled on a certain day
 */
const getGameFiltersForDate = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const condition: mongoose.FilterQuery<any> = {};

    condition.eventid = new mongoose.Types.ObjectId(req.params.event);

    if (req.query.date) {
      if (typeof req.query.date !== 'string') {
        return sendResponse(res, false, 400, "date query must be a string of format MM-DD-YYYY");
      }

      // Expect date to come in format "MM-DD-YYYY"
      const [month, day, year] = req.query.date.split("-").map((part: string) => parseInt(part));
      if (!month || !day || !year) {
        return sendResponse(res, false, 400, "date query must be a string of format MM-DD-YYYY");
      }

      const startDate = new Date(Date.UTC(year, month - 1, day));
      const endDate = new Date(Date.UTC(year, month - 1, day + 1));

      condition.date = { $gte: startDate, $lt: endDate };
    }
    console.log(condition);
    const games = await ScheduleGamesModel.find(
      condition,
      {
        divisionid: 1,
        venueid: 1,
        teams: 1
      }
    ).lean();

    let uniqueDivisions: any[] = [];
    let uniqueVenues: any[] = [];
    let uniqueTeams: any[] = [];

    games.forEach(game => {
      const divisionId = game.divisionid ? game.divisionid.toString() : null;
      if (
        divisionId &&
        !uniqueDivisions.includes(divisionId)
      ) {
        uniqueDivisions.push(divisionId);
      }

      const venueId = game.venueid ? game.venueid.toString() : null;
      if (
        venueId &&
        !uniqueVenues.includes(venueId)
      ) {
        uniqueVenues.push(game.venueid);
      }

      if (Array.isArray(game.teams)) {
        game.teams.forEach(team => {
          const teamId = team.teamid ? team.teamid.toString() : null;
          if (
            teamId &&
            !uniqueTeams.includes(teamId)
          ) {
            uniqueTeams.push(teamId);
          }
        });
      }
    });

    return sendResponse(
      res,
      true,
      200,
      "Game filters fetched successfully",
      {
        date: req.query.date,
        divisions: uniqueDivisions,
        venues: uniqueVenues,
        teams: uniqueTeams
      }
    );
  } catch (error) {
    logger.error("schedulegames.controller.getFiltersForDate internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Unschedule games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const unscheduleAllByEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const gamesCondtion = {
      date: {
        $gte: new Date(req.validated.startDate.toISOString()),
        $lte: new Date(req.validated.endDate.toISOString()),
      },
      eventid: req.validated.eventid,
    };
    const draftCondition = {
      ...gamesCondtion,
      status: { $in: ["draft"] },
    };
    const publishedCondition = {
      ...gamesCondtion,
      status: "published",
    };
    const allScheduleGames = await ScheduleGamesModel.find(
      draftCondition
    ).lean();
    if (allScheduleGames.length < 1) {
      return sendResponse(res, true, 200, "No schedule Matches found.");
    }
    //added this to delete game RSVP and Staff Pay on unschedule
    await deleteScheduleMatchHelper(allScheduleGames);

    const allPublishedGames = await ScheduleGamesModel.find(publishedCondition)
      .populate({ path: "divisionid" })
      .lean();

    let obj1: any = {};
    let bulkUpdateStaffRequirements = [];
    for (let game of allPublishedGames) {
      if (!obj1.hasOwnProperty(game.date + " " + game.courtid)) {
        let checkNumOfGames = allPublishedGames.filter(
          (singleGame: any) =>
            singleGame.staffRequirementdetail?.toString() ==
            game.staffRequirementdetail?.toString()
        );
        const maxCounts = await updateStaffCount(checkNumOfGames);
        bulkUpdateStaffRequirements.push({
          updateOne: {
            filter: {
              _id: game.staffRequirementdetail,
            },
            update: {
              $set: maxCounts,
            },
          },
        });
        obj1[game.date + " " + game.courtid] = 1;
      }
    }
    await StaffRequirementModel.bulkWrite(bulkUpdateStaffRequirements);
    return sendResponse(res, true, 200, "Unscheduled successfully.");
  } catch (error) {
    logger.error(
      "schedulegames.controller.unscheduleAllByEvent internal:error",
      { error }
    );
    next(error);
  }
};

const getPublishableGamesByEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, false, 400, "No event id provided");
    }

    const eventId = new mongoose.Types.ObjectId(req.params.event);
    const eventData = await EventModel.findById(eventId)
    const passthroughFields = [
      "eventid",
      "pairname",
      "divisionid",
      "date",
      "autoschedule",
      "status",
      "courtid",
      "staffRequirementdetail",
      "isMoved",
      "previousPublishedGameId",
      ...scheduleGamesModelExhibitionFields,
      ...scheduleGamesModelPlaceholderFields,
      ...scheduleGamesModelTournamentsFields,
    ];
    const pipeline = [
      // Find division name
      {
        $lookup: {
          from: "divisions",
          localField: "divisionid",
          foreignField: "_id",
          as: "division",
          pipeline: [
            {
              $project: {
                divisionName: 1,
              },
            },
          ],
        },
      },
      // Find venue name
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venue",
          pipeline: [
            {
              $project: {
                venueName: 1,
              },
            },
          ],
        },
      },
      // Find court name
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "court",
          pipeline: [
            {
              $project: {
                courtName: 1,
              },
            },
          ],
        },
      },
      // Find registered names of both teams
      {
        $addFields: {
          leftTeamId: {
            $arrayElemAt: ["$teams.teamid", 0]
          },
          rightTeamId: {
            $arrayElemAt: ["$teams.teamid", 1]
          }
        }
      },
      {
        $lookup: {
          from: "teams",
          let: { eventId: "$eventid" },
          localField: "leftTeamId",
          foreignField: "_id",
          as: "leftTeam",
          pipeline: [...getRegisterNameLookup()],
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { eventId: "$eventid" },
          localField: "rightTeamId",
          foreignField: "_id",
          as: "rightTeam",
          pipeline: [...getRegisterNameLookup()],
        },
      },
      ...lookupBracketStages,
      // Filter returned fields
      {
        $project: {
          ...makeSimpleProject(passthroughFields),
          _id: 1,
          pairname: 1,
          leftTeam: 1,
          rightTeam: 1,
          teams:1,
          division: 1,
          date: 1,
          timeslot: 1,
          startTimestamp: 1,
          endTimestamp: 1,
          gameDuration: { $ifNull: ["$gameDuration", eventData.gameDuration] },
          status: 1,
          venue: 1,
          court: 1,
          isMoved: 1,
          previousPublishedGameId: 1,
          bracket:1,
          ...scheduleGamesModelExhibitionFields,
          ...scheduleGamesModelPlaceholderFields,
          ...scheduleGamesModelTournamentsFields,
        },
      },
    ]
    const unpublishedGames = await ScheduleGamesModel.aggregate([
      // Starting filter
      {
        $match: {
          eventid: eventId,
          $or: [
            {
              // These represent the following types of games:
              //  - draft - New, unpublished games
              //  - publishedDraft - Previously published game that has been updated.
              status: { $in: ["draft", "publishedDraft"] },
            },
            {
              // These represent games that have been removed from the schedule and are ready for deletion
              isMoved: true,
              previousPublishedGameId: null,
            },
          ],
        },
      },
      ...pipeline,
      {
        $lookup: {
          from: "schedulegames",
          localField: "previousPublishedGameId",
          foreignField: "_id",
          as: "previousPosition",
          pipeline: [
            ...pipeline
          ]
        }
      },
      {
        $addFields: {
          previousPosition: { $first: "$previousPosition" }
        }
      }
    ]);

    // Removed games that are related to updated games will automatically
    // be deleted and don't need to be returned.
    // Identify any removed games that are NOT related to updated games and return those
    const previousGameIds = unpublishedGames
      .filter((game: any) => game.previousPublishedGameId)
      .map((game: any) => game.previousPublishedGameId.toString());
    const gamesById:any = {}
    const gamesToReturn = unpublishedGames.filter((game: any) => {
      if (game.isMoved) {
        if (!previousGameIds.includes(game._id.toString())) {
          return true;
        }
      } else {
        return true;
      }
    });
    await addBracketFieldsToGames(gamesToReturn, {
      deleteBracketFieldAfterwards: true,
      abbreviatedName: true,
    });
    const replaceNullTeams = gamesToReturn.map((game:any) => {
      if (game.leftTeam.length === 0) {
        game.leftTeam = [game.teams[0]]
      }
      if (game.rightTeam.length === 0) {
        game.rightTeam = [game.teams[1]]
      }
      return game
    })
    return sendResponse(
      res,
      true,
      200,
      "Found all 'draft', 'publishedDraft', and removed games",
      replaceNullTeams,
      replaceNullTeams.length
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.getPublishableGamesByEvent internal:error",
      { error }
    );
    next(error);
  }
};

const publishScheduleByGameId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  const gamesToUpdateIds = req.body.gamesToUpdate.map((gameId: string) =>
    new mongoose.Types.ObjectId(gameId)
  );

  // Base condition
  const condition: mongoose.FilterQuery<any> = {
    eventid: new mongoose.Types.ObjectId(req.params.eventId),
    _id: { $in: gamesToUpdateIds },
  };
  let findConflictingGames = await ScheduleGamesModel.aggregate([
    {
      $match: {
        ...condition,
        status: { $ne: "published" },
        "teams.teamid": { $ne: null }, // Not comparing placeholder games.
        isPlaceholder: false
      },
    },
    {
      $lookup: {
        as: "schedulegames",
        from: "schedulegames",
        foreignField: "eventid",
        localField: "eventid",
        let: {
          courtid: "$courtid",
          date: "$date",
          startTimestamp: "$startTimestamp",
          endTimestamp: "$endTimestamp",
          gridTimeSlot: "$gridTimeSlot",
          teams: "$teams",
          id: "$_id",
          previousPublishedGameId: "$previousPublishedGameId",
        },
        pipeline: [
          {
            $addFields: {
              team1: {
                $first: "$$teams.teamid"
              },
              team2: {
                $last: "$$teams.teamid"
              }
            }
          },
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $ne: ["$_id", "$$previousPublishedGameId"]
                  },
                  {
                    $ne: ["$_id", "$$id"]
                  },
                  {
                    $or: [
                      {
                        $in: [
                          "$team1",
                          "$teams.teamid"
                        ]
                      },
                      {
                        $in: [
                          "$team2",
                          "$teams.teamid"
                        ]
                      },
                      {
                        $eq: [
                          "$courtid",
                          "$$courtid"
                        ]
                      }
                    ]
                  },
                  {
                    $or: [
                      {
                        $and: [
                          {
                            $lt: [
                              "$startTimestamp",
                              "$$endTimestamp"
                            ]
                          },
                          {
                            $gte: [
                              "$startTimestamp",
                              "$$startTimestamp"
                            ]
                          }
                        ]
                      },
                      {
                        $and: [
                          {
                            $gt: [
                              "$endTimestamp",
                              "$$startTimestamp"
                            ]
                          },
                          {
                            $lte: [
                              "$endTimestamp",
                              "$$endTimestamp"
                            ]
                          }
                        ]
                      },
                      {
                        $and: [
                          {
                            $lt: [
                              "$$endTimestamp",
                              "$endTimestamp"
                            ]
                          },
                          {
                            $gt: [
                              "$$startTimestamp",
                              "$startTimestamp"
                            ]
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            }
          }
        ]
      }
    },
    {
      $project: {
        schedulegames: 1
      }
    },
    {
      $unwind: "$schedulegames"
    }
  ])
  findConflictingGames = findConflictingGames.map(x => x.schedulegames)

  let remainingGames = new Set()
  let foundGames = new Set()
  for (let x of findConflictingGames) {
    if (req.body.gamesToUpdate.includes(x._id.toString())) {
      foundGames.add(x._id.toString())
      continue;
    }
    remainingGames.add(x._id.toString())
  }
  const publishedDraftGames = await ScheduleGamesModel.find({ previousPublishedGameId: { $in: [...remainingGames] } }).lean()
  for (let x of publishedDraftGames) {
    if (req.body.gamesToUpdate.includes(x._id.toString())) {
      remainingGames.delete(x.previousPublishedGameId.toString())
      foundGames.add(x._id.toString())
      continue;
    }
  }
  if (remainingGames.size > 0) {
    return sendResponse(
      res,
      false,
      400,
      "Please review and select all linked/related games.",
    );
  }
  await publishSchedule(condition, req, res, next);
  syncGamesToCalendar(gamesToUpdateIds);

  const draftGames = await ScheduleGamesModel.find(condition).lean()

  const bracketsToUpdate = new Set()

  for (let game of draftGames) {
    bracketsToUpdate.add(game.bracketId)
  }
  for (let bracket of bracketsToUpdate) {
    calculatePotentialGamesForBracket(bracket, req.params.eventId, req.user.id)
  }

};

const publishScheduleByEventId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  const startDate = new Date(req.validated.startDate.toISOString());
  const endDate = new Date(req.validated.endDate.toISOString());
  const condition: mongoose.FilterQuery<any> = {
    date: {
      $gte: startDate,
      $lte: endDate,
    },
    eventid: new mongoose.Types.ObjectId(req.validated.eventid),
  };

  publishSchedule(condition, req, res, next);
};

const publishSchedule = async (condition: mongoose.FilterQuery<any>, req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const draftCondition = {
      ...condition,
      status: "draft",
    };
    const publishedOn = Date.now();
    let startTime = performance.now()
    const draftGames = await ScheduleGamesModel.find(draftCondition).lean();
    console.log("draftGames", performance.now() - startTime)
    startTime = performance.now()
    const games = await getPublishedGames(draftCondition);
    console.log("games getPublisedGames", performance.now() - startTime)
    startTime = performance.now()
    await ScheduleGamesModel.updateMany(draftCondition, {
      $set: { status: "published", publishedOn: publishedOn },
    });
    console.log("updateMany to Published state", performance.now() - startTime)
    
    // send games from optimized pipeline
    if (games.length > 0) {
      sendPNOnPublishedGame(games, false, "");
    }
    const venueAndCourtData = [
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueid",
          pipeline: [
            {
              $project: {
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueid",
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
                courtName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$courtid",
        },
      },
    ];
    const teamsPipeline = [
      {
        $addFields: {
          leftTeamId: {
            $first: "$teams.teamid",
          },
          rightTeamId: {
            $last: "$teams.teamid",
          },
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { eventId: "$eventid" },
          localField: "leftTeamId",
          foreignField: "_id",
          as: "leftTeamId",
          pipeline: [...getRegisterNameLookup()],
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { eventId: "$eventid" },
          localField: "rightTeamId",
          foreignField: "_id",
          as: "rightTeamId",
          pipeline: [...getRegisterNameLookup()],
        },
      },
    ];
    const eventDetailsPipelineStage = [
      {
        $lookup: {
          from: "events",
          localField: "eventid",
          foreignField: "_id",
          as: "event",
        },
      },
      {
        $unwind: {
          path: "$event",
        },
      },
    ];
    // case 1 old published and its publishedDraft are with in range of publish
    const case1Condition = {
      ...condition,
      status: "publishedDraft",
    };
    startTime = performance.now()
    const case1Games = await ScheduleGamesModel.aggregate([
      {
        $match: {
          ...case1Condition,
        },
      },
      ...venueAndCourtData,
      ...teamsPipeline,
      ...eventDetailsPipelineStage,
      {
        $lookup: {
          from: "schedulegames",
          localField: "previousPublishedGameId",
          foreignField: "_id",
          as: "oldGame",
          pipeline: [...venueAndCourtData, ...teamsPipeline],
        },
      },
      {
        $addFields: {
          oldGame: {
            $first: "$oldGame",
          },
        },
      },
    ]);
    console.log("case1Games", performance.now() - startTime)

    let deleteGames = [];
    const updateGames = [];
    for (const editedGame of case1Games) {
      if (editedGame.oldGame) {
        updateGames.push(new mongoose.Types.ObjectId(editedGame._id));
        deleteGames.push(editedGame.oldGame);
        sendPnOfEditPublishedGames({
          oldGame: editedGame.oldGame,
          teamsArray: [
            editedGame.leftTeamId[0]?._id,
            editedGame.rightTeamId[0]?._id,
          ],
          newGame: editedGame,
        });
      }
    }
    startTime = performance.now()
    //attach history to new object
    await ScheduleGamesModel.aggregate([
      { $match: { _id: { $in: updateGames } } },
      {
        $lookup: {
          from: "schedulegames",
          localField: "previousPublishedGameId",
          foreignField: "_id",
          as: "oldPublishedGame",
        },
      },
      {
        $unwind: "$oldPublishedGame",
      },
      {
        $set: {
          gameHistory: {
            $filter: {
              input: "$oldPublishedGame.gameHistory",
              cond: { $eq: ["$$this.status", "published"] },
            },
          },
        },
      },
      {
        $unset: "oldPublishedGame.gameHistory",
      },
      {
        $set: {
          gameHistory: {
            $concatArrays: ["$gameHistory", ["$oldPublishedGame"]],
          },
        },
      },
      {
        $merge: {
          into: "schedulegames",
          on: "_id",
          whenMatched: "replace",
        },
      },
    ]);
    console.log("attach history", performance.now() - startTime)
    
    startTime = performance.now()
    await ScheduleGamesModel.updateMany(
      { _id: { $in: updateGames } },
      {
        $set: { status: "published", publishedOn: new Date() },
        $unset: { previousPublishedGameId: "" },
      }
    );
    console.log("case1Games update", performance.now() - startTime)
    startTime = performance.now()

    const unscheduleCase1: any = await deleteScheduleMatchHelper(
      deleteGames,
      "true"
    );

    const allDeletedGamesPairs: any[] = [];
    let affectedGameIds: any[] = [];
    if (unscheduleCase1?.affectedGameIds?.length) {
      affectedGameIds = affectedGameIds.concat(unscheduleCase1.affectedGameIds);
    }

    // case 2 old published is in range and its publishedDraft is not
    const case2Condition = {
      ...condition,
      isMoved: true,
    };
    startTime = performance.now()
    const case2Games = await ScheduleGamesModel.aggregate([
      {
        $match: {
          ...case2Condition,
        },
      },
      ...venueAndCourtData,
      ...teamsPipeline,
      ...eventDetailsPipelineStage,
      {
        $lookup: {
          from: "schedulegames",
          localField: "_id",
          foreignField: "previousPublishedGameId",
          as: "newGame",
          pipeline: [...venueAndCourtData, ...teamsPipeline],
        },
      },
      {
        $addFields: {
          newGame: {
            $first: "$newGame",
          },
        },
      },
    ]);
    console.log("case2Games", performance.now() - startTime)
    const case2UpdateGames = [];
    let case2DeleteGames = [];
    for (const case2editedGame of case2Games) {
      if (case2editedGame.newGame) {
        case2UpdateGames.push(
          new mongoose.Types.ObjectId(case2editedGame.newGame._id)
        );
      }
      case2DeleteGames.push(case2editedGame);
    }
    await ScheduleGamesModel.updateMany(
      { _id: { $in: case2UpdateGames } },
      { $set: { status: "draft" }, $unset: { previousPublishedGameId: "" } }
    );
    startTime = performance.now()
    const unscheduleCase2: any = await deleteScheduleMatchHelper(case2DeleteGames);
    console.log("deleteCase2Games", performance.now() - startTime)
    if (unscheduleCase2?.affectedGameIds?.length) {
      affectedGameIds = affectedGameIds.concat(unscheduleCase2.affectedGameIds);
    }
    let deletedStaffRequirements: any[] = [];
    case2DeleteGames = case2DeleteGames.map((game) => game._id);
    deleteGames = deleteGames.map((game) => game._id);
    let deletedGames = case2DeleteGames.concat(deleteGames);
    if (unscheduleCase2?.deleteStaffRequirements?.length > 0) {
      deletedStaffRequirements = deletedStaffRequirements.concat(
        unscheduleCase2?.deleteStaffRequirements
      );
    }
    if (unscheduleCase1?.deleteStaffRequirements?.length > 0) {
      deletedStaffRequirements = deletedStaffRequirements.concat(
        unscheduleCase1.deleteStaffRequirements
      );
    }
    affectedGameIds = affectedGameIds.concat(
      case2UpdateGames,
      updateGames,
      draftGames.map((game) => game._id)
    );

    // Update Game RSVPs for published games
    // Find Staff Requirement IDs for all updated games
    const staffRequirementIds = [];
    // First, get the RSVPs from any "draft" games
    for (const draftGame of draftGames) {
      staffRequirementIds.push(draftGame.staffRequirementdetail);
    }
    // Then, get the RSVPs from any "publishedDraft" games
    for (const publishedDraftGame of case1Games) {
      staffRequirementIds.push(publishedDraftGame.staffRequirementdetail);
    }
    // Finally, get the RSVPs from any "moved" games
    for (const movedGame of case2Games) {
      staffRequirementIds.push(movedGame.staffRequirementdetail);
    }

    const eventId = condition.eventid;
    // startTime = performance.now()
    // // await ScheduleGameStaffRsvpModel.updateMany(
    // //   {
    // //     eventid: eventId,
    // //     staffRequirementId: { $in: staffRequirementIds },
    // //   },
    // //   { $set: { gameStatus: "published" } }
    // // );
    // console.log("update staff game rsvp", performance.now() - startTime)


    const publishedCondition = {
      status: "published",
    };
    const eventDetail = await EventModel.findOne({ _id: eventId }).lean();
    const getGeneralRestricition = await GeneralRestrictionModel.findOne({
      event: eventId,
    }).lean();
    const manualSettings = await ManualSchedulerSettingsModel.findOne({
      event: eventId,
    }).lean();
    startTime = performance.now()

    let allPublishedGames = await ScheduleGamesModel.find({
      eventid: eventId,
      ...publishedCondition,
    }).lean();
    console.log("allPublishedGames", performance.now() - startTime)

    // check if manually game  is scheduled on past date from current date
    updateGameToCompleted(allPublishedGames);
    allPublishedGames = JSON.parse(JSON.stringify(allPublishedGames));
    if (affectedGameIds.length > 0) {
      const affectIdArray = new Set(affectedGameIds.map((x) => x.toString()));
      const allPublishedGamesIds = indexById(allPublishedGames);
      const gamesToRecalulateRestrictions = [];
      for (const singleId of affectIdArray) {
        const game = allPublishedGamesIds[singleId];
        if (game && !game.isPlaceholder) {
          gamesToRecalulateRestrictions.push(game);
        }
      }
      let restrictionsArray: any = await RestrictionStatusModel.find({
        scheduleid: { $in: [...affectIdArray] },
      }).lean();
      let getRestrictionStatuses: any = {
        arr: [],
        affectedGameIds: [],
      };
      restrictionsArray = indexByProperty(
        restrictionsArray,
        (x) => x.scheduleid
      );
      startTime = performance.now()
      if (gamesToRecalulateRestrictions.length > MINIMUM_GAME_LIMIT) {
        const chunkSize = Math.ceil(
          gamesToRecalulateRestrictions.length / NUMBER_OF_THREADS
        );
        const chunkedData = _.chunk(gamesToRecalulateRestrictions, chunkSize);
        const getRestrictionStatusPromises = [];
        for (const chunk of chunkedData) {
          getRestrictionStatusPromises.push(
            runWorker(WORKER_THREADS_HANDLER.countBasedRestrictionUpdates, {
              allPublishedGames: JSON.stringify(allPublishedGames),
              restrictionsArray: JSON.stringify(restrictionsArray),
              gameDuration: JSON.stringify(eventDetail.gameDuration),
              condition: JSON.stringify(publishedCondition),
              getGeneralRestricition: JSON.stringify(getGeneralRestricition),
              eventid: JSON.stringify(eventId),
              manualSettings: JSON.stringify(manualSettings),
              gamesToRecalulateRestrictions: JSON.stringify(chunk),
            })
          );
        }
        await Promise.allSettled(getRestrictionStatusPromises).then(
          (results) => {
            results.forEach((result) => {
              if (result.status === "fulfilled") {
                getRestrictionStatuses.arr.push(...result.value.arr);
                getRestrictionStatuses.affectedGameIds.push(
                  ...result.value.affectedGameIds
                );
              }
            });
          }
        );
      } else {
        const gamesByWeekforDate: any = {};
        for (const result of gamesToRecalulateRestrictions) {
          const teamsArray = [
            result.teams[0]?.teamid,
            result.teams[1]?.teamid,
          ].filter(Boolean);

          if (teamsArray.length < 2) {
            continue;
          }
          if (!gamesByWeekforDate[result.date]) {
            gamesByWeekforDate[result.date] = getPerWeekGames({
              givenDate: result.date,
              totalScheduleGames: allPublishedGames,
            });
          }
          let calculatedRestrictions = await countBasedRestrictions({
            gameDuration: eventDetail.gameDuration,
            condition: publishedCondition,
            getGeneralRestricition,
            result,
            teamsArray,
            eventid: eventId,
            manualSettings,
            gridView: "published",
            totalScheduleGames: gamesByWeekforDate[result.date],
            restrictionsArray: restrictionsArray[result._id] ?? [],
          });
          getRestrictionStatuses.arr = getRestrictionStatuses.arr.concat(
            calculatedRestrictions.arr
          );
          getRestrictionStatuses.affectedGameIds =
            getRestrictionStatuses.affectedGameIds.concat(
              calculatedRestrictions.affectedGameIds
            );
        }
      }
      console.log("recalculation", performance.now() - startTime)
      let updatedStaffRequirement = new Set();
      let staffRequirementPromises = [];
      for (const result of gamesToRecalulateRestrictions) {
        if (
          !updatedStaffRequirement.has(result.staffRequirementdetail.toString())
        ) {
          updatedStaffRequirement.add(result.staffRequirementdetail.toString());
          staffRequirementPromises.push(
            updateStaffRequirements(result.staffRequirementdetail)
          );
        }
      }
      startTime = performance.now()
      await Promise.allSettled([
        ...staffRequirementPromises,
        RestrictionStatusModel.bulkWrite(getRestrictionStatuses.arr),
      ]).then();
      console.log("updateStaffRequirements and Restriction Status Model", performance.now() - startTime)

      affectedGameIds = affectedGameIds.concat(
        getRestrictionStatuses.affectedGameIds
      );
    }

    startTime = performance.now()
    const afftectGameStatuses = await getAffetcedGames(affectedGameIds);
    console.log("afftectGameStatuses", performance.now() - startTime)
    // updateStaffPay(draftGames);


       // Find tournament games that has score attached to them
       const copyGameScores: any[] = await ScheduleGamesModel.find({ _id: { $in: updateGames }, isMobileCoachUpdatedScore: true, brackedId: { $exists: true }}).lean();
       for (const scheduleGame of copyGameScores) {
        if(scheduleGame.isPlaceholder){
          continue;
        }
         const team1Id = scheduleGame.teams[0].teamid
         const team2Id = scheduleGame.teams[1].teamid
         const team1Score = scheduleGame.teams[0].score
         const team2Score = scheduleGame.teams[1].score
         if (team1Id && team2Id) {
           updateTournamentGameScore(
             scheduleGame,
             team1Id.toString(),
             team2Id.toString(),
             team1Score,
             team2Score
           )
         }
       }
    return sendResponse(res, true, 200, "Published successfully.", {
      deletedGames,
      deletedStaffRequirements,
      updatedGames: case2UpdateGames,
      allDeletedGamesPairs: allDeletedGamesPairs,
      afftectGameStatuses: afftectGameStatuses,
    });
  } catch (error) {
    logger.error(
      "schedulegames.controller.publishScheduleByEventId internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @description  staff by event id
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const registeredStaffList = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const eventId = req.params.eventId;
    const event = await EventModel.findById(eventId)
      .select("organizationid location")
      .lean();
    if (!event) {
      return sendResponse(res, false, 404, "Not Found");
    }
    const eventLocation = event.location.coordinates;

    const distanceFilter = {
      $geoNear: {
        near: {
          type: "Point",
          coordinates: eventLocation,
        },
        distanceField: "distance",
        includeLocs: "location",
        distanceMultiplier: 0.00062137, // meter to miles
        spherical: true,
        ...(req.query.distance
          ? {
            // miles to meter
            maxDistance: parseInt(req.query.distance as string) * 1609.34,
          }
          : {}),
      },
    };

    const condition: mongoose.FilterQuery<any> = {};
    const queryRatingStr = req.query.rating as string;
    const queryRating = queryRatingStr ? parseFloat(queryRatingStr) : undefined;
    if (typeof queryRating === "number" && !isNaN(queryRating)) {
      condition.rating = {
        $gte: queryRating,
        $lt: queryRating + 1,
      };
    }
    const queryLevelStr = req.query.level as string;
    const queryLevel = queryLevelStr ? parseInt(queryLevelStr) : undefined;
    if (typeof queryLevel === "number" && !isNaN(queryLevel)) {
      condition.level = queryLevel;
    }
    let calendar = []

    if (req.query.startDate) {
      let dateCalendarMatch = {
        pipeline: [
          {
            $match: {
              date: {
                $gte: new Date(req.query.startDate as string),
                $lte: new Date(req.query.endDate as string)
              },
            },
          },
        ],
      };
      calendar.push({
        $lookup: {
          as: "calendar",
          from: "availabilities",
          foreignField: "userId",
          localField: "staffId",
          ...dateCalendarMatch,
        },
      },)
    }


    const ishiredCondtion = {
      eventId: event._id,
      ishired: true,
    };

    const profileDataPipeline = [
      {
        $lookup: {
          from: "profiles",
          let: { staffId: "$staffId" },
          as: "profileData",
          pipeline: [
            distanceFilter,
            {
              $match: {
                $expr: {
                  $eq: ["$_id", "$$staffId"],
                },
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
        $addFields: {
          name: {
            $concat: ["$profileData.firstName", " ", "$profileData.lastName"],
          },
          profileImage: "$profileData.profileImage",
          distance: "$profileData.distance",
          location: "$profileData.location",
        },
      },
    ];

    const refereeData = await EventInviteModel.aggregate([
      {
        $match: {
          type: "Referee",
          ...ishiredCondtion,
        },
      },
      ...profileDataPipeline,
      ...lookupRefereeDetailStages(eventId, event.organizationid),
      {
        $match: { ...condition },
      },
      ...calendar,
    ] as PipelineStage[]);

    const clockManagerData = await EventInviteModel.aggregate([
      {
        $match: {
          type: "ClockManager",
          ...ishiredCondtion,
        },
      },
      ...profileDataPipeline,
      ...lookupClockManagerDetailStages(eventId, event.organizationid),
      {
        $match: { ...condition },
      },
      ...calendar,
    ] as PipelineStage[]);

    const scoreKeeperData = await EventInviteModel.aggregate([
      {
        $match: {
          type: "Scorekeeper",
          ...ishiredCondtion,
        },
      },
      ...profileDataPipeline,
      ...lookupScorekeeperDetailStages(eventId, event.organizationid),
      {
        $match: { ...condition },
      },
      ...calendar,
    ] as PipelineStage[]);

    const output = [
      {
        Referees: refereeData,
        clockManagers: clockManagerData,
        ScoreKeeper: scoreKeeperData,
      },
    ];
    return sendResponse(res, true, 200, "Staff listing.", output);
  } catch (error) {
    logger.error(
      "schedulegames.controller.registeredStaffList internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @method registeredStaffListById
 * @param {*} res
 * @param {*} next
 * @description  staff by event id
 */
const registeredStaffListById = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let staffId = req.query.staffId as string;
    let eventId = req.query.eventId as string;
    const getStaff = await ScheduleGameStaffRsvpModel.aggregate([
      {
        $match: {
          staffId: new mongoose.Types.ObjectId(staffId),
          eventId: new mongoose.Types.ObjectId(eventId),
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "staffId",
          foreignField: "_id",
          as: "staffData",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            {
              $project: {
                name: { $concat: ["$firstName", " ", "$lastName"] },
                profileImage: 1,
                staffId: "$_id",
              },
            },
          ],
        },
      },
      { $unwind: { path: "$staffData" } },
      {
        $project: {
          status: { $literal: "active" },
          createdAt: 1,
          type: 1,
          rsvp: 1,
          totalGames: { $literal: "37" },
          totalHoopGames: { $literal: "5" },
          myGames: { $literal: "4" },
          level: { $literal: "4" },
          rating: { $literal: "3.2" },
          distance: { $literal: "-" },
          coachRating: { $literal: "3.9" },
          name: "$staffData.name",
          profileImage: "$staffData.profileImage",
          staffId: "$staffData._id",
        },
      },
    ]);
    if (!getStaff) return sendResponse(res, true, 404, "Staff data not found.");

    return sendResponse(
      res,
      true,
      200,
      "Staff listing fetched successfully.",
      getStaff
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.registeredStaffListById internal:error",
      { error }
    );
    next(error);
  }
};
async function createStaffRsvp(staffId: string, eventId: string, type: string, date: Date, update: any) {
  try {
    let game = await ScheduleGamesModel.findOne({
      staffRequirementdetail: update._id,
    }).lean();

    let Event = await EventModel.findById(eventId).lean();
    let days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    let newDate = date.toISOString().split("T")[0];
    let gameDuration = Event.gameDuration;
    let startTime, endTime;
    if (Event.potentialDaysOfPlay) {
      for (let potentialDay of Event.potentialDaysOfPlay) {
        if (potentialDay.day === days[parseInt(moment(newDate).format("d"))]) {
          startTime = potentialDay.earliestStartTime;
          endTime = potentialDay.latestStartTime;
          let courtDatas = await CourtsAvailabilityModel.aggregate([
            {
              $match: {
                courtId: game.courtid,
                organizationid: Event.organizationid,
              },
            },
            {
              $unwind: {
                path: "$availability",
              },
            },
            {
              $match: {
                "availability.date": new Date(
                  date.toISOString().split("T")[0] + "z"
                ),
              },
            },
          ]);
          const courtData = courtDatas[0];
          let courtTimeRange = courtData.availability.time;
          let initialCourtTime = courtTimeRange.split("-")[0];
          let formatInitial = moment(initialCourtTime, "hh:mm a");
          let finalCourtTime = courtTimeRange.split("-")[1];
          let formatFinalCourtTime = moment(finalCourtTime, "hh:mm a");
          let formatDayStartTime = moment(startTime, "hh mm a");
          let formatDayLastTime = moment(endTime, "hh mm a");
          let newStartTime = startTime;
          while (moment(formatDayStartTime).isBefore(formatInitial)) {
            newStartTime = incrementTimeSane(newStartTime, gameDuration);
            formatDayStartTime = moment(newStartTime, "hh:mm a");
          }
          startTime = newStartTime;
          let newlastTime = endTime;
          if (moment(formatFinalCourtTime).isBefore(formatDayLastTime)) {
            newlastTime = moment(formatFinalCourtTime).format("hh:mm a");
          } else {
            while (moment(formatDayStartTime).isBefore(formatDayLastTime)) {
              newStartTime = incrementTimeSane(newStartTime, gameDuration);
              let inputTime = moment(newStartTime.toString(), "hh:mm a");
              let upperLimit = moment(upperTimeLimit.toString(), "hh:mm a");
              if (moment(inputTime).isBefore(upperLimit)) {
                break;
              }
              formatDayStartTime = moment(newStartTime, "hh:mm a");
              if (formatDayStartTime.isSameOrAfter(formatDayLastTime)) {
                break;
              }
              newlastTime = newStartTime;
            }
          }
          endTime = newlastTime;
        }
      }
    }

    if (game) {
      let staffRequirementId;
      if (game.staffRequirementdetail) {
        staffRequirementId = game.staffRequirementdetail;
      }
      let checkEventRsvpExists = await ScheduleGameStaffRsvpModel.findOne({
        eventid: eventId,
        staffId: staffId,
        scheduleDate: date,
        courtId: game.courtid,
        venueId: game.venueid,
        organizationid: Event.organizationid,
        staffRequirementId: staffRequirementId,
        type: type,
      })
        .select("_id")
        .lean();

      let obj: any = {
        eventid: eventId,
        staffId: staffId,
        courtId: game.courtid,
        venueId: game.venueid,
        startTime: startTime,
        endTime: endTime,
        timestampDate: game.timestampDate,
        // startTimestamp: game.startTimestamp,
        // endTimestamp: game.endTimestamp,
        organizationid: Event.organizationid,
        staffRequirementId: staffRequirementId,
        scheduleDate: new Date(date.toISOString().split("T")[0] + "z"),
        type: type,
      };
      let checkIfPublishedGame = await ScheduleGamesModel.findOne({
        eventid: eventId,
        date: date,
        status: "published",
        staffRequirementdetail: staffRequirementId,
      }).lean();

      if (checkIfPublishedGame) {
        obj.gameStatus = "published";
      }
      if (!checkEventRsvpExists) {
        await ScheduleGameStaffRsvpModel.create(obj);
      }
    }
    return true;
  } catch (error) {
    logger.error("schedulegames.controller.createStaffRsvp internal:error", {
      error,
    });
  }
}
/**
 * @param {*} res
 * @param {*} next
 * @description  Publish games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const addStaffToGame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { staffid, eventid, courtid, date, type } = req.validated;

    const checkStaffRequirementExists = await StaffRequirementModel.findOne({
      courtid: courtid,
      date: date,
      eventid: eventid,
    }).lean();

    if (!checkStaffRequirementExists) {
      return sendResponse(res, false, 400, "Game not alloted to these court.");
    }
    const checkInvite = await EventInviteModel.findOne({
      staffId: staffid,
      eventId: eventid,
      ishired: true,
    }).lean();

    if (!checkInvite) {
      return sendResponse(
        res,
        false,
        400,
        `Staff is not hired by event operator.`
      );
    }

    const checkForAnotherRequirement = await StaffRequirementModel.findOne({
      $or: [
        {
          referee: {
            $in: [staffid],
          },
        },
        {
          scorekeeper: {
            $in: [staffid],
          },
        },
        {
          clockmanager: {
            $in: [staffid],
          },
        },
      ],
      date: new Date(date),
    }).lean();

    if (checkForAnotherRequirement) {
      let otherEvent = await EventModel.findById(
        checkForAnotherRequirement.eventid
      ).lean();
      if (
        checkForAnotherRequirement.courtid.toString() != courtid ||
        otherEvent._id.toString() != eventid
      ) {
        let findCourt = await CourtModel.findById(
          checkForAnotherRequirement.courtid
        )
          .populate("venueId")
          .lean();
        if (findCourt) {
          return sendResponse(
            res,
            false,
            400,
            `Staff is already alloted to court: ${findCourt.courtName.toUpperCase()} of venue: ${findCourt.venueId.venueName.toUpperCase()} on given date for event: ${otherEvent.name.toUpperCase()}.`
          );
        }
      }
    }
    const update: any = await allotStaff(
      type,
      checkStaffRequirementExists._id,
      eventid,
      staffid,
      checkStaffRequirementExists,
      false
    );
    //function to create staff rsvp for assigned schedule game
    if (!update) {
      return sendResponse(res, false, 400, "Staff already assigned.");
    }
    await createStaffRsvp(staffid, eventid, type, date, update);
    let findGames = await ScheduleGamesModel.find({
      staffRequirementdetail: update._id,
    })
      .select("_id")
      .lean();
    let affectedGameIds = findGames.map((x) => new mongoose.Types.ObjectId(x._id));
    let afftectGameStatuses = await getAffetcedGames(affectedGameIds);
    return sendResponse(
      res,
      true,
      200,
      "Staff assigned successfully.",
      afftectGameStatuses
    );
  } catch (error) {
    logger.error("schedulegames.controller.addStaffToGame internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  Update staff  games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const updateStaffCounts = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let updateStaffRequirements = await StaffRequirementModel.findById(
      req.params.staffrequirementid
    ).lean();

    if (!updateStaffRequirements) {
      return sendResponse(res, false, 400, "Staff requirements not found");
    }
    const {
      refereecount,
      clockmanagercount,
      scorekeepercount,
      staffrequiredcount,
    } = req.body;
    req.body.refereecount =
      updateStaffRequirements.refereecount > refereecount
        ? updateStaffRequirements.refereecount
        : refereecount;
    req.body.clockmanagercount =
      updateStaffRequirements.clockmanagercount > clockmanagercount
        ? updateStaffRequirements.clockmanagercount
        : clockmanagercount;
    req.body.scorekeepercount =
      updateStaffRequirements.scorekeepercount > scorekeepercount
        ? updateStaffRequirements.scorekeepercount
        : scorekeepercount;
    req.body.staffrequiredcount =
      updateStaffRequirements.staffrequiredcount > staffrequiredcount
        ? staffrequiredcount.staffrequiredcount
        : staffrequiredcount;
    updateStaffRequirements = await StaffRequirementModel.findByIdAndUpdate(
      req.params.staffrequirementid,
      {
        $set: req.body,
      },
      { new: true }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Staff requirement updated successfully.",
      updateStaffRequirements
    );
  } catch (error) {
    logger.error("schedulegames.controller.updateStaffCounts internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  get staff of games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getStaffOfGame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { event, date, courtid } = req.params;
    let staffDate = new Date(date);
    const getVenueDetails = await StaffRequirementModel.findOne({
      eventid: new mongoose.Types.ObjectId(event),
      date: staffDate,
      courtid: new mongoose.Types.ObjectId(courtid),
    })
      .populate("venueid")
      .select("venueid")
      .lean();

    let Event = await EventModel.findById(event)
      .select(["organizationid"])
      .lean();
    let venueCoordinates = getVenueDetails?.venueid?.venueLocation?.coordinates
      ? getVenueDetails?.venueid?.venueLocation?.coordinates
      : [0, 0];

    const getData = await StaffRequirementModel.aggregate([
      {
        $match: {
          eventid: new mongoose.Types.ObjectId(event),
          date: staffDate,
          courtid: new mongoose.Types.ObjectId(courtid),
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            referee: "$referee",
            staffRequirementId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$staffId", "$$referee"],
                    },
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                let: {
                  staffId: "$staffId",
                },
                pipeline: [
                  {
                    $geoNear: {
                      near: { type: "Point", coordinates: venueCoordinates },
                      distanceField: "distance",
                      includeLocs: "location",
                      distanceMultiplier: 0.00062137,
                      spherical: true,
                    },
                  },
                  {
                    $match: {
                      $expr: {
                        $eq: ["$_id", "$$staffId"],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "schedules",
                      as: "calendar",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $eq: ["$userId", "$$staffId"],
                            },
                            date: staffDate,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $lookup: {
                      from: "staffs",
                      as: "staffLevelDetail",
                      pipeline: [
                        {
                          $match: {
                            type: "referee",
                            $expr: {
                              $eq: ["$user", "$$staffId"],
                            },
                            organizationid: new mongoose.Types.ObjectId(
                              Event.organizationid
                            ),
                          },
                        },
                        {
                          $project: {
                            level: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$staffLevelDetail",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $lookup: {
                      from: "reviews",
                      localField: "_id",
                      foreignField: "ratedProfileId",
                      as: "callQuantityRating",
                      pipeline: [
                        {
                          $match: {
                            ratingType: "callQuantity",
                          },
                        },
                        {
                          $group: {
                            _id: "$ratedProfileId",
                            callQuantity: { $avg: "$rating" },
                          },
                        },
                        {
                          $project: {
                            callQuantity: { $ifNull: ["$callQuantity", 0] },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$callQuantityRating",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $lookup: {
                      from: "reviews",
                      localField: "_id",
                      foreignField: "ratedProfileId",
                      as: "professionalismRating",
                      pipeline: [
                        {
                          $match: {
                            ratingType: "professionalism",
                          },
                        },
                        {
                          $group: {
                            _id: "$ratedProfileId",
                            professionalism: { $avg: "$rating" },
                          },
                        },
                        {
                          $project: {
                            professionalism: {
                              $ifNull: ["$professionalism", 0],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$professionalismRating",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $addFields: {
                      professionalism: {
                        $ifNull: ["$professionalismRating.professionalism", 0],
                      },
                      callQuantity: {
                        $ifNull: ["$callQuantityRating.callQuantity", 0],
                      },
                    },
                  },
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      calendar: {
                        $ifNull: ["$calendar", []],
                      },
                      profileImage: 1,
                      distance: {
                        $cond: {
                          if: {
                            $in: [33.924, { $ifNull: ["$location", [33.924]] }],
                          },
                          then: "-",
                          else: {
                            $round: ["$distance", 1],
                          },
                        },
                      },
                      staffId: "$_id",
                      level: "$staffLevelDetail.level",
                      rating: {
                        $round: [
                          {
                            $divide: [
                              {
                                $sum: ["$callQuantity", "$professionalism"],
                              },
                              2,
                            ],
                          },
                          2,
                        ],
                      },
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
              },
            },
            {
              $project: {
                type: {
                  $literal: "Referee",
                },
                rsvp: "$status",
                staffId: 1,
                date: 1,
                name: "$userData.name",
                level: {
                  $ifNull: ["$userData.level", 1],
                },
                ratings: {
                  $ifNull: ["$userData.rating", 1],
                },
                distance: {
                  $ifNull: ["$userData.distance", 1],
                },
                calendar: {
                  $cond: {
                    if: {
                      $eq: [
                        { $size: { $ifNull: ["$userData.calendar", []] } },
                        0,
                      ],
                    },
                    then: "green",
                    else: "red",
                  },
                },
                startTime: 1,
                endTime: 1,
              },
            },
          ],
          as: "referee",
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            referee: "$scorekeeper",
            staffRequirementId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$staffId", "$$referee"],
                    },
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                let: {
                  staffId: "$staffId",
                },
                pipeline: [
                  {
                    $geoNear: {
                      near: { type: "Point", coordinates: venueCoordinates },
                      distanceField: "distance",
                      includeLocs: "location",
                      distanceMultiplier: 0.00062137,
                      spherical: true,
                    },
                  },
                  {
                    $match: {
                      $expr: {
                        $eq: ["$_id", "$$staffId"],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "schedules",
                      as: "calendar",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $eq: ["$userId", "$$staffId"],
                            },
                            date: staffDate,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $lookup: {
                      from: "staffs",
                      as: "staffLevelDetail",
                      pipeline: [
                        {
                          $match: {
                            type: "referee",
                            $expr: {
                              $eq: ["$user", "$$staffId"],
                            },
                            organizationid: new mongoose.Types.ObjectId(
                              Event.organizationid
                            ),
                          },
                        },
                        {
                          $project: {
                            level: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$staffLevelDetail",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      calendar: {
                        $ifNull: ["$calendar", []],
                      },
                      profileImage: 1,
                      distance: {
                        $cond: {
                          if: {
                            $in: [33.924, { $ifNull: ["$location", [33.924]] }],
                          },
                          then: "-",
                          else: {
                            $round: ["$distance", 1],
                          },
                        },
                      },
                      staffId: "$_id",
                      level: "$staffLevelDetail.level",
                      rating: {
                        $round: [
                          {
                            $divide: [
                              {
                                $sum: [
                                  "$callQantityAvgRating",
                                  "$professionalismAvgRating",
                                ],
                              },
                              2,
                            ],
                          },
                          2,
                        ],
                      },
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
              },
            },
            {
              $project: {
                type: {
                  $literal: "Scorekeeper",
                },
                rsvp: "$status",
                staffId: 1,
                date: 1,
                name: "$userData.name",
                level: {
                  $ifNull: ["$userData.level", 1],
                },
                ratings: {
                  $ifNull: ["$userData.rating", 1],
                },
                distance: {
                  $ifNull: ["$userData.distance", 1],
                },
                calendar: {
                  $cond: {
                    if: {
                      $eq: [
                        { $size: { $ifNull: ["$userData.calendar", []] } },
                        0,
                      ],
                    },
                    then: "green",
                    else: "red",
                  },
                },
                startTime: 1,
                endTime: 1,
              },
            },
          ],
          as: "scorekeeper",
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            referee: "$clockmanager",
            staffRequirementId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$staffId", "$$referee"],
                    },
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                let: {
                  staffId: "$staffId",
                },
                pipeline: [
                  {
                    $geoNear: {
                      near: { type: "Point", coordinates: venueCoordinates },
                      distanceField: "distance",
                      includeLocs: "location",
                      distanceMultiplier: 0.00062137,
                      spherical: true,
                    },
                  },
                  {
                    $match: {
                      $expr: {
                        $eq: ["$_id", "$$staffId"],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "schedules",
                      as: "calendar",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $eq: ["$userId", "$$staffId"],
                            },
                            date: staffDate,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $lookup: {
                      from: "staffs",
                      as: "staffLevelDetail",
                      pipeline: [
                        {
                          $match: {
                            type: "referee",
                            $expr: {
                              $eq: ["$user", "$$staffId"],
                            },
                            organizationid: new mongoose.Types.ObjectId(
                              Event.organizationid
                            ),
                          },
                        },
                        {
                          $project: {
                            level: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$staffLevelDetail",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      calendar: {
                        $ifNull: ["$calendar", []],
                      },
                      profileImage: 1,
                      distance: {
                        $cond: {
                          if: {
                            $in: [33.924, { $ifNull: ["$location", [33.924]] }],
                          },
                          then: "-",
                          else: {
                            $round: ["$distance", 1],
                          },
                        },
                      },
                      staffId: "$_id",
                      level: "$staffLevelDetail.level",
                      rating: {
                        $round: [
                          {
                            $divide: [
                              {
                                $sum: [
                                  "$callQantityAvgRating",
                                  "$professionalismAvgRating",
                                ],
                              },
                              2,
                            ],
                          },
                          2,
                        ],
                      },
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
              },
            },
            {
              $project: {
                type: {
                  $literal: "Clock Mgrs.",
                },
                rsvp: "$status",
                staffId: 1,
                date: 1,
                name: "$userData.name",
                level: {
                  $ifNull: ["$userData.level", 1],
                },
                ratings: {
                  $ifNull: ["$userData.rating", 1],
                },
                distance: {
                  $ifNull: ["$userData.distance", 1],
                },
                calendar: {
                  $cond: {
                    if: {
                      $eq: [
                        { $size: { $ifNull: ["$userData.calendar", []] } },
                        0,
                      ],
                    },
                    then: "green",
                    else: "red",
                  },
                },
                startTime: 1,
                endTime: 1,
              },
            },
          ],
          as: "clockmanager",
        },
      },
      {
        $addFields: {
          refereecount: {
            $ifNull: ["$publishedRefereecount", "$refereecount"],
          },
          scorekeepercount: {
            $ifNull: ["$publishedScorekeepercount", "$scorekeepercount"],
          },
          clockmanagercount: {
            $ifNull: ["$publishedClockmanagercount", "$clockmanagercount"],
          },
          staffrequiredcount: {
            $ifNull: ["$publishedStaffrequiredcount", "$staffrequiredcount"],
          },
        },
      },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Staff listing fetched successfully.",
      getData
    );
  } catch (error) {
    logger.error("schedulegames.controller.getStaffOfGame internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  get requirement of games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const retainCounts = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let startDate = new Date(req.validated.startDate.toISOString());
    let endDate = new Date(req.validated.endDate.toISOString());
    let condition: mongoose.FilterQuery<any> = {
      date: {
        $gte: startDate,
        $lte: endDate,
      },
      eventid: req.validated.eventid,
    };

    const requirements = await StaffRequirementModel.find(condition).lean();
    return sendResponse(
      res,
      true,
      200,
      "Staff listing fetched successfully.",
      requirements
    );
  } catch (error) {
    logger.error("schedulegames.controller.retainCounts internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {startDate,endDate,eventid} req
 * @param {*} res
 * @param {*} next
 * @description  Get all scheduled games on the basis of event and date range
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getSchedulegameDetails = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let result = await ScheduleGamesModel.findById(req.validated.scheduleid)
      .populate({
        path: "teams.teamid",
        select: ["name", "logo"],
      })
      .populate({
        path: "gameId",
        select: ["opponent1", "opponent2"],
      })
      .lean();
    if (!result) {
      return sendResponse(res, true, 404, "Game Detail not found.");
    }

    // Tournament games can have placeholders, and so have no teamid set yet.
    // Populate the teamid with a dictionary so we can fill it with data
    // below (placeholder data in the main, of course).
    for (let i = 0; i < 2; i++) {
      if (!result.teams[i].teamid) {
        result.teams[i].teamid = {};
        result.teams[i].isPlaceholder = true;
      }
    }

    const team1Id = result.teams[0].teamid?._id;
    const team2Id = result.teams[1].teamid?._id;
    const team1CoachPromise = findCoachForTeam(team1Id);
    const team2CoachPromise = findCoachForTeam(team2Id);
      
    const courtDetailsPromise = CourtModel.findById(result.courtid)
      .select(["courtName", "venueId"])
      .populate({
        path: "venueId",
        select: ["venueName"],
      })
      .lean();
      
    const generalRestrictionPromise = GeneralRestrictionModel.findOne({
      event: result.eventid,
    }).lean();
      
    const eventDetailsPromise = EventModel.findOne({
      _id: result.eventid,
    }).select("gameDuration").lean();
      
    const team1RegistrationPromise = getEventRegistrationForTeam(team1Id, result.eventid);
    const team2RegistrationPromise = getEventRegistrationForTeam(team2Id, result.eventid);
      
    const [
      coach1,
      coach2,
      courtDetails,
      gsc,
      eventDetail,
      team1Reg,
      team2Reg,
    ] = await Promise.all([
      team1CoachPromise,
      team2CoachPromise,
      courtDetailsPromise,
      generalRestrictionPromise,
      eventDetailsPromise,
      team1RegistrationPromise,
      team2RegistrationPromise,
    ]);
    result.courtName = courtDetails?.courtName ? courtDetails?.courtName : "";
    result.venueName = courtDetails?.venueId?.venueName
      ? courtDetails?.venueId?.venueName
      : "";
    setCoachFields(result.teams[0], coach1);
    setCoachFields(result.teams[1], coach2);

    const bracketId = result.bracketId;
    let nameFromParent1 = undefined;
    let nameFromParent2 = undefined;
    let longNameFromParent1 = undefined;
    let longNameFromParent2 = undefined;
    if (bracketId) {
      const bracket = await BracketModel.findById(bracketId);
      if (!bracket) {
        logger.warn(
          `schedulegames.controller.getSchedulegameDetails: Bracket ${bracketId} has disappeared (deleted?)`
        );
      } else {
        const { gameInRoundNumber, groupNumber = 1, roundNumber } = result;
        const parentGames = calcParentGames(
          bracket,
          groupNumber,
          roundNumber,
          gameInRoundNumber
        );

        // eslint-disable-next-line no-inner-declarations
        function makeName(i: 0 | 1, isAbbreviated: boolean) {
          return makeNameFromBracketLocationOrOverrides(
            bracket,
            result,
            i,
            parentGames!,
            gameInRoundNumber,
            roundNumber,
            i === 0 ? result.gameId.opponent1 : result.gameId.opponent2,
            isAbbreviated
          );
        }
        nameFromParent1 = makeName(0, false);
        nameFromParent2 = makeName(1, false);
        longNameFromParent1 = makeName(0, true);
        longNameFromParent2 = makeName(1, true);
      }
    }
    result.teams[0].coachNotes = team1Reg?.coachNotes || "";
    result.teams[1].coachNotes = team2Reg?.coachNotes || "";
    result.teams[0].teamid.name =
      team1Reg?.registeredName ||
      result.teams[0].teamid?.name ||
      nameFromParent1;
    result.teams[1].teamid.name =
      team2Reg?.registeredName ||
      result.teams[1].teamid?.name ||
      nameFromParent2;
    result.teams[0].teamid.longName = team1Reg
      ? undefined
      : longNameFromParent1;
    result.teams[1].teamid.longName = team2Reg
      ? undefined
      : longNameFromParent2;
    result.gameDuration = result.gameDuration || eventDetail.gameDuration;
    await defaultRulesHelper({
      game: result,
      generalRestrictions: gsc,
      gameDuration: eventDetail.gameDuration,
      findTeamName: team1Reg,
      findTeam2Name: team2Reg,
      gridView: req.query.mode as string,
    });

    let condition: mongoose.FilterQuery<any> = {};
    if (req.query.mode == "published") {
      condition = {
        gridView: { $ne: "draft" },
      };
    } else {
      condition = {
        gridView: { $ne: "published" },
      };
    }
    const [generalRestrictions, restrictions] = await Promise.all([ RestrictionStatusModel.find({
      scheduleid: req.validated.scheduleid,
      restrictionid: gsc._id,
      ...condition,
    })
      .select("_id status description name restrictionid gscCode overrideStatus")
      .sort({ status: 1, description: 1 })
      .lean(), 
    RestrictionStatusModel.aggregate([
      {
        $match: {
          scheduleid: new mongoose.Types.ObjectId(req.validated.scheduleid),
          restrictionid: { $ne: new mongoose.Types.ObjectId(gsc._id) },
        },
      },
      {
        $lookup: {
          from: "specificrestrictions",
          localField: "restrictionid",
          foreignField: "_id",
          as: "restrictions",
        },
      },
      {
        $addFields: {
          restrictionDetails: { $arrayElemAt: ["$restrictions", 0] },
        },
      },
      {
        $addFields: {
          name: { $ifNull: ["$restrictionDetails.restriction", ""] },
        },
      },
      {
        $project: {
          _id: 1,
          status: 1,
          description: 1,
          name: 1,
          restrictionid: 1,
          gscCode: 1,
          overrideStatus: 1,
        },
      },
    ])]);
    result.restrictions = restrictions;
    result.generalRestrictions = generalRestrictions;

    return sendResponse(res, true, 200, "Game Detail succesfully.", result);
  } catch (error) {
    logger.error(
      "schedulegames.controller.getSchedulegameDetails internal:error",
      { error }
    );
    next(error);
  }
};

async function findCoachForTeam(teamId: mongoose.Types.ObjectId) {
  if (!teamId) {
    return null;
  }
  const coaches = await TeamRoleModel.find({
    teamId,
    role: "coach",
    isDeleted: false,
    status: { $ne: "Declined" },
  })
    .select("profileId name")
    .sort({ status: 1, createdAt: -1 })
    .populate({ 
      path:"profileId", 
      select: ["firstName", "lastName"]
    }).lean();
  return coaches.length > 0 ? coaches[0] : null;
}

function getEventRegistrationForTeam(teamId: mongoose.Types.ObjectId | string, eventId: mongoose.Types.ObjectId | string) {
  if (!teamId) {
    return null;
  }

  return EventRegistrationModel.findOne({
    team: teamId,
    event: eventId,
  }).populate("team");
}

function setCoachFields(team: any, coach: any) {
  team.coachFirstName = coach?.profileId?.firstName || coach?.name || "";
  team.coachLastName = coach?.profileId?.lastName || "";
}

/**
 * @param {*} res
 * @param {*} next
 * @description  remove staff from games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const removeStaffFromGame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { staffid, staffrequirementid } = req.validated;

    let check = await StaffRequirementModel.findById(staffrequirementid).lean();

    if (!check) {
      return sendResponse(res, false, 404, "Game not alloted to these court.");
    }

    const update = await StaffRequirementModel.findOneAndUpdate(
      {
        _id: staffrequirementid,
        $or: [
          { referee: { $in: [staffid] } },
          { clockmanager: { $in: [staffid] } },
          { scorekeeper: { $in: [staffid] } },
        ],
      },
      {
        $inc: { allotedstaff: -1 },
        $pull: {
          referee: staffid,
          clockmanager: staffid,
          scorekeeper: staffid,
        },
      },
      { new: true }
    ).lean();

    if (!update) {
      return sendResponse(res, false, 404, "Staff not assigned.");
    }

    const checkGameRSVP = await ScheduleGameStaffRsvpModel.findOne({
      staffRequirementId: staffrequirementid,
      staffId: staffid,
    }).lean();

    if (checkGameRSVP) {
      await ScheduleGameStaffRsvpModel.deleteOne({
        staffRequirementId: staffrequirementid,
        staffId: staffid,
      });
      await StaffPayModel.deleteMany({
        staffId: staffid,
        eventId: checkGameRSVP.eventid,
        scheduleDate: checkGameRSVP.scheduleDate,
      });
    }
    const findGames = await ScheduleGamesModel.find({
      staffRequirementdetail: update._id,
    })
      .select("_id")
      .lean();
    const affectedGameIds = findGames.map((x) =>
      new mongoose.Types.ObjectId(x._id)
    );
    const afftectGameStatuses = await getAffetcedGames(affectedGameIds);
    return sendResponse(
      res,
      true,
      200,
      "Staff removed successfully.",
      afftectGameStatuses
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.removeStaffFromGame internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  remove staff from games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const scheduleAll = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user.id;
    const { event, startDate, endDate } = req.params;
    let { courtId } = req.body;
    let eventDetail = await EventModel.findOne({ _id: event })
      .select("gameDuration blockoutsDates potentialDaysOfPlay organizationid")
      .lean();
    if (!eventDetail) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let generalRestriction = await GeneralRestrictionModel.findOne({
      event: event,
    }).lean();
    if (!generalRestriction) {
      generalRestriction = await GeneralRestrictionModel.create({
        event: event,
      });
    }
    let matches: any = await gameController.pairup(event, req);
    matches = matches.final;
    if (matches.length < 1) {
      return sendResponse(res, false, 404, "No matches to schedule.");
    }
    let availableCourts: any = [];
    if (!Array.isArray(courtId)) {
      courtId = [new mongoose.Types.ObjectId(courtId)];
    } else {
      courtId = courtId.map((x) => new mongoose.Types.ObjectId(x));
    }
    availableCourts = await getCourtAvailability({
      condition: {
        courtId: { $in: courtId },
        "availability.date": { $gte: new Date(startDate) },
        organizationid: new mongoose.Types.ObjectId(eventDetail.organizationid),
      },
      startDate,
      endDate,
      sortDate: 1,
    });

    let arrayOfRestrictions = Object.keys(generalRestriction)
      .filter((key) => key.includes("Weightage") && generalRestriction[key] > 0)
      .sort(function (a, b) {
        return generalRestriction[b] - generalRestriction[a];
      });
    let datesArray = [];
    let fromdate = moment(startDate);
    let todate = moment(endDate);
    let prevDate;
    let days = eventDetail.potentialDaysOfPlay.map(
      (potentialDay: any) => potentialDay.day
    );
    days = new Set(days);
    let modBlockouts = [];
    // blockout dates of event
    for (let blockoutdate of eventDetail.blockoutsDates) {
      let modded = blockoutdate.toISOString().split("T")[0];
      modBlockouts.push(modded);
    }
    const modBlockoutsSet = new Set(modBlockouts);

    while (fromdate.isSameOrBefore(todate)) {
      let potentialDate = fromdate.format("YYYY-MM-DD");
      fromdate.add(1, "days");
      prevDate = new Date(potentialDate);
      let newDate = prevDate.toISOString().split("T")[0];
      if (modBlockoutsSet.has(newDate)) {
        continue;
      }
      if (!days.has(moment(newDate).format("ddd").toLowerCase())) {
        continue;
      }

      for (let potentialDay of eventDetail.potentialDaysOfPlay) {
        if (potentialDay.day === moment(newDate).format("ddd").toLowerCase()) {
          datesArray.push({
            prevDate,
            earliestStartTime: potentialDay.earliestStartTime,
            latestStartTime: potentialDay.latestStartTime,
            day: potentialDay.day,
          });
        }
      }
    }
    let breakGsc = false;
    let getAutoSchedulerSettings = await AutoSchedulerSettingsModel.findOne({
      event: event,
    });
    if (getAutoSchedulerSettings) {
      breakGsc = getAutoSchedulerSettings.breakGsc;
    }

    gameCallback({
      matches,
      params: req.params,
      input: {
        eventDetail,
        generalRestriction,
        courtId,
        datesArray,
        availableCourts,
      },
      userId,
      req,
      arrayOfRestrictions,
      loopCount: arrayOfRestrictions.length,
      breakGsc,
    } as any);
    return sendResponse(res, true, 200, "Matches scheduled successfully.");
  } catch (error) {
    logger.error("schedulegames.controller.scheduleAll internal:error", {
      error,
    });
    next(error);
  }
};

async function gameCallback({
  matches,
  params,
  input,
  userId,
  req,
  arrayOfRestrictions,
  loopCount,
  breakGsc = false,
  repeatation = 0,
  leftOut = [],
  perDayLoop = 0,
  perWeekLoop = 0,
}: {
  matches: any,
  params: any,
  input: any,
  userId: any,
  req: ValidatedRequest,
  arrayOfRestrictions: string[],
  loopCount: number,
  breakGsc: boolean,
  repeatation: number,
  leftOut: any[],
  perDayLoop: number,
  perWeekLoop: number,
}) {
  try {
    input.generalRestriction = JSON.parse(
      JSON.stringify(input.generalRestriction)
    );
    let totalGames = matches.length;
    let emitCount = 0;
    let count = 0;
    let result: any = false;
    const { event, startDate, endDate } = req.params;

    const { datesArray } = input;
    if (datesArray.length === 0) {
      GameEmitter(null, "stopautofill", userId, event);
      return;
    }
    for (let x = 0; x < totalGames; x++) {
      let sortDate = 1;
      if (count > 1000) {
        sortDate = -1;
      }
      result = await eventScheduleController.getTimeslots(
        event,
        matches[x],
        input,
        datesArray,
        breakGsc,
        arrayOfRestrictions,
        sortDate
      );
      if (typeof result !== "boolean") {
        let message = result.message ? result.message : "Something went wrong.";
        if (!message.startsWith("No")) {
          console.log(5318, result, matches[x].division.divisionName);
        }
        count++;
        continue;
      }
      if (!result) {
        leftOut.push(matches[x]);
      }
      if (result === true) {
        emitCount++;
      }

      if (emitCount > 9) {
        emitCount = 0;
        let condition: mongoose.FilterQuery<any> = {
          eventid: new mongoose.Types.ObjectId(event),
        };
        let data = await getSchedulegameById({
          condition,
          eventScheduler: true,
        });
        GameEmitter(data, "scheduledgame", userId, event);
      }
      count++;
    }
    if (count == totalGames) {
      if (
        leftOut.length < 1 ||
        repeatation >= loopCount ||
        arrayOfRestrictions.length < 2
      ) {
        GameEmitter(null, "stopautofill", userId, event);
        return;
      } else {
        let keptRestriction: string[] = [];
        if (repeatation < loopCount) {
          let popped = arrayOfRestrictions.pop();
          if (popped === "gamesPerDayWeightage") {
            if (perDayLoop < 3) {
              arrayOfRestrictions.push("gamesPerDayWeightage");
              input.generalRestriction.gamesPerDay += 1;
              loopCount++;
              perDayLoop++;
            }
          }
          if (popped === "gamesPerWeekWeightage") {
            if (perWeekLoop < 3) {
              arrayOfRestrictions.push("gamesPerWeekWeightage");
              input.generalRestriction.gamesPerWeek += 1;
              loopCount++;
              perWeekLoop++;
            }
          }
          keptRestriction = arrayOfRestrictions;
        }
        repeatation += 1;
        gameCallback({
          matches: leftOut,
          params,
          input,
          userId,
          req,
          arrayOfRestrictions: keptRestriction,
          loopCount,
          breakGsc,
          repeatation,
          perDayLoop,
          perWeekLoop,
        } as any);
      }
    }
    return true;
  } catch (error) {
    GameEmitter(null, "stopautofill", req.user.id, req.params.event);
    logger.error("schedulegames.controller.gameCallback internal:error", {
      error,
    });
  }
}

// get data by game id
const getSchedulegameById = async ({ condition, eventScheduler = false }: {
  condition: mongoose.FilterQuery<any>, eventScheduler?: boolean
}) => {
  const passthroughFields = [
    "eventid",
    "pairname",
    "divisionid",
    "date",
    "autoschedule",
    "status",
    "courtid",
    "staffRequirementdetail",
    "isMoved",
    "previousPublishedGameId",
    ...scheduleGamesModelExhibitionFields,
    ...scheduleGamesModelPlaceholderFields,
    ...scheduleGamesModelTournamentsFields,
  ];

  try {
    const pipeline: PipelineStage[] = [
      {
        $match: condition,
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                          // {
                          //   $eq: [
                          //     "$division",
                          //     "$$divisionid",
                          //   ],
                          // },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      coachNotes: {
                        $ifNull: ["$coachNotes", ""],
                      },
                      registeredName: "$registeredName",
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "teamroles",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                      status: "Accepted",
                      role: "coach",
                      profileId: { $exists: true },
                    },
                  },
                  {
                    $lookup: {
                      from: "profiles",
                      localField: "profileId",
                      foreignField: "_id",
                      as: "coachDetails",
                    },
                  },
                  {
                    $addFields: {
                      coachData: {
                        $first: "$coachDetails",
                      },
                    },
                  },
                  {
                    $project: {
                      firstName: {
                        $ifNull: ["$coachData.firstName", ""],
                      },
                      lastName: {
                        $ifNull: ["$coachData.lastName", ""],
                      },
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coachData: {
                  $first: "$teamroles",
                },
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $project: {
                logo: 1,
                name: { $ifNull: ["$eventdata.registeredName", "$name"] },
                coachNotes: {
                  $ifNull: ["$eventdata.coachNotes", ""],
                },
                coachFirstName: {
                  $ifNull: ["$coachData.firstName", ""],
                },
                coachLastName: {
                  $ifNull: ["$coachData.lastName", ""],
                },
                teamid: "$$teamObj.teamid",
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
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          ...makeGroupFirst([...passthroughFields, "timeslot", "venueid"]),
          gridTimeSlot: {
            $first: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
          },
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffRequirementdetail",
          pipeline: [
            {
              $project: {
                staffrequiredcount: 1,
                allotedstaff: 1,
                refereecount: 1,
                scorekeepercount: 1,
                clockmanagercount: 1,
                staffIds: {
                  $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
                },
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffRequirementdetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...lookupBracketStages,
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.staffIds", []],
            },
          },
          as: "registered",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "restrictionstatuses",
          localField: "_id",
          foreignField: "scheduleid",
          as: "restrictionsTotal",
        },
      },
      {
        $lookup: {
          from: "generalrestrictions",
          localField: "eventid",
          foreignField: "event",
          as: "generalrestrictions",
        },
      },
      {
        $addFields: {
          generalrestrictions: {
            $first: "$generalrestrictions",
          },
        },
      },
      ...makeLookupOpponentsStages(),
      {
        $project: {
          ...makeSimpleProject([
            ...passthroughFields,
            "manual",
            "teams",
            "bracket",
            "publishedOn",
            "opponent1",
            "opponent2",
          ]),
          staffStatusCount: {
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
            total: "$staffRequirementdetail.staffrequiredcount",
          },
          restrictionStatus: {
            failed: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $eq: ["$$restriction.status", "failed"],
                  },
                },
              },
            },
            total: {
              $size: "$restrictionsTotal",
            },
            failedCustom: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      {
                        $ne: [
                          "$$restriction.restrictionid",
                          "$generalrestrictions._id",
                        ],
                      },
                      { $eq: ["$$restriction.status", "failed"] },
                    ],
                  },
                },
              },
            },
          },
          refereeDetail: {
            total: "$staffRequirementdetail.refereecount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
          },
          clockmanagerDetail: {
            total: "$staffRequirementdetail.clockmanagercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
          },
          scorekeeperDetail: {
            total: "$staffRequirementdetail.scorekeepercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
          },
          timeslot: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
        },
      },
    ];
    if (eventScheduler) {
      pipeline.push({
        $limit: 10,
      });
    }
    const result = await ScheduleGamesModel.aggregate(pipeline);
    await addBracketFieldsToGames(result, {
      deleteBracketFieldAfterwards: true,
      abbreviatedName: true,
    });
    return result;
  } catch (error) {
    logger.error(
      "schedulegames.controller.getSchedulegameById internal:error",
      { error }
    );
    return null;
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  Delete schedule matches
 */
const deleteScheduleMatch = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.pairid;
    let getPair = await ScheduleGamesModel.findById(id).lean();
    if (!getPair) {
      return sendResponse(res, false, 400, "Game already deleted.");
    }
    if (getPair.status === "published") {
      getPair = await ScheduleGamesModel.findOneAndUpdate(
        { _id: getPair._id },
        {
          $set: { isMoved: true },
        }
      ).lean();
    }
    const team1 = getPair.teams?.[0];
    const team2 = getPair.teams?.[1];
    let result = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: getPair._id,
        },
      },
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "divisions",
                      foreignField: "_id",
                      localField: "division",
                      as: "divisionDetail",
                      pipeline: [
                        {
                          $project: {
                            gender: 1,
                            selectedLevel: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $project: {
                      coachNotes: {
                        $ifNull: ["$coachNotes", ""],
                      },
                      registeredName: "$registeredName",
                      status: 1,
                      division: {
                        $first: "$divisionDetail",
                      },
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "teamroles",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                      status: "Accepted",
                      role: "coach",
                      profileId: { $exists: true },
                    },
                  },
                  {
                    $lookup: {
                      from: "profiles",
                      localField: "profileId",
                      foreignField: "_id",
                      as: "coachDetails",
                    },
                  },
                  {
                    $addFields: {
                      coachData: {
                        $first: "$coachDetails",
                      },
                    },
                  },
                  {
                    $project: {
                      profileId: {
                        $ifNull: ["$profileId", ""],
                      },
                      firstName: {
                        $ifNull: ["$coachData.firstName", ""],
                      },
                      lastName: {
                        $ifNull: [
                          "$coachData.lastName",
                          { $last: { $split: ["$name", " "] } },
                        ],
                      },
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coachData: {
                  $first: "$teamroles",
                },
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $project: {
                name: { $ifNull: ["$eventdata.registeredName", "$name"] },
                coachProfileId: { $ifNull: ["$coachData.profileId", ""] },
                coachNotes: {
                  $ifNull: ["$eventdata.coachNotes", ""],
                },
                coachFirstName: {
                  $ifNull: ["$coachData.firstName", ""],
                },
                coachLastName: {
                  $ifNull: ["$coachData.lastName", ""],
                },
                teamid: "$$teamObj.teamid",
                home: "$$teamObj.home",
                status: "$eventdata.status",
                divisionDetail: "$eventdata.division",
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
          isPairUp: {
            $ifNull: ["$isPairUp", true],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          eventid: {
            $first: "$eventid",
          },
          pairname: {
            $first: "$pairname",
          },
          divisionid: {
            $first: "$divisionid",
          },
          date: {
            $first: "$date",
          },
          timeslot: {
            $first: "$timeslot",
          },
          venueid: {
            $first: "$venueid",
          },
          courtid: {
            $first: "$courtid",
          },
          status: {
            $first: "$status",
          },
          autoschedule: {
            $first: "$autoschedule",
          },

          staffRequirementdetail: {
            $first: "$staffRequirementdetail",
          },

          mobileOverRide: {
            $first: "$mobileOverRide",
          },
          gridTimeSlot: { $first: "$gridTimeSlot" },
          leftCellHighlighterId: {
            $first: "$leftCellHighlighterId",
          },
          rightCellHighlighterId: {
            $first: "$rightCellHighlighterId",
          },
          manual: {
            $first: "$manual",
          },
          isPairUp: {
            $first: "$isPairUp",
          },
          bracketId: {
            $first: "$bracketId",
          },
        },
      },
    ]);
    let unschedule: any = await deleteScheduleMatchHelper([getPair], getPair.status);

    syncTeamsToCalendar([team1?._id, team2?._id]);

    if (!unschedule) {
      return sendResponse(res, true, 200, "Game not unscheduled succesfully.");
    }
    const getDeletedPair: any =
      team1?.teamid && team2.teamid
        ? await getSinglePair(getPair.eventid, team1, team2)
        : undefined;
    if (getDeletedPair) {
      getDeletedPair.isPairUp = getPair.isPairUp;
      if (!getPair.isPairUp && getPair.status != "draft") {
        getDeletedPair.isPairUp = true;
      }
    }

    let affectGameStatuses = [];
    if (unschedule?.affectedGameIds?.length > 0) {
      affectGameStatuses = await getAffetcedGames(unschedule.affectedGameIds);
    }
    let totalCount = await getUnscheduleCount(getPair.eventid);

    calculatePotentialGamesForBracket(getPair.bracketId, getPair.eventid, req.user.id);

    return sendResponse(res, true, 200, "Game unscheduled succesfully.", {
      affectGameStatuses,
      oldStaffRequirementDetail: unschedule.staffRequirementdetail,
      result: result.length > 0 ? result[0] : null,
      getDeletedPair: getDeletedPair,
      totalCount: totalCount,
    });
  } catch (error) {
    logger.error(
      "schedulegames.controller.removeStaffFromGame internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @param {startDate,endDate,eventid} req
 * @param {*} res
 * @param {*} next
 * @description  Get all scheduled games on the basis of event and date range
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getSchedulegameByDate = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let countGames = await ScheduleGamesModel.countDocuments({
      eventid: req.validated.eventid,
    });
    let startDate = new Date(req.validated.startDate.toISOString());
    let endDate = new Date(req.validated.endDate.toISOString());
    let condition: mongoose.FilterQuery<any> = {
      date: {
        $gte: startDate,
        $lte: endDate,
      },
      eventid: new mongoose.Types.ObjectId(req.validated.eventid),
    };
    let result = await getSchedulegameById({ condition });

    if (result?.length == 0) {
      return sendResponse(
        res,
        true,
        200,
        "No schedule games found in between start date and end date.",
        [],
        countGames
      );
    }

    return sendResponse(
      res,
      true,
      200,
      "Schedule fetched succesfully.",
      result,
      countGames
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.getSchedulegameByDate internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  Publish games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const autoFillStaff = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    staffAutofillCallback(req);
    return sendResponse(res, true, 200, "Staff assigned successfully.");
  } catch (error) {
    logger.error("schedulegames.controller.autoFillStaff internal:error", {
      error,
    });
    next(error);
  }
};

async function staffAutofillCallback(req: ValidatedRequest) {
  try {
    const { staffIds, courtIds, type } = req.body;
    const startDate = req.params.startDate;
    const endDate = req.params.endDate;
    const eventid = req.params.event;
    let data: any[] = [];
    let x = 0;
    const checkIfStaffsAreHired = await EventInviteModel.find({
      staffId: { $in: staffIds },
      eventId: eventid,
      ishired: true,
    }).lean();
    if (checkIfStaffsAreHired.length < 1) {
      logger.info(
        "schedulegames.controller.staffAutofillCallback : No staffs hired.",
        {
          staffIds,
          eventid,
        }
      );
      staffEmitter(data, "staffAutofill", req.user.id, eventid);
      staffEmitter(null, "stopStaffautofill", req.user.id, eventid);
    }

    const findStaffRequirements = await StaffRequirementModel.aggregate([
      {
        $match: {
          eventid: new mongoose.Types.ObjectId(eventid),
          courtid: {
            $in: courtIds.filter(isValidObjectId).map(mongoose.Types.ObjectId),
          },
          date: {
            $gte: new Date(startDate),
            $lte: new Date(endDate),
          },
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "_id",
          foreignField: "staffRequirementdetail",
          as: "games",
          pipeline: [
            {
              $match: {
                status: "published",
              },
            },
          ],
        },
      },
      {
        $match: {
          games: { $ne: [] },
        },
      },
    ]);

    for (let singleStaffRequirement of findStaffRequirements) {
      for (let staff of checkIfStaffsAreHired) {
        const staffid = staff.staffId;
        const checkForAnotherRequirement = await StaffRequirementModel.findOne({
          $or: [
            {
              referee: {
                $in: [staffid],
              },
            },
            {
              scorekeeper: {
                $in: [staffid],
              },
            },
            {
              clockmanager: {
                $in: [staffid],
              },
            },
          ],
          date: new Date(singleStaffRequirement.date),
        }).lean();
        if (checkForAnotherRequirement) {
          continue;
        }
        const checkStaffRequirement = await StaffRequirementModel.findById(
          singleStaffRequirement._id
        ).lean();
        const updateStaff = await allotStaff(
          type,
          singleStaffRequirement._id,
          eventid,
          staffid,
          checkStaffRequirement,
          true
        );
        if (updateStaff) {
          data.push(updateStaff);
          //function to create staff rsvp for assigned schedule game
          await createStaffRsvp(
            staffid,
            eventid,
            type,
            singleStaffRequirement.date,
            updateStaff
          );
        }
      }
      if (x % 10 == 0) {
        staffEmitter(data, "staffAutofill", req.user.id, eventid);
        data = [];
      }
      x++;
    }
    if (x === findStaffRequirements.length) {
      staffEmitter(data, "staffAutofill", req.user.id, eventid);
      staffEmitter(null, "stopStaffautofill", req.user.id, eventid);
      logger.info("StopstaffAutofillEmit", { userid: req.user.id, eventid });
    }
  } catch (error) {
    logger.error(
      "schedulegames.controller.staffAutofillCallback internal:error",
      { error }
    );
  }
}

/**
 * @param {*} res
 * @param {*} next
 * @description  update staff timing from games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const updateStaffTimes = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { staffid, staffrequirementid, startTime, endTime } = req.body;

    let check = await StaffRequirementModel.findById(staffrequirementid).lean();

    if (!check) {
      return sendResponse(res, false, 400, "Game not alloted to these court.");
    }

    await ScheduleGameStaffRsvpModel.findOneAndUpdate(
      { staffId: staffid, staffRequirementId: staffrequirementid },
      {
        $set: {
          startTime: startTime,
          endTime: endTime,
        },
      },
      {
        new: true,
      }
    ).lean();

    return sendResponse(res, true, 200, "Staff time updated successfully.");
  } catch (error) {
    logger.error("schedulegames.controller.updateStaffTimes internal:error", {
      error,
    });
    next(error);
  }
};
/**
 * @param {*} res
 * @param {*} next
 * @description  update score of games
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const updateGameScores = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const gameId = req.params.gameid;
    const { team1: team1Id, team2: team2Id, team1Score, team2Score } = req.body;
    if (!gameId || !isValidObjectId(gameId)) {
      return sendResponse(res, false, 422, "Game id is required.");
    }
    if (!team1Id || !isValidObjectId(team1Id)) {
      return sendResponse(res, false, 422, "Team 1 id is required.");
    }
    if (!team2Id || !isValidObjectId(team2Id)) {
      return sendResponse(res, false, 422, "Team 2 id is required.");
    }
    if (typeof team1Score !== "number") {
      return sendResponse(res, false, 422, "Team 1 score should be number.");
    }
    if (typeof team2Score !== "number") {
      return sendResponse(res, false, 422, "Team 2 score should be number.");
    }
    const scheduleGame = await ScheduleGamesModel.findById(gameId).exec();
    if (!scheduleGame) {
      return sendResponse(res, false, 404, "Game not found.");
    }

    const winner = team1Score > team2Score ? team1Id : team2Id;
    const loser = winner === team1Id ? team2Id : team1Id

    const baseGameId = scheduleGame.gameId?.toString()

    if (baseGameId) {
      // This is a bracket game, so update all related games as well
      const dependentMatches = await GameModel.find({
        $or: [
          { 'meta.opponent1_from.of_match_id': baseGameId },
          { 'meta.opponent2_from.of_match_id': baseGameId },
        ],
      });
  
      for (const match of dependentMatches) {
        let needsUpdate = false;
      
        if (match.meta.opponent1_from && match.meta.opponent1_from.of_match_id === baseGameId) {
          const participant = match.meta.opponent1_from.type === 'winner' ? winner : loser;
          match.opponent1 = {id: participant};
          scheduleGame.teams[0].teamId = participant
         await ScheduleGamesModel.updateOne(
            { gameId: match._id },
            { $set: { "teams.0.teamid": participant } }
          );
          needsUpdate = true;
        }
      
        if (match.meta.opponent2_from && match.meta.opponent2_from.of_match_id === baseGameId) {
          const participant = match.meta.opponent2_from.type === 'winner' ? winner : loser;
          match.opponent2 = {id:participant};
          await ScheduleGamesModel.updateOne(
            { gameId: match._id },
            { $set: { "teams.1.teamid": participant } }
          );
          needsUpdate = true;
        }
      
        if (match.opponent1 && match.opponent2) {
          match.status = 0; // see status
          needsUpdate = true;
        }
      
        if (needsUpdate) {
          await match.save();
        }
      }
    }

    await updateGameScore(
      scheduleGame,
      team1Id,
      team2Id,
      team1Score,
      team2Score,
      {
        isMobileCoachUpdatedScore: true,
      },
      false,
      false,
      req.user.id
    );

    const data = {
      calendarEventId: req.body.gameid,
      recordedById: req.user.id,
      teamRole: "programStaff",
      organizationId: scheduleGame.organizationid,
      teamsScores: [
        {
          teamId: team1Id,
          score: team1Score,
        },
        {
          teamId: team2Id,
          score: team2Score,
        },
      ],
    };
    await createScoresHistory(data);
    sendPNOnUpdateScore(req.user.id,scheduleGame)

    return sendResponse(res, true, 200, "Game score updated successfully.");
  } catch (err) {
    logger.error("schedulegames.controller.updateGameScores: internal error", {
      error: err,
    });
    next(err);
  }
};


/**
 * @param {startDate,endDate,eventid,team1id,team2id} req
 * @param {*} res
 * @param {*} next
 * @description  Get all scheduled games on the basis of event and date range
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const getSchedulegameColors = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let countGames = await ScheduleGamesModel.countDocuments({
      eventid: req.validated.eventid,
    });
    let { home, away } = req.params;
    if (!home) {
      return sendResponse(res, false, 422, "Home teamid is required.");
    }
    if (!away) {
      return sendResponse(res, false, 422, "Away teamid is required.");
    }
    let team1 = await TeamRoleModel.findOne({
      teamId: req.params.home,
      role: "coach",
      isDeleted: false,
      status: "Accepted",
    })
      .select("profileId")
      .lean();
    let team2 = await TeamRoleModel.findOne({
      teamId: req.params.away,
      role: "coach",
      isDeleted: false,
      status: "Accepted",
    })
      .select("profileId")
      .lean();
    let startDate = new Date(req.validated.startDate.toISOString());
    let endDate = new Date(req.validated.endDate.toISOString());
    let condition: mongoose.FilterQuery<any> = {
      date: {
        $gte: startDate,
        $lte: endDate,
      },
      eventid: new mongoose.Types.ObjectId(req.validated.eventid),
    };
    let result = await ScheduleGamesModel.aggregate([
      {
        $match: {
          ...condition,
        },
      },
      {
        $sort: {
          createdAt: 1,
        },
      },
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      coachNotes: {
                        $ifNull: ["$coachNotes", ""],
                      },
                      registeredName: "$registeredName",
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "teamroles",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                      status: "Accepted",
                      role: "coach",
                      profileId: { $exists: true },
                    },
                  },
                  {
                    $lookup: {
                      from: "profiles",
                      localField: "profileId",
                      foreignField: "_id",
                      as: "coachDetails",
                    },
                  },
                  {
                    $addFields: {
                      coachData: {
                        $first: "$coachDetails",
                      },
                    },
                  },
                  {
                    $project: {
                      firstName: {
                        $ifNull: ["$coachData.firstName", ""],
                      },
                      profileId: 1,
                      lastName: {
                        $ifNull: ["$coachData.lastName", ""],
                      },
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coachData: {
                  $first: "$teamroles",
                },
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $project: {
                orgname: "$name",
                name: { $ifNull: ["$eventdata.registeredName", "$name"] },
                logo: 1,
                coachProfileId: { $ifNull: ["$coachData.profileId", ""] },
                coachNotes: {
                  $ifNull: ["$eventdata.coachNotes", ""],
                },
                coachFirstName: {
                  $ifNull: ["$coachData.firstName", ""],
                },
                coachLastName: {
                  $ifNull: ["$coachData.lastName", ""],
                },
                teamid: "$$teamObj.teamid",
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
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          eventid: {
            $first: "$eventid",
          },
          pairname: {
            $first: "$pairname",
          },
          divisionid: {
            $first: "$divisionid",
          },
          date: {
            $first: "$date",
          },
          timeslot: {
            $first: "$timeslot",
          },
          gridTimeSlot: {
            $first: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
          },
          venueid: {
            $first: "$venueid",
          },
          courtid: {
            $first: "$courtid",
          },
          status: {
            $first: "$status",
          },
          autoschedule: {
            $first: "$autoschedule",
          },
          staffRequirementdetail: {
            $first: "$staffRequirementdetail",
          },
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffRequirementdetail",
          pipeline: [
            {
              $project: {
                staffrequiredcount: 1,
                allotedstaff: 1,
                refereecount: 1,
                scorekeepercount: 1,
                clockmanagercount: 1,
                staffIds: {
                  $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
                },
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffRequirementdetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.staffIds", []],
            },
          },
          as: "registered",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "restrictionstatuses",
          localField: "_id",
          foreignField: "scheduleid",
          as: "restrictionsTotal",
        },
      },
      {
        $lookup: {
          from: "generalrestrictions",
          localField: "eventid",
          foreignField: "event",
          as: "generalrestrictions",
        },
      },
      {
        $addFields: {
          generalrestrictions: {
            $first: "$generalrestrictions",
          },
        },
      },
      {
        $project: {
          staffStatusCount: {
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
            total: "$staffRequirementdetail.staffrequiredcount",
          },
          restrictionStatus: {
            failed: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $eq: ["$$restriction.status", "failed"],
                  },
                },
              },
            },
            total: {
              $size: "$restrictionsTotal",
            },
            failedCustom: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      {
                        $ne: [
                          "$$restriction.restrictionid",
                          "$generalrestrictions._id",
                        ],
                      },
                      { $eq: ["$$restriction.status", "failed"] },
                    ],
                  },
                },
              },
            },
          },
          refereeDetail: {
            total: "$staffRequirementdetail.refereecount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Going"],
                      },
                      {
                        $eq: ["$$staff.type", "referee"],
                      },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Maybe"],
                      },
                      {
                        $eq: ["$$staff.type", "referee"],
                      },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Not Going"],
                      },
                      {
                        $eq: ["$$staff.type", "referee"],
                      },
                    ],
                  },
                },
              },
            },
          },
          clockmanagerDetail: {
            total: "$staffRequirementdetail.clockmanagercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Going"],
                      },
                      {
                        $eq: ["$$staff.type", "clockmanager"],
                      },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Maybe"],
                      },
                      {
                        $eq: ["$$staff.type", "clockmanager"],
                      },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Not Going"],
                      },
                      {
                        $eq: ["$$staff.type", "clockmanager"],
                      },
                    ],
                  },
                },
              },
            },
          },
          scorekeeperDetail: {
            total: "$staffRequirementdetail.scorekeepercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Going"],
                      },
                      {
                        $eq: ["$$staff.type", "scorekeeper"],
                      },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Maybe"],
                      },
                      {
                        $eq: ["$$staff.type", "scorekeeper"],
                      },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$staff.status", "Not Going"],
                      },
                      {
                        $eq: ["$$staff.type", "scorekeeper"],
                      },
                    ],
                  },
                },
              },
            },
          },
          eventid: 1,
          pairname: 1,
          autoschedule: 1,
          manual: 1,
          teams: 1,
          date: 1,
          divisionid: 1,
          publishedOn: 1,
          status: 1,
          staffRequirementdetail: 1,
          timeslot: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
          courtid: 1,
        },
      },
    ]);

    if (result.length < 1) {
      return sendResponse(
        res,
        true,
        200,
        "No schedule games found in between start date and end date.",
        [],
        countGames
      );
    }

    result = JSON.parse(JSON.stringify(result));
    result = result.map((game) => {
      let homeTeam = game.teams[0].home ? game.teams[0] : game.teams[1];
      let awayTeam = !game.teams[0].home ? game.teams[0] : game.teams[1];

      game.homeColor = "";
      game.awayColor = "";
      if (homeTeam._id === home) {
        game.homeColor = "#3F48CC";
      }
      if (homeTeam._id === away) {
        game.homeColor = "#FF7F27";
      }
      if (awayTeam._id === home) {
        game.awayColor = "#3F48CC";
      }
      if (awayTeam._id === away) {
        game.awayColor = "#FF7F27";
      }
      if (game.homeColor || game.awayColor) {
        return game;
      }

      if (homeTeam?.coachProfileId === team1?.profileId.toString()) {
        game.homeColor = "#9A9FE4";
      }
      if (homeTeam?.coachProfileId === team2?.profileId.toString()) {
        game.homeColor = "#FFC5A2";
      }
      if (awayTeam?.coachProfileId === team1?.profileId.toString()) {
        game.awayColor = "#9A9FE4";
      }
      if (awayTeam?.coachProfileId === team2?.profileId.toString()) {
        game.awayColor = "#FFC5A2";
      }
      return game;
    });

    return sendResponse(
      res,
      true,
      200,
      "Schedule fetched succesfully.",
      result,
      countGames
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.getSchedulegameColors: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  Update CoachNote from Scheduler Grid
 */
const updateTeamCoachNoteFromGrid = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (
      req.body.hasOwnProperty("event") &&
      !req.body.event &&
      req.body.hasOwnProperty("team") &&
      !req.body.team
    ) {
      return sendResponse(res, false, 422, "EventId and TeamId are required");
    }
    let condition: mongoose.FilterQuery<any> = {};
    if (req.body.event && req.body.team) {
      condition.event = req.body.event;
      condition.team = req.body.team;
    }

    if (req.body.eventRegistrationId) {
      condition._id = req.body.eventRegistrationId;
    }
    const checkTeamRegistrationInEvent = await EventRegistrationModel.findOne(
      condition
    ).lean();
    if (!checkTeamRegistrationInEvent) {
      return sendResponse(
        res,
        false,
        404,
        "Team not registered to this event."
      );
    }
    let updateEventRegistration =
      await EventRegistrationModel.findByIdAndUpdate(
        checkTeamRegistrationInEvent._id,
        {
          $set: {
            coachNotes: req.body.coachNotes,
          },
        },
        { new: true }
      ).lean();
    let getAffectedCoachNotes = await getUpdatedCoachNotes(
      updateEventRegistration.team,
      updateEventRegistration.event
    );
    let result = {
      coachNotes: req.body.coachNotes,
      getAffectedCoachNotes,
    };
    return sendResponse(
      res,
      true,
      200,
      "Coach notes updated successfully.",
      result
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.updateTeamCoachNoteFromGrid: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Update in gameschedule model
 */
const updateSchedulegame = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await ScheduleGamesModel.findOne({
      _id: req.params.scheduleid,
    }).populate("eventid");
    if (!result) {
      return sendResponse(res, false, 404, "Game not found.");
    }

    if (req.validated.mobileOverRide) {
      const checkMobileOverRide =
        /^([1-9]|0[1-9]|1[0-2]):[0-5][0-9] ([AaPp][Mm])$/.test(
          req.validated.mobileOverRide
        );
      if (!checkMobileOverRide) {
        return sendResponse(res, false, 400, "Incorrect time format.");
      }
      const mobileOverRide = moment(
        req.validated.mobileOverRide,
        "hh:mm a"
      ).format("hh:mm a");
      result.timeslot =
        result.startTime =
        result.mobileOverRide =
        mobileOverRide;
      result.endTime = moment(mobileOverRide, "hh:mm a")
        .add(result.gameDuration || result.eventid.gameDuration, "minutes")
        .format("hh:mm a");
      result.isPracticeGame = false;
    }
    if (typeof req.validated.isHomeExhibition === "boolean") {
      result.isHomeExhibition = req.validated.isHomeExhibition;
    }
    if (typeof req.validated.isAwayExhibition === "boolean") {
      result.isAwayExhibition = req.validated.isAwayExhibition;
    }
    result.eventid = result.eventid._id;
    await result.save();
    await addToGameHistory(result);
    // sync calendars after update
    await syncGamesToCalendar([req.params.scheduleid]);
    return sendResponse(res, true, 200, "Slot updated succesfully.");
  } catch (error) {
    logger.error(
      "schedulegames.controller.updateSchedulegame: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

const defaultRulesHelper = async ({
  generalRestrictions,
  game,
  gameDuration,
  findTeamName,
  findTeam2Name,
  gridView = "draft",
}: {
  generalRestrictions: any,
  game: any,
  gameDuration: string,
  findTeamName: any,
  findTeam2Name: any,
  gridView: string,
}) => {
  let teamsArray = [
    game.teams[0]?.teamid?._id,
    game.teams[1]?.teamid?._id,
  ].filter(Boolean);
  if (teamsArray.length < 2) {
    return;
  }
  teamsArray = JSON.parse(JSON.stringify(teamsArray));
  let team1Name = "";
  let team2Name = "";
  let condition: mongoose.FilterQuery<any> = {};
  if (gridView == "published") {
    condition.status = gridView;
  } else {
    condition.isMoved = false; // check added to avoid counting of draft mode moved published games
  }

  let totalScheduleGames = await ScheduleGamesModel.find({
    eventid: game.eventid,
    "teams.teamid": { $in: teamsArray },
    ...condition,
  })
    .select("teams date eventid gridTimeSlot startTime endTime gameDuration")
    .lean();
  totalScheduleGames = JSON.parse(JSON.stringify(totalScheduleGames));
  if (findTeamName) {
    team1Name = findTeamName.registeredName
      ? findTeamName.registeredName
      : findTeamName?.team?.name;
  }
  if (findTeam2Name) {
    team2Name = findTeam2Name.registeredName
      ? findTeam2Name.registeredName
      : findTeam2Name?.team?.name;
  }
  if (
    generalRestrictions.gamesPerDay &&
    generalRestrictions.gamesPerDay !== 0
  ) {
    const teamACounts = totalScheduleGames.filter((item) => {
      const itemTeam0Id = item.teams[0]?.teamid;
      const itemTeam1Id = item.teams[1]?.teamid;
      if (
        JSON.stringify(new Date(item.date)) ===
        JSON.stringify(new Date(game.date)) &&
        (itemTeam0Id === teamsArray[0] || itemTeam1Id === teamsArray[0])
      ) {
        return item;
      }
    });
    const teamBCounts = totalScheduleGames.filter((item) => {
      const itemTeam0Id = item.teams[0]?.teamid;
      const itemTeam1Id = item.teams[1]?.teamid;
      if (
        JSON.stringify(new Date(item.date)) ===
        JSON.stringify(new Date(game.date)) &&
        (itemTeam0Id === teamsArray[1] || itemTeam1Id === teamsArray[1])
      ) {
        return item;
      }
    });

    if (
      teamACounts.length > generalRestrictions.gamesPerDay ||
      teamBCounts.length > generalRestrictions.gamesPerDay
    ) {
      if (
        teamACounts.length > generalRestrictions.gamesPerDay &&
        teamBCounts.length > generalRestrictions.gamesPerDay
      ) {
        let teamNames = [team1Name, team2Name];

        await RestrictionStatusModel.updateMany(
          {
            eventid: game.eventid,
            scheduleid: game._id,
            restrictionid: generalRestrictions._id,
            overrideStatus: false,
            gscCode: "perDay",
            gridView,
          },
          {
            $set: {
              description: `Targeted numbers of games each team should play per day. (${teamNames.join(
                ", "
              )})`,
              status: "failed",
            },
          }
        );
      } else {
        if (teamACounts.length > generalRestrictions.gamesPerDay) {
          let teamNames = [team1Name];

          await RestrictionStatusModel.updateMany(
            {
              eventid: game.eventid,
              scheduleid: game._id,
              restrictionid: generalRestrictions._id,
              gscCode: "perDay",
              overrideStatus: false,
              gridView,
            },
            {
              $set: {
                description: `Targeted numbers of games each team should play per day. (${teamNames.join(
                  ", "
                )})`,
                status: "failed",
              },
            }
          );
        }
        if (teamBCounts.length > generalRestrictions.gamesPerDay) {
          let teamNames = [team2Name];
          await RestrictionStatusModel.updateMany(
            {
              eventid: game.eventid,
              scheduleid: game._id,
              restrictionid: generalRestrictions._id,
              gscCode: "perDay",
              overrideStatus: false,
              gridView,
            },
            {
              $set: {
                description: `Targeted numbers of games each team should play per day. (${teamNames.join(
                  ", "
                )})`,
                status: "failed",
              },
            }
          );
        }
      }
    }
  }
  // Targeted numbers of games each team should play per week.
  if (
    generalRestrictions.gamesPerWeek &&
    generalRestrictions.gamesPerWeek !== 0
  ) {
    let weekStatus = perWeekAssistantHepler({
      givenDate: new Date(game.date),
      teamsData: teamsArray,
      perWeekPerTeamRestrictionCount: generalRestrictions.gamesPerWeek,
      totalScheduleGames,
      gridCheck: false,
      schedule: true,
    });
    if (
      weekStatus.pass &&
      weekStatus.teams.includes(teamsArray[0]) &&
      weekStatus.teams.includes(teamsArray[1])
    ) {
      let teamNames = [team1Name, team2Name];
      await RestrictionStatusModel.updateMany(
        {
          eventid: game.eventid,
          scheduleid: game._id,
          restrictionid: generalRestrictions._id,
          gscCode: "perWeek",
          overrideStatus: false,
          gridView,
        },
        {
          $set: {
            description: `Targeted numbers of games each team should play per week. (${teamNames.join(
              ", "
            )})`,
            status: "failed",
          },
        }
      );
    } else {
      if (weekStatus.pass && weekStatus.teams.includes(teamsArray[0])) {
        let teamNames = [team1Name];

        await RestrictionStatusModel.updateMany(
          {
            eventid: game.eventid,
            scheduleid: game._id,
            restrictionid: generalRestrictions._id,
            gscCode: "perWeek",
            overrideStatus: false,
            gridView,
          },
          {
            $set: {
              description: `Targeted numbers of games each team should play per week. (${teamNames.join(
                ", "
              )})`,
              status: "failed",
            },
          }
        );
      }
      if (weekStatus.pass && weekStatus.teams.includes(teamsArray[1])) {
        let teamNames = [team2Name];
        await RestrictionStatusModel.updateMany(
          {
            eventid: game.eventid,
            scheduleid: game._id,
            restrictionid: generalRestrictions._id,
            gscCode: "perWeek",
            overrideStatus: false,
            gridView,
          },
          {
            $set: {
              description: `Targeted numbers of games each team should play per week. (${teamNames.join(
                ", "
              )})`,
              status: "failed",
            },
          }
        );
      }
    }
    if (!generalRestrictions.allowBackToBackOn) {
      let checkSlots = new Set();
      let nextTime = incrementTimeSane(game.gridTimeSlot, gameDuration);
      let prevTime = reduceTime(game.gridTimeSlot, gameDuration);
      checkSlots.add(nextTime);
      checkSlots.add(prevTime);
      const checkPrevious = totalScheduleGames.filter((item) => {
        const itemTeam0Id = item.teams[0]?.teamid;
        const itemTeam1Id = item.teams[1]?.teamid;
        if (
          JSON.stringify(new Date(item.date)) ===
          JSON.stringify(new Date(game.date)) &&
          (itemTeam0Id === teamsArray[0] || itemTeam1Id === teamsArray[0]) &&
          (game.startTime.toLowerCase() == item.endTime.toLowerCase() ||
            game.endTime.toLowerCase() == item.startTime.toLowerCase())
        ) {
          return item;
        }
      });
      const checkPrevious1 = totalScheduleGames.filter((item) => {
        const itemTeam0Id = item.teams[0]?.teamid;
        const itemTeam1Id = item.teams[1]?.teamid;
        if (
          JSON.stringify(new Date(item.date)) ===
          JSON.stringify(new Date(game.date)) &&
          (itemTeam0Id === teamsArray[1] || itemTeam1Id === teamsArray[1]) &&
          (game.startTime.toLowerCase() == item.endTime.toLowerCase() ||
            game.endTime.toLowerCase() == item.startTime.toLowerCase())

        ) {
          return item;
        }
      });
      if (checkPrevious.length < 1 && checkPrevious1.length < 1) {
        // here
        await RestrictionStatusModel.updateMany(
          {
            scheduleid: game._id,
            restrictionid: generalRestrictions._id,
            overrideStatus: false,
            gscCode: "b2bGsc",
            gridView,
          },
          {
            $set: {
              description: `Allow teams to play back-to-back games.`,
              status: "pass",
            },
          }
        );
      }
      if (checkPrevious.length > 0 && checkPrevious1.length > 0) {
        let teamNames = [team1Name, team2Name];

        await RestrictionStatusModel.updateMany(
          {
            scheduleid: game._id,
            restrictionid: generalRestrictions._id,
            overrideStatus: false,
            gscCode: "b2bGsc",
            gridView,
          },
          {
            $set: {
              description: `Allow teams to play back-to-back games. (${teamNames.join(
                ", "
              )})`,
              status: "failed",
            },
          }
        );
      } else {
        if (checkPrevious.length > 0) {
          let teamNames = [team1Name];
          await RestrictionStatusModel.updateMany(
            {
              scheduleid: game._id,
              restrictionid: generalRestrictions._id,
              overrideStatus: false,
              gscCode: "b2bGsc",
              gridView,
            },
            {
              $set: {
                description: `Allow teams to play back-to-back games. (${teamNames.join(
                  ", "
                )})`,
                status: "failed",
              },
            }
          );
        }
        if (checkPrevious1.length > 0) {
          let teamNames = [team2Name];
          await RestrictionStatusModel.updateMany(
            {
              scheduleid: game._id,
              restrictionid: generalRestrictions._id,
              overrideStatus: false,
              gscCode: "b2bGsc",
              gridView,
            },
            {
              $set: {
                description: `Allow teams to play back-to-back games. (${teamNames.join(
                  ", "
                )})`,
                status: "failed",
              },
            }
          );
        }
      }
    }
  }
};

/**
 * @param {date,timeslot,courtId,pairname,teams,divisionid,venueid,eventid} req
 * @param {*} res
 * @param {*} next
 * @description  Swap shceduled games with each other
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A50191
 */
const swapSchedulegames = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const event = await EventModel.findById(req.params.event).lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let output = [];
    let affectedGameIds = [];
    let teams = [];
    let divisions = [];
    const inputGames = await ScheduleGamesModel.find({ _id: { $in: [req.body.payload[0].gameId, req.body.payload[1].gameId] } }).populate("gameId").lean()
    for (let x = 0; x < req.body.payload.length; x++) {
      let input = JSON.parse(JSON.stringify(req.body.payload[x]));
      let isGameIdValid = mongoose.Types.ObjectId.isValid(input.gameId);
      if (!isGameIdValid) {
        return sendResponse(res, false, 400, "Incorrect game id.");
      }
      // gameId in the request is id of schedulegames table
      const oldGame: any = inputGames.find((item) => item._id.toString() == input.gameId)
      const tournamentGameId = oldGame?.gameId;
      const isPlaceholder = oldGame?.isPlaceholder;
      let teamsArray = input.teams;
      const team1Id = teamsArray[0];
      const team2Id = teamsArray[1];
      const team1 = team1Id
        ? await TeamModel.findById(team1Id).lean()
        : undefined;
      const team2 = team2Id
        ? await TeamModel.findById(team2Id).lean()
        : undefined;
      if ((team1Id && !team1) || (team2Id && !team2)) {
        return sendResponse(res, false, 400, "Incorrect team id.");
      }
      if (!tournamentGameId && !isPlaceholder && (!team1 || !team2)) {
        return sendResponse(res, false, 422, "Team IDs are required");
      }
      teams.push(team1, team2)
      const courtCheck = await CourtModel.findById(input.courtid)
        .select("_id")
        .lean();
      if (!courtCheck) {
        return sendResponse(res, false, 400, "Incorrect court id.");
      }
      const venueCheck = await VenueModel.findById(input.venueid)
        .select("_id venueName")
        .lean();
      if (!venueCheck) {
        return sendResponse(res, false, 400, "Incorrect venue id.");
      }
      let divisionCheck = await DivisionModel.findById(input.divisionid).lean();
      if (!divisionCheck) {
        return sendResponse(res, false, 400, "Incorrect division id.");
      }
      divisions.push(divisionCheck)
      let { gameDuration } = event;
      gameDuration = input.gameDuration || divisionCheck.gameDuration || gameDuration
      let condition: mongoose.FilterQuery<any> = {};
      let availableCourts = await getAvailableCourts(
        courtCheck._id,
        event.organizationid,
        input.date
      );
      if (
        availableCourts.length === 0 ||
        availableCourts[0]?.datesAvailable?.length === 0
      ) {
        return sendResponse(
          res,
          false,
          400,
          "Court not avaialbe on given day."
        );
      }
      let validateGameId = mongoose.Types.ObjectId.isValid(input.gameId);
      if (validateGameId) {
        condition._id = {
          $nin: [req.body.payload[1].gameId, req.body.payload[0].gameId],
        };
      }
      let teamIds = []
      if (team1 && !team1.isPlaceholder) {
        teamIds.push(team1._id);
      }
      if (team2 && !team2.isPlaceholder) {
        teamIds.push(team2._id);
      }
      const findAllGamesOnDay = await ScheduleGamesModel.find({
        date: input.date,
        eventid: req.params.event,
        // Change preference to check teamids length first to avoid scheduling of teams at same time
        ...(teamIds.length > 0
          ? { "teams.teamid": { $in: teamIds } }
          : tournamentGameId
            ? {
              gameId: tournamentGameId,
            }
            : {}),
        isPracticeGame: false,
        ...condition,
      }).lean();
      let check = validateConfictingTimings(findAllGamesOnDay, input.timeslot, gameDuration, event._id)

      if (check) {
        let dateFormat = new Date(input.date);

        // Methods on Date Object will convert from UTC to users timezone
        // Set minutes to current minutes (UTC) + User local time UTC offset

        dateFormat.setMinutes(
          dateFormat.getMinutes() + dateFormat.getTimezoneOffset()
        );

        // Now we can use methods on the date obj without the timezone conversion

        let dateStr = dateFormat.toDateString();
        return sendResponse(
          res,
          false,
          400,
          `Game is already scheduled for given teams on ${dateStr} between ${check.startTime} and ${check.endTime}.`
        );
      }
    }
    for (let x = 0; x < req.body.payload.length; x++) {
      let payLoad = JSON.parse(JSON.stringify(req.body.payload[x]));
      payLoad.eventid = req.params.event;
      let teamsArray = payLoad.teams;
      const team1Id = teamsArray[0];
      const team2Id = teamsArray[1];
      const team1 = team1Id ? teams.find(x => x?._id.toString() == team1Id) : undefined
      const team2 = team2Id ? teams.find(x => x?._id.toString() == team2Id) : undefined
      const divisionCheck = divisions.find(x => x._id.toString() == payLoad.divisionid)

      let { gameDuration } = event;
      gameDuration = payLoad.gameDuration || divisionCheck.gameDuration || gameDuration
      let condition: mongoose.FilterQuery<any> = {};
      payLoad.gridTimeSlot = payLoad.gridTimeSlot || payLoad.timeslot;

      let checkStaffRequirement = await staffScheduleData({
        date: payLoad.date,
        courtid: payLoad.courtid,
        eventid: req.params.event,
      });
      let staffRequirementId, allotedStaffForSchedule;
      if (checkStaffRequirement) {
        staffRequirementId = checkStaffRequirement._id;
        // update alloted staff to schedule
      } else {
        // insert staff requiirement data into model
        allotedStaffForSchedule = 0;
        let staffrequirementCount: any = await getDivisionStaffCount(
          payLoad.divisionid
        );
        let obj = {
          eventid: req.params.event,
          staffrequiredcount: parseInt(staffrequirementCount.staffCount),
          refereecount: parseInt(staffrequirementCount.referees),
          scorekeepercount: parseInt(staffrequirementCount.statMgrs),
          clockmanagercount: parseInt(staffrequirementCount.clockMgrs),
          allotedstaff: allotedStaffForSchedule,
          courtid: payLoad.courtid,
          venueid: payLoad.venueid,
          date: payLoad.date,
        };
        let staffrequirementData = await StaffRequirementModel.create(obj);
        staffRequirementId = staffrequirementData._id;
      }

      payLoad.staffRequirementdetail = staffRequirementId;

      payLoad.teams = [
        { teamid: teamsArray[0], home: true },
        { teamid: teamsArray[1] },
      ];
      payLoad.startTime = payLoad.timeslot;
      payLoad.endTime = incrementTimeSane(payLoad.timeslot, gameDuration);
      payLoad.gameDuration = gameDuration
      const team1Reg = await getEventRegistrationForTeam(
        team1Id,
        req.params.event
      ) ?? undefined;
      const team2Reg = await getEventRegistrationForTeam(
        team2Id,
        req.params.event
      ) ?? undefined;
      payLoad.awayDivisionid = team2Reg?.division ?? payLoad.divisionid;
      let checkIfPublished;
      let result;
      let validateGameId = mongoose.Types.ObjectId.isValid(payLoad.gameId);
      if (validateGameId) {
        let lastDroppedSlot = {
          gameId: payLoad.gameId,
          date: payLoad.date, // Sending these to pass the not from grid condition;
        };
        condition._id = { $ne: payLoad.gameId };
        const draftGameOutput = await draftModeHelper({
          createGameObj: payLoad,
          condition,
          lastDroppedSlot,
        });
        payLoad = draftGameOutput?.createGameObj;
        result = draftGameOutput?.result;
        checkIfPublished = draftGameOutput?.checkIfPublished;

      }

      payLoad.pairname = await getPairName(
        payLoad.divisionid,
        payLoad.awayDivisionid
      );
      if (!result) {
        const oldGame = inputGames.find((item) => item._id.toString() == req.body.payload[x].gameId)
        payLoad = await modfiyPayloadOfSwap(oldGame, payLoad)
        result = await ScheduleGamesModel.create(payLoad);
        if (payLoad.copyGame) {
          await copyGameScores(oldGame, result, req.user.id)
        }
      }

      // game History
      await addToGameHistory(result);
      let unschedule: any = {};
      let getDeletedPair;
      if (result && checkIfPublished) {
        unschedule = await deleteScheduleMatchHelper(
          [checkIfPublished],
          checkIfPublished?.status
        );

        const team1 = checkIfPublished.teams[0];
        const team2 = checkIfPublished.teams[1];
        const getDeletedPair: any =
          team1?.teamid && team2.teamid
            ? await getSinglePair(checkIfPublished.eventid, team1, team2)
            : undefined;
        if (getDeletedPair) {
          getDeletedPair.isPairUp = checkIfPublished.isPairUp;
        }
      }
      if (checkStaffRequirement) {
        // update alloted staff to schedule
        await updateStaffRequirements(checkStaffRequirement._id);
      }
      createPracticeGameInvitations([result]);
      let manualAssistantOn = req.body.hasOwnProperty("manualAssistantOn")
        ? req.body.manualAssistantOn
        : false;
      condition.isMoved = false
      affectedGameIds = await schedulegameRestrictionsHelper({
        eventid: req.params.event,
        gameDuration,
        result,
        team1,
        team2,
        condition,
        affectedGameIds,
        teamsArray,
        team1Reg,
        team2Reg,
        manualAssistantOn,
      } as any);
      result = JSON.parse(JSON.stringify(result));
      result.getDeletedPair = getDeletedPair;
      if (x == 0) {
        result.deletedGameId = req.body.payload[1].gameId;
      } else {
        result.deletedGameId = req.body.payload[0].gameId;
      }
      output.push(result);
      if (unschedule?.affectedGameIds?.length) {
        affectedGameIds = [
          ...affectedGameIds,
          ...unschedule.affectedGameIds,
          new mongoose.Types.ObjectId(req.body.payload[1].gameId),
          new mongoose.Types.ObjectId(req.body.payload[0].gameId),
        ];
      }
    }
    output = JSON.parse(JSON.stringify(output));
    let finalOutput = [];
    let affectGameStatuses = [];
    if (affectedGameIds.length > 0) {
      affectGameStatuses = await getAffetcedGames(affectedGameIds);
    }
    for (let result of output) {
      let games = await getGameResult(result._id);
      let game = games![0];
      game.deletedGameId = result.deletedGameId;
      game.getDeletedPair = result.getDeletedPair;
      for (let single of affectGameStatuses) {
        if (game._id.toString() == single.gameId.toString()) {
          game.restrictions = single.restrictions;
          game.restrictionStatus = single.restrictions;
        }
      }
      game.affectGameStatuses = affectGameStatuses;
      finalOutput.push(game);
    }
    return sendResponse(
      res,
      true,
      200,
      "Slot booked succesfully.",
      finalOutput
    );
  } catch (error) {
    logger.error("schedulegames.controller.swapSchedulegames: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {id, leftCellHighlighterId, rightCellHighlighterId, eventId} req.body
 * @param {*} res
 * @param {*} next
 * @description  Highlight Game color
 */
const updateSchedulingGridColor = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { id, leftCellHighlighterId, rightCellHighlighterId, eventId } =
      req.body;
    let rightColorExistsForEvent;
    let leftColorExistsForEvent;
    const getScheduleGame = await ScheduleGamesModel.findById(id).lean();
    if (!getScheduleGame) {
      return sendResponse(res, false, 404, "Game not found.");
    }
    if (leftCellHighlighterId !== "") {
      leftColorExistsForEvent = await eventHighlighterModel
        .findOne({
          _id: leftCellHighlighterId,
          eventId: eventId,
        })
        .lean();
    }
    if (rightCellHighlighterId != "") {
      rightColorExistsForEvent = await eventHighlighterModel
        .findOne({
          _id: rightCellHighlighterId,
          eventId: eventId,
        })
        .lean();
    }
    if (
      (!leftColorExistsForEvent && leftCellHighlighterId != "") ||
      (!rightColorExistsForEvent && rightCellHighlighterId != "")
    ) {
      return sendResponse(
        res,
        true,
        404,
        "Color does not exists for the event."
      );
    }

    const updatedFields = {
      rightCellHighlighterId: rightCellHighlighterId,
      leftCellHighlighterId: leftCellHighlighterId,
    };
    const result = await ScheduleGamesModel.findByIdAndUpdate(
      { _id: id },
      {
        $set: updatedFields,
      },
      { new: true }
    ).lean();
    await addToGameHistory(result);
    return sendResponse(
      res,
      true,
      200,
      "Highlighter updated for event cell successfully.",
      result
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.updateSchedulingGridColor: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @param {eventid} req
 * @param {*} res
 * @param {*} next
 * @description  Cancel draft changes
 */
const cancelDraftChanges = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const eventDetailsPipelineStage = [
      {
        $lookup: {
          from: "events",
          localField: "eventid",
          foreignField: "_id",
          as: "eventData",
        },
      },
      {
        $unwind: {
          path: "$eventData",
        },
      },
    ];
    const teamsPipeline = [
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teamsData",
          let: {
            eventid: "$eventid",
          },
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventregistrationData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      registeredName: "$registeredName",
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                eventregistrationData: {
                  $first: "$eventregistrationData",
                },
              },
            },
          ],
        },
      },
    ];
    const findMovedGames = await ScheduleGamesModel.aggregate([
      {
        $match: {
          eventid: new mongoose.Types.ObjectId(req.validated.eventid),
          isMoved: true,
        },
      },
      ...eventDetailsPipelineStage,
      ...teamsPipeline,
      {
        $lookup: {
          from: "schedulegames",
          localField: "_id",
          foreignField: "previousPublishedGameId",
          as: "publishedDraftGame",
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "eventid",
          foreignField: "eventid",
          let: {
            courtid: "$courtid",
            date: "$date",
            startTimestamp: "$startTimestamp",
            endTimestamp: "$endTimestamp",
            gridTimeSlot: "$gridTimeSlot",
            teams: "$teams"
          },
          as: "draftGames",
          pipeline: [
            {
              $addFields: {
                team1: {
                  $first: "$$teams.teamid"
                },
                team2: {
                  $last: "$$teams.teamid"
                }
              }
            },
            {
              $match: {
                status: "draft",
                $expr: {
                  $and: [
                    {
                      $or: [
                        {
                          $in: ["$team1", "$teams.teamid"]
                        },
                        {
                          $in: ["$team2", "$teams.teamid"]
                        },
                        { $eq: ["$courtid", "$$courtid"] }
                      ]
                    },
                    { $eq: ["$date", "$$date"] },
                    {
                      $or: [
                        {
                          $and: [
                            {
                              $lt: [
                                "$startTimestamp",
                                "$$endTimestamp"
                              ]
                            },
                            {
                              $gte: [
                                "$startTimestamp",
                                "$$startTimestamp"
                              ]
                            }
                          ]
                        },
                        {
                          $and: [
                            {
                              $gt: [
                                "$endTimestamp",
                                "$$startTimestamp"
                              ]
                            },
                            {
                              $lte: [
                                "$endTimestamp",
                                "$$endTimestamp"
                              ]
                            }
                          ]
                        },
                        {
                          $and: [
                            {
                              $lt: [
                                "$$endTimestamp",
                                "$endTimestamp"
                              ]
                            },
                            {
                              $gt: [
                                "$$startTimestamp",
                                "$startTimestamp"
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
              },
            },
          ],
        },
      },
    ]);
    let deletedGames: any[] = [];
    let updatedGames: any[] = [];
    let deletedStaffRequirements: any[] = [];
    let allDeletedGamesPairs: any[] = [];
    let afftectGameStatuses: any[] = [];

    if (findMovedGames.length > 0) {
      const getGeneralRestricition = await GeneralRestrictionModel.findOne({
        event: req.validated.eventid,
      }).lean();

      const manualSettings = await ManualSchedulerSettingsModel.findOne({
        event: req.validated.eventid,
      }).lean();
      for (let movedGame of findMovedGames) {
        updatedGames.push(movedGame._id);


        if (movedGame.publishedDraftGame.length > 0) {
          deletedGames = deletedGames.concat(movedGame.publishedDraftGame);
        }
        if (movedGame.draftGames.length > 0) {
          deletedGames = deletedGames.concat(movedGame.draftGames);
        }
      }
      await ScheduleGamesModel.updateMany(
        { _id: { $in: updatedGames } },
        { $set: { isMoved: false }, $unset: { previousPublishedGameId: "" } }
      );
      const unscheduleGames: any = await deleteScheduleMatchHelper(
        deletedGames,
        "true"
      );

      let affectedGameIds: any[] = [];
      let arr: any[] = [];
      const updateStaffRequirementSet = new Set();
      for (const result of findMovedGames) {
        if (
          !updateStaffRequirementSet.has(
            result.staffRequirementdetail?.toString()
          )
        ) {
          await updateStaffRequirements(result.staffRequirementdetail);
          updateStaffRequirementSet.add(
            result.staffRequirementdetail?.toString()
          );
        }
        if (result.teamsData[0]?._id && result.teamsData[1]?._id) {
          const getRestrictionStatuses = await countBasedRestrictions({
            gameDuration: result.eventData.gameDuration,
            result,
            getGeneralRestricition,
            manualSettings,
            teamsArray: [result.teamsData[0]._id, result.teamsData[1]._id],
            eventid: req.validated.eventid,
            gridView: "draft",
          } as any);
          affectedGameIds = affectedGameIds.concat(
            getRestrictionStatuses.affectedGameIds
          );
          arr = arr.concat(getRestrictionStatuses.arr);
        }
      }

      await RestrictionStatusModel.bulkWrite(arr);

      if (unscheduleGames?.affectedGameIds?.length) {
        affectedGameIds = unscheduleGames.affectedGameIds;
      }
      updatedGames = updatedGames
        .filter(isValidObjectId)
        .map(i => new mongoose.Types.ObjectId(i));
      affectedGameIds = affectedGameIds.concat(updatedGames);
      afftectGameStatuses = await getAffetcedGames(affectedGameIds);

      deletedGames = deletedGames.map((game) => game._id);
      if (unscheduleGames?.deleteStaffRequirements?.length) {
        deletedStaffRequirements = deletedStaffRequirements.concat(
          unscheduleGames.deleteStaffRequirements
        );
      }
    }

    const condition: mongoose.FilterQuery<any> = {
      eventid: new mongoose.Types.ObjectId(req.validated.eventid),
      isMoved: false,
    };

    const countGames = await ScheduleGamesModel.countDocuments({
      ...condition,
    });

    delete condition.isMoved;
    const totalCounts = await ScheduleGamesModel.countDocuments(condition);
    return sendResponse(
      res,
      true,
      200,
      "Cancelled changes successfully.",
      {
        deletedGames,
        deletedStaffRequirements,
        updatedGames,
        afftectGameStatuses,
        allDeletedGamesPairs,
      },
      countGames,
      null, // added so that fanpoint will be null in helper
      totalCounts
    );
  } catch (error) {
    logger.error(
      "schedulegames.controller.cancelDraftChanges: internal error",
      {
        error,
      }
    );
    next(error);
  }
};

const getAffetcedGames = async (affectedGameIds: mongoose.Types.ObjectId[] | mongoose.Types.ObjectId) => {
  try {
    if (!Array.isArray(affectedGameIds)) {
      if (!isValidObjectId(affectedGameIds)) {
        throw new Error("Invalid affectedGameIds.");
      }
      affectedGameIds = [affectedGameIds];
    }
    affectedGameIds = affectedGameIds
      .filter(isValidObjectId)
      .map(i => new mongoose.Types.ObjectId(i));
    if (affectedGameIds.length === 0) {
      throw new Error("Invalid affectedGameIds or no affectedGameIds.");
    }
    return await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: {
            $in: affectedGameIds,
          },
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffRequirementdetail",
          pipeline: [
            {
              $project: {
                staffrequiredcount: 1,
                allotedstaff: 1,
                refereecount: 1,
                scorekeepercount: 1,
                clockmanagercount: 1,
                staffIds: {
                  $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
                },
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
                publishedRefereecount: {
                  $ifNull: ["$publishedRefereecount", "$refereecount"],
                },
                publishedScorekeepercount: {
                  $ifNull: ["$publishedScorekeepercount", "$scorekeepercount"],
                },
                publishedClockmanagercount: {
                  $ifNull: [
                    "$publishedClockmanagercount",
                    "$clockmanagercount",
                  ],
                },
                publishedStaffrequiredcount: {
                  $ifNull: [
                    "$publishedStaffrequiredcount",
                    "$staffrequiredcount",
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffRequirementdetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.staffIds", []],
            },
          },
          as: "registered",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "restrictionstatuses",
          localField: "_id",
          foreignField: "scheduleid",
          as: "restrictionsTotal",
        },
      },
      {
        $lookup: {
          from: "generalrestrictions",
          localField: "eventid",
          foreignField: "event",
          as: "generalrestrictions",
        },
      },
      {
        $addFields: {
          generalrestrictions: {
            $first: "$generalrestrictions",
          },
        },
      },
      {
        $project: {
          staffDetails: {
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
            total: "$staffRequirementdetail.staffrequiredcount",
          },
          restrictions: {
            failed: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      { $eq: ["$$restriction.status", "failed"] },
                      { $ne: ["$$restriction.gridView", "published"] },
                    ],
                  },
                },
              },
            },
            total: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $ne: ["$$restriction.gridView", "published"],
                  },
                },
              },
            },
            failedCustom: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      {
                        $ne: [
                          "$$restriction.restrictionid",
                          "$generalrestrictions._id",
                        ],
                      },
                      {
                        $ne: ["$$restriction.gridView", "published"],
                      },
                      { $eq: ["$$restriction.status", "failed"] },
                    ],
                  },
                },
              },
            },
          },
          publishedViewRestrictions: {
            failed: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      { $eq: ["$$restriction.status", "failed"] },
                      { $ne: ["$$restriction.gridView", "draft"] },
                    ],
                  },
                },
              },
            },
            total: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $ne: ["$$restriction.gridView", "draft"],
                  },
                },
              },
            },
            failedCustom: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      {
                        $ne: [
                          "$$restriction.restrictionid",
                          "$generalrestrictions._id",
                        ],
                      },
                      {
                        $ne: ["$$restriction.gridView", "draft"],
                      },
                      { $eq: ["$$restriction.status", "failed"] },
                    ],
                  },
                },
              },
            },
          },
          refereeDetail: {
            total: "$staffRequirementdetail.refereecount",
            publishedRefereecount:
              "$staffRequirementdetail.publishedRefereecount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "referee"] },
                    ],
                  },
                },
              },
            },
          },
          clockMangerDetail: {
            total: "$staffRequirementdetail.clockmanagercount",
            publishedClockmanagercount:
              "$staffRequirementdetail.publishedClockmanagercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "clockmanager"] },
                    ],
                  },
                },
              },
            },
          },
          scoreKepperDetail: {
            total: "$staffRequirementdetail.scorekeepercount",
            publishedScorekeepercount:
              "$staffRequirementdetail.publishedScorekeepercount",
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Going"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Maybe"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $and: [
                      { $eq: ["$$staff.status", "Not Going"] },
                      { $eq: ["$$staff.type", "scorekeeper"] },
                    ],
                  },
                },
              },
            },
          },
          eventid: 1,
          date: 1,
          gameId: "$_id",
          status: 1,
          isMoved: 1,
          staffRequirementdetail: 1,
          time: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
          startTime: 1,
          endTime: 1,
          courtid: "$courtid",
        },
      },
      {
        $addFields: {
          publishedViewStaff: "$staffDetails",
        },
      },
      ...teamBasedRestrictions()
    ]);
  } catch (error) {
    logger.error("schedulegames.controller.getAffetcedGames: internal error", {
      error,
    });
    return [];
  }
};

const getUpdatedCoachNotes = async (teamid: string, eventid: string) => {
  try {
    return await ScheduleGamesModel.aggregate([
      {
        $match: {
          "teams.teamid": new mongoose.Types.ObjectId(teamid),
          eventid: new mongoose.Types.ObjectId(eventid),
        },
      },
      {
        $unwind: "$teams",
      },
      {
        $lookup: {
          from: "teams",
          let: {
            teamObj: "$teams",
            eventid: "$eventid",
            divisionid: "$divisionid",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "divisions",
                      foreignField: "_id",
                      localField: "division",
                      as: "divisionDetail",
                      pipeline: [
                        {
                          $project: {
                            gender: 1,
                            selectedLevel: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $project: {
                      coachNotes: {
                        $ifNull: ["$coachNotes", ""],
                      },
                      registeredName: "$registeredName",
                      status: 1,
                      division: {
                        $first: "$divisionDetail",
                      },
                      minimumGamePerteam: {
                        $ifNull: ["$minimumGamePerteam", 0],
                      },
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "teamroles",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                      status: "Accepted",
                      role: "coach",
                      profileId: { $exists: true },
                    },
                  },
                  {
                    $lookup: {
                      from: "profiles",
                      localField: "profileId",
                      foreignField: "_id",
                      as: "coachDetails",
                    },
                  },
                  {
                    $addFields: {
                      coachData: {
                        $first: "$coachDetails",
                      },
                    },
                  },
                  {
                    $project: {
                      profileId: {
                        $ifNull: ["$profileId", ""],
                      },
                      firstName: {
                        $ifNull: ["$coachData.firstName", ""],
                      },
                      lastName: {
                        $ifNull: [
                          "$coachData.lastName",
                          { $last: { $split: ["$name", " "] } },
                        ],
                      },
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coachData: {
                  $first: "$teamroles",
                },
                eventdata: {
                  $first: "$eventdata",
                },
              },
            },
            {
              $project: {
                name: { $ifNull: ["$eventdata.registeredName", "$name"] },
                coachProfileId: { $ifNull: ["$coachData.profileId", ""] },
                coachNotes: {
                  $ifNull: ["$eventdata.coachNotes", ""],
                },
                coachFirstName: {
                  $ifNull: ["$coachData.firstName", ""],
                },
                coachLastName: {
                  $ifNull: ["$coachData.lastName", ""],
                },
                teamid: "$$teamObj.teamid",
                home: "$$teamObj.home",
                status: "$eventdata.status",
                divisionDetail: "$eventdata.division",
                minimumGamePerteam: "$eventdata.minimumGamePerteam",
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
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          eventid: {
            $first: "$eventid",
          },
          gameId: {
            $first: "$_id",
          },
          divisionid: {
            $first: "$divisionid",
          },
          date: {
            $first: "$date",
          },
          time: {
            $first: "$gridTimeSlot",
          },
          venueid: {
            $first: "$venueid",
          },
          courtid: {
            $first: "$courtid",
          },
          status: {
            $first: "$status",
          },
        },
      },
    ]);
  } catch (error) {
    logger.error(
      "schedulegames.controller.getUpdatedCoachNotes internal:error",
      { error }
    );
    return [];
  }
};

function lookupRefereeDetailStages(eventId: string, organizationId: string) {
  return lookupStaffDetailStages(eventId, organizationId, "referee", "referee");
}

function lookupClockManagerDetailStages(eventId: string, organizationId: string) {
  return lookupStaffDetailStages(
    eventId,
    organizationId,
    "clockManager",
    "clockmanager"
  );
}

function lookupScorekeeperDetailStages(eventId: string, organizationId: string) {
  return lookupStaffDetailStages(
    eventId,
    organizationId,
    "Scorekeeper",
    "scorekeeper"
  );
}

function lookupStaffDetailStages(
  eventId: string,
  organizationId: string,
  staffType: string,
  staffRequirementsForeignField: string
) {
  return [
    {
      $lookup: {
        from: "staffs",
        localField: "staffId",
        foreignField: "user",
        as: "staffLevelDetail",
        pipeline: [
          {
            $match: {
              type: staffType,
              organizationid: new mongoose.Types.ObjectId(organizationId),
            },
          },
          {
            $project: {
              level: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$staffLevelDetail",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "reviews",
        localField: "staffId",
        foreignField: "ratedProfileId",
        as: "callQuantityRating",
        pipeline: [
          {
            $match: {
              ratingType: "callQuantity",
            },
          },
          {
            $group: {
              _id: "$ratedProfileId",
              callQuantity: { $avg: "$rating" },
            },
          },
          {
            $project: {
              callQuantity: { $ifNull: ["$callQuantity", 0] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$callQuantityRating",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "reviews",
        localField: "staffId",
        foreignField: "ratedProfileId",
        as: "professionalismRating",
        pipeline: [
          {
            $match: {
              ratingType: "professionalism",
            },
          },
          {
            $group: {
              _id: "$ratedProfileId",
              professionalism: { $avg: "$rating" },
            },
          },
          {
            $project: {
              professionalism: {
                $ifNull: ["$professionalism", 0],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$professionalismRating",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        professionalism: {
          $ifNull: ["$professionalismRating.professionalism", 0],
        },
        callQuantity: {
          $ifNull: ["$callQuantityRating.callQuantity", 0],
        },
      },
    },
    {
      $lookup: {
        from: "staffshifts",
        localField: "staffId",
        foreignField: "assignedStaffId",
        as: "shifts",
        pipeline: [
          {
            $match: {
              eventId: new mongoose.Types.ObjectId(eventId),
              isDeleted: false
            },
          },
        ],
      },
    },
    {
      $project: {
        name: 1,
        profileImage: 1,
        staffId: 1,
        _id: "$staffId",
        status: {
          $literal: "active",
        },
        type: "$staffData.type",
        rsvp: "$staffData.rsvp",
        level: {
          $ifNull: ["$staffLevelDetail.level", 1],
        },
        distance: {
          $cond: {
            if: {
              $in: [33.924, { $ifNull: ["$location", [33.924]] }],
            },
            then: 0,
            else: {
              $round: ["$distance", 1],
            },
          },
        },
        rating: {
          $round: [
            {
              $divide: [
                {
                  $sum: ["$callQuantity", "$professionalism"],
                },
                2,
              ],
            },
            2,
          ],
        },
        shifts: {
          $size: {
            $ifNull: ["$shifts", []],
          },
        },
      },
    },
  ];
}

/**
 * @param {objectId} gameIds     game Id's to send PN
 * @param {*} res
 * @param {*} next
 * @description             send announcement and pn for published games
 */
const sendInitialGamePN = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!isValidObjectId(req.body.gameId)) {
      return sendResponse(res, false, 422, "Incorrect gameId.");
    }

    const games: any = await getPublishedGames({
      _id: new mongoose.Types.ObjectId(req.body.gameId),
    });
    if (games.length > 0 && games[0].status == "published") {
      sendPNOnPublishedGame(games, false, "");
      return sendResponse(res, true, 200, "Reminder sent Successfully.");
    } else {
      return sendResponse(
        res,
        true,
        200,
        "Game is not published. Reminder can't be send."
      );
    }
  } catch (error) {
    logger.error("schedulegames.controller.sendInitialGamePN internal:error", {
      error,
    });
    next(error);
  }
};

const createPlaceholder = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const event = await EventModel.findById(req.validated.eventId).lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    const findAllGamesOnDay = await ScheduleGamesModel.find({
      organizationid: event.organizationid,
      date: req.validated.date,
      courtid: req.validated.courtId,
      isPracticeGame: false
    }).lean();


    const checkAgain = validateConfictingTimings(findAllGamesOnDay, req.validated.timeslot, req.validated.gameDuration, event._id)
    if (checkAgain) {
      const getEventName = await EventModel.findOne({ _id: checkAgain.eventid }).lean()
      const eventString = getEventName?.name ?? `Other Event`
      return sendResponse(
        res,
        false,
        400,
        `A match for ${eventString} is scheduled between ${checkAgain.startTime} and ${checkAgain.endTime}. If this match is not visible, please refresh your screen.`
      );
    }
    const result = await createScheduleGamePlaceholder(req.validated);
    return sendResponse(res, true, 200, "OK", result);
  } catch (error: any) {
    if (error.message === "Invalid ID") {
      return sendResponse(res, false, 422, error.message);
    }
    logger.error("schedulegames.controller.createPlaceholder: internal error", {
      error,
    });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description  Get list of scheduled games for a set of eventIds
 */
const getScheduleGameListByEventIds = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.query.eventIds) {
      return sendResponse(res, false, 422, "eventIds is required.");
    }

    const eventIds = (req.query.eventIds as string)
      .split(",")
      .map((id) => new mongoose.Types.ObjectId(id));
    const teams = await ScheduleGamesModel.aggregate([
      { $match: { eventid: { $in: eventIds } } },
      // Lookup for venues
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueDetails",
        },
      },
      {
        $unwind: {
          path: "$venueDetails",
        },
      },
      // Lookup for courts
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "courtDetails",
        },
      },
      {
        $unwind: {
          path: "$courtDetails",
        },
      },
      // Add venue and court details directly to the root of the document
      {
        $set: {
          venueName: "$venueDetails.name",
          courtName: "$courtDetails.name",
        },
      },
      {
        $lookup: {
          from: "teams", // Collection to join
          localField: "teams.teamid", // Field from the games collection
          foreignField: "_id", // Field from the teams collection
          as: "teamDetails", // Output array containing the joined documents
        },
      },
    ]);
    return sendResponse(res, true, 200, "Success", teams);
  } catch (error) {
    logger.error(
      "schedulegames.controller.getScheduleGameListByEventIds internal:error",
      { error }
    );
    next(error);
  }
};

/**
 * @async allotStaff
 * @param {string} type
 * @param {string} _id
 * @param {string} eventid
 * @param {string} staffId
 * @param {*} checkStaffRequirement
 * @param {boolean} autofillStaff
 * @description Function basically allots staff and updates staffrequirement
 * @returns {Promise<object>}
 */
async function allotStaff(
  type: string,
  _id: string | mongoose.Types.ObjectId,
  eventid: string,
  staffId: string,
  checkStaffRequirement: any,
  autofillStaff: boolean
): Promise<object | undefined> {
  try {
    const filter: mongoose.FilterQuery<any> = {
      _id,
      eventid,
      [type]: { $nin: [staffId] },
    };
    if (autofillStaff) {
      filter.$expr = {
        $lt: [
          { $size: `$${type}` },
          checkStaffRequirement[
          `published${type.charAt(0).toUpperCase() + type.slice(1)}count`
          ],
        ],
      };
    }
    return await StaffRequirementModel.findOneAndUpdate(
      filter,
      { $inc: { allotedstaff: 1 }, $addToSet: { [type]: staffId } },
      { new: true }
    ).lean();
  } catch (error) {
    logger.error("schedulegames.controller.allotStaff internal:error", {
      error,
    });
  }
}


/**
 * @async modfiyPayloadOfSwap
 * @param {Object} scheduledGame
 * @param {Object} payLoad
 * @description Function checks whether the scheduled game is tournament game and changes the request body accordingly
 * @returns {Object}
 */
async function modfiyPayloadOfSwap(
  scheduledGame: any,
  payLoad: any,
) {
  try {
    // Modify payload if game document found.
    if (scheduledGame?.gameId) {
      const { bracketId, groupId, roundId, number } = scheduledGame.gameId;
      const { groupNumber, roundNumber, roundCount, gameInBracketNumber, placeholderNameTeam0, placeholderNameTeam1, isPlaceholder, placeholderName } = scheduledGame
      if (bracketId) {
        payLoad.gameId = scheduledGame.gameId._id;
        payLoad.bracketId = bracketId;
        payLoad.groupId = groupId;
        payLoad.roundId = roundId;
        payLoad.gameInRoundNumber = number;
        payLoad.groupNumber = groupNumber;
        payLoad.roundNumber = roundNumber;
        payLoad.roundCount = roundCount
        payLoad.gameInBracketNumber = gameInBracketNumber;
        payLoad.isPlaceholder = isPlaceholder;
        payLoad.placeholderName = placeholderName;
        payLoad.placeholderNameTeam0 = placeholderNameTeam0;
        payLoad.placeholderNameTeam1 = placeholderNameTeam1;
      }
    }
    return payLoad
  } catch (error) {
    logger.error("schedulegames.controller.modfiyPayloadOfSwap internal:error", {
      error,
    });
    return payLoad
  }
}

async function copyGameScores(scheduleGame: any, copiedGame: any, userId: string | mongoose.Types.ObjectId) {
  try {
    const team1Id = scheduleGame.teams[0].teamid
    const team2Id = scheduleGame.teams[1].teamid
    const team1Score = scheduleGame.teams[0].score
    const team2Score = scheduleGame.teams[1].score
    await updateGameScore(
      copiedGame,
      team1Id,
      team2Id,
      team1Score,
      team2Score,
      {
        isMobileCoachUpdatedScore: true,
      }
    );

    const data = {
      calendarEventId: copiedGame._id,
      recordedById: userId,
      teamRole: "programStaff",
      organizationId: copiedGame.organizationid,
      teamsScores: [
        {
          teamId: team1Id,
          score: team1Score,
        },
        {
          teamId: team2Id,
          score: team2Score,
        },
      ],
    };
    await createScoresHistory(data);
  } catch (error) {
    logger.error("schedulegames.controller.copyGameScores internal:error", {
      error,
    });
  }
}





module.exports = {
  seederSaveScheduleGameData,
  schedulegame,
  getScheduleCountDivisionWise,
  getGameListing,
  getGameFiltersForDate,
  unscheduleAllByEvent,
  getPublishableGamesByEvent,
  publishScheduleByGameId,
  publishScheduleByEventId,
  registeredStaffList,
  registeredStaffListById,
  addStaffToGame,
  updateStaffCounts,
  getStaffOfGame,
  retainCounts,
  getSchedulegameDetails,
  removeStaffFromGame,
  scheduleAll,
  deleteScheduleMatch,
  getSchedulegameByDate,
  autoFillStaff,
  updateStaffTimes,
  updateGameScores,
  getSchedulegameColors,
  updateTeamCoachNoteFromGrid,
  updateSchedulegame,
  defaultRulesHelper,
  swapSchedulegames,
  updateSchedulingGridColor,
  cancelDraftChanges,
  sendInitialGamePN,
  createPlaceholder,
  getScheduleGameListByEventIds
};
