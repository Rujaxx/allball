import _ from "lodash";
import EventModel from "./event.model";
import OrganizationModel from "../organization/organization.model";
import DivisionModel from "../division/division.model";
import { sendResponse } from "../../helpers/requestHandler.helper";
import mongoose, { Types } from "mongoose";
import { sendPNForNewOpportunity } from "../../helpers/sendPNForNewOpportunity";
import FcmNotification from "../../helpers/fcmNotification";
// const TeamModel from "../teams/team.model");
import ScheduleGames from "../schedulegames/schedulegames.model";
import VenueModel from "../venue/venue.model";
import EventRegistration from "../eventRegistration/eventRegistration.model";
import EVENT_DATA from "../../seeder/event.seeder";
import { eventStatus, POTENTIALDAYS } from "../../config/constants";
import SpecificRestriction from "../eventSchedule/specificRestrictions.model";
import UserModel from "../userAuth/user.model";
import ProfileModel from "../profile/profile.modal";
import GeneralRestriction from "../eventSchedule/generalRestriction.model";
import NotificationModel from "../notification/notification.model";
import {
  getTimeDateInGmt,
  getTimeDateInGmtForDays,
} from "../../helpers/getCurrentDateTimeinGmt.helper";
import {
  deleteScheduleMatchHelper,
} from "../../helpers/deleteScheduleMatch.helper";
import firebaseDynamicLink from "../../helpers/firebaseDynamicLink";
import RequirementSetupModel from "../userDocument/requirementType.model"; //requirementSetup
import RequirementModel from "../userDocument/requirement.model"; //requirement
import TeamDocumentModel from "../userDocument/teamRequirement.model"; //teamRequirement
import TeamRoleModel from "../teams/teamRole.model";
import TeamModel from "../teams/team.model";
import VenueSortingModel from "../venue/venueSorting.model";
import EventUserSettingsModel from "./eventUserSettings/eventUserSettings.model";
import { sendSms } from "../../utils/twilio.util";

import { getPairName } from "../../helpers/getScheduledPairName";
import { editPdf } from "../../helpers/pdfEdit.helper";
import {
  createHighlightForEvent,
} from "../../helpers/createHighlighterForEvent.helper";
import {
  updateRequirements,
  createRequirement,
  getAAURequirementType,
  getBirthRequirementType,
  getGradeRequirementType,
  updateRequirementsOfATeam,
} from "../../helpers/updateRequirements.helper";

import {
  getVenueScores,
} from "../../helpers/travelDistanceCalulation.helper";

import {
  updateStaffRequirements,
} from "../../helpers/scheduleMatch.helper";
import logger from "../../../../app-config/utills/winston.util";

import {
  scheduleGameLookUp,
  divsionBasedGenderLookUp,
  playerLoopkupForGenderInEvent,
  playerLoopkupForGenderTeams,
  eventRegistrationLookUp,
} from "../../helpers/eventSummaryLookups.helper";
import { NextFunction, Response, Request } from "express";
import { sendNameAnnouncement } from "../../helpers/eventTeamNameHelper";

import { generateInviteCode } from "../../helpers/inviteCode.helper";
import { ValidatedRequest } from "../../routes";

import { getCurrentDateOfTimezone } from "../../helpers/currentDateHelper";

import { sendPaymentVerificationEmail, failedPaymentMail} from "../../../common/modules/eventRegistration/eventRegistration.helper"


/**
 * @method seederSaveEventData
 * @description Save event into application
 * @returns {Object}
 */

export const seederSaveEventData = async () => {
  try {
    const eventData = await EventModel.countDocuments();
    if (eventData == 0) {
      await EventModel.create(EVENT_DATA);
    }
  } catch (error) {
    logger.error(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description             Create a new event into application
 */
export const addEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const waiverRecord = req.validated?.waiverRecord;
    const aauRecord = req.validated?.aauRecord;
    const birthRecord = req.validated?.birthRecord;
    const gradeRecord = req.validated?.gradeRecord;
    const staff1099 = req.validated?.staff1099;

    delete req.validated?.waiverRecord;
    delete req.validated?.aauRecord;
    delete req.validated?.birthRecord;
    delete req.validated?.gradeRecord;
    delete req.validated?.staff1099;
    let user = await UserModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }
    let check = await EventModel.findOne({
      name: req.validated.name,
      isDeleted: false,
    })
      .select("_id")
      .lean();
    if (check) {
      return sendResponse(
        res,
        false,
        422,
        "Event already exists with same name."
      );
    }
    if (!req.validated.logo) {
      return sendResponse(res, false, 422, "Logo is not allowed to be empty.");
    }

    if (waiverRecord.length > 0) {
      for (let record of waiverRecord) {
        if (record.isChecked == true && !record.requirementSetupId) {
          const isExist = await RequirementSetupModel.findOne({
            name: record.name,
          }).lean();
          if (isExist) {
            throw new Error("Waiver already exist with same name.");
          }
        }
      }
    }

    let newRequirements = [];

    if (waiverRecord?.length) {
      const waiverRecordResults = await addWaiver(waiverRecord);
      if (waiverRecordResults?.length) {
        for (let record of waiverRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (aauRecord?.length) {
      const aauRecordResults = await addRecord(aauRecord);
      if (aauRecordResults?.length) {
        for (let record of aauRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requiredWhen: record?.requiredWhen,
            requirementSetupId: record._id,
            clubCode: record?.clubCode,
          });
        }
      }
    }

    if (birthRecord?.length) {
      const birthRecordResults = await addRecord(birthRecord);
      if (birthRecordResults?.length) {
        for (let record of birthRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (gradeRecord?.length) {
      const gradeRecordResults = await addRecord(gradeRecord);
      if (gradeRecordResults?.length) {
        for (let record of gradeRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (staff1099?.length) {
      const staff1099Results = await addRecord(staff1099);
      if (staff1099Results?.length) {
        for (let record of staff1099Results) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    req.validated.requirement = newRequirements;

    req.validated.organizationid = user.organizationid;
    if (!req.validated.registrationDeadline) {
      req.validated.registrationDeadline = req.validated.startDate;
    }
    if (
      req.validated.eventType === "Camp" ||
      req.validated.eventType === "Clinic"
    ) {
      if (req.validated.potentialDaysOfPlay.length < 1) {
        req.validated.potentialDaysOfPlay = POTENTIALDAYS;
      }
    }

    req.validated.exposeRegisterTeamsSelection =
      req.validated.exposeRegisterTeams;
    if (req.validated.exposeRegisterTeams !== undefined) {
      let exposeTeamDate;
      const parts = req.validated.startDateTimezone.split(" ");
      const extractedOffset = parts.slice(2).join(" ");
      switch (req.validated.exposeRegisterTeams) {
        case 0:
          exposeTeamDate = getTimeDateInGmt(
            // req.validated.timezone.value,
            // extractedOffset
          );
          break;
        case 1:
          exposeTeamDate = req.validated.startDateTimezone;
          break;
        case 3:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            3
          );
          break;
        case 5:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            5
          );
          break;
        case 10:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            10
          );
          break;
        default:
          exposeTeamDate = getTimeDateInGmt();
          break;
      }
      req.validated.exposeRegisterTeams = exposeTeamDate;
    }

    // If a related partner was provided in the request, include it
    //  - This is used by Assignor events
    if (req.body.relatedPartner) {
      req.validated.relatedPartner = req.body.relatedPartner;
    }

    // If a related event was provided in the request, include it
    //  - This is used by Assignor events
    if (req.body.relatedEvent) {
      req.validated.relatedEvent = req.body.relatedEvent;
    }

    // Generate new Event Code for this event
    req.validated.inviteCode = await generateInviteCode('event');

    let result = await EventModel.create(req.validated);
    result = result.toObject();
    result.exposeRegisterTeams = result.exposeRegisterTeamsSelection;
    //creating genral restriction for created event
    await GeneralRestriction.create({
      event: result._id,
    });
    sendPNForNewOpportunity(result);
    await createHighlightForEvent(result._id);
    return sendResponse(res, true, 200, "Event created successfully.", result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const cloneEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const eventId: String = req?.body?.eventId;
    if (!eventId || typeof eventId !== "string") {
      return sendResponse(res, false, 400, "'eventId' in request body is required and must be a string");
    }

    const name: String = req?.body?.name;
    if (!name || typeof name !== "string") {
      return sendResponse(res, false, 400, "'name' in request body is required and must be a string");
    }

    const orgId: String = req?.body?.orgId;
    if (!orgId || typeof orgId !== "string") {
      return sendResponse(res, false, 400, "'orgId' in request body is required and must be a string");
    }

    const relatedPartnerId: String = req?.body?.relatedPartnerId;
    if (!relatedPartnerId || typeof relatedPartnerId !== "string") {
      return sendResponse(res, false, 400, "'relatedPartnerId' in request body is required and must be a string");
    }

    const relatedEventId: String = req?.body?.relatedEventId;
    if (!relatedEventId || typeof relatedEventId !== "string") {
      return sendResponse(res, false, 400, "'relatedEventId' in request body is required and must be a string");
    }

    // Query for the existing event data
    const oldEvent = await EventModel.findById(eventId).lean();

    if (!oldEvent) {
      return sendResponse(res, false, 400, "No matching event was found");
    }

    // Clone the old event
    let newEvent = JSON.parse(JSON.stringify(oldEvent));

    // Remove data that is read-only or otherwise not wanted in the new event
    newEvent.courtId = [];
    newEvent.divisionsId = [];
    newEvent.teamsId = [];
    newEvent.venuesId = [];
    newEvent.refereesId = [];
    delete newEvent.createdAt;
    delete newEvent.createdBy;
    delete newEvent.inviteCode;
    delete newEvent.userId;
    delete newEvent._id;

    // Update data for new event
    newEvent.name = name;
    newEvent.organizationid = orgId;

    // If a related partner was provided in the request, include it
    //  - This is used by Assignor events
    if (req.body.relatedPartnerId) {
      newEvent.relatedPartner = req.body.relatedPartnerId;
    }

    // If a related event was provided in the request, include it
    //  - This is used by Assignor events
    if (req.body.relatedEventId) {
      newEvent.relatedEvent = req.body.relatedEventId;
    }

    // Generate new Event Code for this event
    newEvent.inviteCode = await generateInviteCode('event');

    // Make sure the event is in active
    newEvent.status = "inactive";

    const clonedEvent = await new EventModel(newEvent);

    const savedEvent = await clonedEvent.save();

    // Create some final supporting data for this event
    await GeneralRestriction.create({ event: savedEvent._id });
    await createHighlightForEvent(savedEvent._id);

    return sendResponse(res, true, 200, "Event successfully cloned", savedEvent, 1);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getAllEvents
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Events from application
 * @returns {Object}
 */
export const getAllEvents = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let condition: mongoose.FilterQuery<any> = {};
    condition.isDeleted = false;
    condition.createdBy = req.user.id;
    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    let sortBy;
    if (req.query.sort) {
      sortBy = (req.query.sort as string).split(",").join(" ");
    } else {
      sortBy = "-createdAt";
    }
    let result = await EventModel.find(condition).lean().sort(sortBy);
    let eventCount = await EventModel.find(condition).countDocuments();
    return sendResponse(res, true, 200, "Event's list.", result, eventCount);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getAllEvents
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Events sub-module counts from application
 * @returns {Object}
 */
export const getAllEventsCounts = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const user = await UserModel.findById(req.user.id).lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }
    const condition: mongoose.FilterQuery<any> = {};
    condition.isDeleted = false;
    if (req.query?.type !== "adminRequest") {
      condition.organizationid = user.organizationid;
    }

    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    const result = await EventModel.aggregate([
      {
        $match: {
          ...condition,
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "divisions",
          localField: "_id",
          foreignField: "eventId",
          as: "divisions",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "event",
          as: "teamsRegistered",
        },
      },
      {
        $lookup: {
          from: "eventinvites",
          localField: "_id",
          foreignField: "eventId",
          as: "refereesRegistered",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$rsvp", "registered"],
                    },
                    {
                      $eq: ["$type", "Referee"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $project: {
          name: 1,
          eventType: 1,
          status: 1,
          paidTeams: 1,
          logo: 1,
          divisions: {
            $size: "$divisions",
          },
          teamsRegistered: {
            $size: "$teamsRegistered",
          },
          teamsPaid: {
            $size: {
              $filter: {
                input: "$teamsRegistered",
                as: "team",
                cond: { $eq: ["$$team.paymentStatus", "paid"] },
              },
            },
          },
          refereesAvailable: {
            $size: "$refereesRegistered",
          },
          courtsSecured: {
            $size: { $ifNull: ["$courtId", []] },
          },
          stats: 1,
          createdAt: 1,
          eventPerGameCosting: 1,
          minNumberOfGamesPerTeam: 1,
          standardPrice: 1,
          startDate: 1,
          endDate: 1,
          lateRegistrationFee: 1,
          sportId: 1
        },
      },
    ]);
    return sendResponse(res, true, 200, "Event's list.", result, result.length);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getEventById
 * @param {objectId} id     Event Id to get Event data
 * @description             Get Event By Id from the application
 * @returns {Object}
 */
export const getEventById = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let result = await EventModel.findById(req.params.id)
      .populate([
        { path: "divisionsId" },
        { path: "teamsId" },
        { path: "refereesId", populate: [{ path: "user" }] }, //commented referees module not added
      ])
      .populate({ path: "requirement.requirementSetupId" })
      .lean();
    if (!result) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    result.eventUserSettings = await EventUserSettingsModel.findOne({eventId:result._id,userId:req.user.id}).lean()
    result.hasGame = false;
    let findOneGame = await ScheduleGames.findOne({
      eventid: result._id,
    }).select("_id");
    if (findOneGame) {
      result.hasGame = true;
    }
    result.exposeRegisterTeams = result.exposeRegisterTeamsSelection;
    // For old Events if scoreSetting not set then add value to 1
    // as per mentioned in SCORE_APP_SETTING cosnt file
    result.scoreSetting = result.scoreSetting ? result.scoreSetting : 1;
    let requirementData = [];
    if (result.requirement?.length > 0) {
      for (let requirement of result.requirement) {
        let checkRequirementSetup = await RequirementSetupModel.findById(
          requirement.requirementSetupId
        );
        if (checkRequirementSetup) {
          requirement.requirementSetupId.requiredWhen = requirement.requiredWhen
            ? requirement.requiredWhen
            : "";
          requirementData.push(requirement);
        } else {
          await EventModel.findByIdAndUpdate(req.params.id, {
            $pull: {
              requirement: {
                _id: requirement._id,
              },
            },
          });
        }
      }
    }
    result.requirement = requirementData;
    const playerReqPipeline = [
      { $match: { _id: new Types.ObjectId(req.params.id) } },
      { $unwind: "$requirement" },
      {
        $lookup: {
          from: "requirementSetup", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $match: {
          "matchedRequirement.applicableRoles": {
            $in: ["player"],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          // Add other fields from the event as needed
          playerRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          // Add other fields you want to include
          playerRequirement: 1,
        },
      },
    ];

    const coachReqPipeline = [
      { $match: { _id: new Types.ObjectId(req.params.id) } },
      { $unwind: "$requirement" },
      {
        $lookup: {
          from: "requirementSetup", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $match: {
          "matchedRequirement.applicableRoles": {
            $in: ["coach"],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          // Add other fields from the event as needed
          coachRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          // Add other fields you want to include
          coachRequirement: 1,
        },
      },
    ];

    const staffReqPipeline = [
      { $match: { _id: new Types.ObjectId(req.params.id) } },
      { $unwind: "$requirement" },
      {
        $lookup: {
          from: "requirementSetup", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $match: {
          "matchedRequirement.applicableRoles": {
            $in: ["staff"],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          // Add other fields from the event as needed
          staffRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          // Add other fields you want to include
          staffRequirement: 1,
        },
      },
    ];

    const playerRequirement = await EventModel.aggregate(playerReqPipeline);
    const coachRequirement = await EventModel.aggregate(coachReqPipeline);
    const staffRequirement = await EventModel.aggregate(staffReqPipeline);

    const organizationData = await OrganizationModel.findById(result.organizationid)
      .select("inviteCode")
      .lean();

    // eslint-disable-next-line no-prototype-builtins
    if (!result.hasOwnProperty("isAllLeagues")) {
      result.isAllLeagues = true;
    }
    result = {
      ...result,
      playerRequirement: playerRequirement[0]?.playerRequirement,
      coachRequirement: coachRequirement[0]?.coachRequirement,
      staffRequirement: staffRequirement[0]?.staffRequirement,
      organizationCode: organizationData.inviteCode,
    };
    return sendResponse(res, true, 200, "Selected event all detail.", result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getEventFields
 * @description             Searches for an event by ID and returns the requested fields
 * @returns {Object}
 */
export const getEventFields =  async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    // Retreive the event ID from the request body
    const eventId: String = req?.body?.eventId;
    if (!eventId || typeof eventId !== "string") {
      return sendResponse(res, false, 400, "'eventId' in request body is required and must be a string");
    }

    // If a "fields" prop is provided only return requested fields
    // otherwise, return all fields
    const fields: String[] = req?.body?.fields || [];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'fields' in request body must be an array of strings");
    }

    // Query for the requested fields of the event
    const event = await EventModel.findById(eventId)
      .select(fields)
      .lean();

    return sendResponse(
      res,
      true,
      200,
      "Returned event fields",
      event,
      1
    );

  } catch (err) {
    logger.error(err);
    next(err);
  }
}
export const getVenuesByEventId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let event = await EventModel.findById(req.params.id).lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    let venueAvailabiltyCond =  [
      { $gte: ["$$reply.date", event.startDate] },
      { $lte: ["$$reply.date", event.endDate] },
    ]

    // Condition added for importGames feature where user can update availability
    // but due to filtering of dates with above condition it led to unintentional removal 
    // of dates from db , to fix these we have changed filtering when data is requested for importGames 
    // https://app.asana.com/0/1207268942974992/1208721389012367/f
    if(req.query.for == "importGames"){
      venueAvailabiltyCond = [
        {
          $gte: ["$$reply.date", updatedDate],
        }
      ]
    }
    let result: any = await EventModel.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(req.params.id as string),
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "venues",
          let: {
            orgId: "$organizationid",
            selected: "$courtId",
            venue: "$venuesId",
          },
          as: "venuesId",
          pipeline: [
            {
              $match: {
                isDelete: false,
                $expr: {
                  $and: [
                    {
                      $in: ["$_id", "$$venue"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "courts",
                let: {
                  courts: "$courtId",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$isDelete", false],
                          },

                          {
                            $in: ["$_id", "$$courts"],
                          },
                          {
                            $in: ["$_id", "$$selected"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "courtavailabilities",
                      localField: "_id",
                      foreignField: "courtId",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $eq: ["$organizationid", "$$orgId"],
                                },
                                {
                                  $in: ["$courtId", "$$selected"],
                                },
                              ],
                            },
                          },
                        },
                      ],
                      as: "days",
                    },
                  },
                  {
                    $unwind: {
                      path: "$days",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      courtName: 1,
                      type: 1,
                      courtRating: 1,
                      numberOfGyms: 1,
                      seatingRows: 1,
                      floorRating: 1,
                      floorMaterial: 1,
                      baselineDistance: 1,
                      sidelineDistance: 1,
                      locationAndParkingInstructions: 1,
                      availabilityDays: {
                        $size: {
                          $ifNull: ["$days.availability", []],
                        },
                      },
                      datesAvaialable: {
                        $filter: {
                          input: "$days.availability",
                          as: "reply",
                          cond: {
                            $and:venueAvailabiltyCond,
                          },
                        },
                      },
                      isDelete: 1,
                      courtCost: {
                        $cond: [
                          {
                            $not: ["$days.costPerHour"],
                          },
                          "red",
                          "green",
                        ],
                      },
                      costPerHour: "$day.costPerHour",
                    },
                  },
                  {
                    $sort: {
                      courtName: 1,
                    },
                  },
                ],
                as: "courtInfo",
              },
            },
            {
              $group: {
                _id: "$_id",
                venueName: {
                  $first: "$venueName",
                },
                venueLocation: {
                  $first: "$venueLocation",
                },
                courtId: {
                  $first: "$courtId",
                },
                createdAt: {
                  $first: "$createdAt",
                },
                venueAddress: {
                  $first: "$venueAddress",
                },
                courtInfo: {
                  $first: "$courtInfo",
                },
                ratings: {
                  $push: "$courtInfo.courtRating",
                },
              },
            },
            {
              $sort: {
                createdAt: -1,
              },
            },
            {
              $project: {
                _id: 1,
                venueName: 1,
                venueLocation: 1,
                createdAt: 1,
                courtId: {
                  $ifNull: ["$courtInfo", {}],
                },
              },
            },
            {
              $sort: {
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $project: {
          venuesId: 1,
        },
      },
    ]);
    let totalRecords = 0;
    if (result.length > 0) {
      result = result[0];
      let venueSettings = await VenueSortingModel.findOne({
        event: req.params.id,
      }).lean();
      result = JSON.parse(JSON.stringify(result));
      if (venueSettings) {
        let order = JSON.parse(JSON.stringify(venueSettings.venueids));
        let needSort = result.venuesId;
        needSort.sort(function (a: any, b: any) {
          return order.indexOf(a._id) < order.indexOf(b._id) ? -1 : 1;
        });
        result.venuesId = needSort;
      }

      if (req.query.homeTeam && req.query.awayTeam) {
        if (!Types.ObjectId.isValid(req.query.homeTeam as string)) {
          return sendResponse(res, false, 422, "Invalid home team id.");
        }
        if (!Types.ObjectId.isValid(req.query.awayTeam as string)) {
          return sendResponse(res, false, 422, "Invalid away team id.");
        }
        let homeTeam = await TeamModel.findById(req.query.homeTeam).select(
          "location"
        );
        if (!homeTeam) {
          return sendResponse(res, false, 404, "Home Team not found.");
        }
        let awayTeam = await TeamModel.findById(req.query.awayTeam).select(
          "location"
        );
        if (!awayTeam) {
          return sendResponse(res, false, 404, "Home Team not found.");
        }
        result = JSON.parse(JSON.stringify(result));
        let addVenueScores = [];
        for (let singleVenue of result.venuesId) {
          let venueScore = await getVenueScores({
            teamCoordinates: {
              homeTeam: homeTeam.location?.coordinates
                ? homeTeam.location?.coordinates
                : [0, 0],
              awayTeam: awayTeam.location?.coordinates
                ? awayTeam.location?.coordinates
                : [0, 0],
            },
            venueLocation: singleVenue.venueLocation
              ? singleVenue.venueLocation
              : (singleVenue.venueLocation.coordinates = [0, 0]),
          });
          if (typeof venueScore !== "number" || isNaN(venueScore)) {
            venueScore = 0;
          }
          singleVenue.venueScore = venueScore.toFixed(2);
          addVenueScores.push(singleVenue);
        }
        result.venuesId = addVenueScores;
      }
      totalRecords = result.venuesId.length;
    }

    return sendResponse(
      res,
      true,
      200,
      "Venues details fetch successfully.",
      result,
      totalRecords
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             Update event into the application
 */
export const updateEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.validated.status && !eventStatus.includes(req.validated.status)) {
      return sendResponse(res, false, 422, "Invalid event status.");
    }
    let eventConditon: any = {
      _id: req.params.id,
      isDeleted: false,
    };

    if (req.validated.name) {
      eventConditon.name = req.validated.name;
      delete eventConditon._id;
    }

    let check = await EventModel.findOne(eventConditon).lean();
    if (check) {
      if (check._id != req.params.id) {
        return sendResponse(
          res,
          false,
          422,
          "Event already exists with same name."
        );
      }
    }
    // check if the update body only has status key
    if (Object.keys(req.body).length == 2 && req.body.status) {
      check = await EventModel.findOneAndUpdate(
        {
          _id: req.params.id,
        },
        {
          $set: {
            status: req.body.status,
          },
        },
        { new: true }
      ).lean();
      sendPNForNewOpportunity(check);
      return sendResponse(res, true, 200, "Event updated successfully.", check);
    }

    let initialRequirements = check?.requirement;
    if (initialRequirements && initialRequirements.length > 0) {
      initialRequirements.map((obj: any) => delete obj._id);
    }

    const waiverRecord = req.validated?.waiverRecord;
    const aauRecord = req.validated?.aauRecord;
    const birthRecord = req.validated?.birthRecord;
    const gradeRecord = req.validated?.gradeRecord;
    const staff1099 = req.validated?.staff1099;
    delete req.validated?.waiverRecord;
    delete req.validated?.aauRecord;
    delete req.validated?.birthRecord;
    delete req.validated?.gradeRecord;
    delete req.validated?.staff1099;

    if (waiverRecord && waiverRecord.length > 0) {
      for (let record of waiverRecord) {
        if (record.isChecked == true) {
          const isExist = await RequirementSetupModel.findOne({
            name: record.name,
          });

          if (isExist && !record.requirementSetupId) {
            throw new Error("Waiver already exist with same name.");
          }
        }
      }
    }
    let newRequirements = [];

    if (waiverRecord && waiverRecord?.length) {
      const waiverRecordResults = await addWaiver(waiverRecord, req.params.id);
      if (waiverRecordResults?.length) {
        for (let record of waiverRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (aauRecord?.length) {
      const aauRecordResults = await addRecord(aauRecord, req.params.id);
      if (aauRecordResults?.length) {
        for (let record of aauRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requiredWhen: record?.requiredWhen,
            requirementSetupId: record._id,
            clubCode: record?.clubCode,
          });
        }
      }
    }

    if (birthRecord?.length) {
      const birthRecordResults = await addRecord(birthRecord, req.params.id);
      if (birthRecordResults?.length) {
        for (let record of birthRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (gradeRecord?.length) {
      const gradeRecordResults = await addRecord(gradeRecord, req.params.id);
      if (gradeRecordResults?.length) {
        for (let record of gradeRecordResults) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (staff1099?.length) {
      const staff1099Results = await addRecord(staff1099, req.params.id);
      if (staff1099Results?.length) {
        for (let record of staff1099Results) {
          newRequirements.push({
            role: record.requirementRole,
            requirementSetupId: record._id,
          });
        }
      }
    }

    if (newRequirements.length > 0) {
      req.validated.requirement = newRequirements;
    }
    let courtIds: Types.ObjectId[] = [];
    let venueIds: Types.ObjectId[] = [];
    let courtsCount = 0;
    let responseMessage = "Event updated successfully.";
    if (req.route.path == "/updateEvent/venues/:id") {
      let getEvent = await EventModel.findById(req.params.id).lean();
      let venues = JSON.parse(JSON.stringify(getEvent.venuesId));
      if (venues.length == 0) {
        responseMessage = "Venues added successfully.";
      } else {
        responseMessage = "Venues updated successfully.";
      }
      let linkedVenues = req.body.venuesId;
      venues.filter((x: string) => {
        if (!linkedVenues.includes(x))
          venueIds.push(new Types.ObjectId(x));
      });

      let courts = JSON.parse(JSON.stringify(getEvent.courtId));
      let linkedCourts = req.body.courtId;
      courts.filter((x: string) => {
        if (!linkedCourts.includes(x))
          courtIds.push(new Types.ObjectId(x));
      });

      // find all courts for this venues
      let data = await VenueModel.find({ _id: { $in: linkedVenues } }).select([
        "courtId",
      ]);
      for (let i of data) {
        courtsCount += i.courtId.length;
      }
      req.validated.stats = {
        courts: courtsCount,
      };
    }

    if (!req.validated.registrationDeadline) {
      req.validated.registrationDeadline = req.validated.startDate;
    }

    req.validated.exposeRegisterTeamsSelection =
      req.validated.exposeRegisterTeams;
    if (req.validated.exposeRegisterTeams !== undefined) {
      let exposeTeamDate;
      const parts = req.validated.startDateTimezone.split(" ");
      const extractedOffset = parts.slice(2).join(" ");
      switch (req.validated.exposeRegisterTeams) {
        case 0:
          exposeTeamDate = getTimeDateInGmt();
          break;
        case 1:
          exposeTeamDate = req.validated.startDateTimezone;
          break;
        case 3:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            3,
          );
          break;
        case 5:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            5
          );
          break;
        case 10:
          exposeTeamDate = getTimeDateInGmtForDays(
            req.validated.startDateTimezone,
            10
          );
          break;
        default:
          exposeTeamDate = getTimeDateInGmt();
          break;
      }
      req.validated.exposeRegisterTeams = exposeTeamDate;
    }
    let data = req.validated;
    let result = await EventModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: data,
      },
      { new: true }
    );

    if (venueIds.length > 0 || courtIds.length > 0) {
      let cond: any = {};

      if (venueIds.length > 0 && courtIds.length > 0) {
        cond.event = new Types.ObjectId(req.params.id);
        cond.venueIds = { $in: venueIds };
        cond.courtIds = { $in: courtIds };
        cond.restriction = "venueV2";
      } else if (venueIds.length == 0 && courtIds.length > 0) {
        cond.event = new Types.ObjectId(req.params.id);
        cond.courtIds = { $in: courtIds };
        cond.restriction = "venueV2";
      } else if (venueIds.length > 0 && courtIds.length == 0) {
        cond.event = new Types.ObjectId(req.params.id);
        cond.venueIds = { $in: venueIds };
        cond.restriction = "venueV2";
      }
      let getDeletedVenuesCustomrule = await SpecificRestriction.find(cond);
      if (getDeletedVenuesCustomrule.length > 0) {
        for (let j = 0; j < getDeletedVenuesCustomrule.length; j++) {
          let updatedCustomRule = await SpecificRestriction.findByIdAndUpdate(
            getDeletedVenuesCustomrule[j]._id,
            {
              $pull: {
                venueIds: { $in: venueIds },
                courtIds: { $in: courtIds },
              },
            },
            { new: true }
          );
          if (
            (updatedCustomRule && updatedCustomRule.venueIds.length == 0) ||
            (updatedCustomRule && updatedCustomRule.courtIds.length == 0)
          ) {
            await SpecificRestriction.deleteOne({
              _id: getDeletedVenuesCustomrule[j]._id,
            });
          }
        }
      }
    }

    if (req.body.deleteGameVenueIds && req.body.deleteGameVenueIds.length > 0) {
      let deleteScheduledGames = await ScheduleGames.find({
        eventid: req.params.id,
        venueid: { $in: req.body.deleteGameVenueIds },
      });
      await deleteScheduleMatchHelper(deleteScheduledGames);
    }

    if (req.body.deleteGameCourtIds && req.body.deleteGameCourtIds.length > 0) {
      let deleteScheduledGames = await ScheduleGames.find({
        eventid: req.params.id,
        courtid: { $in: req.body.deleteGameCourtIds },
      });
      await deleteScheduleMatchHelper(deleteScheduledGames);
    }

    result = result.toObject();
    result.exposeRegisterTeams = result.exposeRegisterTeamsSelection;
    let finalRequirements = result.requirement;
    if (finalRequirements && finalRequirements.length > 0) {
      finalRequirements.map((obj: any) => delete obj._id);
    }

    // update requirements
    let checkIfRequirementChanges = !_.isEqual(
      initialRequirements,
      finalRequirements
    );
    if (checkIfRequirementChanges) {
      let teams = await EventRegistration.aggregate([
        {
          $match: {
            event: new Types.ObjectId(req.params.id),
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "teamRoles",
            pipeline: [
              {
                $match: {
                  status: { $ne: "Declined" },
                  isDeleted: false,
                },
              },
              {
                $project: {
                  _id: { $ifNull: ["$profileId", "$_id"] },
                },
              },
              {
                $group: {
                  _id: "$_id",
                },
              },
            ],
          },
        },
        {
          $project: {
            teamRoles: 1,
          },
        },
      ]);

      let profileArray = [];
      for (let team of teams) {
        if (team.teamRoles.length > 0) {
          for (let profile of team.teamRoles) {
            profileArray.push(updateRequirements(profile._id));
          }
        }
      }

      Promise.allSettled(profileArray).then();
    }

    return sendResponse(res, true, 200, responseMessage, result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to check venues
 * @param {*} res
 * @param {*} next
 * @description             check venue valid games
 */
export const venueScheduledGames = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let getEvent = await EventModel.findById(req.params.id).lean();

    if (!getEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    let venueIds: Types.ObjectId[] = [];
    let deleteGameVenueIds = [];
    let result = [];
    let venuesData = [];
    let courtsData = [];

    if (req.body.venuesId.length < 1) {
      req.body.venuesId = getEvent.venuesId;
      req.body.courtsId = getEvent.courtId;
    }

    if (req.body.venuesId && req.body.venuesId.length > 0) {
      let venues = JSON.parse(JSON.stringify(getEvent.venuesId));
      let linkedVenues = req.body.venuesId;
      venues.filter((x: string) => {
        if (!linkedVenues.includes(x))
          venueIds.push(new Types.ObjectId(x));
      });
      venuesData = await ScheduleGames.aggregate([
        {
          $match: {
            eventid: new Types.ObjectId(req.params.id),
            venueid: {
              $in: venueIds,
            },
          },
        },
        {
          $lookup: {
            from: "venues",
            localField: "venueid",
            foreignField: "_id",
            as: "venueDesc",
          },
        },
        {
          $group: {
            _id: "$venueid",
            venueName: {
              $first: {
                $arrayElemAt: ["$venueDesc.venueName", 0],
              },
            },
            gamesCount: {
              $sum: 1,
            },
          },
        },
      ]);
      for (let venueid of venuesData) {
        deleteGameVenueIds.push(venueid._id);
      }
    }

    let courtIds: Types.ObjectId[] = [];
    let deleteGameCourtIds = [];
    if (req.body.courtsId && req.body.courtsId.length > 0) {
      let courts = JSON.parse(JSON.stringify(getEvent.courtId));
      let linkedCourts = req.body.courtsId;
      courts.filter((x: string) => {
        if (!linkedCourts.includes(x))
          courtIds.push(new Types.ObjectId(x));
      });
      courtsData = await ScheduleGames.aggregate([
        {
          $match: {
            eventid: new Types.ObjectId(req.params.id),
            courtid: {
              $in: courtIds,
            },
          },
        },
        {
          $lookup: {
            from: "courts",
            localField: "courtid",
            foreignField: "_id",
            as: "courtDesc",
          },
        },
        {
          $group: {
            _id: "$courtid",
            courtName: {
              $first: {
                $arrayElemAt: ["$courtDesc.courtName", 0],
              },
            },
            gamesCount: {
              $sum: 1,
            },
          },
        },
      ]);
      for (let courtid of courtsData) {
        deleteGameCourtIds.push(courtid._id);
      }
    }
    if (courtsData.length > 0 && venuesData.length > 0) {
      result = [...venuesData, ...courtsData];
    } else {
      if (courtsData.length > 0) {
        result = [...courtsData];
      } else {
        result = [...venuesData];
      }
    }

    return sendResponse(res, true, 200, "Unselected Venues.", {
      result,
      deleteGameVenueIds,
      deleteGameCourtIds,
    });
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method deleteEvent
 * @param {objectId} id     Event Id  to delete event
 * @description             Delete Event into the application
 * @returns {message}
 */
export const deleteEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    await EventModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          isDeleted: true,
        },
      },
      { new: true }
    );

    await TeamDocumentModel.deleteMany({ eventId: req.params.id });

    return sendResponse(res, true, 200, "Event deleted successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getEventRules
 * @description             Get Event's rules into the application
 * @returns {Object}
 */

export const getEventRules = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let result = await EventModel.find({}, [
      "_id",
      "name",
      "periods",
      "periodLength",
      "freeThrows",
      "variances",
      "timeouts",
      "fullTimeoutsPer",
      "thirtySecTimeoutsPer",
      "clockStoppage",
      "halftimeLength",
      "shotClock",
      "foulingOut",
      "variancesSec",
      "fullCourtPress",
      "technicalFouls",
      "coachRules",
      "forfeitRules",
      "otherRules",
      "scoreKeeper",
      "refrees",
    ]).lean();
    return sendResponse(res, true, 200, "Event's list.", result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getAllDivisionsByEventId
 * @param {objectId} id     Event Id to get Event divisions
 * @description             Get Event all divisions by event id
 * @returns {Object}
 */

export const getAllDivisionsByEventId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event id is required.");
    }
    let result = await DivisionModel.find(
      { eventId: req.params.id, isDelete: false },
      ["_id", "eventId", "divisionName"]
    ).lean();
    return sendResponse(res, true, 200, "Event divisions list.", result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method DELETE
 * @param {objectId} id     Eventregistration Id to delete team from event
 * @description             remove team from event
 * @returns {Object}
 */
export const removeTeamFromEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event registration is required.");
    }
    let result = await EventRegistration.findById(req.params.id)
      .populate("team", "name")
      .lean();
    if (!result) {
      return sendResponse(res, false, 404, "Team not in the event.");
    }
    let checkScheduledGames = await ScheduleGames.find({
      eventid: result.event,
      divisionid: result.division,
      "teams.teamid": result.team._id,
    });
    if (checkScheduledGames.length > 0) {
      return sendResponse(
        res,
        false,
        400,
        `Game is scheduled for the selected team.Team cannot be deleted.`
      );
    }
    let checkSpecificRestrictions = await SpecificRestriction.find({
      teams: { $in: [result.team._id] },
      restriction: { $ne: "blockout" },
      isDeleted: false,
      division: result.division,
      event: result.event,
    });
    await SpecificRestriction.deleteMany({
      teams: { $in: [result.team._id] },
      restriction: "blockout",
      division: result.division,
      event: result.event,
    });
    if (checkSpecificRestrictions.length > 0) {
      return sendResponse(
        res,
        false,
        400,
        `Specific restrictions are applied for ${result.team.name}. Team cannot be deleted.`
      );
    }
    await EventModel.findOneAndUpdate(
      { _id: result.event },
      {
        $pull: { teamsId: result.team._id },
      }
    );

    await EventRegistration.deleteOne({ _id: req.params.id });
    await updateRequirementsOfATeam(result.team._id);
    return sendResponse(res, true, 200, "Team removed from event.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method PUT
 * @param {objectId} id     Eventregistration Id to update team from event
 * @description             remove team from event
 * @returns {Object}
 */
export const updateTeamInEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event registration is required.");
    }

    let checkEvent = await EventModel.findById(req.params.id).lean();

    if (!checkEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    const data = req.body.data;
    const updatedStaffRequirementSet = new Set();
    const updateGameStaffRequirment = [];
    for (let x of data) {
      if (x.paymentStatus == "paid") {
        x.paidDate = x.paidDate ? x.paidDate : Date.now();
        x.paid = true;
        x.status = "paid";
      }
      let unsetObj:any = {}
      if(x.paymentStatus !== "paid"){
        delete x.paidDate;
        unsetObj.paidDate = "";
        x.paid = false;
        x.status = "registered";
      }
      let team = await EventRegistration.findOne({
        team: x.teamId,
        event: req.params.id,
      }).lean();

      if (x.divisionId && x.divisionId.toString() != team.division.toString()) {
        const checkScheduledGames = await ScheduleGames.find({
          "teams.teamid": { $in: [x.teamId] },
          eventid: req.params.id,
          $or: [
            { awayDivisionid: team.division },
            { divisionid: team.division },
          ],
        }).lean();
        if (checkScheduledGames.length > 0) {
          // now change their division id
          let updateArray = [];
          for (const singleGame of checkScheduledGames) {
            if (
              !Object.keys(JSON.parse(JSON.stringify(singleGame))).some(
                (key) => key === "awayDivisionid"
              )
            ) {
              singleGame.awayDivisionid = singleGame.divisionid;
            }
            let leftTeamDivision = "";
            let rightTeamDivision = "";
            if (
              singleGame.divisionid.toString() == team.division &&
              singleGame.awayDivisionid.toString() == team.division
            ) {
              if (
                singleGame.teams[0].teamid.toString() == x.teamId.toString()
              ) {
                leftTeamDivision = x.divisionId;
                rightTeamDivision = singleGame.awayDivisionid;
              } else {
                leftTeamDivision = singleGame.divisionid;
                rightTeamDivision = x.divisionId;
              }
            } else if (
              singleGame.divisionid.toString() == team.division &&
              singleGame.awayDivisionid.toString() != team.division
            ) {
              leftTeamDivision = x.divisionId;
              rightTeamDivision = singleGame.awayDivisionid;
            } else {
              rightTeamDivision = x.divisionId;
              leftTeamDivision = singleGame.divisionid;
            }
            let pairName = await getPairName(
              leftTeamDivision,
              rightTeamDivision
            );
            let isPairUp = singleGame.isPairUp;
            if (leftTeamDivision !== rightTeamDivision) {
              isPairUp = false;
            }
            if (
              singleGame?.staffRequirementdetail &&
              !updatedStaffRequirementSet.has(
                singleGame?.staffRequirementdetail?.toString()
              )
            ) {
              updatedStaffRequirementSet.add(
                singleGame?.staffRequirementdetail?.toString()
              );
            }
            updateArray.push({
              updateOne: {
                filter: { _id: singleGame._id },
                update: {
                  $set: {
                    pairname: pairName,
                    divisionid: leftTeamDivision,
                    awayDivisionid: rightTeamDivision,
                    isPairUp,
                  },
                },
              },
            });
          }
          await ScheduleGames.bulkWrite(updateArray);
        }
        const checkSpecificRestrictions = await SpecificRestriction.find({
          teams: { $in: [x.teamId] },
          isDeleted: false,
          event: req.params.id,
        }).lean();
        const division = await DivisionModel.findById(x.divisionId).lean();

        await EventRegistration.updateOne(
          { team: x.teamId, event: req.params.id },
          {
            $set: {
              division: x.divisionId,
              paid: x.paid,
              gender: division.gender,
              paidDate: x.paidDate,
              status: x.status,
              abbr: x.abbr,
              registeredName: x.name,
            },
          },
        );
        if (checkSpecificRestrictions.length > 0) {
          let arr = [];
          for (let singleRule of checkSpecificRestrictions) {
            let divisionIds = await EventRegistration.find({
              team: { $in: singleRule.teams },
              event: req.params.id,
            }).lean();
            let divisionArray = divisionIds.map((x) => x.division);
            divisionArray = JSON.parse(JSON.stringify(divisionArray));
            let inputDivision = [...new Set(divisionArray)];
            arr.push({
              updateOne: {
                filter: { _id: singleRule._id },
                update: {
                  $set: { divisionIds: inputDivision },
                },
              },
            });
          }
          await SpecificRestriction.bulkWrite(arr);
        }
      }

      await EventRegistration.updateOne(
        { team: x.teamId, event: req.params.id },
        {
          $set: {
            paid: x.paid,
            paidDate: x.paidDate,
            status: x.status,
            abbr: x.abbr,
            paymentStatus: x.paymentStatus,
            registeredName: x.name,
          },
          $unset: unsetObj,
        }
      );

      // If the updated team's "registeredName" (the name the event operator uses to refer to them)
      // has changed, send a chat message and push notification to the team
      if (
        x.name &&
        x.name.toLowerCase() !== team.registeredName?.toLowerCase()
      ) {
        sendNameAnnouncement(checkEvent, x.teamId, x.name);
      }

      if (team.registrationEmailRecipients?.length) {
        if (!team.paid && x.paid || x.sendPaymentEmail) {
          sendPaymentVerificationEmail(team._id)
        }
        else if (x.paymentStatus === "failed" && team.paymentStatus !== "failed" || x.sendPaymentFailedEmail) {
          failedPaymentMail(team._id)
        }
      }
    }
    for (const value of updatedStaffRequirementSet) {
      updateGameStaffRequirment.push(await updateStaffRequirements(value));
    }
    Promise.all(updateGameStaffRequirment).then();
    return sendResponse(res, true, 200, "Teams updated successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getEventSummary
 * @description             Get Event summary
 * @returns {Object}
 */
export const eventsummary = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const condition: mongoose.FilterQuery<any> = {};
    condition.isDeleted = false;
    condition._id = new Types.ObjectId(req.params.event);
    const paidCondition = {$eq: ["$paymentStatus", "paid"]}
    const notPaidCondition = {$ne: ["$paymentStatus", "paid"]}
    const result = await EventModel.aggregate([
      {
        $match: condition,
      },
      // array of registered teams
      eventRegistrationLookUp("teamsRegistered", [
        {
          $eq: ["$event", "$$eventId"],
        },
      ]),
      // array of registered male teams
      playerLoopkupForGenderTeams("maleRegistered", "maleD", "Male", notPaidCondition),
      // array of paid male teams
      playerLoopkupForGenderTeams("malePaid", "maleD", "Male", paidCondition),
      // array of paid female teams
      playerLoopkupForGenderTeams("femalePaid", "femaleD", "Female", paidCondition),
      // array of registered female teams
      playerLoopkupForGenderTeams("femaleRegistered", "femaleD", "Female", notPaidCondition),
      //  array of male players
      playerLoopkupForGenderInEvent("malePlayers", "maleD", "Male"),
      {
        $unwind: {
          path: "$malePlayers",
          preserveNullAndEmptyArrays: true,
        },
      },
      // array of female players
      playerLoopkupForGenderInEvent("femalePlayers", "femaleD", "Female"),
      {
        $unwind: {
          path: "$femalePlayers",
          preserveNullAndEmptyArrays: true,
        },
      },
      //  array of female divisions
      divsionBasedGenderLookUp("femaleDivisions", "female"),
      //  array of male divisions
      divsionBasedGenderLookUp("maleDivisions", "^male"),
      //  list of dependencies
      {
        $lookup: {
          from: "divisions",
          localField: "divisionsId",
          foreignField: "_id",
          as: "divisionDependencies",
          pipeline: [
            {
              $group: {
                _id: "$eventId",
                clockMgrs: {
                  $push: {
                    $toDouble: "$clockMgrs",
                  },
                },
                referees: {
                  $push: {
                    $toDouble: "$referees",
                  },
                },
                statMgrs: {
                  $push: {
                    $toDouble: {
                      $ifNull: ["$statMgrs", 0],
                    },
                  },
                },
              },
            },
            {
              $project: {
                clockMgrs: {
                  $sum: "$clockMgrs",
                },
                referees: {
                  $sum: "$referees",
                },
                statMgrs: {
                  $sum: "$statMgrs",
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$divisionDependencies",
          preserveNullAndEmptyArrays: true,
        },
      },
      // calculate received earnings for selected event
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "event",
          as: "receivedEarning",
          pipeline: [
            {
              $match: {
                $expr: paidCondition,
              },
            },
            {
              $project: {
                paymentData: {
                  $cond: {
                    if: {
                      $eq: ["$payment", ""],
                    },
                    then: 0,
                    else: "$payment",
                  },
                },
                event: 1,
              },
            },
            {
              $group: {
                _id: {
                  event: "$event",
                },
                TotalPay: {
                  $sum: {
                    $toDouble: "$paymentData",
                  },
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$receivedEarning",
          preserveNullAndEmptyArrays: true,
        },
      },
      // calculate expected earnings for selected event
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "event",
          as: "expectedEarning",
          pipeline: [
            {
              $match: {
                totalDue: { $ne: "" },
              },
            },
            {
              $addFields: {
                totalDue: { $toDouble: "$totalDue" },
              },
            },
            {
              $group: {
                _id: null,
                TotalPay: {
                  $sum: "$totalDue",
                },
              },
            },
            {
              $project: {
                _id: 0,
                TotalPay: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$expectedEarning",
          preserveNullAndEmptyArrays: true,
        },
      },
      // total game completed count
      scheduleGameLookUp("gameCompletedCount", {
        status: "published",
        teams: { $elemMatch: { score: { $gt: 0 } } },
        isGameCompleted: true,
      }),
      // total game schedule
      scheduleGameLookUp("totalGameSchedule", { status: "published" }),
      // total game played
      scheduleGameLookUp("totalGamePlayed", {
        status: "published",
        isGameCompleted: true,
      }),
      //  project fields as required
      {
        $project: {
          name: 1,
          status: 1,
          startDate: 1,
          endDate: 1,
          eventProgress: {
            played: {
              $size: "$gameCompletedCount",
            },
            total: {
              $size: "$totalGameSchedule",
            },
            totalGamePlayed: {
              $size: "$totalGamePlayed",
            },
          },
          earnings: {
            expected: { $ifNull: ["$expectedEarning.TotalPay", 0] },
            received: { $ifNull: ["$receivedEarning.TotalPay", 0] },
          },
          logo: 1,
          teams: {
            teamsRegistered: {
              $size: {
                $filter: {
                  input: "$teamsRegistered",
                  as: "team",
                  cond: {$ne: ["$$team.paymentStatus", "paid"]},
                },
              },
            },
            teamsPaid: {
              $size: {
                $filter: {
                  input: "$teamsRegistered",
                  as: "team",
                  cond: {$eq: ["$$team.paymentStatus", "paid"]}
                },
              },
            },
          },
          maleTeams: {
            maleRegistered: {
              $size: {
                $ifNull: ["$maleRegistered", []],
              },
            },
            malePaid: {
              $size: {
                $ifNull: ["$malePaid", []],
              },
            },
          },
          femaleTeams: {
            femaleRegistered: {
              $size: {
                $ifNull: ["$femaleRegistered", []],
              },
            },
            femalePaid: {
              $size: {
                $ifNull: ["$femalePaid", []],
              },
            },
          },
          players: {
            malePlayers: {
              $ifNull: ["$malePlayers.count", 0],
            },
            femalePlayers: {
              $ifNull: ["$femalePlayers.count", 0],
            },
          },
          divisions: {
            maleDivisions: {
              $size: {
                $ifNull: ["$maleDivisions", []],
              },
            },
            femaleDivisions: {
              $size: {
                $ifNull: ["$femaleDivisions", []],
              },
            },
          },
          dependencies: {
            venues: {
              $size: {
                $ifNull: ["$venuesId", []],
              },
            },
            refereesAvailable: {
              $ifNull: ["$divisionDependencies.referees", 0],
            },
            statManagers: {
              $ifNull: ["$divisionDependencies.statMgrs", 0],
            },
            clockManagers: {
              $ifNull: ["$divisionDependencies.clockMgrs", 0],
            },
            courtsSecured: {
              $size: {
                $ifNull: ["$courtId", []],
              },
            },
          },
        },
      },
    ]);
    if (result.length < 1) {
      return sendResponse(res, true, 200, "Event not found.", {});
    }
    return sendResponse(res, true, 200, "Event summary.", result[0]);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const checkEventDetail = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let CheckEventDetail = [
      { value: false, key: "Summary" },
      { value: false, key: "Details" },
      { value: false, key: "Divisions" },
      { value: false, key: "Venues" },
      { value: false, key: "Staffing" },
      { value: false, key: "Teams" },
      { value: false, key: "Schedule" },
      { value: false, key: "Standings" },
    ];

    if (!req.query.eventId) {
      return sendResponse(res, false, 422, "Event id required.");
    }
    let event = await EventModel.findById(req.query.eventId).select(
      "name logo venuesId organizationid"
    );
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let checkDivisionAdded = await DivisionModel.findOne({
      eventId: req.query.eventId,
      isDelete: false,
    }).select("_id");
    let checkTeamRegistered = await EventRegistration.find({
      event: req.query.eventId,
      isDeleted: false,
    }).select("_id");
    let checkStaffAdded = await TeamModel.aggregate([
      {
        $match: {
          $expr: {
            $eq: [
              "$organizationid",
              new Types.ObjectId(event.organizationid),
            ],
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "orgTeamInvite",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                isDeleted: false,
              },
            },
            {
              $project: {
                _id: "$profileId",
              },
            },
          ],
        },
      },
      {
        $unwind: "$orgTeamInvite",
      },
      {
        $project: {
          _id: "$orgTeamInvite._id",
        },
      },
      {
        $project: {
          _id: 1,
        },
      },
    ]);
    let checkGameAdded = await ScheduleGames.findOne({
      eventid: req.query.eventId,
      date: { $gte: new Date() },
    }).select("_id");
    let condition: mongoose.FilterQuery<any> = {};
    condition.status = "published";
    condition.isPracticeGame = false;
    condition.eventid = new Types.ObjectId(req.query.eventId as string);
    let totalRecordsStanding = await ScheduleGames.aggregate([
      {
        $match: { ...condition },
      },
      {
        $project: {
          teams: 1,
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
          from: "eventregistrations",
          localField: "teams.teamid",
          foreignField: "team",
          as: "teamRegistration",
          pipeline: [
            {
              $match: {
                event: new Types.ObjectId(req.query.eventId as string),
              },
            },
            {
              $project: {
                gender: 1,
                team: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamRegistration",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);
    let checks = CheckEventDetail;

    checks[0].value = true;
    checks[1].value = true;
    if (checkDivisionAdded) {
      checks[2].value = true;
    }

    if (event.venuesId.length > 0) {
      checks[3].value = true;
    }

    if (checkStaffAdded.length > 0) {
      checks[4].value = true;
    }

    if (checkTeamRegistered.length > 0) {
      checks[5].value = true;
    }

    if (checkGameAdded) {
      checks[6].value = true;
    }

    if (totalRecordsStanding.length > 0) {
      checks[7].value = true;
    }

    let data = {
      checkData: checks,
      eventName: event.name ? event.name : "",
      logo: event.logo ? event.logo : "",
    };
    return sendResponse(res, true, 200, "Event check list.", data);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const getRequirements = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let coachRequirements = [
      {
        name: "AAU Number",
        nameInput: "yes",
        subLabel: "Club Code",
        subLabelInput: "yes",
        description: null,
        inputType: "User Submission",
        uploadType: "optional",
        expires: "yes",
        applicableRoles: ["coach"],
        application: ["global"],
        customButtonLabel: "Get AAU Number",
        customButtonURL:
          "https://play.aausports.org/joinaau/membershipapplication.aspx",
      },
      {
        name: "Waiver",
        nameInput: "yes",
        subLabel: null,
        subLabelInput: "no",
        description: null,
        inputType: "Acknowledgement",
        uploadType: "Not Available",
        expires: "yes",
        applicableRoles: ["coach"],
        application: ["global"],
        customButtonLabel: null,
        customButtonURL: null,
      },
    ];

    let playerRequirements = [
      {
        name: "AAU Number",
        nameInput: "yes",
        subLabel: "Club Code",
        subLabelInput: "yes",
        description: null,
        inputType: "User Submission",
        uploadType: "optional",
        expires: "yes",
        applicableRoles: ["player"],
        application: ["global"],
        customButtonLabel: "Get AAU Number",
        customButtonURL:
          "https://play.aausports.org/joinaau/membershipapplication.aspx",
      },
      {
        name: "Grade Verification",
        nameInput: "no",
        subLabel: "Graduation Year",
        subLabelInput: "yes",
        description: "What year will the player graduate?",
        inputType: "User Submission",
        uploadType: "required",
        expires: "no",
        applicableRoles: ["player"],
        application: ["global"],
        customButtonLabel: null,
        customButtonURL: null,
      },
      {
        name: "Birth Certificate",
        nameInput: "no",
        subLabel: "Date of Birth",
        subLabelInput: "yes",
        description: null,
        inputType: "User Submission",
        uploadType: "required",
        expires: "no",
        applicableRoles: ["player"],
        application: ["global"],
        customButtonLabel: null,
        customButtonURL: null,
      },
      {
        name: "Waiver",
        nameInput: "yes",
        subLabel: null,
        subLabelInput: "no",
        description: null,
        inputType: "Acknowledgement",
        uploadType: "Not Available",
        expires: "yes",
        applicableRoles: ["player"],
        application: ["global"],
        customButtonLabel: null,
        customButtonURL: null,
      },
    ];

    let staffRequirements = [
      {
        name: "AAU Number",
        nameInput: "yes",
        subLabel: "Club Code",
        subLabelInput: "yes",
        description: null,
        inputType: "User Submission",
        uploadType: "optional",
        expires: "yes",
        applicableRoles: ["staff"],
        application: ["global"],
        customButtonLabel: "Get AAU Number",
        customButtonURL:
          "https://play.aausports.org/joinaau/membershipapplication.aspx",
      },
      {
        name: "1099",
        nameInput: "no",
        subLabel: null,
        subLabelInput: "no",
        description: null,
        inputType: "User Submission",
        uploadType: "Required",
        expires: "yes",
        applicableRoles: ["staff"],
        customButtonLabel: null,
        customButtonURL: null,
      },
      {
        name: "Waiver",
        nameInput: "yes",
        subLabel: null,
        subLabelInput: "no",
        description: null,
        inputType: "Acknowledgement",
        uploadType: "Not Available",
        expires: "yes",
        applicableRoles: ["staff"],
        application: ["global"],
        customButtonLabel: null,
        customButtonURL: null,
      },
    ];
    const requirementCount =
      coachRequirements.length +
      playerRequirements.length +
      staffRequirements.length;
    return sendResponse(
      res,
      true,
      200,
      "Requirements",
      { coachRequirements, playerRequirements, staffRequirements },
      requirementCount
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const listWaivers = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let loggedInUser = await UserModel.findById(req.user.id).select([
      "organizationid",
    ]).lean();
    const listWaiver = await RequirementSetupModel.aggregate([
      {
        $match: {
          requirementSetupType: "waiver",
          customWaiver: true,
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "_id",
          foreignField: "requirement.requirementSetupId",
          as: "eventData",
          pipeline: [
            {
              $match: {
                organizationid: new Types.ObjectId(
                  loggedInUser.organizationid
                ),
              },
            },
            {
              $project: {
                _id: 1,
              },
            },
          ],
        },
      },
      {
        $match: {
          eventData: {
            $ne: [],
          },
        },
      },
      {
        $group: {
          _id: {
            name: "$name",
          },
          waiverId: {
            $first: "$_id",
          },
          nameInput: {
            $first: "$nameInput",
          },
          subLabel: {
            $first: "$subLabel",
          },
          subLabelInput: {
            $first: "$subLabelInput",
          },
          description: {
            $first: "$description",
          },
          inputType: {
            $first: "$inputType",
          },
          uploadType: {
            $first: "$uploadType",
          },
          expires: {
            $first: "$expires",
          },
          applicableRoles: {
            $first: "$applicableRoles",
          },
          application: {
            $first: "$application",
          },
          customButtonLabel: {
            $first: "$customButtonLabel",
          },
          customButtonURL: {
            $first: "$customButtonURL",
          },
          requirementSetupType: {
            $first: "$requirementSetupType",
          },
          waiverDocument:{
            $first: "$waiverDocument"
          },
          waiverInstruction:{
            $first: "$waiverInstruction"
          }
        },
      },
      {
        $addFields: {
          name: "$_id.name",
          _id: "$waiverId",
        },
      },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "waiver list",
      listWaiver,
      listWaiver.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const addRecord = async (data: any, eventId?: string | undefined) => {
  let requirements = [];
  for (let record of data) {
    if (record.isChecked == false) {
      await EventModel.findByIdAndUpdate(eventId, {
        $pull: {
          requirement: {
            requirementSetupId: record.requirementSetupId,
            role: record.applicableRoles[0],
          },
        },
      }).lean();
      if (
        record.name === "AAU Number" &&
        record.applicableRoles[0] == "coach"
      ) {
        await EventModel.findByIdAndUpdate(eventId, {
          $pull: {
            requirement: {
              requirementSetupId: record.requirementSetupId,
              role: "assistantCoach",
            },
          },
        }).lean();
      }
    } else {
      let getDefaultAAU = await RequirementSetupModel.findOne({
        name: "AAU Number",
      })
        .select("_id")
        .lean();
      if (
        record.applicableRoles[0] === "coach" &&
        record.name == "AAU Number"
      ) {
        let assistantCoach = {
          requirementRole: "assistantCoach",
          clubCode: record.clubCode,
          requiredWhen: record.requiredWhen,
          _id: getDefaultAAU?._id,
        };
        requirements.push(assistantCoach);
      }
      if (!record?.requirementSetupId) {
        if (record.name == "Birth Certificate" || record.name == "1099") {
          let checkIfBirthCertificatePresent =
            await RequirementSetupModel.findOne({
              name: record.name,
            }).lean();
          if (checkIfBirthCertificatePresent) {
            checkIfBirthCertificatePresent.requirementRole =
              record.applicableRoles[0];
            requirements.push(checkIfBirthCertificatePresent);
          } else {
            let recordData = await RequirementSetupModel.create(record);
            recordData.requirementRole = record.applicableRoles[0];
            requirements.push(recordData);
          }
        }
        if (record.name == "Grade Verification") {
          let checkIfGradeVerificationPresent =
            await RequirementSetupModel.findOne({
              name: record.name,
            }).lean();
          if (checkIfGradeVerificationPresent) {
            checkIfGradeVerificationPresent.requirementRole =
              record.applicableRoles[0];

            requirements.push(checkIfGradeVerificationPresent);
          } else {
            let recordData = await RequirementSetupModel.create(record);
            recordData.requirementRole = record.applicableRoles[0];
            requirements.push(recordData);
          }
        }
        if (record.name == "AAU Number") {
          let checkIfAAUPresent = await RequirementSetupModel.findOne({
            name: record.name,
          }).lean();
          if (checkIfAAUPresent) {
            checkIfAAUPresent.requirementRole = record.applicableRoles[0];
            checkIfAAUPresent.clubCode = record.clubCode;
            checkIfAAUPresent.requiredWhen = record.requiredWhen;
            requirements.push(checkIfAAUPresent);
          } else {
            let recordData = await RequirementSetupModel.create(record);
            recordData.requirementRole = record.applicableRoles[0];
            recordData.requiredWhen = record.requiredWhen;
            requirements.push(recordData);
          }
        }
      } else {
        record._id = record.requirementSetupId;
        record.requirementRole = record.applicableRoles[0];
        requirements.push(record);
      }
    }
  }

  return requirements;
};

const addWaiver = async (data: any, eventId?: string | undefined) => {
  let requirements = [];
  for (let record of data) {
    if (record.isChecked == false) {
      await EventModel.findByIdAndUpdate(eventId, {
        $pull: {
          requirement: {
            requirementSetupId: record.requirementSetupId,
            role: record.applicableRoles,
          },
        },
      }).lean();
    } else {
      if (!record?.requirementSetupId) {
        let recordData = await RequirementSetupModel.create(record);
        recordData.requirementRole = record.applicableRoles[0];
        requirements.push(recordData);
      } else {
        await RequirementSetupModel.findOneAndUpdate(
          { _id: record.requirementSetupId },
          { $addToSet: { applicableRoles: record.applicableRoles[0] } }
        ).lean();
        record._id = record.requirementSetupId;
        record.requirementRole = record.applicableRoles[0];
        requirements.push(record);
      }
    }
  }
  return requirements;
};

async function getEvents(id: string) {
  let result = await TeamRoleModel.aggregate([
    {
      $match: {
        $or: [
          { profileId: new Types.ObjectId(id) },
          { _id: new Types.ObjectId(id) },
        ],
        isDeleted: false,
        status: { $in: ["Accepted", "Pending"] },
      },
    },
    {
      $lookup: {
        from: "eventregistrations",
        localField: "teamId",
        foreignField: "team",
        as: "registeredEvents",
        pipeline: [
          {
            $sort: {
              createdAt: -1,
            },
          },
          {
            $lookup: {
              from: "events",
              localField: "event",
              foreignField: "_id",
              as: "eventDetails",
              pipeline: [
                {
                  $match: {
                    status: "active",
                    endDate: {
                      $gte: new Date(
                        new Date().getTime() - 15 * 24 * 60 * 60 * 1000
                      ),
                    },
                  },
                },
                {
                  $project: {
                    requirement: 1,
                  },
                },
              ],
            },
          },
          {
            $match: {
              eventDetails: { $ne: [] },
            },
          },
          {
            $limit: 1,
          },
          {
            $project: {
              createdAt: 1,
              event: 1,
              eventDetails: 1,
            },
          },
        ],
      },
    },
    {
      $addFields: {
        totalRegisteredEvents: { $size: "$registeredEvents" },
      },
    },
    {
      $match: {
        totalRegisteredEvents: { $gt: 0 },
      },
    },
    {
      $unwind: {
        path: "$registeredEvents",
      },
    },
    {
      $group: {
        _id: "$profileId",
        allEvents: { $push: "$registeredEvents" },
      },
    },
    {
      $addFields: {
        totalEvents: { $size: "$allEvents" },
      },
    },
    {
      $match: {
        totalEvents: { $gt: 0 },
      },
    },
    {
      $project: {
        _id: 1,
        allEvents: {
          $sortArray: {
            input: "$allEvents",
            sortBy: { createdAt: -1 },
          },
        },
      },
    },

    {
      $project: {
        allEvents: 1,
      },
    },
  ]);

  return result;
}

async function getClubCode(id: string, getMyRequirements: any[]) {
  let allEvents = [];
  let clubCodeEvents = await getEvents(id);
  if (clubCodeEvents && clubCodeEvents.length > 0) {
    let clubCodeEvent = clubCodeEvents[0];
    if (clubCodeEvent.allEvents && clubCodeEvent.allEvents.length > 0) {
      allEvents = clubCodeEvent.allEvents;
      if (allEvents && allEvents.length > 0) {
        clubCodeEvent = JSON.parse(JSON.stringify(allEvents[0]));
        clubCodeEvent = clubCodeEvent.eventDetails[0].requirement;
        let AAUNumberRequirementType = await RequirementSetupModel.findOne({
          name: "AAU Number",
        })
          .select("_id")
          .lean();
        AAUNumberRequirementType = AAUNumberRequirementType._id;
        for (let aauRecord of getMyRequirements[0].aauNumber) {
          let clubCode = "";
          for (let requirement of clubCodeEvent) {
            let setupId = JSON.parse(
              JSON.stringify(requirement.requirementSetupId)
            );
            let aauId = JSON.parse(JSON.stringify(AAUNumberRequirementType));
            if (setupId == aauId) {
              clubCode = requirement.clubCode;
            }
          }
          aauRecord.clubCode = clubCode;
        }
      }
    }
  }
  return getMyRequirements;
}

export const getMyRequirements = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    await updateRequirements(req.query.profileId as string);
    if (!req.query.profileId) {
      return sendResponse(res, false, 422, "Profile id required.");
    }

    let checkIfTeamRoleId = await TeamRoleModel.findById(
      req.query.profileId
    ).select(["_id"]); // profileId can be either profileId or teamRoleId

    if (checkIfTeamRoleId) {
      if (
        req.query.requirementType &&
        req.query.requirementType == "gradeVerification"
      ) {
        let gradeRequirementType = await getGradeRequirementType();
        await createRequirement({
          id: req.query.profileId as string,
          requirementTypeId: gradeRequirementType,
          requirementBody: "",
          status: "required",
          isTeamRole: true,
        });
      }

      if (
        req.query.requirementType &&
        req.query.requirementType == "aauNumber"
      ) {
        let aauRequirementType = await getAAURequirementType();
        await createRequirement({
          id: req.query.profileId as string,
          requirementTypeId: aauRequirementType,
          requirementBody: "",
          status: "required",
          isTeamRole: true,
        });
      }

      if (
        req.query.requirementType &&
        req.query.requirementType == "birthCertificate"
      ) {
        let birthCertificateRequirementType = await getBirthRequirementType();
        await createRequirement({
          id: req.query.profileId as string,
          requirementTypeId: birthCertificateRequirementType,
          requirementBody: "",
          status: "required",
          isTeamRole: true,
        });
      }
      let getMyRequirements = await TeamRoleModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(req.query.profileId as string),
          },
        },
        {
          $lookup: {
            from: "requirements",
            localField: "_id",
            foreignField: "teamRoleId",
            as: "requirementData",
            pipeline: [
              {
                $lookup: {
                  from: "requirementsetups",
                  localField: "requirementTypeId",
                  foreignField: "_id",
                  as: "requirementSetup",
                  pipeline: [
                    {
                      $lookup: {
                        from: "events",
                        localField: "_id",
                        foreignField: "requirement.requirementSetupId",
                        as: "requirementSetupsEvents",
                        pipeline: [
                          {
                            $match: {
                              isDeleted: false,
                            },
                          },
                          {
                            $project: {
                              _id: 1,
                              requirement: 1,
                            },
                          },
                          {
                            $sort: {
                              createdAt: 1,
                            },
                          },
                        ],
                      },
                    },
                    {
                      $match: {
                        $or: [
                          {
                            requirementSetupsEvents: {
                              $ne: [],
                            },
                          },
                          {
                            isDefault: true,
                          },
                        ],
                      },
                    },
                    {
                      $project: {
                        name: {
                          $ifNull: ["$name", ""],
                        },
                        description: {
                          $ifNull: ["$description", ""],
                        },
                        waiverDocument: {
                          $ifNull: ["$waiverDocument", ""],
                        },
                        waiverInstruction: {
                          $ifNull: ["$waiverInstruction", ""],
                        },
                        requirementSetupType: {
                          $ifNull: ["$requirementSetupType", ""],
                        },
                        subLabel: {
                          $ifNull: ["$subLabel", ""],
                        },
                        inputType: {
                          $ifNull: ["$inputType", ""],
                        },
                        uploadType: {
                          $ifNull: ["$uploadType", ""],
                        },
                        customButtonURL: {
                          $ifNull: ["$customButtonURL", ""],
                        },
                        customButtonLabel: {
                          $ifNull: ["$customButtonLabel", ""],
                        },
                        expires: {
                          $ifNull: ["$expires", ""],
                        },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$requirementSetup",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $lookup: {
                  from: "profiles",
                  localField: "signBy",
                  foreignField: "_id",
                  as: "signBy",
                  pipeline: [
                    {
                      $project: {
                        name: {
                          $concat: ["$firstName", " ", "$lastName"],
                        },
                        profileImage: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$signBy",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $project: {
                  neededByDate: {
                    $ifNull: ["$neededByDate", ""],
                  },
                  expirationDate: {
                    $ifNull: ["$expirationDate", "N/A"],
                  },
                  status: {
                    $ifNull: ["$status", ""],
                  },
                  expires: { $ifNull: ["$requirementSetup.expires", "no"] },
                  attachment: {
                    $ifNull: ["$attachment", []],
                  },
                  submittedAt: {
                    $ifNull: ["$submittedAt", ""],
                  },
                  name: "$requirementSetup.name",
                  subLabel: {
                    $ifNull: ["$requirementSetup.subLabel", ""],
                  },
                  inputType: {
                    $ifNull: ["$requirementSetup.inputType", ""],
                  },
                  customButtonURL: {
                    $ifNull: ["$requirementSetup.customButtonURL", ""],
                  },
                  customButtonLabel: {
                    $ifNull: ["$requirementSetup.customButtonLabel", ""],
                  },
                  description: "$requirementSetup.description",
                  waiverDocument: "$requirementSetup.waiverDocument",
                  waiverInstruction: "$requirementSetup.waiverInstruction",
                  requirementBody: {
                    $ifNull: ["$requirementBody", ""],
                  },
                  requirementSetupType:
                    "$requirementSetup.requirementSetupType",
                  uploadType: {
                    $ifNull: ["$requirementSetup.uploadType", ""],
                  },
                  signDate: {
                    $ifNull: ["$signDate", ""],
                  },
                  signBy: {
                    $ifNull: [
                      "$signBy",
                      {
                        name: "",
                        profileImage: "",
                      },
                    ],
                  },
                  createdAt: { $ifNull: ["$createdAt", ""] },
                },
              },
              {
                $sort: {
                  createdAt: -1,
                },
              },
              {
                $addFields: {
                  signedDocument: {
                    $cond: {
                      if: { $eq: ["$requirementSetupType", "waiver"] },
                      then: "$attachment",
                      else: [],
                    },
                  },
                  attachment: {
                    $cond: {
                      if: { $ne: ["$requirementSetupType", "waiver"] },
                      then: "$attachment",
                      else: [],
                    },
                  },
                  clubCode: "",
                },
              },
            ],
          },
        },
        {
          $addFields: {
            birthCertificate: [],
            gradeVerifucation: [],
            aauNumber: [],
            waiver: [],
          },
        },
        {
          $project: {
            birthCertificate: {
              $filter: {
                input: "$requirementData",
                as: "requirement",
                cond: {
                  $eq: ["$$requirement.name", "Birth Certificate"],
                },
              },
            },
            gradeVerification: {
              $filter: {
                input: "$requirementData",
                as: "requirement",
                cond: {
                  $eq: ["$$requirement.name", "Grade Verification"],
                },
              },
            },
            aauNumber: {
              $filter: {
                input: "$requirementData",
                as: "requirement",
                cond: {
                  $eq: ["$$requirement.name", "AAU Number"],
                },
              },
            },
            waiver: {
              $filter: {
                input: "$requirementData",
                as: "requirement",
                cond: {
                  $eq: ["$$requirement.requirementSetupType", "waiver"],
                },
              },
            },
          },
        },
      ]);

      // club code
      let requirementsWithUpdatedClubCode = getMyRequirements;
      if (
        getMyRequirements.length > 0 &&
        getMyRequirements[0].aauNumber?.length > 0
      ) {
        requirementsWithUpdatedClubCode = await getClubCode(
          req.query.profileId as string,
          getMyRequirements
        );
      }

      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          result: requirementsWithUpdatedClubCode,
          totalCount: requirementsWithUpdatedClubCode.length,
        };
      }
      return sendResponse(
        res,
        true,
        200,
        "Requirements list",
        requirementsWithUpdatedClubCode,
        requirementsWithUpdatedClubCode.length
      );
    }

    if (
      req.query.requirementType &&
      req.query.requirementType == "gradeVerification"
    ) {
      let gradeRequirementType = await getGradeRequirementType();
      await createRequirement({
        id: req.query.profileId as string,
        requirementTypeId: gradeRequirementType,
        requirementBody: "",
        status: "required",
        isTeamRole: false,
      });
    }

    if (req.query.requirementType && req.query.requirementType == "aauNumber") {
      let aauRequirementType = await getAAURequirementType();
      await createRequirement({
        id: req.query.profileId as string,
        requirementTypeId: aauRequirementType,
        requirementBody: "",
        status: "required",
        isTeamRole: false,
      });
    }

    if (
      req.query.requirementType &&
      req.query.requirementType == "birthCertificate"
    ) {
      let birthCertificateRequirementType = await getBirthRequirementType();
      await createRequirement({
        id: req.query.profileId as string,
        requirementTypeId: birthCertificateRequirementType,
        requirementBody: "",
        status: "required",
        isTeamRole: false,
      });
    }

    let getMyRequirements = await ProfileModel.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(req.query.profileId as string),
        },
      },
      {
        $lookup: {
          from: "requirements",
          localField: "_id",
          foreignField: "profileId",
          as: "requirementData",
          pipeline: [
            {
              $lookup: {
                from: "requirementsetups",
                localField: "requirementTypeId",
                foreignField: "_id",
                as: "requirementSetup",
                pipeline: [
                  {
                    $lookup: {
                      from: "events",
                      localField: "_id",
                      foreignField: "requirement.requirementSetupId",
                      as: "requirementSetupsEvents",
                      pipeline: [
                        {
                          $match: { isDeleted: false },
                        },
                        {
                          $project: {
                            _id: 1,
                            requirement: 1,
                          },
                        },
                        {
                          $sort: {
                            createdAt: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $match: {
                      $or: [
                        {
                          requirementSetupsEvents: {
                            $ne: [],
                          },
                        },
                      ],
                    },
                  },
                  {
                    $project: {
                      name: {
                        $ifNull: ["$name", ""],
                      },
                      description: {
                        $ifNull: ["$description", ""],
                      },
                      waiverDocument: {
                        $ifNull: ["$waiverDocument", ""],
                      },
                      waiverInstruction: {
                        $ifNull: ["$waiverInstruction", ""],
                      },
                      requirementSetupType: {
                        $ifNull: ["$requirementSetupType", ""],
                      },
                      subLabel: {
                        $ifNull: ["$subLabel", ""],
                      },
                      inputType: {
                        $ifNull: ["$inputType", ""],
                      },
                      customButtonURL: {
                        $ifNull: ["$customButtonURL", ""],
                      },
                      customButtonLabel: {
                        $ifNull: ["$customButtonLabel", ""],
                      },
                      uploadType: {
                        $ifNull: ["$uploadType", ""],
                      },
                      expires: {
                        $ifNull: ["$expires", ""],
                      },
                      createdAt: { $ifNull: ["$createdAt", ""] },
                    },
                  },
                  {
                    $sort: {
                      createdAt: -1,
                    },
                  },
                  {
                    $sort: {
                      createdAt: -1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$requirementSetup",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "signBy",
                foreignField: "_id",
                as: "signBy",
                pipeline: [
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$signBy",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                createdAt: { $ifNull: ["$createdAt", ""] },
                neededByDate: {
                  $ifNull: ["$neededByDate", ""],
                },
                expirationDate: {
                  $ifNull: ["$expirationDate", "N/A"],
                },
                expires: { $ifNull: ["$requirementSetup.expires", "no"] },
                status: {
                  $ifNull: ["$status", ""],
                },
                uploadType: {
                  $ifNull: ["$requirementSetup.uploadType", "optional"],
                },
                attachment: {
                  $ifNull: ["$attachment", []],
                },
                submittedAt: {
                  $ifNull: ["$submittedAt", ""],
                },
                name: "$requirementSetup.name",
                subLabel: {
                  $ifNull: ["$requirementSetup.subLabel", ""],
                },
                inputType: {
                  $ifNull: ["$requirementSetup.inputType", ""],
                },
                customButtonURL: {
                  $ifNull: ["$requirementSetup.customButtonURL", ""],
                },
                customButtonLabel: {
                  $ifNull: ["$requirementSetup.customButtonLabel", ""],
                },
                description: "$requirementSetup.description",
                waiverDocument: "$requirementSetup.waiverDocument",
                waiverInstruction: "$requirementSetup.waiverInstruction",
                requirementBody: {
                  $ifNull: ["$requirementBody", ""],
                },
                requirementSetupType: "$requirementSetup.requirementSetupType",
                signDate: {
                  $ifNull: ["$signDate", ""],
                },
                signBy: {
                  $ifNull: [
                    "$signBy",
                    {
                      name: "",
                      profileImage: "",
                    },
                  ],
                },
              },
            },
            {
              $sort: {
                createdAt: -1,
              },
            },
            {
              $addFields: {
                signedDocument: {
                  $cond: {
                    if: { $eq: ["$requirementSetupType", "waiver"] },
                    then: "$attachment",
                    else: [],
                  },
                },
                attachment: {
                  $cond: {
                    if: { $ne: ["$requirementSetupType", "waiver"] },
                    then: "$attachment",
                    else: [],
                  },
                },
                clubCode: "",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          birthCertificate: [],
          gradeVerifucation: [],
          aauNumber: [],
          waiver: [],
        },
      },
      {
        $project: {
          birthCertificate: {
            $filter: {
              input: "$requirementData",
              as: "requirement",
              cond: {
                $eq: ["$$requirement.name", "Birth Certificate"],
              },
            },
          },
          gradeVerification: {
            $filter: {
              input: "$requirementData",
              as: "requirement",
              cond: {
                $eq: ["$$requirement.name", "Grade Verification"],
              },
            },
          },
          aauNumber: {
            $filter: {
              input: "$requirementData",
              as: "requirement",
              cond: {
                $eq: ["$$requirement.name", "AAU Number"],
              },
            },
          },
          waiver: {
            $filter: {
              input: "$requirementData",
              as: "requirement",
              cond: {
                $eq: ["$$requirement.requirementSetupType", "waiver"],
              },
            },
          },
        },
      },
    ]);

    let aauRequirements = getMyRequirements[0]?.aauNumber;
    if (aauRequirements?.length > 0) {
      for (let requirement of aauRequirements) {
        if (
          requirement?.name == "AAU Number" &&
          requirement?.requirementBody != ""
        ) {
          await RequirementModel.updateOne(
            {
              _id: requirement._id,
            },
            {
              $set: {
                status: "submitted",
              },
            }
          );
          requirement.status = "submitted";
        }
      }
    }

    // club code
    let requirementsWithUpdatedClubCode = getMyRequirements;
    if (
      getMyRequirements.length > 0 &&
      getMyRequirements[0].aauNumber?.length > 0
    ) {
      requirementsWithUpdatedClubCode = await getClubCode(
        req.query.profileId as string,
        getMyRequirements
      );
    }

    // multiple birth requirements - made as multiple calls made from FE while creating birth requirements
    if (
      getMyRequirements.length > 0 &&
      getMyRequirements[0].birthCertificate?.length > 0
    ) {
      if (getMyRequirements[0].birthCertificate?.length > 1) {
        for (let requirement of getMyRequirements[0].birthCertificate) {
          if (requirement.status == "submitted") {
            getMyRequirements[0].birthCertificate[0] = requirement;
            getMyRequirements[0].birthCertificate.length = 1;
            break;
          }
        }
        if (getMyRequirements[0].birthCertificate?.length > 1) {
          getMyRequirements[0].birthCertificate.length = 1;
        }
      }
    }

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Requirements list",
        totalRecords: requirementsWithUpdatedClubCode.length,
        data: requirementsWithUpdatedClubCode,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Requirements list",
      requirementsWithUpdatedClubCode,
      requirementsWithUpdatedClubCode.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const updateMyRequirements = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.body.requirementId) {
      return sendResponse(res, false, 422, "Requirement id required.");
    }
    if (!req.body.requirementType) {
      return sendResponse(res, false, 422, "Requirement type required.");
    }

    let checkRequirementExists = await RequirementModel.findById(
      req.body.requirementId
    ).lean();
    if (!checkRequirementExists) {
      return sendResponse(res, false, 422, "Requirement not found!");
    }
    if (req.body.requirementType == "waiver") {
      req.body.status = "submitted";
    }
    req.body.status = "submitted";

    req.body.submittedAt = new Date();

    // pushing attachment instead of setting - enhancement
    let attachment;
    if (req.body.attachment) {
      attachment = req.body.attachment;
      delete req.body.attachment;
    }

    if (req.body.requirementType == "Grade Verification") {
      await RequirementModel.findByIdAndUpdate(req.body.requirementId, {
        $set: {
          ...req.body,
        },
        $addToSet: { attachment: attachment },
      }).lean();
    }

    if (req.body.requirementType == "Birth Certificate") {
      req.body.requirementBody = new Date(
        req.body.requirementBody
      ).toISOString();
      await RequirementModel.findByIdAndUpdate(req.body.requirementId, {
        $set: {
          ...req.body,
        },
        $addToSet: { attachment: attachment },
      }).lean();
    }

    if (req.body.requirementType == "AAU Number") {
      await RequirementModel.findByIdAndUpdate(req.body.requirementId, {
        $set: {
          ...req.body,
        },
        $addToSet: { attachment: attachment },
      }).lean();
    }

    if (req.body.requirementType == "waiver") {
      req.body.signDate = new Date();
      req.body.signBy = req.user.id;
      await RequirementModel.findByIdAndUpdate(req.body.requirementId, {
        $set: {
          ...req.body,
        },
      }).lean();

      let requirement = await RequirementModel.findById(
        req.body.requirementId
      ).lean();
      let requirementSetup = await RequirementSetupModel.findById(
        requirement.requirementTypeId
      ).lean();
      let waiverFile = requirementSetup.waiverDocument;
      if (!waiverFile) {
        return sendResponse(res, false, 404, "Waiver document not found!.");
      }

      // update pdf docs
      if (waiverFile.includes("pdf")) {
        let fileUrl = waiverFile;
        let profile = await ProfileModel.findById(requirement.signBy)
          .select("firstName lastName")
          .lean();
        let name = profile.firstName + " " + profile.lastName;
        let pdfData = {
          "Digitally signed By": name,
          Date: requirement.signDate,
        };
        let result: any = await editPdf(pdfData, fileUrl);
        let baseUrl = process.env.BASE_MEDIA_URL as string;
        let baseUrlLength = baseUrl.length;
        result = result.slice(baseUrlLength, result.length);
        await RequirementModel.updateOne(
          { _id: requirement._id },
          {
            $push: {
              attachment: result,
            },
          }
        );
      }
    }
    return sendResponse(res, true, 200, "Requirement updated successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const deleteMyRequirements = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.requirementId) {
      return sendResponse(res, false, 422, "Requirement id required.");
    }

    let checkRequirementExists = await RequirementModel.findById(
      req.query.requirementId
    ).lean();
    if (!checkRequirementExists) {
      return sendResponse(res, false, 422, "Requirement not found!");
    }

    await RequirementModel.deleteOne({ _id: req.query.requirementId });

    //delete all requirement reminders created for above req
    await NotificationModel.deleteMany({
      requirementId: req.query.requirementId,
    });
    return sendResponse(res, true, 200, "Requirement deleted successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const getScheduledGamesTeamMonthList = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let isIdValid = Types.ObjectId.isValid(req.params.teamId);
    if (!isIdValid) {
      return sendResponse(res, false, 404, "Invalid MongoId.");
    }

    let teamsData = await TeamModel.findById(req.params.teamId).lean();
    if (!teamsData) {
      return sendResponse(res, false, 404, "Team not found.");
    }

    let teamIds: mongoose.Types.ObjectId[] = [];
    let team: string[] = [];
    if (req.query.teamId && (req.query.teamId as string).includes("%2C")) {
      team = (req.query.teamId as string).split("%2C");
    } else if (req.query.teamId && (req.query.teamId as string).includes(",")) {
      team = (req.query.teamId as string).split(",");
    } else {
      team = [
        req.query.teamId
          ? (req.query.teamId as string)
          : (req.params.teamId as string),
      ];
    }

    if ((team as string[]).length > 0) {
      teamIds = team.map((id) => new mongoose.Types.ObjectId(id));
    }
    let condition: mongoose.FilterQuery<any> = {};
    req.params.eventId
      ? (condition.eventid = new Types.ObjectId(req.params.eventId))
      : {};
    let result = await ScheduleGames.aggregate([
      {
        $match: {
          "teams.teamid": { $in: teamIds },
          status: "published",
        },
      },
      {
        $match: { ...condition },
      },
      {
        $group: {
          _id: {
            year_month: {
              $substrCP: ["$date", 0, 7],
            },
          },
          count: {
            $sum: 1,
          },
          teamIds: {
            $addToSet: "$teams.teamid",
          },
        },
      },
      {
        $sort: { "_id.year_month": 1 },
      },
      {
        $addFields: {
          flattenedTeamIds: {
            $reduce: {
              input: "$teamIds",
              initialValue: [],
              in: {
                $concatArrays: ["$$value", "$$this"],
              },
            },
          },
        },
      },
      {
        $addFields: {
          filteredTeamIds: {
            $filter: {
              input: "$flattenedTeamIds",
              as: "team",
              cond: {
                $in: ["$$team", teamIds],
              },
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          month_year: {
            $concat: [
              {
                $arrayElemAt: [
                  [
                    "Jan",
                    "Feb",
                    "March",
                    "April",
                    "May",
                    "June",
                    "July",
                    "Aug",
                    "Sept",
                    "Oct",
                    "Nov",
                    "Dec",
                  ],
                  {
                    $subtract: [
                      {
                        $toInt: {
                          $substrCP: ["$_id.year_month", 5, 2],
                        },
                      },
                      1,
                    ],
                  },
                ],
              },
              "'",
              {
                $substrCP: ["$_id.year_month", 0, 4],
              },
            ],
          },
          teamIds: {
            $setUnion: ["$filteredTeamIds", []],
          },
        },
      },
    ]);

    //Added for temporary basis to check offline API chaining performance
    if (
      req.route.path == "/getOfflineData/bucket2" ||
      req.route.path == "/getOfflineData/bucket1"
    ) {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Success.",
        totalRecords: 0,
        data: result,
        teamId: req.params.teamId,
        from: "getScheduledGamesTeamMonthList",
      };
    }
    return sendResponse(res, true, 200, "Success.", result);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};


export const reminderRequirements = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.body.requirementIds.length < 1) {
      return sendResponse(res, false, 422, "Requirement id required.");
    }

    if (!req.body.profileId) {
      return sendResponse(res, false, 422, "Profile id required.");
    }

    let allRequirements: string[] = [];
    let requirementCount = 0;
    let str = "";
    let profileData = await ProfileModel.findById(req.body.profileId)
      .populate([{ path: "accountId", select: ["phone", "fcmToken"] }])
      .lean();
    for (let requirementId of req.body.requirementIds) {
      let requirement = await RequirementModel.findById(requirementId)
        .populate([{ path: "requirementTypeId", select: ["name"] }])
        .lean();

      if (requirement) {
        if (
          !allRequirements.includes(
            requirement?.requirementTypeId?.name.toString()
          )
        ) {
          str = `${str} ${++requirementCount}) ${
            requirement?.requirementTypeId?.name
          }`;
          allRequirements.push(requirement?.requirementTypeId?.name.toString());
        }
      }
    }

    let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" }).lean();
    let response = await firebaseDynamicLink(
      profileData?._id,
      profileData?.selectedTeam ? profileData?.selectedTeam : allBallTeam._id,
      "profileDocuments"
    );
    let text = `You have new documents${str} to submit in All Ball. Please upload these documents before they are due to avoid interruptions in opportunities to play. ${response.shortLink}`;
    if (profileData) {
      await sendSms(
        profileData?.accountId?.phone,
        text,
        "reminderRequirements",
        req.route.path
      );

      if(profileData.accountId.fcmToken && profileData.accountId.fcmToken != "") {
        FcmNotification(
          `You have new documents${str} to submit in All Ball. Please upload these documents before they are due to avoid interruptions in opportunities to play.`,
          [profileData.accountId.fcmToken],
          {
            url: `allball://document/${profileData._id.toString()}`,
            pnType: "document",
            profileId: profileData._id.toString(),
          }
        );
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "Requirement reminder send successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method PUT
 * @param {objectId} id     Eventregistration Id to update team from event
 * @description             swap team divisions
 * @returns {Object}
 */
export const swapDivisionTeams = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event registration is required.");
    }

    let checkEvent = await EventModel.findById(req.params.id).lean();

    if (!checkEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    const data = req.body.payload;

    for (let x of data) {
      let team = await EventRegistration.findOne({
        team: x.teamId,
        event: req.params.id,
      }).lean();

      if (
        team.paid &&
        // eslint-disable-next-line no-prototype-builtins
        (team.hasOwnProperty("paidDate") == false || team.paidDate == "")
      ) {
        x.paidDate = Date.now();
        x.status = "paid";
      }

      if (!team.paid && team.paidDate != "") {
        x.paidDate = "";
        x.status = "registered";
      }

      if (x.divisionId.toString() != team.division.toString()) {
        let checkScheduledGames = await ScheduleGames.find({
          "teams.teamid": { $in: [x.teamId] },
          eventid: req.params.id,
          $or: [
            { awayDivisionid: team.division },
            { divisionid: team.division },
          ],
        }).lean();
        if (checkScheduledGames.length > 0) {
          // now change their division id
          let updateArray = [];
          for (let singleGame of checkScheduledGames) {
            if (
              !Object.keys(JSON.parse(JSON.stringify(singleGame))).some(
                (key) => key === "awayDivisionid"
              )
            ) {
              singleGame.awayDivisionid = singleGame.divisionid;
            }
            let leftTeamDivision = "";
            let rightTeamDivision = "";
            if (
              singleGame.divisionid.toString() == team.division &&
              singleGame.awayDivisionid.toString() == team.division
            ) {
              if (
                singleGame.teams[0].teamid.toString() == x.teamId.toString()
              ) {
                leftTeamDivision = x.divisionId;
                rightTeamDivision = singleGame.awayDivisionid;
              } else {
                leftTeamDivision = singleGame.divisionid;
                rightTeamDivision = x.divisionId;
              }
            } else if (
              singleGame.divisionid.toString() == team.division &&
              singleGame.awayDivisionid.toString() != team.division
            ) {
              leftTeamDivision = x.divisionId;
              rightTeamDivision = singleGame.awayDivisionid;
            } else {
              rightTeamDivision = x.divisionId;
              leftTeamDivision = singleGame.divisionid;
            }
            let pairName = await getPairName(
              leftTeamDivision,
              rightTeamDivision
            );
            updateArray.push({
              updateOne: {
                filter: { _id: singleGame._id },
                update: {
                  $set: {
                    pairname: pairName,
                    divisionid: leftTeamDivision,
                    awayDivisionid: rightTeamDivision,
                  },
                },
              },
            });
          }
          await ScheduleGames.bulkWrite(updateArray);
        }
        let checkSpecificRestrictions = await SpecificRestriction.find({
          teams: { $in: [x.teamId] },
          isDeleted: false,
          event: req.params.id,
        }).lean();
        let division = await DivisionModel.findById(x.divisionId).lean();
        // eslint-disable-next-line no-unused-vars
        let array = await EventRegistration.findOneAndUpdate(
          { team: x.teamId, event: req.params.id },
          {
            $set: {
              division: x.divisionId,
              paid: team.paid,
              gender: division.gender,
              paidDate: x.paidDate,
              status: x.status,
              abbr: team.abbr,
            },
          },
          { new: true }
        ).lean();
        if (checkSpecificRestrictions.length > 0) {
          let arr = [];
          for (let singleRule of checkSpecificRestrictions) {
            let divisionIds = await EventRegistration.find({
              team: { $in: singleRule.teams },
              event: req.params.id,
            }).lean();
            let divisionArray = divisionIds.map((x) => x.division);
            divisionArray = JSON.parse(JSON.stringify(divisionArray));
            let inputDivision = [...new Set(divisionArray)];
            arr.push({
              updateOne: {
                filter: { _id: singleRule._id },
                update: {
                  $set: { divisionIds: inputDivision },
                },
              },
            });
          }
          await SpecificRestriction.bulkWrite(arr);
        }
      }
      // eslint-disable-next-line no-unused-vars
      let array = await EventRegistration.findOneAndUpdate(
        { team: x.teamId, event: req.params.id },
        {
          $set: {
            paid: team.paid,
            paidDate: x.paidDate,
            status: x.status,
            abbr: team.abbr,
          },
        },
        { new: true }
      ).lean();
      const aggregationData = await EventRegistration.aggregate([
        {
          $match: {
            team: new Types.ObjectId(x.teamId),
            event: new Types.ObjectId(req.params.id),
          },
        },
        {
          $lookup: {
            from: "teams", // Replace with the actual name of the "teams" collection
            localField: "team",
            foreignField: "_id",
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
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "coaches",
            pipeline: [
              {
                $match: {
                  status: "Accepted",
                  $or: [
                    {
                      role: "coach",
                    },
                    {
                      role: "assistantCoach",
                    },
                  ],
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "coaches.profileId",
            foreignField: "_id",
            as: "coachArr",
          },
        },
        {
          $addFields: {
            coach: { $arrayElemAt: ["$coachArr", 0] },
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "playerData",
            pipeline: [
              {
                $match: {
                  status: "Accepted",
                  role: "player",
                },
              },
              {
                $lookup: {
                  from: "profiles", // Replace with the actual name of the "profiles" collection
                  localField: "profileId",
                  foreignField: "_id",
                  as: "playerProfiles",
                },
              },
              {
                $unwind: {
                  path: "$playerProfiles",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $project: {
                  name: {
                    $concat: [
                      "$playerProfiles.firstName",
                      " ",
                      "$playerProfiles.lastName",
                    ],
                  },
                  email: "$playerProfiles.email",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "events",
            localField: "event",
            foreignField: "_id",
            as: "event",
          },
        },
        {
          $unwind: "$event",
        },
        {
          $addFields: {
            eventName: "$event.name",
            teamName: "$teamData.name",
          },
        },
        {
          $project: {
            paymentOption: 1,
            payment: 1,
            paymentNotes: 1,
            paymentReportedDate: 1, // Include this field if it exists in your document
            createdAt: 1,
            eventName: 1,
            playerData: 1,
            teamName: 1,
          },
        },
      ]);
      const result = aggregationData[0];
      const playerData = result?.playerData;
      const registeredPlayers = result?.playerData.map((r: any) => r.name);
    }
    return sendResponse(res, true, 200, "Teams updated successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method PUT
 * @param {objectId} id     Eventregistration Id to update team from event
 * @description             remove team from event
 * @returns {Object}
 */
export const updateTeamAbbr = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event registration is required.");
    }

    let checkEvent = await EventModel.findById(req.params.id).lean();

    if (!checkEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    let array = await EventRegistration.findOneAndUpdate(
      { team: req.body.teamId, event: req.params.id },
      {
        $set: {
          abbr: req.body.abbr,
        },
      },
      { new: true }
    ).lean();
    return sendResponse(res, true, 200, "Teams updated successfully.", array);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};
/**
 * @method getAllEventsOnMobile
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Events from application
 * @returns {Object}
 */
export const getAllEventsOnMobile = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let condition: mongoose.FilterQuery<any> = {};
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 20;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    condition.isDeleted = false;
    condition.status = "active";
    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    let sortBy;
    if (req.query.sort) {
      sortBy = (req.query.sort as string).split(",").join(" ");
    } else {
      sortBy = "name";
    }
    let result = await EventModel.find(condition)
      .select("name")
      .lean()
      .sort(sortBy)
      .skip(skipData)
      .limit(limit);
    let eventCount = await EventModel.find(condition).countDocuments();
    return sendResponse(res, true, 200, "Event's list.", result, eventCount);
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const updateStatusSubmittedForWaiver = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let requirementTypeWaiverIds = await RequirementSetupModel.find({
      requirementSetupType: "waiver",
    })
      .select("_id")
      .lean();
    requirementTypeWaiverIds = requirementTypeWaiverIds.map((obj: any) => obj.id);
    let requirementUpdated = await RequirementModel.updateMany(
      {
        requirementTypeId: { $in: requirementTypeWaiverIds },
        signDate: { $exists: true },
      },
      { $set: { status: "submitted" } }
    );
    return sendResponse(res, true, 200, "Database updated.", {
      requirementTypeWaiverIds,
      requirementUpdated,
    });
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             Update event landing page content
 */
export const updateEventLandingPage = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event Id is required.");
    }

    let checkEvent = await EventModel.findById(req.params.id).lean();

    if (!checkEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    let data = {
      landingPageContent: req.body.landingPageContent,
    };
    let result = await EventModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: data,
      },
      { new: true }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Landing Page Content Updated Successfully.",
      result
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             get event landing page content
 */
export const getEventLandingPage = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Event Id is required.");
    }

    let checkEvent = await EventModel.findById(req.params.id)
      .select("landingPageContent")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    if (!checkEvent.landingPageContent) {
      checkEvent["landingPageContent"] = "";
    }
    return sendResponse(
      res,
      true,
      200,
      "Landing Page Content Updated Successfully.",
      checkEvent
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Event Id to update Event data
 * @param {*} res
 * @param {*} next
 * @description             get event landing page content
 */
export const updateEventUserSettings = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { verticalZoom, horizontalZoom, eventId } = req.body;

    if (!eventId) {
      return sendResponse(res, false, 422, "Event Id is required.");
    }

    const updateSettings = await EventUserSettingsModel.findOneAndUpdate(
      {
        eventId,
        userId: req.user.id,
      },
      {
        $set: {
          verticalZoom,
          horizontalZoom,
        },
      },
      {
        new: true,
        upsert: true,
      }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Settings Updated Successfully.",
      updateSettings
    );
  } catch (err) {
    next(err);
  }
};
