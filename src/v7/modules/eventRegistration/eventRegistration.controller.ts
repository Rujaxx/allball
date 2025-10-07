import EventRegistration from "./eventRegistration.model";
import EventFilterPreferenceModel from "../eventRegistration/eventFilterPreference.model";
import EventModel from "../event/event.model";
import DivisionModel from "../division/division.model";
import RequirementModel from "../userDocument/requirement.model";
import mongoose, { PipelineStage } from "mongoose";
import TeamModel from "../teams/team.model";
import GameSchedule from "../schedulegames/schedulegames.model";
import TeamRoleModel from "../teams/teamRole.model";
import { utcToZonedTime } from "date-fns-tz";
import { sendResponse } from "../../helpers/requestHandler.helper";
import {
  checkMinParticipationEvent,
  checkMaxParticipationEvent,
  modifiedParticipationEventResult
} from "../../helpers/checkParticipationEvent";
import EVENT_REGISTER_DATA from "../../seeder/eventRegister.seeder";
import {
  EVENT_FILTER_DEFAULT,
  EVENT_FILTER_FOR_GAME_STAFF,
  OTP_FILTER,
  OTW_FILTER,
  EVENT_SKILL_ALL_LEVELS,
  DEFAULT_TIMEZONE_OBJECT,
} from "../../config/constants";
import { lookupCalendarHistoryScoresStages } from "../../../common/calendar/calendar-helpers";
import {
  makeGroupFirst,
  makeProjectByFieldName,
} from "../../../common/helpers/mongo-utils";
import {
  addBracketFieldsToGames,
  lookupBracketStages,
} from "../../../common/modules/brackets/bracketLookups";
import { LIMIT } from "../../config/pagination.config";
import moment from "moment";
import SpecificRestrictionModel from "../eventSchedule/specificRestrictions.model";
import ProfileModel from "../profile/profile.modal";
import OrganizationModel from "../organization/organization.model";
import RequirementSetupModel from "../userDocument/requirementType.model";
import { eventRegistrationMail } from "../../helpers/mail.helper";
import { teamRegisteredName } from "../../helpers/teamRegisteredName.helper.js";
import { getTimeDateInGmt } from "../../helpers/getCurrentDateTimeinGmt.helper";
import logger from "../../../../app-config/utills/winston.util";
import { updateRequirementsOfATeam } from "../../helpers/updateRequirements.helper";
import {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} from "../schedulegames/schedulegames-model-helpers";

import {
  updateProfileRegisteredOrganizations,
  registerTeamMembersToOrganization,
} from "../../helpers/profileOrgRegistration.helper";
import { getSportData, getProfileTeamIds } from "../../../common/modules/teams/team-helpers";
import { Response, NextFunction } from "express";
import { ValidatedRequest } from "../../routes";
import { sendAnnouncement } from "../../helpers/cometChat.helper";
import { sendNameAnnouncement } from "../../helpers/eventTeamNameHelper";

/**
 * @method seederSaveEventRegisterData
 * @description Save user details into application
 * @returns {Object}
 */

export const seederSaveEventRegisterData = async () => {
  try {
    const eventRegisterData = await EventRegistration.countDocuments();
    if (eventRegisterData == 0) {
      await EventRegistration.create(EVENT_REGISTER_DATA);
    }
  } catch (error) {
    logger.error(error);
  }
};

/**
 * @method updateAbbreviation
 * @description updateAbbreviation
 * @returns {Object}
 */
export const updateAbbreviation = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const getEvents = await EventRegistration.find({
      isDeleted: false,
    })
      .lean()
      .populate({
        path: "division",
        select: ["gender", "level"],
      })
      .populate({ path: "team", select: ["name"] })
      .select(["team", "division"]);

    getEvents.map(async (event) => {
      let genderCharacter = "G",
        teamNames = [],
        result,
        teamCharacters = "";
      if (event.gender == "Male") genderCharacter = "B";

      teamNames = event.team?.name.split(" ");
      teamNames?.map((team: string) => {
        teamCharacters = teamCharacters.concat(team.charAt(0));
      });
      result = genderCharacter.concat(event.division?.level, teamCharacters);

      //update event registration
      await EventRegistration.updateOne(
        {
          _id: event._id,
        },
        {
          $set: {
            abbr: result,
          },
        }
      );
    });

    return sendResponse(res, true, 200, "Update successfully.");
  } catch (error) {
    logger.error(
      `eventRegistration.controller.updateAbbreviation: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method eventRegistration
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description             Team registration to organization created event
 */
export const eventRegistration = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    //validate event registration open date and end date
    const event = await EventModel.findOne({ _id: req.validated.event });
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let currentDate = new Date();
    let updatedDate = currentDate.toISOString();
    if (
      !req.body.isOperatorOverride && (
        //changed because of zero timestamp moment gives 1 date behind
        moment(event.registrationOpenDateTimezone).format("YYYY-MM-DD") >
        moment(new Date(updatedDate)).format("YYYY-MM-DD") ||
        (moment(event.registrationDeadlineTimezone).format("YYYY-MM-DD") <
          moment(new Date(updatedDate)).format("YYYY-MM-DD") &&
          moment(event.eventLateFeeRegistrationDeadlineTimezone).format(
            "YYYY-MM-DD"
          ) < moment(new Date(updatedDate)).format("YYYY-MM-DD"))
      )) {
      return sendResponse(
        res,
        false,
        422,
        "Sorry for inconvenience, event registration dates closed or changed."
      );
    }
    // check if team already registered to ame event
    let isRegistered = await EventRegistration.findOne({
      event: req.validated.event,
      // division: req.validated.division,  https://trello.com/c/VLKJCkaO/74-user-is-already-registered-on-league-but-on-app-it-is-again-showing-register-button-to-register-for-same
      isDeleted: false,
      team: req.validated.team,
    });

    if (isRegistered) {
      return sendResponse(
        res,
        false,
        422,
        "Team already registered to this event."
      );
    }

    // check if selected players for event already playing in same event from another team
    req.validated.createdBy = req.user.id;

    // division validation check
    let division = await DivisionModel.findOne({
      _id: req.validated.division,
      isDelete: false,
    }).lean();
    if (!division) {
      return sendResponse(
        res,
        false,
        404,
        "Selected division no longer exists in event."
      );
    }
    let abbr = "";
    // let level = division.level.charAt(0).toUpperCase();

    let team = await TeamModel.findById(req.validated.team).lean().select("name");
    let teamCoach = await TeamRoleModel.findOne({
      teamId: req.validated.team,
      role: "coach",
      status: "Accepted",
      isDeleted: false,
    })
      .populate("profileId")
      .lean();
    let coachName = "N/A";
    if (teamCoach) {
      coachName = teamCoach.profileId.lastName.slice(0, 3).toUpperCase();
    }
    let teamNames = team.name.split(" ");
    let teamCharacters = "";
    if (teamNames.length > 1) {
      for (let team of teamNames) {
        teamCharacters = teamCharacters.concat(team.charAt(0).toUpperCase());
      }
    } else {
      teamCharacters = teamNames[0].slice(0, 2).toUpperCase();
    }
    // eslint-disable-next-line no-unused-vars
    abbr = teamCharacters.concat("-", coachName);

    //uncommented for standing filter API
    req.validated.gender = division.gender;
    req.validated.abbr = ""; //abbr.toUpperCase();
    req.validated.registeredName = team.name;
    if (req.body.registeredName) {
      req.validated.registeredName = req.body.registeredName;
    }
    // add registrationFee equal to totalEventCosting and totalDue equal to totalEventCosting
    req.validated.registrationFee = req.validated.totalEventCosting;
    req.validated.totalDue = req.validated.totalEventCosting;

    // if paymentReportedDate is not empty
    // if(req.validated.paymentReportedDate){
    //   req.validated.paid=true
    // }
    let result = await EventRegistration.create(req.validated);
    result = JSON.parse(JSON.stringify(result));

    // Register all members of this team with this event's parent organization
    await registerTeamMembersToOrganization(
      new mongoose.Types.ObjectId(req.validated.team),
      event.organizationid,
      event._id,
      "Team registered for event"
    );

    await updateRequirementsOfATeam(result.team);
    const setup = await RequirementSetupModel.findOne({ name: "AAU Number"});
    const now = new Date();
    const playerFilteredAAUNumbers = req.body.playerAAUs?.filter((player: {_id: string, AAUNumber?: string, profileId: string}) => !!player._id && !!player.AAUNumber) as {_id: string, AAUNumber?: string, profileId: string}[]
    const currentAAUNumbers = await RequirementModel.find({
      requirementTypeId: setup?._id,
      $or: [
        { profileId: { $in: playerFilteredAAUNumbers.map(player => player.profileId)}},
        { teamRoleId: { $in: playerFilteredAAUNumbers.map(player => player._id )}}
      ]
    })
    const AAUOperations = playerFilteredAAUNumbers.map((player) => {
      const operation = {
        updateOne: {
          filter:{
            requirementTypeId: setup?._id
          },
          update: {
            $set: {
                requirementBody: player.AAUNumber,
                status: "submitted",
                updatedAt: now,
            }
          }
        }
      } as any; // AnyBulkWriteOperation<any>; Update our mongoose version to fix this type
      if (player.profileId) {
        operation.updateOne.filter.profileId = player.profileId
      } else {
        operation.updateOne.filter.teamRoleId = player._id
      }
      const oldAAU = currentAAUNumbers.find((doc: any) => {
        return doc?.profileId?.toString() === player.profileId || doc?.teamRoleId?.toString() === player._id
      })
      if (oldAAU && oldAAU.requirementBody !== player.AAUNumber) {
        operation.updateOne.update.$set.submittedAt = now
      }
      return operation
    });
    if (AAUOperations.length > 0) {
      await RequirementModel.bulkWrite(AAUOperations);
    }
    
    // Send event registration email
    
    /*
    * This logic finds the email addresses of the leaders of the team
    * It was previously used to send confirmation emails to all of them
    * Keeping this logic in case we want to use it in the future
    */
    // const leaders = await TeamRoleModel.aggregate([
    //   { $match: { teamId: team._id, status: "Accepted", isDeleted: false } },
    //   {
    //     $lookup: {
    //       from: "profiles",
    //       as: "profileData",
    //       localField: "profileId",
    //       foreignField: "_id",
    //     }
    //   }
    // ]);
    // const cc = leaders?.filter(l => ["coach", "programManager"].includes(l.role)).map((leader) => {
    //   if (!leader?.profileData || leader?.profileData.length === 0) {
    //     return ""
    //   }
    //   return leader?.profileData[0]?.email
    // }).filter(email => !!email);

    const teamName = team.name;
    const eventName = event?.name;
    const paymentInstruction = event?.paymentInstruction;

    let primaryRecipient = (req.body.registrationEmailRecipients || [])[0];
    const recipients = (req.body.registrationEmailRecipients || []).filter((r: string) => r !== primaryRecipient)
    let operatorRecipient: string = event.registrationReceiptEmail;

    if (!primaryRecipient && operatorRecipient) {
      primaryRecipient = operatorRecipient;
      operatorRecipient = "";
    }

    
    if (primaryRecipient) {
      let date = new Date();
      await eventRegistrationMail({
        email: primaryRecipient,
        registerationReceiptEmail: operatorRecipient,
        otherRecipients: recipients,
        eventName: eventName,
        eventId: req.validated.event,
        eventRegistrationId: result._id,
        teamName: teamName,
        minimumGamePerteam: req.validated.minimumGamePerteam,
        paymentInstruction: paymentInstruction,
        createdDate: date,
        eventMailingAddress: event.checkMailingAddress,
        eventVenmoName: event.venmoName,
        eventVenmoPhone: event.venmoPhone
      });
    }

    let changeArray = JSON.parse(JSON.stringify(event.potentialDaysOfPlay));
    changeArray = changeArray.map((x: any) => {
      x.startTime = x.earliestStartTime;
      x.endTime = x.latestStartTime;
      return x;
    });
    if (result.blockoutDateTime.length > 0) {
      let specificDay = [];
      for (let dates of result.blockoutDateTime) {
        if (dates.date) {
          specificDay.push({
            date: dates.date,
            startTime: dates.startTime,
            endTime: dates.endTime,
            available: true,
          });
        }
      }
      let createSpecificRestriction = {
        restriction: "availabilityV2",
        divisionIds: [result.division],
        event: result.event,
        teams: [result.team],
        standardAvailability: changeArray,
        specificDay: specificDay,
      };
      await SpecificRestrictionModel.create(createSpecificRestriction);
    }

    // Send chat notification to team members about registration
    const eventStartDateString = moment(event.startDate.toISOString().split("T")[0], "YYYY-MM-DD").format("MM/DD/YY");
    const eventEndDateString = moment(event.endDate.toISOString().split("T")[0], "YYYY-MM-DD").format("MM/DD/YY");
    await sendAnnouncement(
      [`psa${result.team.toString()}`],
      `${team.name} is registered to participate in ${eventName} from ${eventStartDateString} to ${eventEndDateString}. See more details in My Events`
    );

    return sendResponse(
      res,
      true,
      200,
      "Event registered successfully.",
      result
    );
  } catch (error) {
    logger.error(
      `eventRegistration.controller.eventRegistration: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method getAllOpportunitiesEvents
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Opportunities Events from application
 * @returns {Object}
 */

export const getAllOpportunitiesEvents = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let sortBy,
      eventTypeAry: string[] = [],
      formatAry: string[] = [],
      staffDistance: number,
      condition: mongoose.FilterQuery<any> = {};

    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let currentRegisterDate = getTimeDateInGmt();

    const getStaff = await ProfileModel.findById(req.user.id).lean();
    if (!getStaff) return sendResponse(res, false, 404, "User not found.");

    let staffLocation = getStaff.location.coordinates
      ? getStaff.location.coordinates
      : [33.924, 38.7336]; // comented becouse gameStaff role usrs not comming

    if (req.query.sort)
      sortBy = (req.query.sort as string).split(",").join(" ");
    // eslint-disable-next-line no-unused-vars
    else sortBy = "-startDate";

    let getFilterSettings = await EventFilterPreferenceModel.findOne({
      isGameStaffFilter: false,
      otpFilter: false,
      otwFilter: false,
      userId: req.user.id,
    })
      .lean()
      .select(["filterPreferences"]);

    // Check if user has a Registered Organization list
    // getStaff contains authenticated user information
    if (getStaff.registeredOrganizations?.length > 0) {
      const registeredOrganizationIds = getStaff.registeredOrganizations.map(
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
        condition.organizationid = { $in: registeredOrganizationIds };
      }
    } else {
      // If the user has no registered organizations then we do not want to show any events yet
      // This filter will cause the event query to not return anything since it doesn't match the ID format
      condition.organizationid = "block";
    }
    // get all teamIds of profile
    const teamIds = await getProfileTeamIds(req.user.id)
    let result = [];
    let pipeline: any[] = [];

    const projectStage = {
      $project: {
        name: 1,
        logo: 1,
        format: 1,
        gender: 1,
        eventType: 1,
        eventShortDescription: 1,
        eventRedirectionUrl: { $ifNull: ["$eventRedirectionUrl", ""] },
        participation: 1,
        locationDesc: 1,
        address: 1,
        city: 1,
        state: 1,
        standardPrice: 1,
        sportId:1,
        startDate: { $ifNull: ["$startDateTimezone", "$startDate"] },
        endDate: { $ifNull: ["$endDateTimezone", "$endDate"] },
        blockoutsDates: { $ifNull: ["$blockoutsDates", []] },
        exposeRegisterTeams: {
          $ifNull: ["$exposeRegisterTeams", currentRegisterDate],
        },
        registered: {
          $cond: {
            if: {
              $ne: ["$isRegistered", []], // make sure to use common name here
            },
            then: true,
            else: false,
          },
        },
        location: {
          $cond: {
            if: {
              $isArray: "$location",
            },
            then: {
              type: "Point",
              coordinates: "$location",
            },
            else: "$location",
          },
        },
        distance: {
          $ifNull: [
            {
              $cond: {
                if: {
                  $in: [33.924, { $ifNull: [staffLocation, [33.924]] }],
                },
                then: 0, // when staff dident update their location
                else: {
                  $round: ["$distance", 1],
                },
              },
            },
            0,
          ],
        },
      },
    }
    const endStages = [
      projectStage,
      totalCountStage,
      {
        $sort: {
          startDate: 1,
          endDate: 1,
          distance: 1,
        },
      },
      { $skip: skipData },
      { $limit: limit },
      ...getSportData(),
      {
        $addFields:{
          sportData: { $ifNull: ["$sportData", {}] },
        }
      },
      ...registeredTeamCounts(teamIds)
    ]
    // ✓ Backend Registration UI/Flow Updates[https://app.asana.com/0/1207268942974992/1208362395911005/f] changes made for registerCondition as per these ticket
    let registerCondition: mongoose.FilterQuery<any> = {};
    if (req.query.filter == "registered") {
      registerCondition = { isRegistered: { $ne: [] } };
    }
    switch (req.query.type) {
      case "opportunitiesToWork": {
        getFilterSettings = req.route.path == "/getOfflineData/bucket1" ? null : await EventFilterPreferenceModel.findOne({
          isGameStaffFilter: true,
          userId: req.user.id,
        }).lean();
        if(!registerCondition.isRegistered){
          registerCondition = { isRegistered: { $eq: [] } };
        }
        const staffCondition = {
          isDeleted: false,
          status: "active",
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

        staffDistance = getFilterSettings
          ? getFilterSettings.filterPreferences[0].value
          : 0;

        pipeline = [
          {
            $match: { ...staffCondition },
          },
          {
            $lookup: {
              from: "eventinvites",
              localField: "_id",
              foreignField: "eventId",
              as: "isRegistered",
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
            $match: { ...registerCondition },
          },
          ...endStages,
        ];
        //added becouse distance only applied if selected team is organization team
        let isFilterOn: any = req.query.isFilterOn ? req.query.isFilterOn : false;

        if (staffDistance > 0) {
          if (isFilterOn == true || isFilterOn == "true") {
            pipeline.unshift({
              $geoNear: {
                near: { type: "Point", coordinates: staffLocation }, // comented becouse gameStaff role usrs not comming
                distanceField: "distance",
                includeLocs: "location",
                maxDistance: staffDistance * 1609.34, // miles to meter
                distanceMultiplier: 0.00062137,
                spherical: true,
              },
            });
          }
        }
        break;
      }
      case "opportunitiesToPlay": {
        condition.isDeleted = false;
        condition.status = "active";
        condition.openTo = "Public"; //For events where "Invite Only" is selected, do not show this event in Opportunities to Play in mobile
        condition.eventMarketingStartDateTimezone = {
          $lte: new Date(updatedDate.split("T")[0] + "T23:59:59.641Z"),
        };
        condition.eventLateFeeRegistrationDeadlineTimezone = {
          $gte: new Date(updatedDate.split("T")[0] + "Z"),
        };

        getFilterSettings = req.route.path == "/getOfflineData/bucket1" ? null : await EventFilterPreferenceModel.findOne({
          otpFilter: true,
          userId: req.user.id,
        })
          .lean()
          .select(["filterPreferences"]);

        let genderCondition: mongoose.FilterQuery<any> = {};
        let gender: mongoose.FilterQuery<any>[] = [];
        getFilterSettings?.filterPreferences.map((filter: any) => {
          if (filter.name == "male" && filter.status == true) {
            gender.push({ $in: ["male", "$gender"] });
            genderCondition = {
              $expr: {
                $or: gender,
              },
            };
          }

          if (filter.name == "female" && filter.status == true) {
            gender.push({ $in: ["female", "$gender"] });
            genderCondition = {
              $expr: {
                $or: gender,
              },
            };
          }

          if (filter.name == "league" && filter.status == true)
            eventTypeAry.push("league", "League");

          if (filter.name == "clinic" && filter.status == true)
            eventTypeAry.push("clinic", "Clinic");

          if (filter.name == "camp" && filter.status == true)
            eventTypeAry.push("camp", "Camp");

          if (filter.name == "tournament" && filter.status == true)
            eventTypeAry.push("tournament", "Tournament");

          if (filter.name == "individual" && filter.status == true)
            formatAry.push("individual", "Individual");

          if (filter.name == "team" && filter.status == true)
            formatAry.push("team", "Team");

          if (filter.name == "distance" && filter.status == true)
            staffDistance = getFilterSettings
              ? getFilterSettings.filterPreferences[8].value
              : 0;
        });

        if (eventTypeAry.length > 0) condition.eventType = { $in: eventTypeAry };

        if (formatAry.length > 0) condition.format = { $in: formatAry };

        let userCurrentSelectedTeam = await ProfileModel.findById(
          req.user.id
        ).select(["selectedTeam"]);

        if (req.route.path == "/getOfflineData/bucket1") {
          userCurrentSelectedTeam.selectedTeam = req.query.teamId;
        }
        //registered
        if (req.query.filter == "registered") {
          delete condition.openTo;
          delete condition.eventMarketingStartDateTimezone;
          delete condition.eventLateFeeRegistrationDeadlineTimezone;
        }
        pipeline = [
          {
            $match: { ...condition },
          },
          {
            $match: { ...genderCondition },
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
                    team: new mongoose.Types.ObjectId(
                      userCurrentSelectedTeam.selectedTeam
                    ),
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $match: { ...registerCondition },
          },
          ...endStages
        ];
        break;
      }
      default: {
        let genderCondition: mongoose.FilterQuery<any> = {};
        let gender: mongoose.FilterQuery<any>[] = [];
        getFilterSettings?.filterPreferences.map((filter: any) => {
          if (filter.name == "male" && filter.status == true) {
            gender.push({ $in: ["male", "$gender"] });
            genderCondition = {
              $expr: {
                $or: gender,
              },
            };
          }

          if (filter.name == "female" && filter.status == true) {
            gender.push({ $in: ["female", "$gender"] });
            genderCondition = {
              $expr: {
                $or: gender,
              },
            };
          }
          if (filter.name == "league" && filter.status == true)
            eventTypeAry.push("league", "League");

          if (filter.name == "clinic" && filter.status == true)
            eventTypeAry.push("clinic", "Clinic");

          if (filter.name == "camp" && filter.status == true)
            eventTypeAry.push("camp", "Camp");

          if (filter.name == "tournament" && filter.status == true)
            eventTypeAry.push("tournament", "Tournament");

          if (filter.name == "individual" && filter.status == true)
            formatAry.push("individual", "Individual");

          if (filter.name == "team" && filter.status == true)
            formatAry.push("team", "Team");
        });

        condition.isDeleted = false;
        condition.status = "active";

        if (eventTypeAry.length > 0) condition.eventType = { $in: eventTypeAry };

        if (formatAry.length > 0) condition.format = { $in: formatAry };

        if (req.query.teamId)
          condition.teamsId = {
            $nin: [new mongoose.Types.ObjectId(req.query.teamId as string)],
          };
        // added teamId for listing
        let userCurrentSelectedTeam = await ProfileModel.findById(
          req.user.id
        ).select(["selectedTeam"]);

        if (req.route.path == "/getOfflineData/bucket1") {
          userCurrentSelectedTeam.selectedTeam = req.query.teamId;
        }
        pipeline = [
          {
            $match: { ...condition },
          },
          {
            $match: { ...genderCondition },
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
                    team: new mongoose.Types.ObjectId(
                      userCurrentSelectedTeam.selectedTeam
                    ),
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $match: { ...registerCondition },
          },
          ...endStages,
        ];
        break;
      }
    }
    result = await EventModel.aggregate(pipeline);
    result = result.map(modifiedParticipationEventResult);
    const data = {
      result,
      filterPreferences: getFilterSettings
        ? getFilterSettings.filterPreferences
        : [],
    };
    if (!result.length) {
      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "Events not found.",
          totalRecords: 0,
          data,
        };
      }
      return sendResponse(res, true, 200, "Events not found.", data);
    }

    const eventCount = result.length ? result[0].totalEvents : 0;
    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Opportunities event's list successfully.",
        totalRecords: eventCount,
        data,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Opportunities event's list successfully.",
      data,
      eventCount
    );
  } catch (error) {
    logger.error(
      `eventRegistration.controller.getAllOpportunitiesEvents: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method registerToOrganization
 * @param {objectId} inviteCode Invite code for the organization to add
 * @description     Looks up an organization by invite code and adds the
 *                  organization to the associated profile
 * @returns {Object}
 */
export const registerToOrganization = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // Confirm that an invite code has been provided
    if (!req.query.inviteCode) {
      return sendResponse(
        res,
        false,
        422,
        "No inviteCode query paramenter provided"
      );
    }

    // Retreive the organization matching the invite code
    // - Convert code to upperCase
    const organization = await OrganizationModel.findOne({
      inviteCode: (req.query.inviteCode as string).toUpperCase(),
    }).lean();
    if (!organization) {
      return sendResponse(res, false, 404, "Organization not found.");
    }

    // Retreive the profile matching the authenticated user
    const profile = await ProfileModel.findById(req.user.id).lean();
    if (!profile) {
      return sendResponse(res, false, 404, "User not found.");
    }

    const updateResults: any = await updateProfileRegisteredOrganizations(
      [profile],
      organization._id,
      "user registered with organization invite code"
    );

    if (updateResults[profile._id.toString()].success) {
      return sendResponse(
        res,
        true,
        200,
        updateResults[profile._id.toString()].message
      );
    } else {
      return sendResponse(
        res,
        false,
        422,
        updateResults[profile._id.toString()].message
      );
    }
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method getEventRegisterById
 * @param {objectId} id     Event Id to get Event data
 * @description             Get Event By Id from the application
 * @returns {Object}
 */
export const getEventRegisterById = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.inviteCode && !req.query.eventId)
      return sendResponse(res, false, 422, "Event id/invite code not empty.");

    if (req.query.inviteCode) {
      let checkEventByCode = await EventModel.find({
        inviteCode: req.query.inviteCode,
      }).lean();
      if (checkEventByCode.length > 0) {
        req.query.eventId = checkEventByCode[0]._id;
        const event = await EventModel.findOne({
          _id: checkEventByCode[0]._id,
        });
        if (!event) {
          return sendResponse(res, false, 404, "Event not found.");
        }
        let currentDate = new Date();
        let updatedDate: any = utcToZonedTime(
          currentDate,
          req.headers.timezone as string
        );
        if (
          // event.openTo !== "Invite only" || https://app.asana.com/0/1207268942974992/1208056097172921
          // event.status == "inactive" || https://app.asana.com/0/0/1208105538513777
          moment(event.registrationOpenDate).format("yyyy-MM-DD") >
          moment(updatedDate).format("yyyy-MM-DD") ||
          moment(event.eventLateFeeRegistrationDeadline).format(
            "yyyy-MM-DD"
          ) < moment(updatedDate).format("yyyy-MM-DD")
        ) {
          if (req.route.path == "/getOfflineData/bucket2") {
            return {
              data: {},
              validationError:
                "The registration window for this event is not open or is past.",
            };
          }
          return sendResponse(
            res,
            false,
            422,
            "The registration window for this event is not open or is past."
          );
        }
      } else {
        if (req.route.path == "/getOfflineData/bucket2") {
          return {
            status: false,
            statusCode: 422,
            errors:
              "Join code is not correct. Please contact your League Operator.",
            totalRecords: 0,
          };
        }
        return sendResponse(
          res,
          false,
          404,
          "Join code is not correct. Please contact your League Operator."
        );
      }
    }

    const getEvent = await EventModel.findById(req.query.eventId).lean();
    if (!getEvent) return sendResponse(res, false, 404, "Event not found.");

    let teamsArray: string[] = [],
      minRange,
      maxRange;
    let selectedZone = getEvent.timezone
      ? getEvent.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let currentDate = new Date();
    let updatedDate: any = utcToZonedTime(currentDate, selectedZone.value);
    const getTeamsByEvent = await EventRegistration.find({
      event: req.query.eventId,
    }).select(["team", "-_id"]);
    getTeamsByEvent?.map((team) => {
      teamsArray.push(team.team);
    });
    let currentRegisterDate = getTimeDateInGmt();

    // get all teamIds of profile
    const teamIds = await getProfileTeamIds(req.user?.id) || []

    const results = await EventModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.eventId as string),
        },
      },
      {
        $lookup: {
          from: "organizations",
          localField: "organizationid",
          foreignField: "_id",
          as: "organizationid",
          pipeline: [
            {
              $project: {
                nameOfOrganization: 1,
                contactEmail: 1,
                contactName: 1,
                contactPhoneNumber: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$organizationid",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "userId",
          pipeline: [
            {
              $lookup: {
                from: "profiles",
                localField: "defaultProfileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $project: {
                      name: { $concat: ["$firstName", " ", "$lastName"] },
                      email: 1,
                      phone: 1,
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
                name: { $ifNull: ["$profileData.name", ""] },
                email: { $ifNull: ["$email", ""] },
                phone: { $ifNull: ["$phone", ""] },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userId",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          name: 1,
          logo: 1,
          userId: {
            $ifNull: [
              "$userId",
              {
                _id: "",
                name: "",
                email: "",
              },
            ],
          },
          organizationid: 1,
          eventType: 1,
          startDate: 1,
          startDateTimezone: 1,
          endDate: 1,
          endDateTimezone: 1,
          standardPrice: 1,
          eventPerGameCosting: 1,
          eventShortDescription: 1,
          eventGeneralInfo: 1,
          skillLevel: 1,
          participation: 1,
          divisionBasedContent: {
            $cond: {
              if: {
                $eq: ["$participation.type", "grade"],
              },
              then: "Register your players/team for the division that represents their grade in the school year shown above.",
              else: "Register your players/team for the division that represents what age they were, or will be, at the time. of the date shown above.",
            },
          },
          registrationDeadline: 1,
          registrationDeadlineTimezone: 1,
          eventLateFeeRegistrationDeadline: 1,
          eventLateFeeRegistrationDeadlineTimezone: 1,
          registrationOpenDate: 1,
          registrationOpenDateTimezone: 1,
          locationDesc: 1,
          address: 1,
          city: 1,
          state: 1,
          location: 1,
          potentialDaysOfPlay: 1,
          gender: 1,
          format: 1,
          basePay: 1,
          isHiringEventStaff: 1,
          isHiringStaff: 1,
          refereeAdvDescription: 1,
          eventStaffAdvDescription: 1,
          eventRedirectionUrl: 1,
          minNumberOfGamesPerTeam: 1,
          blockoutsDates: 1,
          blockoutsDatesTimezone: 1,
          AAUcard: 1,
          additonalPricingInfo: 1,
          spectatorFee: 1,
          contactUsName: 1,
          contactUsEmail: 1,
          contactUsPhone: 1,
          eventStaffBasePay: 1,
          hideEventStaffBasePay: 1,
          hideBasePay: 1,
          creditCardPaymentLink: 1,
          spectatorRules: { $ifNull: ["$spectatorRules", ""] },
          participationRules: { $ifNull: ["$participationRules", ""] },
          gradeSchoolYear: { $ifNull: ["$gradeSchoolYear", ""] },
          cutOffDeadline: { $ifNull: ["$cutOffDeadline", ""] },
          paymentInstruction: { $ifNull: ["$paymentInstruction", ""] },
          grade: { $ifNull: ["$grade", ""] },
          "gameRules.periods": { $ifNull: ["$periods", ""] },
          "gameRules.periodLength": { $ifNull: ["$periodLength", 0] },
          "gameRules.freeThrows": { $ifNull: ["$freeThrows", ""] },
          "gameRules.variances": { $ifNull: ["$variances", ""] },
          "gameRules.timeouts": { $ifNull: ["$timeouts", ""] },
          "gameRules.fullTimeoutsPer": { $ifNull: ["$fullTimeoutsPer", 0] },
          "gameRules.thirtySecTimeoutsPer": {
            $ifNull: ["$thirtySecTimeoutsPer", 0],
          },
          "gameRules.timeoutsPerSpecific": {
            $ifNull: ["$timeoutsPerSpecific", ""],
          },
          "gameRules.fullTimeoutsPerSpecific": {
            $ifNull: ["$fullTimeoutsPerSpecific", 0],
          },
          "gameRules.thirtySecTimeoutsPerSpecific": {
            $ifNull: ["$thirtySecTimeoutsPerSpecific", 0],
          },
          "gameRules.clockStoppage": { $ifNull: ["$clockStoppage", ""] },
          "gameRules.halftimeLength": { $ifNull: ["$halftimeLength", 0] },
          "gameRules.shotClock": { $ifNull: ["$shotClock", ""] },
          "gameRules.foulingOut": { $ifNull: ["$foulingOut", 0] },
          "gameRules.variancesSec": { $ifNull: ["$variancesSec", ""] },
          "gameRules.fullCourtPress": { $ifNull: ["$fullCourtPress", ""] },
          "gameRules.technicalFouls": { $ifNull: ["$technicalFouls", ""] },
          "gameRules.coachRules": { $ifNull: ["$coachRules", ""] },
          "gameRules.forfeitRules": { $ifNull: ["$forfeitRules", ""] },
          "gameRules.otherRules": { $ifNull: ["$otherRules", ""] },
          "gameRules.freeThrowsDetails": {
            $ifNull: ["$freeThrowsDetails", ""],
          },
          minimumNumberPlayersToRegister: 1,
          allowBlockoutDates: { $ifNull: ["$allowBlockoutDates", true] },
          status: 1,
          lateRegistrationFee: { $ifNull: ["$lateRegistrationFee", 0] },
          teamsAllowToEnterDaysTheyCantPlay: {
            $ifNull: ["$teamsAllowToEnterDaysTheyCantPlay", false],
          },
          numberOfDaysTeamAllowRequestOff: {
            $ifNull: ["$numberOfDaysTeamAllowRequestOff", "none"],
          },
          exposeRegisterTeams: {
            $ifNull: ["$exposeRegisterTeams", currentRegisterDate],
          },
        },
      },
      ...registeredTeamCounts(teamIds)
    ]);

    const result = results.length ? results[0] : null;
    if (!result) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: false,
          statusCode: 404,
          errors: "No event found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, false, 404, "No event found.");
    }

    result.eventRegistrationStatus = "open";
    result.registration = true;
    result.isLate = false;

    if(moment(result.registrationOpenDate).format("YYYY-MM-DD") >
    moment(new Date(updatedDate)).format("YYYY-MM-DD") ) {
      result.eventRegistrationStatus = "notOpen";
    }

    if(moment(result.registrationDeadline).format("YYYY-MM-DD") <
    moment(new Date(updatedDate)).format("YYYY-MM-DD") &&
    moment(result.eventLateFeeRegistrationDeadline).format(
      "YYYY-MM-DD"
    ) < moment(new Date(updatedDate)).format("YYYY-MM-DD") ) {
      result.eventRegistrationStatus = "closed";
    }

    if (
      //changed because of zero timestamp moment gives 1 date behind
      moment(result.registrationOpenDate).format("YYYY-MM-DD") >
      moment(new Date(updatedDate)).format("YYYY-MM-DD") ||
      (moment(result.registrationDeadline).format("YYYY-MM-DD") <
        moment(new Date(updatedDate)).format("YYYY-MM-DD") &&
        moment(result.eventLateFeeRegistrationDeadline).format(
          "YYYY-MM-DD"
        ) < moment(new Date(updatedDate)).format("YYYY-MM-DD"))
    ) {
      result.registration = false;
    }
    if (
      moment(result.registrationDeadline).format("YYYY-MM-DD") <
      moment(updatedDate).format("YYYY-MM-DD")
    ) {
      result.isLate = true;
    }
    result.eventStaffBasePay = result.eventStaffBasePay
      ? result.eventStaffBasePay
      : 0;
    result.currentDate = currentDate;
    result.teamsIds = teamsArray;
    result.staffDetails = result.eventStaffAdvDescription
      ? result.eventStaffAdvDescription
      : "";
    result.minimumNumberPlayersToRegister =
      result.minimumNumberPlayersToRegister
        ? result.minimumNumberPlayersToRegister
        : 0;

    if (result.participation) {
      minRange = checkMinParticipationEvent(result);
      maxRange = checkMaxParticipationEvent(result);
    }
    result.participation.minRange = minRange;
    result.participation.maxRange = maxRange;
    let paymentMethods = await EventModel.findById(req.query.eventId)
      .select(["cash", "check", "venmo", "cc"])
      .lean();
    let payment = [];
    for (const property in paymentMethods) {
      if (property != "_id") {
        let obj = {
          name: property,
          status: paymentMethods[property],
        };
        payment.push(obj);
      }
    }
    result.payment = payment;
    result.refereeAdvDescription = result.refereeAdvDescription
      ? result.refereeAdvDescription
      : "";

    result.paymentInstruction = result.paymentInstruction
      ? result.paymentInstruction
      : "";
    result.eventStaffAdvDescription = result.eventStaffAdvDescription
      ? result.eventStaffAdvDescription
      : "";
    result.skillAllLevels = EVENT_SKILL_ALL_LEVELS;

    result.blockoutsDates = result.blockoutsDates ? result.blockoutsDates : [];
    result.additonalPricingInfo = result.additonalPricingInfo
      ? result.additonalPricingInfo
      : "";

    const playerReqPipeline = [
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.eventId as string),
        },
      },
      { $unwind: "$requirement" },
      {
        $match: {
          "requirement.role": "player",
        },
      },
      {
        $lookup: {
          from: "requirementsetups", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
          pipeline: [
            {
              $match: {
                name: { $ne: "" },
              },
            },
          ],
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $addFields: {
          "matchedRequirement.requiredWhen": {
            $ifNull: ["$requirement.requiredWhen", ""],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          playerRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          playerRequirement: 1,
        },
      },
    ];

    const coachReqPipeline = [
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.eventId as string),
        },
      },
      { $unwind: "$requirement" },
      {
        $match: {
          "requirement.role": "coach",
        },
      },
      {
        $lookup: {
          from: "requirementsetups", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
          pipeline: [
            {
              $match: {
                name: { $ne: "" },
              },
            },
          ],
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $addFields: {
          "matchedRequirement.requiredWhen": {
            $ifNull: ["$requirement.requiredWhen", ""],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          coachRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          coachRequirement: 1,
        },
      },
    ];

    const staffReqPipeline = [
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.eventId as string),
        },
      },
      { $unwind: "$requirement" },
      {
        $match: {
          "requirement.role": "staff",
        },
      },
      {
        $lookup: {
          from: "requirementsetups", // Replace with your actual requirements collection name
          localField: "requirement.requirementSetupId",
          foreignField: "_id",
          as: "matchedRequirement",
          pipeline: [
            {
              $match: {
                name: { $ne: "" },
              },
            },
          ],
        },
      },
      { $unwind: "$matchedRequirement" },
      {
        $addFields: {
          "matchedRequirement.requiredWhen": {
            $ifNull: ["$requirement.requiredWhen", ""],
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          staffRequirement: {
            $push: "$matchedRequirement",
          },
        },
      },
      {
        $project: {
          staffRequirement: 1,
        },
      },
    ];

    const playerRequirement = await EventModel.aggregate(playerReqPipeline);
    const coachRequirement = await EventModel.aggregate(coachReqPipeline);
    const staffRequirement = await EventModel.aggregate(staffReqPipeline);
    result.playerRequirement = playerRequirement[0]?.playerRequirement || [];
    result.coachRequirement = coachRequirement[0]?.coachRequirement || [];
    result.staffRequirement = staffRequirement[0]?.staffRequirement || [];

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Event detail fetch successfully.",
        totalRecords: 0,
        data: result,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Event detail fetch successfully.",
      result
    );
  } catch (error) {
    logger.error(
      `eventRegistration.controller.getEventRegisterById: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method getFilterPreferences
 * @description   Get user's filter preferences
 * @returns {result}
 */
export const getFilterPreferences = async (
  req: ValidatedRequest,
  res: Response
) => {
  try {
    let getFilterByUser;
    if (req.query.type == "gameStaff") {
      // if type is gameStaff then return gameStaff filters to get oppurtunity's
      //first checking if existing filter is present for requested user
      getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        isGameStaffFilter: true,
      }).lean();

      if (!getFilterByUser) {
        getFilterByUser = await EventFilterPreferenceModel.create({
          filterPreferences: EVENT_FILTER_FOR_GAME_STAFF,
          isGameStaffFilter: true,
          userId: req.user.id,
        });
      }
    } else if (req.query.type == "opportunitiesToPlay") {
      getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        otpFilter: true,
      }).lean();

      if (getFilterByUser && getFilterByUser.filterPreferences.length == 8) {
        let distanceFilter = {
          name: "distance",
          key: "distance",
          value: 0,
          status: true,
        };
        await EventFilterPreferenceModel.updateOne(
          {
            userId: req.user.id,
            otpFilter: true,
          },
          {
            $push: {
              filterPreferences: distanceFilter,
            },
          }
        );

        getFilterByUser = await EventFilterPreferenceModel.findOne({
          userId: req.user.id,
          otpFilter: true,
        }).lean();
      }
      if (!getFilterByUser) {
        getFilterByUser = await EventFilterPreferenceModel.create({
          filterPreferences: OTP_FILTER,
          userId: req.user.id,
          otpFilter: true,
        });
      }
    } else if (req.query.type == "opportunitiesToWork") {
      getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        otwFilter: true,
      }).lean();

      if (!getFilterByUser) {
        getFilterByUser = await EventFilterPreferenceModel.create({
          filterPreferences: OTW_FILTER,
          userId: req.user.id,
          otwFilter: true,
        });
      }
    } else {
      getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        isGameStaffFilter: false,
        otwFilter: false,
        otpFilter: false,
      }).lean();

      if (!getFilterByUser) {
        getFilterByUser = await EventFilterPreferenceModel.create({
          filterPreferences: EVENT_FILTER_DEFAULT,
          userId: req.user.id,
          isGameStaffFilter: false,
          otwFilter: false,
          otpFilter: false,
        });
      }
    }
    let result = getFilterByUser;

    return sendResponse(
      res,
      true,
      200,
      "Event filter preferences fetch successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
   * @method updateFilterPreferences
   * @description  Update user's filter preferences
   * @returns {message}
  }
*/
export const updateFilterPreferences = async (
  req: ValidatedRequest,
  res: Response
) => {
  try {
    if (req.query.type == "gameStaff") {
      const getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        isGameStaffFilter: true,
      }).lean();

      if (!getFilterByUser) {
        return sendResponse(res, false, 404, "User filters not found.");
      }

      await EventFilterPreferenceModel.findOneAndUpdate(
        { userId: req.user.id, isGameStaffFilter: true },
        { $set: req.body },
        { new: true }
      );
    } else if (req.query.type == "opportunitiesToPlay") {
      const getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        otpFilter: true,
      }).lean();

      if (!getFilterByUser) {
        return sendResponse(res, false, 404, "User filters not found.");
      }

      await EventFilterPreferenceModel.findOneAndUpdate(
        { userId: req.user.id, otpFilter: true },
        { $set: req.body },
        { new: true }
      );
    } else if (req.query.type == "opportunitiesToWork") {
      const getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        otwFilter: true,
      }).lean();

      if (!getFilterByUser) {
        return sendResponse(res, false, 404, "User filters not found.");
      }

      await EventFilterPreferenceModel.findOneAndUpdate(
        { userId: req.user.id, otwFilter: true },
        { $set: req.body },
        { new: true }
      );
    } else {
      const getFilterByUser = await EventFilterPreferenceModel.findOne({
        userId: req.user.id,
        isGameStaffFilter: false,
        otwFilter: false,
        otpFilter: false,
      }).lean();

      if (!getFilterByUser) {
        return sendResponse(res, false, 404, "User filters not found.");
      }

      await EventFilterPreferenceModel.findOneAndUpdate(
        {
          userId: req.user.id,
          isGameStaffFilter: false,
          otwFilter: false,
          otpFilter: false,
        },
        { $set: req.body },
        { new: true }
      );
    }

    return sendResponse(
      res,
      true,
      200,
      "Event filter preferences updated successfully."
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description              Get my register event's list
 */
export const getMyLeagues = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if ((req.query.limit as unknown as number) < 1) {
      req.query.limit = "500";
    }
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let condition: mongoose.FilterQuery<any> = {
      isDeleted: false,
      status: "active",
    };

    let myLeaguesCount = 0;
    let deafultAAU = await RequirementSetupModel.findOne({
      name: "AAU Number",
    }).select(["_id"]);
    let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let newStartDate = moment(updatedDate).add(15, "days");
    let newEndDate = moment(updatedDate).subtract(15, "days");
    // Type added as allLeagues to show listing in My Leagues section

    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team id required.");
    }
    let currentRegisterDate = getTimeDateInGmt();
    let checkIfVirtualTeam = await TeamModel.findById(req.query.teamId);
    const teamEventRegistrationPipeline = [{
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
        preserveNullAndEmptyArrays: req.query.type == "allLeagues",
      },
    },
    {
      $addFields: {
        teamName: checkIfVirtualTeam.name,
        landingPageData: {
          $ifNull: ["$landingPageContent", ""],
        },
      },
    },
    ]

    const sortSkipAndLimit = [
      {
        $addFields: {
          newstartDate: {
            $dateTrunc: {
              date: "$startDateTimezone",
              unit: "day",
            },
          },
          newendDate: {
            $dateTrunc: {
              date: "$endDateTimezone",
              unit: "day",
            },
          },
        }
      },
      {
        $sort: {
          newstartDate: 1,
          newendDate: 1,
        },
      },
      {
        $unset: ["newstartDate", "newendDate"],
      },
      totalCountStage,
      { $skip: skipData },
      { $limit: limit },
    ]

    const commonProjectFields = {
      name: 1,
      logo: 1,
      address: 1,
      city: 1,
      state: 1,
      zip: 1,
      gender: 1,
      eventType: 1,
      participation: 1,
      landingPageData: 1,
      totalEvents: 1,
      startDate: "$startDateTimezone",
      endDate: "$endDateTimezone",
      teamId: {
        $ifNull: ["$registrationData.team", ""],
      },
      sportData: { $ifNull: ["$sportData", {}] },
      exposeRegisterTeams: {
        $ifNull: ["$exposeRegisterTeams", currentRegisterDate],
      },
    }

    // get all teamIds of profile
    const teamIds = await getProfileTeamIds(req.user.id)
    let pipeline:any[] = [];
    // Querying for all available league events
    if (req.query.type && req.query.type == "allLeagues") {
      // Check if user has a Registered Opportunity list
      const getUser = await ProfileModel.findById(req.user.id).select(
        "registeredOrganizations"
      );
      if (!getUser) {
        return sendResponse(res, false, 404, "User not found.");
      }

      //  Potentially limit event queries by organization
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
          condition.organizationid = { $in: registeredOrganizationIds };
        }
      } else {
        // If the user has no registered organizations then we do not want to show any events yet
        // This filter will cause the event query to not return anything since it doesn't match the ID format
        condition.organizationid = "111111111111111111111111";
      }

      if (req.query.eventStatus && req.query.eventStatus == "past") {
        delete condition.status;
        condition.endDate = {
          $lt: new Date(
            utcToZonedTime(date, req.headers.timezone as string)
              .toISOString()
              .split("T")[0] + "z"
          ),
        };
      } else {
        condition.eventMarketingStartDateTimezone = {
          $lte: new Date(newStartDate.toString()),
        };

        condition.endDateTimezone = {
          $gte: new Date(newEndDate.toString()),
        };
      }

      condition.isAllLeagues = true;
      pipeline = [
        {
          $match: { ...condition },
        },
        ...teamEventRegistrationPipeline,
        ...sortSkipAndLimit,
        ...getSportData(),
        {
          $project: {
            ...commonProjectFields,
            teamName: {
              $ifNull: ["$registrationData.registeredName", "$teamName"],
            },
            allowPlayerProfilePictures: {
              $ifNull: ["$allowPlayerProfilePictures", true],
            },
            isAllLeagues: 1,
          },
        },
        ...registeredTeamCounts(teamIds)
      ];
    }else{
      condition.endDate = {
        $gte: new Date(newEndDate.toISOString().split("T")[0] + "z"),
      };
      if (req.query.eventStatus && req.query.eventStatus == "past") {
        condition.endDate = {
          $lt: new Date(
            utcToZonedTime(date, req.headers.timezone as string)
              .toISOString()
              .split("T")[0] + "z"
          ),
        };
        delete condition.status;
      }
      if (checkIfVirtualTeam.organizationAdded == true) {
        pipeline = [
          {
            $match: { ...condition },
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
                          $eq: [
                            "$staffId",
                            new mongoose.Types.ObjectId(req.user.id as string),
                          ],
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
            $addFields: {
              TeamName: checkIfVirtualTeam.name,
              landingPageData: {
                $ifNull: ["$landingPageContent", ""],
              },
            },
          },
          ...sortSkipAndLimit,
          ...getSportData(),
          {
            $project: {
              ...commonProjectFields,
              teamName: {
                $ifNull: ["$teamName", ""],
              },
            },
          },
          ...registeredTeamCounts(teamIds)
        ];
      } else {
        pipeline = [
          {
            $match: { ...condition },
          },
          ...teamEventRegistrationPipeline,
          ...sortSkipAndLimit,
          {
            $lookup: {
              from: "divisions",
              localField: "registrationData.division",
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
          {
            $unwind: {
              path: "$division",
            },
          },
          {
            $lookup: {
              from: "teamroles",
              let: {
                teamId: "$registrationData.team",
              },
              localField: "registrationData.team",
              foreignField: "teamId",
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$isDeleted", false],
                        },
                        {
                          $ne: ["$status", "Declined"],
                        },
                        {
                          $eq: ["$role", "player"],
                        },
                      ],
                    },
                  },
                },
                {
                  $lookup: {
                    from: "profiles",
                    localField: "profileId",
                    foreignField: "_id",
                    let: {
                      profile: "$profileId",
                    },
                    pipeline: [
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
                                as: "defaultAAU",
                                pipeline: [
                                  {
                                    $match: {
                                      name: "AAU Number",
                                    },
                                  },
                                ],
                              },
                            },
                            {
                              $unwind: {
                                path: "$defaultAAU",
                                preserveNullAndEmptyArrays: false,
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
                        $addFields: {
                          requirementData: {
                            $arrayElemAt: ["$requirementData", 0],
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
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $lookup: {
                    from: "requirements",
                    localField: "_id",
                    foreignField: "teamRoleId",
                    as: "teamRoleRequirementData",
                    pipeline: [
                      {
                        $lookup: {
                          from: "requirementsetups",
                          localField: "requirementTypeId",
                          foreignField: "_id",
                          as: "defaultAAU",
                          pipeline: [
                            {
                              $match: {
                                name: "AAU Number",
                              },
                            },
                          ],
                        },
                      },
                      {
                        $unwind: {
                          path: "$defaultAAU",
                          preserveNullAndEmptyArrays: false,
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
                  $addFields: {
                    teamRoleRequirementData: {
                      $arrayElemAt: ["$teamRoleRequirementData", 0],
                    },
                  },
                },
                {
                  $project: {
                    AAU: {
                      $ifNull: [
                        "$userData.requirementData.requirementBody",
                        {
                          $ifNull: [
                            "$teamRoleRequirementData.requirementBody",
                            "",
                          ],
                        },
                      ],
                    },
                  },
                },
                {
                  $match: {
                    AAU: "",
                  },
                },
              ],
              as: "allMembers",
            },
          },
          {
            $addFields: {
              isEventHasAAU: {
                $filter: {
                  input: "$requirement",
                  as: "req",
                  cond: {
                    $and: [
                      {
                        $eq: ["$$req.role", "player"],
                      },
                      {
                        $eq: ["$$req.requiredWhen", "At Registration"],
                      },
                      {
                        $eq: [
                          "$$req.requirementSetupId",
                          new mongoose.Types.ObjectId(deafultAAU?._id),
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
          {
            $addFields: {
              isEventHasAAUReq: {
                $size: "$isEventHasAAU",
              },
              isMemberHasPendingAAU: {
                $size: "$allMembers",
              },
            },
          },
          {
            $lookup: {
              from: "teams",
              localField: "registrationData.team",
              foreignField: "_id",
              as: "teamsInfo",
            },
          },
          {
            $unwind: {
              path: "$teamsInfo",
              preserveNullAndEmptyArrays: true,
            },
          },
          ...getSportData(),
          {
            $project: {
              ...commonProjectFields,
              teamName: {
                $ifNull: ["$registrationData.registeredName", "$teamsInfo.name"],
              },
              division: 1,
              allowPlayerProfilePictures: {
                $ifNull: ["$allowPlayerProfilePictures", true],
              },
              pendingAAU: {
                $cond: {
                  if: {
                    $and: [
                      {
                        $gt: ["$isEventHasAAUReq", 0],
                      },
                      {
                        $gt: ["$isMemberHasPendingAAU", 0],
                      },
                    ],
                  },
                  then: true,
                  else: false,
                },
              },
            },
          },
          ...registeredTeamCounts(teamIds)
        ];
      }
    }

    let result = await EventModel.aggregate(pipeline)
    //for pagination
    myLeaguesCount = result.length ? result[0].totalEvents : 0;

    result = result?.map(modifiedParticipationEventResult)
    if (result.length < 1) {
      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "Leagues not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 200, "Leagues not found.");
    }

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Leagues fetched successfully.",
        data: result,
        totalRecords: myLeaguesCount,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Leagues fetched successfully.",
      result,
      myLeaguesCount
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

export const getScheduleDetails = async (
  req: ValidatedRequest,
  res: Response
) => {
  try {
    let teamIds: mongoose.Types.ObjectId[] = [];
    const scheduleId = req.query.scheduleId;
    const getScheduleData = await GameSchedule.findById(scheduleId).lean();
    if (!getScheduleData)
      return sendResponse(res, false, 404, "Game schedule id not found.");

    const getScheduleDetails = await GameSchedule.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(scheduleId as string),
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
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
        $lookup: {
          from: "events",
          localField: "eventid",
          foreignField: "_id",
          as: "event",
          pipeline: [
            {
              $project: {
                name: 1,
                locationDesc: 1,
                centralLocation: 1,
                address: 1,
                city: 1,
                state: 1,
                zip: 1,
                location: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$event",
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
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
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
      {
        $project: {
          date: 1,
          timeslot: 1,
          teamData: 1,
          event: 1,
          courtid: 1,
          rsvp: { $literal: [] },
        },
      },
    ]);

    getScheduleDetails[0]?.teamData?.map((team: any) => {
      teamIds.push(team._id);
    });

    const teamOneMembers = await TeamRoleModel.find({
      teamId: teamIds[0],
      status: "Accepted",
    })
      .populate({ path: "profileId", select: ["name", "profileImage"] })
      .select(["role", "profileId"]);

    const teamTwoMembers = await TeamRoleModel.find({
      teamId: teamIds[1],
      status: "Accepted",
    })
      .populate({ path: "profileId", select: ["name", "profileImage"] })
      .select(["role", "profileId"]);

    const totalMembers = teamOneMembers.concat(teamTwoMembers);
    getScheduleDetails[0].rsvp = totalMembers;
    return sendResponse(
      res,
      true,
      200,
      "Schedule game fetched successfully.",
      getScheduleDetails[0]
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

export const updateAbbrevation = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const getEvents = await EventRegistration.find({
      isDeleted: false,
    })
      .lean()
      .populate({
        path: "division",
        select: ["gender", "level"],
      })
      .populate({ path: "team", select: ["name"] })
      .select(["team", "division"]);

    getEvents.map(async (event) => {
      let genderCharacter = "B",
        gender = "Male",
        teamNames = [],
        result,
        teamCharacters = "",
        level = "A";
      if (event.division) {
        if (
          event.division?.gender == "Female" ||
          event.division?.gender == "female"
        ) {
          gender = "Female";
          genderCharacter = "G";
        }
      }

      if (
        event.division?.level !== null &&
        event.division?.level !== undefined
      ) {
        level = event.division.level.charAt(0).toUpperCase();
      }

      teamNames = event.team?.name.split(" ");
      teamNames?.map((team: any) => {
        teamCharacters = teamCharacters.concat(team.charAt(0).toUpperCase());
      });
      result = genderCharacter.concat(level, teamCharacters);
      //update event registration
      await EventRegistration.updateOne(
        {
          _id: event._id,
        },
        {
          $set: {
            abbr: result,
            gender: gender,
          },
        }
      );
    });

    return sendResponse(res, true, 200, "Update successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const getSchedulesByVenueId = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let divisionCondition: mongoose.FilterQuery<any> = {
      isDelete: false,
    };
    req.query.gender == "Male" ? (divisionCondition.gender = "Male") : {};
    req.query.gender == "Female" ? (divisionCondition.gender = "Female") : {};
    let condition: mongoose.FilterQuery<any> = {
      venueid: new mongoose.Types.ObjectId(req.query.venueId as string),
      status: "published",
    };
    if (req.query.eventId) {
      condition.eventid = new mongoose.Types.ObjectId(
        req.query.eventId as string
      );
    }
    if (req.query.courtId) {
      condition.courtid = new mongoose.Types.ObjectId(
        req.query.courtId as string
      );
    }
    const pipeline: PipelineStage[] = [
      {
        $match: {
          ...condition,
        },
      },
      {
        $sort: {
          date: 1,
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
            eventId: "$eventid",
            teamId: "$teams.teamid",
          },
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            ...teamRegisteredName(),
            {
              $project: {
                name: {
                  $ifNull: ["$eventRegisterData.registeredName", "$name"],
                },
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
        $group: {
          _id: "$_id",
          teams: {
            $push: "$teams",
          },
          ...makeGroupFirst([
            "eventid",
            "pairname",
            "divisionid",
            "isGameCompleted",
            "date",
            "timeslot",
            "timestampDate",
            "timeslotTimestamp",
            "venueid",
            "courtid",
            "status",
            "autoschedule",
            "teamsDetails",
            "createdAt",
            "videoUrl",
            "videoUrlStatus",
            "updatedAt",
            "staffRequirementdetail",
            "isMobileCoachUpdatedScore",
            ...scheduleGamesModelExhibitionFields,
            ...scheduleGamesModelPlaceholderFields,
            ...scheduleGamesModelTournamentsFields,
          ]),
          sortTime: {
            $first: "$STARTIME",
          },
        },
      },
      ...lookupCalendarHistoryScoresStages,
      {
        $addFields: {
          "teams.selectedStatScores": {
            $ifNull: ["$calendarHistoryScores.teamsScores", []],
          },
          "teams.isMobileCoachUpdatedScore": "$isMobileCoachUpdatedScore",
          // We put the scheduleGames ID in two places.
          //
          // It is needed in teams.scheduleId because historically that's
          // where it's been, and the frontends are expecting to find it there
          // (even though this isn't a great place for it because it means
          // it's duplicated for both teams in the match).
          //
          // It is needed at the document level because it is possible for
          // a bracket game to have an empty teams array. In this case,
          // addBracketFieldsToGames below is going add placeholder teams,
          // and so it needs the scheduleId at that level so it has something
          // to copy.
          //
          // We can't just leave it in _id because that gets obliterated
          // later when we group this response datewise.
          scheduleId: "$_id",
          "teams.scheduleId": "$_id",
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "courtData",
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
          path: "$courtData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "divisionid",
          foreignField: "_id",
          as: "division",
          pipeline: [
            //check added for deleted division
            {
              $match: { ...divisionCondition },
            },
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
          path: "$division",
        },
      },
      ...lookupBracketStages,
      {
        $group: {
          _id: {
            date: "$date",
            timeslot: "$timeslot",
          },
          match: {
            $push: {
              ...makeProjectByFieldName([
                "scheduleId",
                "teams",
                "isGameCompleted",
                "courtData",
                "bracket",
                ...scheduleGamesModelPlaceholderFields,
                ...scheduleGamesModelTournamentsFields,
              ]),
              divisionName: "$division.divisionName",
              isHomeExhibition: { $ifNull: ["$isHomeExhibition", false] },
              isAwayExhibition: { $ifNull: ["$isAwayExhibition", false] },
            },
          },
          ...makeGroupFirst(["eventid", "timestampDate", "timeslotTimestamp"]),
          totalgames: {
            $sum: 1,
          },
        },
      },
      {
        $addFields: {
          STARTIME: {
            $function: {
              body: function (startTime: string) {
                if (startTime) {
                  const [time, modifier] = startTime.split(" ");

                  let hours: string | number = time.split(":")[0];

                  if (hours === "12" && modifier !== "pm") {
                    hours = "00";
                  }

                  if (modifier.toLowerCase() === "pm") {
                    if (hours === "12") {
                      hours = "12";
                    } else {
                      hours = parseInt(hours, 10) + 12;
                    }
                  }

                  return `${hours}`;
                }
              },
              args: ["$_id.timeslot"],
              lang: "js",
            },
          },
        },
      },
      {
        $sort: {
          STARTIME: 1,
        },
      },
      {
        $group: {
          _id: "$_id.date",
          matches: {
            $push: {
              pairs: "$match",
              timeSlot: "$_id.timeslot",
              startTimestamp: { $ifNull: ["$timeslotTimestamp", ""] },
              timeSlotTimeStamp: { $ifNull: ["$timeslotTimestamp", ""] },
            },
          },
          eventDateTimeStamp: {
            $first: { $ifNull: ["$timestampDate", ""] },
          },
          totalgames: {
            $sum: "$totalgames",
          },
          eventid: {
            $first: "$eventid",
          },
          STARTIME: {
            $first: "$STARTIME",
          },
        },
      },
      // {
      //   $set: {
      //     matches: {
      //       $sortArray: {
      //         input: "$matches",
      //         sortBy: { startTimestamp: 1 },
      //       },
      //     },
      //   },
      // },
      {
        $sort: {
          _id: 1,
        },
      },
    ];

    const allVenueSchedules = await GameSchedule.aggregate(pipeline);
    for (const schedule of allVenueSchedules) {
      schedule.matches = sortMatchesByTime(schedule.matches);
      for (const match of schedule.matches) {
        await addBracketFieldsToGames(match.pairs, {
          deleteBracketFieldAfterwards: true,
        });
      }
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Venue schedules fetched successfully.",
        totalRecords: 0,
        data: allVenueSchedules,
        from: "getSchedulesByVenueId",
        venueId: req.query.venueId,
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Venue schedules fetched successfully.",
      allVenueSchedules
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
export const updateAbbrevationByDivId = async (id: string) => {
  try {
    const getEvents = await EventRegistration.find({
      isDeleted: false,
      division: id,
    })
      .lean()
      .populate({
        path: "division",
        select: ["gender", "level"],
      })
      .populate({ path: "team", select: ["name"] })
      .select(["team", "division"]);

    getEvents.map(async (event) => {
      let genderCharacter = "B",
        gender = "Male",
        teamNames = [],
        result,
        teamCharacters = "",
        level = "A";
      if (event.division) {
        if (
          event.division?.gender == "Female" ||
          event.division?.gender == "female"
        ) {
          gender = "Female";
          genderCharacter = "G";
        }
      }

      if (
        event.division?.level !== null &&
        event.division?.level !== undefined
      ) {
        level = event.division.level.charAt(0).toUpperCase();
      }

      teamNames = event.team?.name.split(" ");
      teamNames?.map((team: string) => {
        teamCharacters = teamCharacters.concat(team.charAt(0).toUpperCase());
      });
      result = genderCharacter.concat(level, teamCharacters);
      //update event registration
      await EventRegistration.updateOne(
        {
          _id: event._id,
        },
        {
          $set: {
            abbr: result,
            gender: gender,
          },
        }
      );
    });
  } catch (error: any) {
    logger.error(error);
    throw new Error(error);
  }
};

export const updateRegisteredTeamName = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Team registaration id required.");
    }
    const getEventRegistration = await EventRegistration.findOne({
      _id: req.params.id,
    });
    if (!getEventRegistration) {
      return sendResponse(res, false, 404, "Event registaration found.");
    }
    getEventRegistration.registeredName = req.body.registeredName;
    await getEventRegistration.save();
    
    let event = await EventModel.findById(getEventRegistration.event)
      .select("startDateTimezone exposeRegisterTeamsSelection status name")
      .lean();
    await sendNameAnnouncement(event, getEventRegistration.team, req.body.registeredName)
    
    return sendResponse(
      res,
      true,
      200,
      "Event registration updated successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

function sortMatchesByTime(matches: any) {
  function compareTimeSlots(a: any, b: any) {
    const timeA = getTimeInMinutes(a.timeSlot);
    const timeB = getTimeInMinutes(b.timeSlot);

    return timeA - timeB;
  }

  function getTimeInMinutes(timeStr: string) {
    const [time, period] = timeStr.split(" ");
    const [hours, minutes] = time.split(":");
    let timeValue = parseInt(hours, 10) * 60 + parseInt(minutes, 10);

    if (period.toLowerCase() === "pm" && hours !== "12") {
      timeValue += 12 * 60;
    }
    return timeValue;
  }

  matches.sort(compareTimeSlots);

  return matches;
}

export const updateRegistrationDetails = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Team registaration id required.");
    }
    const getEventRegistration = await EventRegistration.findOne({
      _id: req.params.id,
    });

    if (!getEventRegistration) {
      return sendResponse(res, false, 404, "Event registaration not found.");
    }

    if (
      req.body.coach &&
      !(await TeamRoleModel.findOne({ _id: req.body.coach, role: "coach" }))
    ) {
      return sendResponse(res, false, 404, "Coach not found.");
    }

    const registrationDetails = {
      paymentNotes: req.body.paymentNotes,
      coachNotes: req.body.coachNotes,
      coach: req.body.coach,
      players: req.body.players,
    };

    await EventRegistration.findByIdAndUpdate(
      req.params.id,
      registrationDetails
    );
    return sendResponse(
      res,
      true,
      200,
      "Event registration updated successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const getTeamRegisterDetails = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { eventId, teamId } = req.query;

    if (!eventId || !teamId) {
      return sendResponse(res, false, 422, "Event id and team id is required.");
    }

    let currentDate = new Date();
    const getEvent = await EventModel.findById(eventId).lean();
    if (!getEvent) return sendResponse(res, false, 404, "Event not found.");

    let selectedZone = getEvent.timezone
      ? getEvent.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let updatedDate: any = utcToZonedTime(currentDate, selectedZone.value);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate =
      updatedDate +
      " " +
      selectedZone.label.substring(1, selectedZone.label.indexOf(")"));
    updatedDate = new Date(updatedDate).toISOString();

    const [getEventRegistration] = await EventRegistration.aggregate([
      {
        $match: {
          event: new mongoose.Types.ObjectId(eventId as string),
          team: new mongoose.Types.ObjectId(teamId as string),
        },
      },
      {
        $lookup: {
          from: "teams",
          let: { teamId: "$team" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$_id", "$$teamId"] },
              },
            },
            {
              $project: {
                _id: 1,
                name: 1,
              },
            },
          ],
          as: "team",
        },
      },
      {
        $unwind: "$team",
      },
      {
        $lookup: {
          from: "divisions",
          let: { divisionId: "$division" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$_id", "$$divisionId"] },
              },
            },
            {
              $project: {
                _id: 1,
                divisionName: 1,
                cost: 1,
                baseCost: 1,
              },
            },
          ],
          as: "division",
        },
      },
      {
        $unwind: "$division",
      },
      {
        $addFields: {
          paymentReportedDate: { $ifNull: ["$paymentReportedDate", ""] },
          paymentReportedDateTimezone: {
            $ifNull: ["$paymentReportedDateTimezone", ""],
          },
        },
      },
    ]);

    if (!getEventRegistration) {
      return sendResponse(res, false, 404, "Event registaration not found.");
    }

    getEventRegistration.isLate = false;

    getEventRegistration.lateFee = getEvent.lateRegistrationFee;

    if (
      moment(getEvent.registrationDeadlineTimezone).format("YYYY-MM-DD") <
      moment(updatedDate).format("YYYY-MM-DD")
    ) {
      getEventRegistration.isLate = true;
    }

    return sendResponse(
      res,
      true,
      200,
      "Event registration fetch successfully.",
      getEventRegistration
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const allLeagueIds = async (req: ValidatedRequest) => {
  let array: string[] = [];
  try {
    let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    const registeredLeagues = await EventRegistration.aggregate([
      {
        $match: {
          isDeleted:false,
          ...(req.body?.teamIds.length > 0
            ? { team: { $in: req.body.teamIds } }
            : {}),
        },
      },
      {
        $group: {
          _id: "$event",
        },
      },
      {
        $project: {
          eventId: "$_id",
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
              $project: {
                _id: 1,
                endDate: 1,
              },
            },
          ],
        },
      },
      {
        $match: {
          eventData: { $ne: [] },
        },
      },
      {
        $unwind: {
          path: "$eventData",
        },
      },
      {
        $project: {
          endDate: "$eventData.endDate",
          eventId: 1,
        },
      },
    ]);

    let filterMyLeagues = registeredLeagues.filter((eventData) => {
      if (
        new Date(updatedDate) <= eventData.endDate ||
        eventData.endDate >=
        new Date(new Date().getTime() - 15 * 24 * 60 * 60 * 1000)
      ) {
        return eventData;
      }
    });

    for (let event of filterMyLeagues) {
      array.push(event.eventId.toString());
    }

    return array;
  } catch (error) {
    logger.error(error);
    return array;
  }
};

const registeredTeamCounts = (teamIds: string[]) => {
  return [{
    $lookup: {
      as: "registeredTeams",
      from: "eventregistrations",
      foreignField: "event",
      localField: "_id",
      pipeline: [
        {
          $match: {
            isDeleted: false,
            team: { $in: teamIds }
          }
        }
      ]
    }
  },
  {
    $addFields: {
      registeredTeamsCount: {
        $size: "$registeredTeams"
      }
    }
  },
  {
    $unset: ["registeredTeams"]
  }]
}

const totalCountStage = {
  $setWindowFields: {
    output: {
      totalEvents: { $count: {} }
    }
  }
}

export const getStripeStatus = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  const eventId = req.params.eventId;
  const event = await EventModel.findById(eventId, {stripeId: 1})
  if (!event.stripeId) {
    return res.send({ paymentData: [] })
  }
  let hasMore = true;
  let pageCursor = null;
  const allPaymentData: {
    teamId: string,
    paymentStatus: string,
    amount: number,
    created: number,
    paymentId: string
  }[] = [];

  const query = `metadata['event']:'${eventId}'`
  const encodedQuery = encodeURIComponent(query)
  const url = `https://api.stripe.com/v1/payment_intents/search?query=${encodedQuery}`
  while (hasMore) {

    let pageUrl = url;
    if (pageCursor) {
      pageUrl = `${url}&page=${pageCursor}`
    }
    let stripeValue = await fetch(pageUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Stripe-Account': event.stripeId,
      }
    })
    let stripeData = await stripeValue.json() as any
    hasMore = stripeData.has_more
    pageCursor = stripeData.next_page
    stripeData.data.forEach((payment: any) => {
      const teamIds = JSON.parse(payment.metadata.teams)
      teamIds.forEach((teamId: string) => {
        allPaymentData.push({
          teamId,
          paymentStatus: payment.status,
          amount: payment.amount,
          created: payment.created,
          paymentId: payment.id
        })
      })
      return payment
    })
  }
  res.send({ paymentData: allPaymentData })
}
