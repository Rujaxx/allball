/* eslint-disable no-console */
/* eslint-disable no-prototype-builtins */
const AWS = require("aws-sdk");
const ExcelJs = require("exceljs");
const mongoose = require("mongoose");
const moment = require("moment");
const Stream = require("stream");

const SpecificRestrictionModel = require("./specificRestrictions.model");
const GeneralRestrictionModel = require("./generalRestriction.model");
const EventModel = require("../event/event.model").default;
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model").default;
const {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} = require("../schedulegames/schedulegames-model-helpers");
const DivisionModel = require("../division/division.model");
const VenueModel = require("../venue/venue.model").default;
const CourtModel = require("../court/court.model").default;
const TeamModel = require("../teams/team.model").default;
const RestrictionStatusModel = require("../schedulegames/restrictionmodule/restrictionStatus.model");
const StaffRequirementsModel = require("../schedulegames/staffRequirements.model");
const StaffLevelModel = require("../staff/staff.model");
const ManualSchedulerSettingsModel = require("./manualSchedulerSettings.model");
const AutoSchedulerSettingsModel = require("./autoSchedulerSettings.model");
const TeamRoleModel = require("../teams/teamRole.model").default;
const EventRegistrationModel =
  require("../eventRegistration/eventRegistration.model").default;
const VenueSortingModel = require("../venue/venueSorting.model").default;
const { sendResponse } = require("../../helpers/requestHandler.helper");
const RequirementSetupModel = require("../userDocument/requirementType.model");
const StaffShiftModel = require("../staff/staffShift.model").default;
const {
  makeGroupFirst,
  makeSimpleProject,
  makeSetArrayElem0,
} = require("../../../common/helpers/mongo-utils");
const {
  addBracketFieldsToGames,
  lookupBracketStages,
} = require("../../../common/modules/brackets/bracketLookups");
const {
  makeLookupOpponentsStages,
} = require("../../../common/modules/game/game.helper");
const {
  updateStaffRequirements,
  getDivisionStaffCount,
  staffScheduleData,
  getTeamsDetails,
  getDivisionData,
  getScheduledGamesData,
  teamBasedRestrictions,
} = require("../../helpers/scheduleMatch.helper");
const {
  checkPerWeekPerTeamMatch,
  perWeekRestriction,
  perWeekAssistantHepler,
  getPerWeekGames,
} = require("../../helpers/autofillPerWeekPerTeam.helper");
const {
  createPracticeGameInvitations,
} = require("../../helpers/createGameInvitations");
const {
  getNearestVenueByMinutesInTravel,
} = require("../../helpers/travelDistanceCalulation.helper");
const { staffShiftCounts } = require("../../helpers/staff.helper");
const { indexByProperty } = require("../../../common/helpers/dict-utils");
const { runWorker } = require("../../utils/runworker");
const {
  SPECIFIC_RESTRICTION_TYPES,
  SPECIFIC_OTHER_RESTRICTION_TYPES,
  upperTimeLimit,
  exportExcelHeader,
  WORKER_THREADS_HANDLER,
} = require("../../config/constants");
const { customRuleStatus } = require("../../helpers/customRule.helper");
const {
  gameWithoutPublishedDraftExists,
  latestEditCheckForPublishedDraft,
  addToGameHistory,
} = require("../../helpers/draftMode.helper");
const {
  checkClubSchoolName,
  schedulegameRestrictionsHelper,
} = require("../../helpers/schedulegamesRestrictions.helper");
const {
  incrementTimeSane,
  reduceTime,
  slotsCount,
  validTimeRange,
} = require("../../helpers/incrementTime");
const { addOneDayToDate } = require("../../helpers/dateTime.helper");

const logger = require("../../../../app-config/utills/winston.util");

const {
  S3_ACCESS_KEY,
  S3_BUCKET_REGION,
  S3_BUCKET,
  S3_SECRET_ACCESS_KEY,
} = require("../../config/s3.config");

AWS.config.update({
  accessKeyId: S3_ACCESS_KEY,
  secretAccessKey: S3_SECRET_ACCESS_KEY,
  region: S3_BUCKET_REGION,
});

const S3 = require("aws-sdk/clients/s3");
const s3 = new S3({
  accessKeyId: S3_ACCESS_KEY, // your AWS access id
  secretAccessKey: S3_SECRET_ACCESS_KEY, // your AWS access key
});

const { makeLookup } = require("../../../common/helpers/mongo-utils");
/**
 * @async
 * @function getTimeslots
 * @param {string} eventid
 * @param {Object} match
 * @param {Object} inputData
 * @param {Array} datesArray
 * @param {boolean} breakGsc
 * @param {Array} arrayOfRestrictions
 * @returns {Promise<boolean>}
 * @description  Checks venue and court related restrictions and fetched court availabilty
 */
const getTimeslots = async (
  eventid,
  match,
  inputData,
  datesArray,
  breakGsc = true,
  arrayOfRestrictions,
  sortDate = 1
) => {
  try {
    let { eventDetail, generalRestriction, availableCourts } = inputData;
    let event = eventDetail;
    let { gameDuration, potentialDaysOfPlay } = event;
    let divisionCheck = await DivisionModel.findById(match.division._id)
      .select("basedOn minAge maxAge")
      .lean();
    let homeTeam = match.teams[0]._id;
    let checkVenue = await SpecificRestrictionModel.find({
      event: eventid,
      restriction: "venueV2",
      teams: { $in: [match.teams[0]._id, match.teams[1]._id] },
      isDeleted: false,
      courtIds: { $ne: [] },
    })
      .select("courtIds")
      .lean();
    if (checkVenue.length > 0) {
      checkVenue = JSON.parse(JSON.stringify(checkVenue));
      let restrictionCourtIds = [];
      for (let single of checkVenue) {
        restrictionCourtIds = restrictionCourtIds.concat(single.courtIds);
      }
      restrictionCourtIds = new Set(restrictionCourtIds);
      if (restrictionCourtIds.size < 1) {
        throw new Error("No court.");
      }

      // Fetch available courts
      availableCourts = availableCourts.filter((x) => {
        if (restrictionCourtIds.has(x.courtId.toString())) {
          return x;
        }
      });
    }
    // if availableCourts are empty then return and choose different matchup
    if (availableCourts.length < 1) {
      throw new Error("No court.");
    }
    //  working here
    if (
      checkVenue.length < 1 &&
      generalRestriction.travel > 0 &&
      (breakGsc || arrayOfRestrictions.includes("travelWeightage"))
    ) {
      // check for first team
      availableCourts = await getNearestVenueByMinutesInTravel({
        teamCoordinates: match.teams[0].location.coordinates,
        venueLocation: availableCourts,
        minutes: generalRestriction.travel,
        autoScheduler: true,
      });
      if (availableCourts.length < 1) {
        return false;
      }
      // check for second team
      availableCourts = await getNearestVenueByMinutesInTravel({
        teamCoordinates: match.teams[1].location.coordinates,
        venueLocation: availableCourts,
        minutes: generalRestriction.travel,
        autoScheduler: true,
      });
      if (availableCourts.length < 1) {
        return false;
      }
    }
    if (sortDate === -1) {
      datesArray = datesArray.sort(
        (firstItem, secondItem) => secondItem.date - firstItem.date
      );
    }

    // adult divisions
    return await getDateAndDayArray(
      gameDuration,
      availableCourts,
      match,
      eventid,
      generalRestriction,
      homeTeam,
      divisionCheck,
      datesArray,
      potentialDaysOfPlay,
      breakGsc,
      arrayOfRestrictions
    );
  } catch (error) {
    logger.error("eventSchedule.getTimeslots: internal error", { error });
    if (!error.message.startsWith("No")) {
      console.log("getTimeslots", error);
    }
    return new Error(error.message);
  }
};

/**
 * @async
 * @function getDateAndDayArray
 * @param {string} gameDuration
 * @param {Array} availableCourts
 * @param {Object} match
 * @param {string} eventId
 * @param {Object} generalRestriction
 * @param {string} homeTeam
 * @param {Object} divisionCheck
 * @param {Array} datesArray
 * @param {boolean} breakGsc
 * @param {Array} arrayOfRestrictions
 * @returns {Promise<boolean>}
 * @description  Loops through dates array while checking blockout dates, datetime restriction.
 */
async function getDateAndDayArray(
  gameDuration,
  availableCourts,
  match,
  eventId,
  generalRestriction,
  homeTeam,
  divisionCheck,
  datesArray,
  potentialDaysOfPlay,
  breakGsc,
  arrayOfRestrictions
) {
  try {
    let flag = true;
    let dayBreak = true;
    let specificRestriction = false;
    let findDateTimeV2 = await SpecificRestrictionModel.find({
      event: eventId,
      restriction: "availabilityV2",
      teams: { $in: [match.teams[0]._id, match.teams[1]._id] },
      isDeleted: false,
    }).lean();
    // let reservedDates = [];
    let blockDates = [];
    if (findDateTimeV2.length > 0) {
      for (let item of findDateTimeV2) {
        if (item.specificDay.length > 0) {
          let dateTimeResCopy = JSON.parse(JSON.stringify(item.specificDay));
          for (let singleDate of dateTimeResCopy) {
            if (singleDate.available) {
              // even though its true but its not available on that date
              blockDates.push(singleDate.date);
            }
          }
          blockDates = blockDates.map((x) => x.split("T")[0]);
        }
      }
    }
    blockDates = new Set(blockDates);
    if (blockDates.size > 0) {
      datesArray = datesArray.filter(
        (x) => !blockDates.has(x.prevDate.toISOString().split("T")[0])
      );
    }
    if (datesArray.length < 1) {
      throw new Error("Not in range.");
    }

    // same time same coach check
    let homeCoach = await TeamRoleModel.findOne({
      isDeleted: false,
      role: "coach",
      status: "Accepted",
      teamId: match.teams[0]._id,
    })
      .select("profileId")
      .lean();
    let homeTeamsArray = [];
    if (homeCoach?.profileId) {
      homeTeamsArray = await TeamRoleModel.find({
        isDeleted: false,
        role: "coach",
        status: "Accepted",
        profileId: homeCoach?.profileId,
      })
        .select("teamId")
        .lean();
      homeTeamsArray = homeTeamsArray.map((x) => x?.teamId);
    }

    let awayCoach = await TeamRoleModel.findOne({
      isDeleted: false,
      role: "coach",
      status: "Accepted",
      teamId: match.teams[1]._id,
    })
      .select("profileId")
      .lean();
    let awayTeamsArray = [];
    if (awayCoach?.profileId) {
      awayTeamsArray = await TeamRoleModel.find({
        isDeleted: false,
        role: "coach",
        status: "Accepted",
        profileId: awayCoach?.profileId,
      })
        .select("teamId")
        .lean();
      awayTeamsArray = awayTeamsArray.map((x) => x?.teamId);
    }
    let blockTeamsArray = homeTeamsArray.concat(awayTeamsArray);
    // let weekFlag = false;
    for (let x of datesArray) {
      specificRestriction = false;
      let prevDate = x.prevDate;
      let potentialDate = x.prevDate.toISOString().split("T")[0] + "z";
      let newDate = prevDate.toISOString().split("T")[0];

      if (!potentialDate.endsWith("z")) {
        potentialDate += "z";
      }
      // check if gameperweek is applied
      if (
        generalRestriction.gamesPerWeek &&
        // (breakGsc || arrayOfRestrictions.includes("gamesPerWeekWeightage")) &&
        generalRestriction.gamesPerWeek != 0
      ) {
        // if (weekFlag) {
        //   if (
        //     moment(newDate).format("ddd").toLowerCase() !==
        //     potentialDaysOfPlay[0].day
        //   ) {
        //     continue;
        //   }
        //   weekFlag = false;
        // }
        let checkWeekCounts = await checkPerWeekPerTeamMatch(
          potentialDate,
          eventId,
          [match.teams[0]._id, match.teams[1]._id],
          generalRestriction.gamesPerWeek
        );
        if (checkWeekCounts) {
          continue;
        }
      }
      let totalGames = await ScheduleGamesModel.find({
        date: new Date(potentialDate),
        "teams.teamid": { $in: [match.teams[0]._id, match.teams[1]._id] },
        eventid: eventId,
        isPracticeGame: false,
        isMoved: false,
      })
        .select("teams venueid")
        .lean();
      // check if gameperday is applied
      if (
        generalRestriction.gamesPerDay &&
        generalRestriction.gamesPerDay != 0
        // (breakGsc || arrayOfRestrictions.includes("gamesPerDayWeightage"))
      ) {
        let teamACounts = totalGames.filter(
          (game) =>
            game.teams[0].teamid.toString() === match.teams[0]._id ||
            game.teams[1].teamid.toString() === match.teams[0]._id
        );
        let teamBCounts = totalGames.filter(
          (game) =>
            game.teams[0].teamid.toString() === match.teams[1]._id ||
            game.teams[1].teamid.toString() === match.teams[1]._id
        );
        if (
          teamACounts.length >= generalRestriction.gamesPerDay ||
          teamBCounts.length >= generalRestriction.gamesPerDay
        ) {
          continue;
        }
      }
      let formatDayStartTime = moment(
        x.earliestStartTime.toString(),
        "hh:mm a"
      );
      let formatDayLastTime = moment(x.latestStartTime, "hh mm a");
      let lastTime = moment(formatDayLastTime).format("hh:mm a");
      let startTime = moment(formatDayStartTime).format("hh:mm a");
      let changeDay = false;
      for (let singleCourt of availableCourts) {
        if (totalGames.length > 0) {
          let sameDayVenueCheck = totalGames.some(
            (game) => game.venueid.toString() !== singleCourt.venueId.toString()
          );
          if (sameDayVenueCheck) {
            continue;
          }
        }

        for (let availableDay of singleCourt.availability) {
          if (availableDay.date.toISOString().split("T")[0] == newDate) {
            specificRestriction = false;

            if (!potentialDate.endsWith("z")) {
              potentialDate += "z";
            }

            // formating time limits
            let courtTimeRange = availableDay.time;
            let initialCourtTime = courtTimeRange.split("-")[0];
            let formatInitial = moment(initialCourtTime, "hh:mm a");
            let finalCourtTime = courtTimeRange.split("-")[1];
            let formatFinalCourtTime = moment(finalCourtTime, "hh:mm a");
            let newStartTime = startTime;
            // Compare and match the day start time with court start time
            while (moment(formatDayStartTime).isBefore(formatInitial)) {
              newStartTime = incrementTimeSane(newStartTime, gameDuration);
              formatDayStartTime = moment(newStartTime, "hh:mm a");
            }

            let newlastTime = lastTime;
            // Compare and match the day last time with court last time
            if (moment(formatFinalCourtTime).isBefore(formatDayLastTime)) {
              newlastTime = moment(formatFinalCourtTime).format("hh:mm a");
            }
            // check if last time exceeds start time
            let checkValid = validTimeRange(newStartTime, newlastTime);
            if (checkValid) {
              dayBreak = false;
              break;
            }

            let possibleSlotsCount = slotsCount(
              newStartTime,
              newlastTime,
              gameDuration
            );
            blockTeamsArray.push(match.teams[0]._id, match.teams[1]._id);
            let fetchSlotsBooked = await ScheduleGamesModel.find({
              date: new Date(potentialDate),
              eventid: eventId,
              $or: [
                { "teams.teamid": { $in: blockTeamsArray } },
                { courtid: singleCourt.courtId },
              ],
              isPracticeGame: false,
              isMoved: false,
            })
              .select("_id timeslot gridTimeSlot")
              .lean();
            let bookedSlots = fetchSlotsBooked.map((x) => x.gridTimeSlot);
            bookedSlots = new Set(bookedSlots);
            if (fetchSlotsBooked.length >= possibleSlotsCount) {
              dayBreak = false;
              break;
            }
            const timeSlot = await singleTimeslot(
              newStartTime,
              newlastTime,
              gameDuration,
              potentialDate,
              singleCourt.courtId,
              singleCourt.venueId,
              match,
              eventId,
              generalRestriction,
              homeTeam,
              divisionCheck,
              breakGsc,
              arrayOfRestrictions,
              {
                findDateTimeV2,
                blockTeamsArray,
              },
              bookedSlots
            );
            if (timeSlot.reason == "endTime") {
              break;
            }
            if (timeSlot.reason == "dayChange") {
              specificRestriction = timeSlot.specificRestriction;
              dayBreak = false;
              if (!timeSlot.flag) {
                flag = false;
              }
              break;
            }
            if (timeSlot === true) {
              flag = false;
              break;
            }
          }
        }

        if (!flag) {
          break;
        }

        if (!dayBreak) {
          continue;
        }
      }
      // }
      if (!flag) {
        return true;
      }
      if (changeDay) {
        continue;
      }
      if (!dayBreak) {
        continue;
      }
      // }
    }
    if (specificRestriction) {
      throw new Error("Not in range.");
    }
    return false;
  } catch (error) {
    logger.error(error);
    if (error.message != "Not in range.") {
      console.log("getDateAndDayArray", error);
    }
    throw error;
  }
}
/**
 * @async
 * @function singleTimeslot
 * @param {string} startTime
 * @param {string} lastTime
 * @param {string} gameDuration
 * @param {Date} date
 * @param {string} courtId
 * @param {string} venueId
 * @param {Object} match
 * @param {string} eventId
 * @param {Object} generalRestriction
 * @param {string} homeTeam
 * @param {Object} divisionCheck
 * @param {boolean} breakGsc
 * @param {Array} arrayOfRestrictions
 * @param {Array} findDateTimeRestrictionByTeam
 * @returns {Promise<boolean>}
 * @description  Checks the slotTime against all the restrictions that are related to timeslot of the match
 */
async function singleTimeslot(
  startTime,
  lastTime,
  gameDuration,
  date,
  courtId,
  venueId,
  match,
  eventId,
  generalRestriction,
  homeTeam,
  divisionCheck,
  breakGsc = true,
  arrayOfRestrictions,
  specificRestrictions = {},
  bookedSlots = []
) {
  try {
    // minor divisions
    if (!date.endsWith("z")) {
      date = date + "z";
    }
    // Check whether game timeslot exceeds last time slot for the day
    let inputTime = moment(startTime.toString(), "hh:mm a");
    let endTime = moment(lastTime.toString(), "hh:mm a");
    let upperLimit = moment(upperTimeLimit.toString(), "hh:mm a");
    if (moment(inputTime).isBefore(upperLimit)) {
      return { flag: false, reason: "dayChange" };
    }
    if (moment(inputTime).isSameOrAfter(endTime)) {
      return { flag: false, reason: "dayChange" };
    }
    let checkExistingSlots = bookedSlots.has(startTime);
    if (checkExistingSlots) {
      let timeSlot = incrementTimeSane(startTime, gameDuration);
      while (checkExistingSlots) {
        checkExistingSlots = bookedSlots.has(timeSlot);
        if (!checkExistingSlots) {
          startTime = timeSlot;
          break;
        }
        timeSlot = incrementTimeSane(timeSlot, gameDuration);
        let checkTimeslot = moment(timeSlot, "hh:mm a");
        if (moment(checkTimeslot).isBefore(upperLimit)) {
          return { flag: false, reason: "dayChange" };
        }
        if (moment(checkTimeslot).isSameOrAfter(endTime)) {
          return { flag: false, reason: "dayChange" };
        }
      }
    }
    let { findDateTimeV2, blockoutRestriction } = specificRestrictions;
    if (findDateTimeV2.length > 0) {
      for (let item of findDateTimeV2) {
        let dayFlag = true;
        let modifiedDate = new Date(date).toISOString().split("T")[0];
        let slotTime = moment(startTime.toString(), "hh:mm a");
        if (item.specificDay.length > 0) {
          for (let singleDate of item.specificDay) {
            let checkStartTime = moment(singleDate.startTime, "hh:mm a");
            let checkEndTime = moment(singleDate.endTime, "hh:mm a");
            singleDate.date = new Date(singleDate.date)
              .toISOString()
              .split("T")[0];
            let modifiedDate = new Date(date).toISOString().split("T")[0];
            if (
              moment(singleDate.date).format("YYYY-MM-DD") ==
              moment(modifiedDate).format("YYYY-MM-DD")
            ) {
              if (singleDate.available) {
                // even though its true but its not available on that dateFv
                return { flag: false, reason: "dayChange" };
              }
              if (
                slotTime.isSameOrAfter(checkEndTime) ||
                checkEndTime.isSameOrBefore(slotTime)
              ) {
                return { flag: false, reason: "dayChange" };
              }
              if (
                slotTime.isSameOrAfter(checkStartTime) &&
                slotTime.isSameOrBefore(checkEndTime)
              ) {
                dayFlag = false;
                continue;
              } else {
                let timeSlot = incrementTimeSane(startTime, gameDuration);
                return await singleTimeslot(
                  timeSlot,
                  lastTime,
                  gameDuration,
                  date,
                  courtId,
                  venueId,
                  match,
                  eventId,
                  generalRestriction,
                  homeTeam,
                  divisionCheck,
                  breakGsc,
                  arrayOfRestrictions,
                  specificRestrictions,
                  bookedSlots
                );
              }
            }
          }
        }

        if (item.standardAvailability.length > 0) {
          let dayMatched = false;
          let arrayOfDays = item.standardAvailability.map((x) => x.day);
          if (
            arrayOfDays.includes(
              moment(modifiedDate).format("ddd").toLowerCase()
            )
          ) {
            dayMatched = true;
          }
          if (!dayMatched && dayFlag) {
            return { flag: false, reason: "dayChange" };
          }
          for (let singleDate of item.standardAvailability) {
            let checkStartTime = moment(singleDate.startTime, "hh:mm a");
            let checkEndTime = moment(singleDate.endTime, "hh:mm a");
            if (
              singleDate.day ===
                moment(modifiedDate).format("ddd").toLowerCase() &&
              dayFlag
            ) {
              if (
                slotTime.isSameOrAfter(checkStartTime) &&
                slotTime.isSameOrBefore(checkEndTime)
              ) {
                continue;
              } else {
                let timeSlot = incrementTimeSane(startTime, gameDuration);

                return await singleTimeslot(
                  timeSlot,
                  lastTime,
                  gameDuration,
                  date,
                  courtId,
                  venueId,
                  match,
                  eventId,
                  generalRestriction,
                  homeTeam,
                  divisionCheck,
                  breakGsc,
                  arrayOfRestrictions,
                  specificRestrictions,
                  bookedSlots
                );
              }
            }
          }
        }
      }
    }
    checkExistingSlots = bookedSlots.has(startTime);
    if (checkExistingSlots) {
      let timeSlot = incrementTimeSane(startTime, gameDuration);
      while (checkExistingSlots) {
        checkExistingSlots = bookedSlots.has(timeSlot);
        if (!checkExistingSlots) {
          startTime = timeSlot;
          break;
        }
        timeSlot = incrementTimeSane(timeSlot, gameDuration);
        let checkTimeslot = moment(timeSlot, "hh:mm a");
        if (moment(checkTimeslot).isBefore(upperLimit)) {
          return { flag: false, reason: "dayChange" };
        }
        if (moment(checkTimeslot).isSameOrAfter(endTime)) {
          return { flag: false, reason: "dayChange" };
        }
      }
    }

    // blockOut restriction
    if (!blockoutRestriction) {
      blockoutRestriction = await SpecificRestrictionModel.find({
        event: eventId,
        restriction: "blockout",
        date: new Date(date),
        teams: { $in: [match.teams[0]._id, match.teams[1]._id] },
        isDeleted: false,
      }).lean();
      specificRestrictions.blockoutRestriction = blockoutRestriction;
    }
    // Check Blockout restriction
    if (blockoutRestriction.length > 0) {
      for (let single of blockoutRestriction) {
        let checkStartTime = moment(single.startTime, "hh:mm a");
        let checkEndTime = moment(single.endTime, "hh:mm a");
        let slotTime = moment(startTime.toString(), "hh:mm a");
        let endGameTime = incrementTimeSane(startTime.toString(), gameDuration);
        let endGameMoment = moment(endGameTime, "hh:mm a");
        // Check if slotTime:current time slot is in blocked time range then increment slotTime
        if (
          (slotTime.isSameOrAfter(checkStartTime) ||
            endGameMoment.isAfter(checkStartTime)) &&
          slotTime.isSameOrBefore(checkEndTime)
        ) {
          let timeSlot = incrementTimeSane(startTime, gameDuration);
          return await singleTimeslot(
            timeSlot,
            lastTime,
            gameDuration,
            date,
            courtId,
            venueId,
            match,
            eventId,
            generalRestriction,
            homeTeam,
            divisionCheck,
            breakGsc,
            arrayOfRestrictions,
            specificRestrictions,
            bookedSlots
          );
        }
      }
    }
    // Check whether game timeslot exceeds last time slot for the day
    inputTime = moment(startTime, "hh:mm a");
    endTime = moment(lastTime, "hh:mm a");
    if (moment(inputTime).isSameOrAfter(endTime)) {
      return { flag: false, reason: "dayChange" };
    }
    startTime = moment(inputTime).format("hh:mm a");
    lastTime = moment(endTime).format("hh:mm a");

    checkExistingSlots = bookedSlots.has(startTime);
    if (checkExistingSlots) {
      let timeSlot = incrementTimeSane(startTime, gameDuration);
      while (checkExistingSlots) {
        checkExistingSlots = bookedSlots.has(timeSlot);
        if (!checkExistingSlots) {
          startTime = timeSlot;
          break;
        }
        timeSlot = incrementTimeSane(timeSlot, gameDuration);
        let checkTimeslot = moment(timeSlot, "hh:mm a");
        if (moment(checkTimeslot).isBefore(upperLimit)) {
          return { flag: false, reason: "dayChange" };
        }
        if (moment(checkTimeslot).isSameOrAfter(endTime)) {
          return { flag: false, reason: "dayChange" };
        }
      }
    }

    const newGame = {
      date: date,
      timeslot: startTime,
      teams: [
        {
          teamid: match.teams[0]._id,
          home: homeTeam.toString() === match.teams[0]._id ? true : false,
        },
        {
          teamid: match.teams[1]._id,
          home: homeTeam.toString() === match.teams[1]._id ? true : false,
        },
      ],
      teamsArray: [match.teams[0]._id, match.teams[1]._id],
      eventid: eventId,
      autoschedule: true,
      divisionid: match.division._id,
      venueid: venueId,
      courtid: courtId,
      unscheduleid: match._id ? match._id : "",
      startTime: startTime,
      endTime: incrementTimeSane(startTime, gameDuration),
    };
    let homePair = newGame.teams[0].home
      ? match.teams[0].abbr
      : match.teams[1].abbr;
    let awayPair = !newGame.teams[0].home
      ? match.teams[0].abbr
      : match.teams[1].abbr;
    newGame.pairname =
      match.name.split(":")[0] + ":" + " " + homePair + " vs " + awayPair;
    // Check allowback to back game timeslot
    if (
      !generalRestriction.allowBackToBackOn &&
      (breakGsc || arrayOfRestrictions.includes("minimumTimeB2BWeightage")) &&
      blockoutRestriction.length < 1
    ) {
      let checkSlots = [];
      let nextTime = incrementTimeSane(startTime, gameDuration);
      let prevTime = reduceTime(startTime, gameDuration);
      checkSlots.push({ timeslot: nextTime });
      checkSlots.push({ timeslot: prevTime });
      let checkPrevious = await ScheduleGamesModel.findOne({
        date: new Date(date),
        $or: checkSlots,
        "teams.teamid": { $in: [match.teams[0]._id, match.teams[1]._id] },
        eventid: eventId,
        isPracticeGame: false,
        isMoved: false,
      })
        .select("_id")
        .lean();
      if (checkPrevious) {
        let timeSlot = incrementTimeSane(startTime, gameDuration);
        return await singleTimeslot(
          timeSlot,
          lastTime,
          gameDuration,
          date,
          courtId,
          venueId,
          match,
          eventId,
          generalRestriction,
          homeTeam,
          divisionCheck,
          breakGsc,
          arrayOfRestrictions,
          specificRestrictions,
          bookedSlots
        );
      }
    }
    // Check whether game timeslot exceeds last time slot for the day
    inputTime = moment(startTime.toString(), "hh:mm a");
    endTime = moment(lastTime.toString(), "hh:mm a");
    upperLimit = moment(upperTimeLimit.toString(), "hh:mm a");
    if (moment(inputTime).isBefore(upperLimit)) {
      return { flag: false, reason: "dayChange" };
    }
    if (moment(inputTime).isSameOrAfter(endTime)) {
      return { flag: false, reason: "dayChange" };
    }
    checkExistingSlots = bookedSlots.has(startTime);
    if (checkExistingSlots) {
      let timeSlot = incrementTimeSane(startTime, gameDuration);
      while (checkExistingSlots) {
        checkExistingSlots = bookedSlots.has(timeSlot);
        if (!checkExistingSlots) {
          startTime = timeSlot;
          break;
        }
        timeSlot = incrementTimeSane(timeSlot, gameDuration);
        let checkTimeslot = moment(timeSlot, "hh:mm a");
        if (moment(checkTimeslot).isBefore(upperLimit)) {
          return { flag: false, reason: "dayChange" };
        }
        if (moment(checkTimeslot).isSameOrAfter(endTime)) {
          return { flag: false, reason: "dayChange" };
        }
      }
    }
    let endCheck = incrementTimeSane(startTime, gameDuration);
    let endCheckTime = moment(endCheck, "hh:mm:a");
    if (moment(endCheckTime).isBefore(upperLimit)) {
      return { flag: false, reason: "dayChange" };
    }
    if (moment(endCheckTime).isAfter(endTime)) {
      return { flag: false, reason: "dayChange" };
    }

    let drop = await schedulematch(newGame);

    if (!drop) {
      let timeSlot = incrementTimeSane(startTime, gameDuration);
      return await singleTimeslot(
        timeSlot,
        lastTime,
        gameDuration,
        date,
        courtId,
        venueId,
        match,
        eventId,
        generalRestriction,
        homeTeam,
        divisionCheck,
        breakGsc,
        arrayOfRestrictions,
        specificRestrictions,
        bookedSlots
      );
    }
    return true;
  } catch (error) {
    logger.error("eventSchedule.controller.singleTimeslot: internal error", {
      error,
    });
    return new Error(error.message);
  }
}

/**
 * @async
 * @function schedulematch
 * @param {Object} input
 * @returns {Promise<boolean>}
 * @description Schedules match
 */
async function schedulematch(input) {
  try {
    let checkStaffRequirement = await staffScheduleData({
      date: input.date,
      courtid: input.courtid,
      eventid: input.eventid,
    });
    let event = await EventModel.findById(input.eventid)
      .select("gameDuration courtId")
      .lean();
    let { gameDuration } = event;
    input.gameDuration = gameDuration;
    let staffRequirementId, allotedStaffForSchedule;
    let createGameObj = JSON.parse(JSON.stringify(input));
    createGameObj.teams = input.teamsArray;
    let result = await gameWithoutPublishedDraftExists(createGameObj);
    if (!result) {
      createGameObj = await latestEditCheckForPublishedDraft(createGameObj);
      input = { ...createGameObj, ...input };
    }

    if (checkStaffRequirement) {
      await updateStaffRequirements(checkStaffRequirement._id);
      staffRequirementId = checkStaffRequirement._id;
      // update alloted staff to schedule
    } else {
      // insert staff requiirement data into model
      allotedStaffForSchedule = 0;
      let staffrequirementCount = await getDivisionStaffCount(input.divisionid);
      let obj = {
        eventid: input.eventid,
        staffrequiredcount: parseInt(staffrequirementCount.staffCount),
        refereecount: parseInt(staffrequirementCount.referees),
        scorekeepercount: parseInt(staffrequirementCount.statMgrs),
        clockmanagercount: parseInt(staffrequirementCount.clockMgrs),
        allotedstaff: allotedStaffForSchedule,
        courtid: input.courtid,
        venueid: input.venueid,
        date: input.date,
      };
      let staffrequirementData = await StaffRequirementsModel.create(obj);
      staffRequirementId = staffrequirementData._id;
    }
    input.staffRequirementdetail = staffRequirementId;
    // kept for reference
    // input.teams = [{ teamid: teamsArray[0].teamid,home:teamsArray[0].home }, { teamid: teamsArray[1].teamid,home:teamsArray[1].home }];
    // input.teams = input.homeTeams;
    let teamsArray = input.teamsArray;
    if (!result) {
      result = await ScheduleGamesModel.create(input);
    }
    await addToGameHistory(result);
    createPracticeGameInvitations([result]);
    let getGeneralRestricition = await GeneralRestrictionModel.findOne({
      event: input.eventid,
    }).lean();
    // get specific restrictions
    let getRestrictions = await SpecificRestrictionModel.aggregate([
      {
        $match: {
          isDeleted: false,
          event: mongoose.Types.ObjectId(input.eventid),
          $or: [
            { teams: { $in: [mongoose.Types.ObjectId(teamsArray[0])] } },
            { teams: { $in: [mongoose.Types.ObjectId(teamsArray[1])] } },
            {
              divisionHighestRatedCourt: {
                $elemMatch: {
                  division: mongoose.Types.ObjectId(input.divisionid),
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams",
          foreignField: "_id",
          as: "teamDetails",
          pipeline: [
            {
              $project: {
                name: 1,
              },
            },
          ],
        },
      },
    ]);
    let restrictionStatus = {};
    let arr = [];
    const gridView = "draft";
    const team1 = await TeamModel.findById(teamsArray[0])
      .select("address localSchoolName location name")
      .lean();
    const team2 = await TeamModel.findById(teamsArray[1])
      .select("address localSchoolName location name")
      .lean();
    let team1Name = await EventRegistrationModel.findOne({
      event: input.eventid,
      team: teamsArray[0],
    }).lean();
    let team2Name = await EventRegistrationModel.findOne({
      event: input.eventid,
      team: teamsArray[1],
    }).lean();
    if (!getGeneralRestricition.sameCityOn) {
      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        description: "Same city restriction.",
        restrictionid: getGeneralRestricition._id,
        status:
          team1.address.city.toLowerCase() != team2.address.city.toLowerCase()
            ? "pass"
            : "failed",
      };
      arr.push(restrictionStatus);
    }
    if (!getGeneralRestricition.sameOrganizationOn) {
      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        description: "Same organization restriction.",
        restrictionid: getGeneralRestricition._id,
        status: checkClubSchoolName(team1, team2) ? "pass" : "failed",
      };
      arr.push(restrictionStatus);
    }

    //  "Targeted numbers of games each team should play per day."
    if (
      getGeneralRestricition.gamesPerDay &&
      getGeneralRestricition.gamesPerDay != 0
    ) {
      let teamACounts = await ScheduleGamesModel.find({
        date: new Date(input.date),
        "teams.teamid": { $in: [teamsArray[0]] },
        eventid: input.eventid,
        isPracticeGame: false,
        isMoved: false,
      })
        .select("_id")
        .lean();
      let teamBCounts = await ScheduleGamesModel.find({
        date: new Date(input.date),
        "teams.teamid": { $in: [teamsArray[1]] },
        eventid: input.eventid,
        isPracticeGame: false,
        isMoved: false,
      })
        .select("_id")
        .lean();
      if (
        teamACounts.length > getGeneralRestricition.gamesPerDay ||
        teamBCounts.length > getGeneralRestricition.gamesPerDay
      ) {
        let schedIds = [];
        if (teamACounts.length > getGeneralRestricition.gamesPerDay) {
          for (let game of teamACounts) {
            schedIds.push(game._id);
          }
        }
        if (teamBCounts.length > getGeneralRestricition.gamesPerDay) {
          for (let game of teamBCounts) {
            schedIds.push(game._id);
          }
        }

        await RestrictionStatusModel.updateMany(
          {
            eventid: input.eventid,
            scheduleid: { $in: schedIds },
            restrictionid: getGeneralRestricition._id,
            gscCode: "perDay",
            overrideStatus: false,
            gridView,
          },
          {
            $set: {
              description:
                "Targeted numbers of games each team should play per day.",
              status: "failed",
            },
          }
        );
      }
      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        gscCode: "perDay",
        description: "Targeted numbers of games each team should play per day.",
        restrictionid: getGeneralRestricition._id,
        status:
          teamACounts.length > getGeneralRestricition.gamesPerDay ||
          teamBCounts.length > getGeneralRestricition.gamesPerDay
            ? "failed"
            : "pass",
        gridView,
      };
      arr.push(restrictionStatus);
    }
    // Targeted numbers of games each team should play per week.
    if (
      getGeneralRestricition.gamesPerWeek &&
      getGeneralRestricition.gamesPerWeek != 0
    ) {
      let weekStatus = await perWeekRestriction({
        givenDate: new Date(input.date),
        eventId: input.eventid,
        teamsData: teamsArray,
        perWeekPerTeamRestrictionCount: getGeneralRestricition.gamesPerWeek,
        condition: { isMoved: false },
      });
      if (weekStatus.pass) {
        let schedIds = [];
        for (let game of weekStatus.games) {
          schedIds.push(game._id);
        }
        await RestrictionStatusModel.updateMany(
          {
            eventid: input.eventid,
            scheduleid: { $in: schedIds },
            restrictionid: getGeneralRestricition._id,
            gscCode: "perWeek",
            overrideStatus: false,
            gridView,
          },
          {
            $set: {
              description:
                "Targeted numbers of games each team should play per week.",
              status: "failed",
            },
          }
        );
      }
      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        description:
          "Targeted numbers of games each team should play per week.",
        gscCode: "perWeek",
        restrictionid: getGeneralRestricition._id,
        status: weekStatus.pass ? "failed" : "pass",
        gridView,
      };
      arr.push(restrictionStatus);
    }
    if (!getGeneralRestricition.allowBackToBackOn) {
      let checkSlots = [];
      let nextTime = incrementTimeSane(input.timeslot, gameDuration);
      let prevTime = reduceTime(input.timeslot, gameDuration);
      checkSlots.push({ timeslot: nextTime });
      checkSlots.push({ timeslot: prevTime });
      let checkPrevious = await ScheduleGamesModel.find({
        date: new Date(input.date),
        $or: checkSlots,
        "teams.teamid": { $in: [teamsArray[0], teamsArray[1]] },
        eventid: input.eventid,
        isPracticeGame: false,
        isMoved: false,
      })
        .select("_id")
        .lean();
      if (checkPrevious.length > 0) {
        let schedIds = checkPrevious.map((x) => x._id);
        await RestrictionStatusModel.updateMany(
          {
            scheduleid: { $in: schedIds },
            restrictionid: getGeneralRestricition._id,
            gscCode: "b2bGsc",
            overrideStatus: false,
            gridView,
          },
          {
            $set: {
              description: `Allow teams to play back-to-back games.`,
              status: "failed",
            },
          }
        );
      }
      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        gscCode: "b2bGsc",
        description: `Allow teams to play back-to-back games.`,
        restrictionid: getGeneralRestricition._id,
        status: checkPrevious.length > 0 ? "failed" : "pass",
        gridView,
      };
      arr.push(restrictionStatus);
    }

    //  travel restriction
    if (getGeneralRestricition.travel > 0) {
      let allotedVenue = await VenueModel.findById(result.venueid)
        .select("venueLocation")
        .lean();
      // for team 1
      let travelPassed1 = await getNearestVenueByMinutesInTravel({
        teamCoordinates: team1.location.coordinates,
        venueLocation: [allotedVenue.venueLocation],
        minutes: getGeneralRestricition.travel,
      });

      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        description: `${
          team1Name.registeredName.charAt(0).toUpperCase() +
          team1Name.registeredName.slice(1)
        } travel restriction.`,
        restrictionid: getGeneralRestricition._id,
        status: travelPassed1.length > 0 ? "pass" : "failed",
      };
      arr.push(restrictionStatus);
      let travelPassed2 = await getNearestVenueByMinutesInTravel({
        teamCoordinates: team2.location.coordinates,
        venueLocation: [allotedVenue.venueLocation],
        minutes: getGeneralRestricition.travel,
      });

      restrictionStatus = {
        eventid: input.eventid,
        scheduleid: result._id,
        description: `${
          team2Name.registeredName.charAt(0).toUpperCase() +
          team2Name.registeredName.slice(1)
        } travel restriction.`,
        restrictionid: getGeneralRestricition._id,
        status: travelPassed2.length > 0 ? "pass" : "failed",
      };
      arr.push(restrictionStatus);
    }

    if (getRestrictions.length > 0) {
      getRestrictions = JSON.parse(JSON.stringify(getRestrictions));
      for (let item of getRestrictions) {
        // matchupV2 restriction
        if (item.restriction === "matchupsV2") {
          let commons = [];
          commons = item.teams.filter((x) => teamsArray.includes(x));
          let string = "";
          if (commons.length > 1) {
            string = `${team1Name.registeredName} and ${team2Name.registeredName} : Matchup custom rule.`;
          }
          if (commons.length == 1) {
            if (commons.includes(teamsArray[0])) {
              string = `${team1Name.registeredName} : Matchup custom rule.`;
            }
            if (commons.includes(teamsArray[1])) {
              string = `${team2Name.registeredName} : Matchup custom rule.`;
            }
          }
          let status =
            (item?.matchupAboveTeamIds.includes(teamsArray[0]) &&
              item?.matchupBelowTeamIds.includes(teamsArray[1])) ||
            (item?.matchupAboveTeamIds.includes(teamsArray[1]) &&
              item?.matchupBelowTeamIds.includes(teamsArray[0]));
          restrictionStatus = {
            eventid: input.eventid,
            scheduleid: result._id,
            description: string,
            restrictionid: item._id,
            status: status ? "failed" : "pass",
          };
          arr.push(restrictionStatus);
        }
        // venuev2
        if (item.restriction === "venueV2") {
          let commons = [];
          commons = item.teams.filter((x) => teamsArray.includes(x));
          if (item.courtIds.length > 0) {
            let string = "";
            if (commons.length > 1) {
              string = `${team1Name.registeredName} and ${team2Name.registeredName} : Venue and Courts custom rule.`;
            }
            if (commons.length == 1) {
              if (commons.includes(teamsArray[0])) {
                string = `${team1Name.registeredName} : Venue and Courts custom rule.`;
              }
              if (commons.includes(teamsArray[1])) {
                string = `${team2Name.registeredName} : Venue and Courts custom rule.`;
              }
            }
            let status = "pass";
            if (item.courtIds.length > 0) {
              if (!item.courtIds.includes(result.courtid.toString())) {
                status = "failed";
              }
            }
            restrictionStatus = {
              eventid: input.eventid,
              scheduleid: result._id,
              description: string,
              restrictionid: item._id,
              status: status,
            };
          }
          arr.push(restrictionStatus);
        }

        if (item.restriction === "availabilityV2") {
          let commons = [];
          commons = item.teams.filter((x) => teamsArray.includes(x));
          let string = "";
          if (commons.length > 1) {
            string = `${team1Name.registeredName} and ${team2Name.registeredName} : Availability custom rule.`;
          }
          if (commons.length == 1) {
            if (commons.includes(teamsArray[0])) {
              string = `${team1Name.registeredName} : Availability custom rule.`;
            }
            if (commons.includes(teamsArray[1])) {
              string = `${team2Name.registeredName} : Availability custom rule.`;
            }
          }
          let dayFlag = true;
          let modifiedDate = new Date(result.date).toISOString().split("T")[0];
          let slotTime = moment(result.startTime.toString(), "hh:mm a");
          if (item.specificDay.length > 0) {
            for (let singleDate of item.specificDay) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");
              singleDate.date = new Date(singleDate.date)
                .toISOString()
                .split("T")[0];
              if (
                moment(singleDate.date).format("YYYY-MM-DD") ==
                moment(modifiedDate).format("YYYY-MM-DD")
              ) {
                dayFlag = false;
                if (singleDate.available) {
                  // even though its true but its not available on that date
                  restrictionStatus = {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    description: string,
                    restrictionid: item._id,
                    status: "failed",
                  };
                  arr.push(restrictionStatus);
                  break;
                }
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime)
                ) {
                  restrictionStatus = {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    description: string,
                    restrictionid: item._id,
                    status: "pass",
                  };
                  arr.push(restrictionStatus);
                  break;
                } else {
                  restrictionStatus = {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    description: string,
                    restrictionid: item._id,
                    status: "failed",
                  };
                  arr.push(restrictionStatus);
                  break;
                }
              }
            }
          }
          if (item.standardAvailability.length > 0) {
            let dayMatched = false;
            let arrayOfDays = item.standardAvailability.map((x) => x.day);
            if (
              arrayOfDays.includes(
                moment(modifiedDate).format("ddd").toLowerCase()
              )
            ) {
              dayMatched = true;
            }
            if (!dayMatched && dayFlag) {
              restrictionStatus = {
                eventid: item.event,
                scheduleid: result._id,
                teamid: commons,
                description: string,
                restrictionid: item._id,
                status: "failed",
              };
              arr.push(restrictionStatus);
            }
            for (let singleDate of item.standardAvailability) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");
              if (
                singleDate.day ===
                  moment(modifiedDate).format("ddd").toLowerCase() &&
                dayFlag
              ) {
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime)
                ) {
                  restrictionStatus = {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    description: string,
                    restrictionid: item._id,
                    status: "pass",
                  };
                  arr.push(restrictionStatus);
                  break;
                } else {
                  restrictionStatus = {
                    eventid: item.event,
                    scheduleid: result._id,
                    teamid: commons,
                    description: string,
                    restrictionid: item._id,
                    status: "failed",
                  };
                  arr.push(restrictionStatus);
                  break;
                }
              }
            }
          } else {
            restrictionStatus = {
              eventid: item.event,
              scheduleid: result._id,
              teamid: commons,
              description: string,
              restrictionid: item._id,
              status: "failed",
            };
            arr.push(restrictionStatus);
          }
        }
      }
    }
    await RestrictionStatusModel.create(arr);
    return true;
  } catch (error) {
    logger.error("eventSchedule.controller.schedulematch: internal error", {
      error,
    });
    throw error;
  }
}

const addRestriction = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const check = await EventModel.findById(req.params.event).lean();
    if (!check) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    // for loop on data array of objects
    for (let it = 0; it < 1; it++) {
      req.validated.createdBy = req.user.id;
      req.validated.updatedBy = req.user.id;
      req.validated.event = req.params.event;
      if (
        (req.validated.data[it].date &&
          req.validated.data[it].date <
            new Date(check.startDate.toISOString().split("T")[0] + "Z")) ||
        req.validated.data[it].date > check.endDate
      ) {
        return sendResponse(
          res,
          true,
          400,
          "Date should be within event start date and end date."
        );
      }

      let newArray, teamsData;
      let teamsRestrictionData = [];
      let highestRatedCourts = [];
      let canContinue = false;
      let dateTimeLimitMessageBool = false;

      let conditions = {
        event: req.params.event,
        division: req.validated.data[it].division,
        restriction: req.validated.restriction,
        teams: { $in: req.validated.data[it].teams },
        isDeleted: false,
      };

      if (
        SPECIFIC_OTHER_RESTRICTION_TYPES.includes(req.validated.restriction)
      ) {
        if (req.validated.restriction == "team") {
          delete conditions.division;
          for (let z = 0; z < req.validated.data.length; z++) {
            teamsRestrictionData.push(...req.validated.data[z].teams);
          }
          conditions.teams = {
            $size: teamsRestrictionData.length,
            $all: teamsRestrictionData,
          };
        } else {
          conditions.teams = {
            $size: req.validated.data[it].teams.length,
            $all: req.validated.data[it].teams,
          };
        }
      }

      if (
        SPECIFIC_RESTRICTION_TYPES.includes(req.validated.restriction) &&
        (req.validated.restriction === "timeLimit" ||
          req.validated.restriction === "dateTime")
      ) {
        conditions = {
          event: req.params.event,
          division: req.validated.data[it].division,
          teams: { $in: req.validated.data[it].teams },
          $or: [{ restriction: "dateTime" }, { restriction: "timeLimit" }],
          isDeleted: false,
        };
        dateTimeLimitMessageBool = true;
      }

      if (
        SPECIFIC_RESTRICTION_TYPES.includes(req.validated.restriction) &&
        req.validated.restriction === "highestRatedCourt"
      ) {
        for (let z = 0; z < req.validated.data.length; z++) {
          highestRatedCourts.push(req.validated.data[z].division);
        }
        conditions = {
          event: req.params.event,
          restriction: req.validated.restriction,
          divisionHighestRatedCourt: {
            $elemMatch: { division: { $in: highestRatedCourts } },
          },
          isDeleted: false,
        };
      }
      let checkRestriction = await SpecificRestrictionModel.find(
        conditions
      ).lean();
      if (
        checkRestriction.length > 0 &&
        req.validated.restriction == "referees"
      ) {
        newArray = checkRestriction.map(function (t) {
          return t.teams;
        });
        let filteredTeamsDta = newArray.flat().filter(function (n) {
          return req.validated.data[it].teams.indexOf(n.toString()) !== -1;
        });

        teamsData = await TeamModel.find({
          _id: { $in: filteredTeamsDta },
        })
          .select("name")
          .lean();
      } else if (
        checkRestriction.length > 0 &&
        SPECIFIC_OTHER_RESTRICTION_TYPES.includes(req.validated.restriction)
      ) {
        return sendResponse(
          res,
          true,
          404,
          `Same teams combination is already added for ${req.validated.restriction} specific restriction.`
        );
      } else if (
        checkRestriction.length > 0 &&
        SPECIFIC_RESTRICTION_TYPES.includes(req.validated.restriction) &&
        req.validated.restriction != "higestRatedCourt"
      ) {
        if (
          req.validated.restriction === "dateTime" ||
          req.validated.restriction === "timeLimit"
        ) {
          newArray = checkRestriction.map(function (t) {
            return t.teams;
          });
          let filteredTeamsDta = newArray.flat().filter(function (n) {
            return req.validated.data[it].teams.indexOf(n.toString()) !== -1;
          });

          teamsData = await TeamModel.find({
            _id: { $in: filteredTeamsDta },
          })
            .select("name")
            .lean();

          canContinue = false;
        } else {
          return sendResponse(res, true, 404, `Division already added`);
        }
      } else {
        canContinue = true;
      }
      if (!canContinue) {
        let teamsName = "";
        if (teamsData.length > 1) {
          teamsName = ` ${teamsData.reduce(function (a, b) {
            return (a.name || a) + ", " + b.name;
          })}  already added in same restriction`;
          if (dateTimeLimitMessageBool) {
            teamsName = ` ${teamsData.reduce(function (a, b) {
              return (a.name || a) + ", " + b.name;
            })}  already added  in either Time Limit or Date Time restriction`;
          }
        } else {
          teamsName = ` ${teamsData[0].name}  already added in same restriction`;
          if (dateTimeLimitMessageBool) {
            teamsName = ` ${teamsData[0].name}   already added  in either Time Limit or Date Time restriction`;
          }
        }
        return sendResponse(res, true, 404, teamsName);
      }

      let findOneCondition = {
        event: req.params.event,
        division: req.validated.data[it].division,
        restriction: req.validated.restriction,
        teams: req.validated.data[it].teams,
      };

      let setData = { ...req.validated };
      let findteams = req.validated.data[it].teams
        ? req.validated.data[it].teams
        : [];
      if (req.validated.restriction == "team") {
        findOneCondition.teams = teamsRestrictionData;
        setData.teams = teamsRestrictionData;
        setData.teamRestrictionAcrossDiv = req.validated.data;
        findteams = teamsRestrictionData;
      }
      if (req.validated.restriction == "venue") {
        if (req.validated.data[it].hasOwnProperty("court")) {
          setData.venue = req.validated.data[it].venue;
          setData.court = req.validated.data[it].court;
        } else {
          setData.venue = req.validated.data[it].venue;
        }
      }
      if (req.validated.restriction == "games") {
        setData.gamesCountMin = req.validated.data[it].gamesCountMin;
        setData.gamesCountMax = req.validated.data[it].gamesCountMax;
      }

      if (req.validated.restriction == "dateTime") {
        setData.dateTime = req.body.data[it].dateTime;
      }

      if (req.validated.restriction == "referees") {
        setData.refereeLevel = req.validated.data[it].refereeLevel;
      }
      if (req.validated.restriction == "timeLimit") {
        setData.time = req.validated.data[it].time;
      }

      if (req.validated.restriction == "highestRatedCourt") {
        setData.divisionHighestRatedCourt = req.validated.data;
        setData.courtLevel = req.validated.data[0].courtLevel;
      }

      // update or insert restriction
      let restriction = await SpecificRestrictionModel.findOneAndUpdate(
        findOneCondition,
        { $set: setData, isDeleted: "false" },
        { new: true, upsert: true }
      ).lean();
      // check restriction dynamic red or green
      let findScheduledGames = await ScheduleGamesModel.find({
        eventid: req.params.event,
        $or: [
          { "teams.teamid": { $in: findteams } },
          { divisionid: { $in: highestRatedCourts } },
        ],
        isPracticeGame: false,
      }).lean();
      let findEvent = await EventModel.findById(req.params.event).lean();
      let restrictionStatus = {};
      let arr = [];
      if (findScheduledGames.length > 0) {
        let teamDetails = [];
        if (findteams.length > 0) {
          teamDetails = await TeamModel.find({
            _id: { $in: findteams },
          }).lean();
        }
        for (let game of findScheduledGames) {
          // Matchup Restriction
          if (req.validated.restriction === "matchup") {
            let teamsArray = [
              game.teams[0].teamid.toString(),
              game.teams[1].teamid.toString(),
            ];
            let commons = [];
            commons = findteams.filter((x) => teamsArray.includes(x));
            let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
              .lean()
              .select("name");
            let teamNames = [];
            for (let n of teamDetails) {
              if (matchupTeams[0]._id.toString() !== n._id.toString()) {
                teamNames.push(
                  n.name.charAt(0).toUpperCase() + n.name.slice(1)
                );
              }
            }
            let string = teamNames.join(", ");
            restrictionStatus = {
              eventid: req.params.event,
              scheduleid: game._id,
              description: `${
                matchupTeams[0].name.charAt(0).toUpperCase() +
                matchupTeams[0].name.slice(1)
              } : Don't Schedule selected teams in match-ups with ${string}.`,
              restrictionid: restriction._id,
              status:
                findteams.includes(game.teams[0].teamid.toString()) &&
                findteams.includes(game.teams[1].teamid.toString())
                  ? "failed"
                  : "pass",
            };
            arr.push(restrictionStatus);
          }
          // Date and Time restriction
          if (
            req.validated.restriction === "dateTime" &&
            restriction.dateTime != undefined
          ) {
            let teamsArray = [
              game.teams[0].teamid.toString(),
              game.teams[1].teamid.toString(),
            ];
            let commons = [];
            commons = findteams.filter((x) => teamsArray.includes(x));
            let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
              .lean()
              .select("name");
            if (restriction.dateTime.length > 0) {
              for (let singleDate of restriction.dateTime) {
                let slotTime = moment(game.startTime.toString(), "hh:mm a");
                let checkStartTime = moment(singleDate.startTime, "hh:mm a");
                let checkEndTime = moment(singleDate.endTime, "hh:mm a");

                let failFlag = true;
                singleDate.date = new Date(singleDate.date)
                  .toISOString()
                  .split("T")[0];
                let modifiedDate = new Date(game.date)
                  .toISOString()
                  .split("T")[0];
                if (moment(singleDate.date).isSame(moment(modifiedDate))) {
                  if (
                    slotTime.isSameOrAfter(checkStartTime) &&
                    slotTime.isSameOrBefore(checkEndTime)
                  ) {
                    failFlag = false;
                  }
                }
                if (!failFlag) {
                  await RestrictionStatusModel.updateMany(
                    {
                      restrictionid: restriction._id,
                      scheduleid: game._id,
                    },
                    {
                      $set: {
                        status: "pass",
                      },
                    }
                  );
                } else {
                  let passRestriction = await RestrictionStatusModel.findOne({
                    restrictionid: restriction._id,
                    scheduleid: game._id,
                    status: "pass",
                  }).lean();
                  if (passRestriction) {
                    failFlag = false;
                  }
                }

                let dateFormat = new Date(singleDate.date);

                dateFormat.setMinutes(
                  dateFormat.getMinutes() + dateFormat.getTimezoneOffset()
                );

                // Now we can use methods on the date obj without the timezone conversion

                let dateStr = moment(dateFormat).format("MM/DD/YYYY");
                let string = "";

                if (matchupTeams.length > 1) {
                  string = `Schedule selected teams: ${matchupTeams[0].name}, ${matchupTeams[1].name} on date : ${dateStr} on or between: ${singleDate.startTime} and ${singleDate.endTime}.`;
                }
                if (matchupTeams.length == 1) {
                  string = `Schedule selected teams: ${matchupTeams[0].name} on date : ${dateStr} on or between: ${singleDate.startTime} and ${singleDate.endTime}.`;
                }

                restrictionStatus = {
                  eventid: restriction.event,
                  scheduleid: game._id,
                  teamid: commons,
                  description: string,
                  restrictionid: restriction._id,
                  status: failFlag ? "failed" : "pass",
                };
                await RestrictionStatusModel.create(restrictionStatus);
              }
            }
          }
          // Team restriction
          if (req.validated.restriction === "team") {
            let scheduleGame = await ScheduleGamesModel.find({
              date: new Date(game.date),
              timeslot: game.timeslot,
              "teams.teamid": { $in: findteams },
              isPracticeGame: false,
            }).lean();
            let teamNames = [];
            for (let n of teamDetails) {
              teamNames.push(n.name);
            }
            let string = teamNames.join(", ");

            restrictionStatus = {
              eventid: req.params.event,
              scheduleid: game._id,
              description: `Don't Schedule selected teams: ${string} at the same time.`,
              restrictionid: restriction._id,
              status: scheduleGame.length < 2 ? "pass" : "failed",
            };
            arr.push(restrictionStatus);
          }
          //  venue court restriction
          if (req.validated.restriction === "venue") {
            let commons = [];
            commons = teamDetails.filter((x) =>
              findteams.includes(x._id.toString())
            );
            if (restriction.court) {
              let court = await CourtModel.findById(restriction.court)
                .populate("venueId")
                .lean()
                .select("courtName venueId");
              let string = `Schedule selected teams at ${court.venueId.venueName}, ${court.courtName}.`;
              // let commons = await TeamModel.find({ _id: { $in: commons } })
              //   .lean()
              //   .select("name");
              if (commons.length > 1) {
                string = `Schedule selected teams: ${commons[0].name}, ${commons[1].name} at ${court.venueId.venueName}, ${court.courtName}.`;
              }
              if (commons.length == 1) {
                string = `Schedule selected teams: ${commons[0].name} at ${court.venueId.venueName}, ${court.courtName}.`;
              }
              restrictionStatus = {
                eventid: req.validated.eventid,
                scheduleid: game._id,
                description: string,
                restrictionid: restriction._id,
                status:
                  game.courtid.toString() === restriction.court.toString()
                    ? "pass"
                    : "failed",
              };
            } else {
              let venue = await VenueModel.findById(restriction.venue)
                .lean()
                .select("venueName");
              let string = `Schedule selected teams at ${venue.venueName}.`;
              // let commons = await TeamModel.find({ _id: { $in: commons } })
              //   .lean()
              //   .select("name");
              if (commons.length > 1) {
                string = `Schedule selected teams: ${commons[0].name}, ${commons[1].name} at ${venue.venueName}.`;
              }
              if (commons.length == 1) {
                string = `Schedule selected teams: ${commons[0].name} at ${venue.venueName}.`;
              }
              restrictionStatus = {
                eventid: req.validated.eventid,
                scheduleid: game._id,
                description: string,
                restrictionid: restriction._id,
                status:
                  game.venueid.toString() === restriction.venue.toString()
                    ? "pass"
                    : "failed",
              };
            }
            arr.push(restrictionStatus);
          }

          // referee restrictions
          if (req.validated.restriction === "referees") {
            let level = parseInt(restriction.refereeLevel);
            let staffRequirement = await StaffRequirementsModel.findById(
              game.staffRequirementdetail
            );
            if (staffRequirement.referee.length > 0) {
              let staffid = staffRequirement.referee.map((x) => x.toString());

              let getUser = await StaffLevelModel.findOne({
                user: { $in: staffid },
                level: level,
                organizationid: findEvent.organizationid,
              }).lean();
              game = JSON.parse(JSON.stringify(game));
              restriction = await SpecificRestrictionModel.findById(
                restriction._id
              ).lean();
              restriction = JSON.parse(JSON.stringify(restriction));
              let teamsArray = [game.teams[0].teamid, game.teams[1].teamid];
              let commons = [];
              commons = restriction.teams.filter((x) => teamsArray.includes(x));
              let teamDetails = await TeamModel.find({
                _id: { $in: commons },
              })
                .select("name")
                .lean();
              let teamNames = [];
              for (let n of teamDetails) {
                teamNames.push(n.name);
              }
              let string = teamNames.join(", ");
              let status = "failed";
              if (getUser) {
                status = "pass";
              }
              restrictionStatus = {
                eventid: restriction.event,
                scheduleid: game._id,
                teamid: commons,
                description: `Referee of level ${level} should be alloted for given teams ${string}.`,
                restrictionid: restriction._id,
                status: status,
              };
              arr.push(restrictionStatus);
            }
          }

          if (req.validated.restriction === "timeLimit") {
            // Time Specific restriction
            let item = JSON.parse(JSON.stringify(restriction));
            let changeFormat = moment(item.time.toString(), "hh:mm a");
            let checkStart = moment(game.timeslot.toString(), "hh:mm a");
            item.time = moment(changeFormat).format("hh:mm a");
            let commons = [];
            commons = teamDetails.filter((x) =>
              findteams.includes(x._id.toString())
            );
            let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
              .lean()
              .select("name");
            let string = `The selected teams can never play before : ${item.time}.`;

            if (matchupTeams.length > 1) {
              string = `The selected teams: ${matchupTeams[0].name}, ${matchupTeams[1].name} can never play before : ${item.time}.`;
            }
            if (matchupTeams.length == 1) {
              string = `The selected teams: ${matchupTeams[0].name} can never play before : ${item.time}.`;
            }

            restrictionStatus = {
              eventid: item.event,
              scheduleid: game._id,
              teamid: commons,
              description: string,
              restrictionid: item._id,
              status: checkStart.isBefore(changeFormat) ? "failed" : "pass",
            };
            arr.push(restrictionStatus);
          }

          if (req.validated.restriction === "highestRatedCourt") {
            let status = "pass";
            if (
              setData.divisionHighestRatedCourt.filter(function (e) {
                return e.division.toString() === game.divisionid.toString();
              })
            ) {
              let team1 = await TeamModel.findById(game.teams[0].teamid)
                .select("name")
                .lean();
              let team2 = await TeamModel.findById(game.teams[1].teamid)
                .select("name")
                .lean();

              let courtRating = await CourtModel.findById(game.courtid)
                .lean()
                .select("courtRating");
              if (
                (courtRating.courtRating
                  ? parseInt(courtRating.courtRating)
                  : 0) < setData.courtLevel
              ) {
                status = "failed";
              }
              let string = `${
                team1.name.charAt(0).toUpperCase() + team1.name.slice(1)
              } & ${team2.name.charAt(0).toUpperCase() + team2.name.slice(1)}`;
              restrictionStatus = {
                eventid: req.params.event,
                scheduleid: game._id,
                description: `Schedule ${string} on courts level ${setData.courtLevel} or better.`,
                restrictionid: restriction._id,
                status: status,
              };
              arr.push(restrictionStatus);
            }
          }
        }
      }
      await RestrictionStatusModel.create(arr);
    }
    return sendResponse(
      res,
      true,
      200,
      "Schedule restriction added successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const getRestrictionByEventId = async (req, res) => {
  try {
    let condition = {
      isDeleted: false,
    };
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Event params is required.");
    }
    req.params.event
      ? (condition.event = mongoose.Types.ObjectId(req.params.event))
      : {};
    req.query.division
      ? (condition.division = mongoose.Types.ObjectId(req.query.division))
      : {};
    req.query.restriction
      ? (condition.restriction = {
          $regex: req.query.restriction,
          $options: "i",
        })
      : {};
    req.query.team
      ? (condition.teams = { $in: [mongoose.Types.ObjectId(req.query.team)] })
      : {};
    let filter = {};
    req.query.gender
      ? (filter.gender =
          req.query.gender.charAt(0).toUpperCase() + req.query.gender.slice(1))
      : {};
    let restrictions = await SpecificRestrictionModel.aggregate([
      {
        $match: condition,
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams",
          foreignField: "_id",
          as: "teams",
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
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetail",
          pipeline: [
            {
              $match: filter,
            },
            {
              $project: {
                gender: 1,
                divisionName: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "divisionHighestRatedCourt.division",
          foreignField: "_id",
          as: "divisionHighestRatedCourt",
          pipeline: [
            {
              $match: filter,
            },
            {
              $project: {
                gender: 1,
                divisionName: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venue",
          foreignField: "_id",
          as: "venueDetail",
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
        $lookup: {
          from: "courts",
          localField: "court",
          foreignField: "_id",
          as: "courtDetail",
          pipeline: [
            {
              $project: {
                courtName: 1,
              },
            },
          ],
        },
      },
      { $unwind: "$divisionDetail" },
      { $unwind: { path: "$venueDetail", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$courtDetail", preserveNullAndEmptyArrays: true } },
      { $sort: { createdAt: -1 } },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Schedule restriction found successfully.",
      restrictions,
      restrictions.length
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

const getRestrictionById = async (req, res) => {
  try {
    if (!req.params.id) {
      return sendResponse(
        res,
        false,
        422,
        "Specific restriction id params is required."
      );
    }
    let restriction = await SpecificRestrictionModel.findOne({
      _id: req.params.id,
      isDeleted: false,
    })
      .populate("teams", "name logo")
      .lean();
    if (!restriction) {
      return sendResponse(
        res,
        false,
        404,
        `Specific restriction with given ${req.params.id} not found.`
      );
    }
    return sendResponse(
      res,
      true,
      200,
      "Restriction found successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

const updateRestrictionById = async (req, res, next) => {
  try {
    if (!req.params.id) {
      return sendResponse(
        res,
        false,
        422,
        "Specific restriction id params is required."
      );
    }
    let restriction, newArray, teamsData;
    let teamsRestrictionData = [];
    let highestRatedCourts = [];
    let canContinue = false;
    let dateTimeLimitMessageBool = false;
    restriction = await SpecificRestrictionModel.findOne({
      _id: req.params.id,
      isDeleted: false,
    }).lean();

    if (!restriction) {
      return sendResponse(
        res,
        false,
        404,
        `Specific restriction with given ${req.params.id} not found.`
      );
    }

    let conditions = {
      division: req.body.division,
      event: restriction.event,
      restriction: req.body.restriction,
      teams: { $in: req.body.teams },
      isDeleted: false,
    };

    if (SPECIFIC_OTHER_RESTRICTION_TYPES.includes(req.body.restriction)) {
      if (req.body.restriction == "team") {
        delete conditions.division;
        for (let z = 0; z < req.body.data.length; z++) {
          teamsRestrictionData.push(...req.body.data[z].teams);
        }
        conditions.teams = {
          $size: teamsRestrictionData.length,
          $all: teamsRestrictionData,
        };
      } else {
        conditions.teams = {
          $size: req.body.teams.length,
          $all: req.body.teams,
        };
      }
      restriction = await SpecificRestrictionModel.find(conditions).lean();
      if (restriction.length > 0) {
        return sendResponse(
          res,
          true,
          404,
          `Same teams combination is already added for ${req.body.restriction} specific restriction`
        );
      } else {
        canContinue = true;
      }
    }

    if (SPECIFIC_RESTRICTION_TYPES.includes(req.body.restriction)) {
      if (
        req.body.restriction === "timeLimit" ||
        req.body.restriction === "dateTime"
      ) {
        conditions = {
          event: restriction.event,
          division: req.body.division,
          teams: { $in: req.body.teams },
          $or: [{ restriction: "dateTime" }, { restriction: "timeLimit" }],
          isDeleted: false,
        };
        dateTimeLimitMessageBool = true;
      }

      if (req.body.restriction === "highestRatedCourt") {
        for (let z = 0; z < req.body.data.length; z++) {
          highestRatedCourts.push(req.body.data[z].division);
        }
        conditions = {
          event: restriction.event,
          restriction: req.body.restriction,
          divisionHighestRatedCourt: {
            $elemMatch: { division: { $in: highestRatedCourts } },
          },
          isDeleted: false,
        };
      }
      let restrictions = await SpecificRestrictionModel.find(conditions).lean();
      if (restrictions.length > 0) {
        // check here if  teams are already added for same restriction type
        let filteredArray = restrictions.filter(function (n) {
          if (n._id.toString() != req.params.id.toString()) {
            // filter out for other restriction id
            return n;
          }
        });

        if (filteredArray.length > 0) {
          if (
            restrictions.length > 1 &&
            req.body.restriction === "highestRatedCourt"
          ) {
            return sendResponse(res, true, 404, `Division already added`);
          }

          // send teams name already added
          newArray = filteredArray.map(function (t) {
            return t.teams;
          });
          let filteredTeamsDta = newArray.flat().filter(function (n) {
            return req.body.teams.indexOf(n.toString()) !== -1;
          });
          teamsData = await TeamModel.find({
            _id: { $in: filteredTeamsDta },
          })
            .select("name")
            .lean();
        } else {
          canContinue = true;
        }
      } else {
        canContinue = true;
      }
    } else {
      canContinue = true;
    }

    if (!canContinue) {
      let teamsName = "";
      if (teamsData.length > 1) {
        teamsName = ` ${teamsData.reduce(function (a, b) {
          return (a.name || a) + ", " + b.name;
        })}  already added in same restriction`;
        if (dateTimeLimitMessageBool) {
          teamsName = ` ${teamsData.reduce(function (a, b) {
            return (a.name || a) + ", " + b.name;
          })}  already added  in either Time Limit or Date Time restriction`;
        }
      } else {
        teamsName = ` ${teamsData[0].name}  already added in same restriction`;
        if (dateTimeLimitMessageBool) {
          teamsName = ` ${teamsData[0].name} already added  in either Time Limit or Date Time restriction`;
        }
      }
      return sendResponse(res, true, 404, teamsName);
    }

    let findEvent = await EventModel.findById(restriction.event).lean();

    let setData = { ...req.body };
    if (req.body.restriction == "team") {
      setData.teams = teamsRestrictionData;
      setData.teamRestrictionAcrossDiv = req.body.data;
    }

    let condition = { $set: setData };
    if (req.body.restriction == "venue") {
      if (!req.body.hasOwnProperty("court")) {
        condition["$unset"] = { court: 1 };
      }
    }
    if (req.body.restriction == "highestRatedCourt") {
      setData.divisionHighestRatedCourt = req.body.data;
      setData.courtLevel = req.body.data[0].courtLevel;
    }
    restriction = await SpecificRestrictionModel.findByIdAndUpdate(
      req.params.id,
      condition,
      { new: true }
    )
      .populate("teams venue court division")
      .lean();
    let specificRestriction = await SpecificRestrictionModel.findById(
      req.params.id
    ).lean();
    await RestrictionStatusModel.deleteMany({
      restrictionid: specificRestriction._id,
    });
    let findScheduledGames = await ScheduleGamesModel.find({
      eventid: specificRestriction.event,
      $or: [
        { "teams.teamid": { $in: specificRestriction.teams } },
        { divisionid: { $in: highestRatedCourts } },
      ],
      isPracticeGame: false,
    }).lean();
    let restrictionStatus = {};
    let arr = [];
    if (findScheduledGames.length > 0) {
      let teamDetails = await TeamModel.find({
        _id: { $in: specificRestriction.teams },
      }).lean();
      for (let game of findScheduledGames) {
        specificRestriction = JSON.parse(JSON.stringify(specificRestriction));
        // Matchup Restriction
        if (specificRestriction.restriction === "matchup") {
          let teamsArray = [
            game.teams[0].teamid.toString(),
            game.teams[1].teamid.toString(),
          ];
          let commons = [];
          commons = req.body.teams.filter((x) => teamsArray.includes(x));
          let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
            .lean()
            .select("name");
          let teamNames = [];
          for (let n of teamDetails) {
            if (matchupTeams[0]._id.toString() !== n._id.toString()) {
              teamNames.push(n.name.charAt(0).toUpperCase() + n.name.slice(1));
            }
          }
          let string = teamNames.join(", ");

          restrictionStatus = {
            eventid: specificRestriction.event,
            scheduleid: game._id,
            description: `${
              matchupTeams[0].name.charAt(0).toUpperCase() +
              matchupTeams[0].name.slice(1)
            } : Don't Schedule selected teams in match-ups with ${string}.`,
            restrictionid: specificRestriction._id,
            status:
              specificRestriction.teams.includes(
                game.teams[0].teamid.toString()
              ) &&
              specificRestriction.teams.includes(
                game.teams[1].teamid.toString()
              )
                ? "failed"
                : "pass",
          };
          arr.push(restrictionStatus);
        }
        // Date and Time restriction
        if (
          restriction.restriction === "dateTime" &&
          restriction.dateTime != undefined
        ) {
          let teamsArray = [
            game.teams[0].teamid.toString(),
            game.teams[1].teamid.toString(),
          ];
          let commons = [];
          commons = req.body.teams.filter((x) => teamsArray.includes(x));
          let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
            .lean()
            .select("name");
          if (restriction.dateTime.length > 0) {
            for (let singleDate of restriction.dateTime) {
              let slotTime = moment(game.startTime.toString(), "hh:mm a");
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");

              let failFlag = true;
              singleDate.date = new Date(singleDate.date)
                .toISOString()
                .split("T")[0];
              let modifiedDate = new Date(game.date)
                .toISOString()
                .split("T")[0];
              if (moment(singleDate.date).isSame(moment(modifiedDate))) {
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime)
                ) {
                  failFlag = false;
                }
              }

              if (!failFlag) {
                await RestrictionStatusModel.updateMany(
                  {
                    restrictionid: restriction._id,
                    scheduleid: game._id,
                  },
                  {
                    $set: {
                      status: "pass",
                    },
                  }
                );
              } else {
                let passRestriction = await RestrictionStatusModel.findOne({
                  restrictionid: restriction._id,
                  scheduleid: game._id,
                  status: "pass",
                }).lean();
                if (passRestriction) {
                  failFlag = false;
                }
              }

              let dateFormat = new Date(singleDate.date);

              dateFormat.setMinutes(
                dateFormat.getMinutes() + dateFormat.getTimezoneOffset()
              );

              // Now we can use methods on the date obj without the timezone conversion

              let dateStr = moment(dateFormat).format("MM/DD/YYYY");
              let string = "";

              if (matchupTeams.length > 1) {
                string = `Schedule selected teams: ${matchupTeams[0].name}, ${matchupTeams[1].name} on date : ${dateStr} on or between: ${singleDate.startTime} and ${singleDate.endTime}.`;
              }
              if (matchupTeams.length == 1) {
                string = `Schedule selected teams: ${matchupTeams[0].name} on date : ${dateStr} on or between: ${singleDate.startTime} and ${singleDate.endTime}.`;
              }

              restrictionStatus = {
                eventid: restriction.event,
                scheduleid: game._id,
                teamid: commons,
                description: string,
                restrictionid: restriction._id,
                status: failFlag ? "failed" : "pass",
              };
              await RestrictionStatusModel.create(restrictionStatus);
            }
          }
        }
        // // Team restriction
        if (specificRestriction.restriction === "team") {
          let scheduleGame = await ScheduleGamesModel.find({
            date: new Date(game.date),
            timeslot: game.timeslot,
            "teams.teamid": { $in: specificRestriction.teams },
            isPracticeGame: false,
          }).lean();
          let teamNames = [];
          for (let n of teamDetails) {
            teamNames.push(n.name);
          }
          let string = teamNames.join(", ");

          restrictionStatus = {
            eventid: specificRestriction.event,
            scheduleid: game._id,
            description: `Don't Schedule selected teams: ${string} at the same time.`,
            restrictionid: specificRestriction._id,
            status: scheduleGame.length < 2 ? "pass" : "failed",
          };
          arr.push(restrictionStatus);
        }
        // //  venue court restriction
        if (specificRestriction.restriction === "venue") {
          let commons = [];
          commons = teamDetails.filter((x) =>
            specificRestriction.teams.includes(x._id.toString())
          );
          if (restriction.court) {
            let court = await CourtModel.findById(specificRestriction.court)
              .populate("venueId")
              .lean()
              .select("courtName venueId");
            let string = `Schedule selected teams at court : ${court.courtName}.`;
            if (commons.length > 1) {
              string = `Schedule selected teams: ${commons[0].name}, ${commons[1].name} at ${court.venueId.venueName}, ${court.courtName}.`;
            }
            if (commons.length == 1) {
              string = `Schedule selected teams: ${commons[0].name} at ${court.venueId.venueName}, ${court.courtName}.`;
            }
            restrictionStatus = {
              eventid: specificRestriction.event,
              scheduleid: game._id,
              description: string,
              restrictionid: specificRestriction._id,
              status:
                game.courtid.toString() === specificRestriction.court.toString()
                  ? "pass"
                  : "failed",
            };
          } else {
            let venue = await VenueModel.findById(specificRestriction.venue)
              .lean()
              .select("venueName");
            let string = `Schedule selected teams at ${venue.venueName}.`;
            // let commons = await TeamModel.find({ _id: { $in: commons } })
            //   .lean()
            //   .select("name");
            if (commons.length > 1) {
              string = `Schedule selected teams: ${commons[0].name}, ${commons[1].name} at ${venue.venueName}.`;
            }
            if (commons.length == 1) {
              string = `Schedule selected teams: ${commons[0].name} at ${venue.venueName}.`;
            }
            restrictionStatus = {
              eventid: specificRestriction.event,
              scheduleid: game._id,
              description: string,
              restrictionid: specificRestriction._id,
              status:
                game.venueid.toString() === specificRestriction.venue.toString()
                  ? "pass"
                  : "failed",
            };
          }
          arr.push(restrictionStatus);
        }

        if (specificRestriction.restriction === "referees") {
          let level = parseInt(specificRestriction.refereeLevel);
          let staffRequirement = await StaffRequirementsModel.findById(
            game.staffRequirementdetail
          ).lean();
          if (staffRequirement.referee.length > 0) {
            let staffid = staffRequirement.referee.map((x) => x.toString());
            let getUser = await StaffLevelModel.findOne({
              user: { $in: staffid },
              level: level,
              organizationid: findEvent.organizationid,
            }).lean();
            game = JSON.parse(JSON.stringify(game));
            restriction = await SpecificRestrictionModel.findById(
              restriction._id
            ).lean();
            restriction = JSON.parse(JSON.stringify(restriction));
            let teamsArray = [game.teams[0].teamid, game.teams[1].teamid];
            let commons = [];
            commons = restriction.teams.filter((x) => teamsArray.includes(x));
            let teamDetails = await TeamModel.find({
              _id: { $in: commons },
            })
              .select("name")
              .lean();
            let teamNames = [];
            for (let n of teamDetails) {
              teamNames.push(n.name);
            }
            let string = teamNames.join(", ");
            let status = "failed";
            if (getUser) {
              status = "pass";
            }
            restrictionStatus = {
              eventid: restriction.event,
              scheduleid: game._id,
              teamid: commons,
              description: `Referee of level ${level} should be alloted for given teams ${string}.`,
              restrictionid: restriction._id,
              status: status,
            };
            arr.push(restrictionStatus);
          }
        }
        if (specificRestriction.restriction === "timeLimit") {
          // Time Specific restriction
          let item = specificRestriction;
          let changeFormat = moment(item.time.toString(), "hh:mm a");
          let checkStart = moment(game.timeslot.toString(), "hh:mm a");
          item.time = moment(changeFormat).format("hh:mm a");
          let commons = [];
          commons = teamDetails.filter((x) =>
            specificRestriction.teams.includes(x._id.toString())
          );
          let matchupTeams = await TeamModel.find({ _id: { $in: commons } })
            .lean()
            .select("name");
          let string = `The selected teams can never play before : ${item.time}.`;

          if (matchupTeams.length > 1) {
            string = `The selected teams: ${matchupTeams[0].name}, ${matchupTeams[1].name} can never play before : ${item.time}.`;
          }
          if (matchupTeams.length == 1) {
            string = `The selected teams: ${matchupTeams[0].name} can never play before : ${item.time}.`;
          }

          restrictionStatus = {
            eventid: item.event,
            scheduleid: game._id,
            teamid: commons,
            description: string,
            restrictionid: item._id,
            status: checkStart.isBefore(changeFormat) ? "failed" : "pass",
          };
          arr.push(restrictionStatus);
        }

        if (specificRestriction.restriction === "highestRatedCourt") {
          let status = "pass";
          if (
            specificRestriction.divisionHighestRatedCourt.filter(function (e) {
              return e.division.toString() === game.divisionid.toString();
            })
          ) {
            let courtRating = await CourtModel.findById(game.courtid)
              .lean()
              .select("courtRating");
            if (
              (courtRating.courtRating
                ? parseInt(courtRating.courtRating)
                : 0) < specificRestriction.courtLevel
            ) {
              status = "failed";
            }

            let team1 = await TeamModel.findById(game.teams[0].teamid)
              .select("name")
              .lean();
            let team2 = await TeamModel.findById(game.teams[1].teamid)
              .select("name")
              .lean();
            let string = `${
              team1.name.charAt(0).toUpperCase() + team1.name.slice(1)
            } & ${team2.name.charAt(0).toUpperCase() + team2.name.slice(1)}`;
            restrictionStatus = {
              eventid: game.eventid,
              scheduleid: game._id,
              description: `Schedule ${string} on courts level ${specificRestriction.courtLevel} or better.`,
              restrictionid: specificRestriction._id,
              status: status,
            };
            arr.push(restrictionStatus);
          }
        }
      }
    }
    await RestrictionStatusModel.create(arr);
    return sendResponse(
      res,
      true,
      200,
      "Restriction updated successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const deleteRestrictionById = async (req, res) => {
  try {
    if (!req.params.id) {
      return sendResponse(
        res,
        false,
        422,
        "Specific restriction id params is required."
      );
    }
    let restriction = await SpecificRestrictionModel.findOne({
      _id: req.params.id,
      isDeleted: false,
    }).lean();
    if (!restriction) {
      return sendResponse(
        res,
        false,
        404,
        `Specific restriction with given ${req.params.id} not found.`
      );
    }
    restriction = await SpecificRestrictionModel.deleteOne({
      _id: req.params.id,
    }).lean();
    await RestrictionStatusModel.deleteMany({ restrictionid: req.params.id });
    return sendResponse(
      res,
      true,
      200,
      "Restriction deleted successfully.",
      []
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

const getGeneralRestrictionsByEventId = async (req, res) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Event params is required.");
    }

    let restriction = await GeneralRestrictionModel.findOne({
      event: req.params.event,
    }).lean();
    let getEvent = await EventModel.findById(req.params.event).lean();
    restriction.potentialDaysOfPlay = getEvent.potentialDaysOfPlay;
    restriction.blockoutsDates = getEvent.blockoutsDates;

    if (!restriction) {
      return sendResponse(res, true, 200, {});
    }

    return sendResponse(
      res,
      true,
      200,
      "General schedule restriction found successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

const addGeneralRestrictionsByEventId = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Event params is required.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;

    req.body.event = req.params.event;
    let oldRestriction = await GeneralRestrictionModel.findOne({
      event: req.params.event,
    }).lean();
    let restriction = await GeneralRestrictionModel.findOneAndUpdate(
      { event: req.params.event },
      { $set: req.body },
      { new: true, upsert: true }
    ).lean();

    if (!restriction) {
      return sendResponse(res, true, 200, {});
    }
    if (restriction.sameOrganizationOn) {
      await RestrictionStatusModel.deleteMany({
        restrictionid: restriction._id,
        description: "Same organization restriction.",
        overrideStatus: false,
      });
    }
    if (restriction.sameCityOn) {
      await RestrictionStatusModel.deleteMany({
        restrictionid: restriction._id,
        description: "Same city restriction.",
        overrideStatus: false,
      });
    }
    if (restriction.allowBackToBackOn) {
      await RestrictionStatusModel.deleteMany({
        restrictionid: restriction._id,
        gscCode: "b2bGsc",
        overrideStatus: false,
      });
    }
    if (restriction.travel == 0) {
      await RestrictionStatusModel.deleteMany({
        restrictionid: restriction._id,
        description: { $regex: "travel restriction" },
        overrideStatus: false,
      });
    }
    let restrictionChanged = false;
    if (oldRestriction) {
      const propertiesToCompare = [
        "sameCityOn",
        "sameOrganizationOn",
        "allowBackToBackOn",
        "travel",
        "gamesPerDay",
        "gamesPerWeek",
      ];
      propertiesToCompare.forEach((prop) => {
        if (oldRestriction[prop] != restriction[prop]) {
          restrictionChanged = true;
        }
      });
    }
    if (restrictionChanged) {
      const event = await EventModel.findById(req.params.event).lean();
      const gameDuration = event.gameDuration;

      const manualSettings = await ManualSchedulerSettingsModel.findOne({
        event: restriction.event,
      }).lean();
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
      const findScheduledGames = await ScheduleGamesModel.aggregate([
        {
          $match: {
            eventid: event._id,
            // condition added to check whether game has placeholder teams if yes then skip
            "teams.0.teamid": { $exists: true },
            "teams.1.teamid": { $exists: true },
          },
        },
        ...teamsPipeline,
        {
          $lookup: {
            from: "venues",
            localField: "venueid",
            foreignField: "_id",
            as: "allotedVenue",
          },
        },
        {
          $addFields: {
            allotedVenue: {
              $first: "$allotedVenue",
            },
          },
        },
        {
          $sort: {
            startTimestamp: -1,
          },
        },
      ]);
      if (findScheduledGames.length > 0) {
        const restrictionsArray = await RestrictionStatusModel.find({
          eventid: restriction.event,
        }).lean();
        const restrictionsByScheduleid = indexByProperty(
          restrictionsArray,
          (x) => x.scheduleid
        );
        const gamesByWeekforDate = {};
        const parsedScheduleGames = JSON.parse(
          JSON.stringify(findScheduledGames)
        );
        const restrictionUpdatePromises = [];
        for (let game of parsedScheduleGames) {
          const teamsArray = [
            game.teamsData[0]?._id,
            game.teamsData[1]?._id,
          ].filter(Boolean);

          if (teamsArray.length < 2) {
            continue;
          }
          if (!gamesByWeekforDate[game.date]) {
            gamesByWeekforDate[game.date] = getPerWeekGames({
              givenDate: game.date,
              totalScheduleGames: parsedScheduleGames,
            });
          }
          restrictionUpdatePromises.push(
            schedulegameRestrictionsHelper({
              eventid: restriction.event,
              gameDuration: gameDuration,
              result: game,
              team1: game.teamsData[0],
              team2: game.teamsData[1],
              teamsArray: [game.teamsData[0]._id, game.teamsData[1]._id],
              team1Reg: game.teamsData[0].eventregistrationData,
              team2Reg: game.teamsData[1].eventregistrationData,
              manualSettings,
              getGeneralRestricition: restriction,
              checkDefaultOnly: true,
              totalScheduleGames: gamesByWeekforDate[game.date],
              restrictionsArray: restrictionsByScheduleid[game._id],
            })
          );
        }
        Promise.allSettled(restrictionUpdatePromises).then();
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "General schedule restriction added successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  gridTimeSlots
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const gridTimeSlots = async (req, res, next) => {
  try {
    const { event, startDate, endDate } = req.params;
    let eventDetail = await EventModel.findOne({ _id: event }).lean();
    if (!eventDetail) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let courtIdArr = eventDetail.courtId;
    if (req.query.courts) {
      courtIdArr = req.query.courts.split(",");
      courtIdArr = courtIdArr.map((x) => mongoose.Types.ObjectId(x));
    }
    let result = [];
    if (req.body.match) {
      result = await getEventGrid({
        event,
        startDate,
        endDate,
        courtIdArr,
        eventDetail,
        match: req.body.match,
      });
      return sendResponse(
        res,
        true,
        200,
        "Scheduler timeslot grids fetched successfully.",
        result.datesArray,
        result.counter
      );
    }
    result = await getEventGrid({
      event,
      startDate,
      endDate,
      courtIdArr,
      eventDetail,
    });
    return sendResponse(
      res,
      true,
      200,
      "Scheduler timeslot grids fetched successfully.",
      result.datesArray,
      result.counter
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

const gridTimeCount = async (req, res, next) => {
  try {
    const { event, startDate, endDate } = req.params;
    let eventDetail = await EventModel.findOne({ _id: event }).lean();
    if (!eventDetail) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    eventDetail.gameDuration =
      parseInt(req.query.gridDuration) || eventDetail.gameDuration;
    let courtIdArr = eventDetail.courtId;
    if (req.query.courts) {
      courtIdArr = req.query.courts.split(",");
      courtIdArr = courtIdArr.map((x) => mongoose.Types.ObjectId(x));
    }
    let result = await getEventGrid({
      event,
      startDate,
      endDate,
      courtIdArr,
      eventDetail,
      gridCount: true,
    });

    let condition = {
      date: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
      eventid: mongoose.Types.ObjectId(event),
      isMoved: false,
    };
    let gameCounts = await ScheduleGamesModel.countDocuments({ ...condition });
    return sendResponse(
      res,
      true,
      200,
      "Scheduler timeslot grids count fetched successfully.",
      result.counter,
      gameCounts
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

let getEventGrid = async ({
  event,
  startDate,
  endDate,
  courtIdArr,
  eventDetail,
  match = {},
  gridCount = false,
}) => {
  try {
    let generalRestriction = await GeneralRestrictionModel.findOne({
      event: event,
    }).lean();
    let manualScheduleOn = false;
    let newGame = {};
    let getRestrictions = {};
    let totalScheduleGames = [];
    let teamsArray = [];
    let manualSettings = await ManualSchedulerSettingsModel.findOne({
      event: event,
    }).lean();
    if (!manualSettings) {
      manualSettings = await ManualSchedulerSettingsModel.create({
        event: event,
      });
    }
    let condition = {
      date: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
      organizationid: eventDetail.organizationid,
      courtid: { $in: courtIdArr },
    };
    const staffCondition = {
      ...condition,
      eventid: mongoose.Types.ObjectId(event),
    };
    const staffShiftCondition = {
      isDeleted: false,
      startDateTime: {
        $gte: new Date(startDate),
      },
      endDateTime: {
        $lt: addOneDayToDate(new Date(endDate)),
      },
      eventId: mongoose.Types.ObjectId(event),
      subvenueId: { $in: courtIdArr },
    };
    let allGames = [];
    let requirements = [];
    let staffShifts = [];
    let allGamesCopy = [];
    if (!gridCount) {
      allGames = await getGames({ condition });
      allGames = JSON.parse(JSON.stringify(allGames));
      allGamesCopy = JSON.parse(
        JSON.stringify(
          allGames.map((game) => {
            game.sameEvent = game.eventid.toString() === event;
            return game;
          })
        )
      );
      requirements = await StaffRequirementsModel.find(staffCondition).lean();
      staffShifts = await StaffShiftModel.find(staffShiftCondition).lean();
      staffShifts = JSON.parse(JSON.stringify(staffShifts));
      requirements = JSON.parse(JSON.stringify(requirements));
    }
    let homeCoach, awayCoach;
    if (Object.keys(match).length > 0) {
      manualScheduleOn = true;
      newGame = {
        teams: [
          {
            teamid: match.teams[0]._id,
            home: true,
            coordinates: match.teams[0].location.coordinates,
          },
          {
            teamid: match.teams[1]._id,
            home: false,
            coordinates: match.teams[1].location.coordinates,
          },
        ],
        teamsArray: [match.teams[0]._id, match.teams[1]._id],
        eventid: event,
        divisionid: match.division._id,
      };
      teamsArray = [match.teams[0]._id, match.teams[1]._id];
      homeCoach = await TeamRoleModel.findOne({
        isDeleted: false,
        role: "coach",
        status: "Accepted",
        teamId: match.teams[0]._id,
      })
        .select("profileId")
        .lean();
      let homeTeamsArray = [];
      if (homeCoach?.profileId) {
        homeTeamsArray = await TeamRoleModel.find({
          isDeleted: false,
          role: "coach",
          status: "Accepted",
          profileId: homeCoach?.profileId,
        })
          .select("teamId")
          .lean();
        homeTeamsArray = homeTeamsArray.map((x) => x?.teamId);
      }

      awayCoach = await TeamRoleModel.findOne({
        isDeleted: false,
        role: "coach",
        status: "Accepted",
        teamId: match.teams[1]._id,
      })
        .select("profileId")
        .lean();
      let awayTeamsArray = [];
      if (awayCoach?.profileId) {
        awayTeamsArray = await TeamRoleModel.find({
          isDeleted: false,
          role: "coach",
          status: "Accepted",
          profileId: awayCoach?.profileId,
        })
          .select("teamId")
          .lean();
        awayTeamsArray = awayTeamsArray.map((x) => x?.teamId);
      }
      let homePair = newGame.teams[0].home
        ? match.teams[0].abbr
        : match.teams[1].abbr;
      let awayPair = !newGame.teams[0].home
        ? match.teams[0].abbr
        : match.teams[1].abbr;
      newGame.pairname =
        match.name.split(":")[0] + ":" + " " + homePair + " vs " + awayPair;
      getRestrictions = await SpecificRestrictionModel.aggregate([
        {
          $match: {
            isDeleted: false,
            event: mongoose.Types.ObjectId(event),
            $or: [
              {
                teams: {
                  $in: [mongoose.Types.ObjectId(newGame.teamsArray[0])],
                },
              },
              {
                teams: {
                  $in: [mongoose.Types.ObjectId(newGame.teamsArray[1])],
                },
              },
              {
                divisionHighestRatedCourt: {
                  $elemMatch: {
                    division: mongoose.Types.ObjectId(newGame.divisionid),
                  },
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "teams",
            foreignField: "_id",
            as: "teamDetails",
            pipeline: [
              {
                $project: {
                  name: 1,
                },
              },
            ],
          },
        },
      ]);

      newGame.blockTeamsArray = homeTeamsArray.concat(awayTeamsArray);
      totalScheduleGames = await getScheduleGamesByEventId(event);
    }

    // get specific restrictions

    let fromdate = moment(startDate);
    let todate = moment(endDate);
    let prevDate;
    let potentialDaysOfPlay = eventDetail.potentialDaysOfPlay;
    let datesArray = [];
    let counter = 0;

    let fetchCourts = await CourtModel.aggregate([
      {
        $match: {
          _id: {
            $in: courtIdArr,
          },
        },
      },
      {
        $lookup: {
          from: "courtavailabilities",
          localField: "_id",
          foreignField: "courtId",
          as: "result",
          pipeline: [
            {
              $match: {
                organizationid: eventDetail.organizationid,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$result",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueId",
          foreignField: "_id",
          as: "venue",
          pipeline: [
            {
              $project: {
                name: "$venueName",
                createdAt: "$createdAt",
                location: "$venueLocation",
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venue",
        },
      },
      {
        $project: {
          name: "$courtName",
          rating: {
            $ifNull: ["$courtRating", 0],
          },
          venueName: "$venue.name",
          createdAt: "$venue.createdAt",
          venueLocation: "$venue.location",
          venueId: 1,
          id: "$_id",
          lastDroppedItem: null,
          datesAvailable: {
            $filter: {
              input: { $ifNull: ["$result.availability", []] },
              as: "reply",
              cond: {
                $and: [
                  {
                    $gte: ["$$reply.date", new Date(startDate)],
                  },
                  { $lte: ["$$reply.date", new Date(endDate)] },
                ],
              },
            },
          },
          courtSlotIsvisible: {
            $literal: false,
          },
          lastDroppedItemStaff: null,
          staffShifts: null,
          isVenueSelected: {
            $literal: false,
          },
          gamesOnGivenDate: [],
        },
      },
      {
        $set: {
          datesAvailable: {
            $sortArray: {
              input: "$datesAvailable",
              sortBy: { date: 1 },
            },
          },
        },
      },
    ]);
    let output = JSON.parse(JSON.stringify(fetchCourts));
    const gamesByDate = {};
    while (fromdate.isSameOrBefore(todate)) {
      let days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
      let potentialDate = fromdate.format("YYYY-MM-DD");
      fromdate.add(1, "days");
      prevDate = new Date(potentialDate);
      let modBlockouts = [];
      for (let blockoutdate of eventDetail.blockoutsDates) {
        let modded = blockoutdate.toISOString().split("T")[0];
        modBlockouts.push(modded);
      }
      let newDate = prevDate.toISOString().split("T")[0];
      if (modBlockouts.includes(newDate)) {
        continue;
      }
      if (!gamesByDate[JSON.stringify(prevDate)]) {
        gamesByDate[JSON.stringify(prevDate)] = allGames.filterpop((game) => {
          if (
            JSON.parse(JSON.stringify(prevDate)) ==
            JSON.parse(JSON.stringify(game.date))
          ) {
            return game;
          }
        });
      }
      let gameOfDay = gamesByDate[JSON.stringify(prevDate)];

      for (let potentialDay of potentialDaysOfPlay) {
        let iterate = 0;
        if (potentialDay.day === days[moment(newDate).format("d")]) {
          let availableCourts = await getModifiedCourtData(output, prevDate);
          if (iterate == 0) {
            availableCourts[0].lastDroppedItemStaff = null;
          }
          let order = JSON.parse(JSON.stringify(courtIdArr));
          availableCourts = JSON.parse(JSON.stringify(availableCourts));
          availableCourts.sort(function (a, b) {
            return order.indexOf(a.id) < order.indexOf(b.id) ? -1 : 1;
          });
          let formattedDate = moment(newDate).format("ddd MMM DD, YYYY");
          let timeslots = [];
          let formatDayStartTime = moment(
            potentialDay.earliestStartTime,
            "hh:mm a"
          );

          let formatDayLastTime = moment(
            potentialDay.latestStartTime,
            "hh:mm a"
          );
          let newStartTime = moment(
            potentialDay.earliestStartTime,
            "hh:mm a"
          ).format("hh:mm a");
          let sendDefaultRules = [];
          if (manualScheduleOn) {
            //  "Targeted numbers of games each team should play per day."
            if (
              generalRestriction.gamesPerDay &&
              generalRestriction.gamesPerDay > 0 &&
              manualSettings.gamesPerDayOn
            ) {
              let teamACounts = totalScheduleGames.filter((game) => {
                if (
                  JSON.stringify(new Date(game.date)) ==
                    JSON.stringify(new Date(newDate)) &&
                  (game.teams[0].teamid == teamsArray[0] ||
                    game.teams[1].teamid == teamsArray[0])
                ) {
                  return game;
                }
              });
              let teamBCounts = totalScheduleGames.filter((game) => {
                if (
                  JSON.stringify(new Date(game.date)) ==
                    JSON.stringify(new Date(newDate)) &&
                  (game.teams[0].teamid == teamsArray[1] ||
                    game.teams[1].teamid == teamsArray[1])
                ) {
                  return game;
                }
              });
              if (
                teamACounts.length >= generalRestriction.gamesPerDay ||
                teamBCounts.length >= generalRestriction.gamesPerDay
              ) {
                sendDefaultRules.push("gamesPerDay");
              }
            }

            //  Targeted numbers of games each team should play per week.
            if (
              generalRestriction.gamesPerWeek &&
              generalRestriction.gamesPerWeek !== 0 &&
              manualSettings.gamesPerWeekOn
            ) {
              let weekStatus = perWeekAssistantHepler({
                givenDate: new Date(newDate),
                teamsData: teamsArray,
                perWeekPerTeamRestrictionCount: generalRestriction.gamesPerWeek,
                totalScheduleGames,
                gridCheck: true,
                schedule: false,
              });

              if (weekStatus.pass) {
                sendDefaultRules.push("gamesPerWeekOn");
              }
            }
          }

          while (moment(formatDayStartTime).isBefore(formatDayLastTime)) {
            let upperLimit = moment(upperTimeLimit, "hh:mm a");
            if (moment(formatDayStartTime).isBefore(upperLimit)) {
              break;
            }
            // Important to deep copy the object
            let newAvl = JSON.parse(JSON.stringify(availableCourts));

            formatDayStartTime = moment(newStartTime, "hh:mm a");

            for (let x of newAvl) {
              const trackTimeObj = {};
              const trackTimeRange = {};
              const timeRangeArr = {};
              for (const courtDate of x.datesAvailable) {
                let sendGreenBorderRules = [];
                let courtTimeRange = courtDate.time;
                let initialCourtTime = courtTimeRange.split("-")[0];
                let formatInitial = moment(initialCourtTime, "hh:mm a");
                const courtStartTime = formatInitial.clone();
                let finalCourtTime = courtTimeRange.split("-")[1];
                let formatFinalCourtTime = moment(finalCourtTime, "hh:mm a");
                let difference = 0;
                let step = 1;
                if (formatInitial.isAfter(formatDayStartTime)) {
                  difference = formatInitial.diff(
                    formatDayStartTime,
                    "minutes"
                  );
                  step = difference / eventDetail.gameDuration;
                }
                if (step < 1 && step > 0) {
                  formatInitial = formatDayStartTime;
                }
                let newGameTime = formatDayStartTime.clone();
                let endGameTime = newGameTime
                  .clone()
                  .add(eventDetail.gameDuration, "minutes");
                const isSlotInRange = formatDayStartTime.isBetween(
                  formatInitial,
                  formatFinalCourtTime,
                  undefined,
                  "[)"
                );
                if (isSlotInRange || trackTimeObj[newStartTime]) {
                  counter++;
                  x.courtSlotIsvisible = true;
                  trackTimeObj[newStartTime] = true;
                  if (!trackTimeRange[courtDate.time] && isSlotInRange) {
                    trackTimeRange[courtDate.time] = courtDate.time;
                    // Slot based time range
                    const rangeStart = moment
                      .max(courtStartTime, formatDayStartTime)
                      .format("hh:mm a");
                    const rangeEnd = moment
                      .min(endGameTime, formatFinalCourtTime)
                      .format("hh:mm a");
                    const timeRange = `${rangeStart}-${rangeEnd}`;
                    timeRangeArr[newStartTime] = timeRangeArr[newStartTime]
                      ?.length
                      ? [timeRange, ...timeRangeArr[newStartTime]]
                      : [timeRange];
                    x.courtRanges = timeRangeArr[newStartTime];
                  }
                  // setting these value zero since we will be addressing these grid enhancement
                  x.difference = 0;
                  if (gameOfDay.length > 0) {
                    let findGames = gameOfDay.filterpop((game) => {
                      const gameTime = moment(game.startTime, "hh:mm a");
                      const gameEndTime = moment(game.endTime, "hh:mm a");
                      if (
                        game.id == x.id &&
                        JSON.parse(JSON.stringify(prevDate)) ==
                          JSON.parse(JSON.stringify(game.date)) &&
                        (gameEndTime.isBetween(
                          newGameTime,
                          endGameTime,
                          null,
                          "(]"
                        ) ||
                          gameTime.isBetween(
                            newGameTime,
                            endGameTime,
                            null,
                            "[)"
                          ))
                      ) {
                        return game;
                      }
                    });
                    if (findGames.length > 0) {
                      findGames.map(async (game) => {
                        game.type = "MATCH";
                        game.awayColor = "";
                        game.homeColor = "";
                        const sameEvent = game.eventid == event;
                        if (!sameEvent) {
                          game.pairname = game.eventName ?? "Other Event";
                          // for it to be shown as occupied in both mode if rendered any other event
                          game.status = "published";
                        }
                        game.sameEvent = sameEvent;

                        if (manualScheduleOn && sameEvent) {
                          let getColor = await gameColors({
                            game: game,
                            home: match.teams[0]._id,
                            away: match.teams[1]._id,
                            team1: homeCoach,
                            team2: awayCoach,
                          });
                          game.homeColor = getColor.homeColor;
                          game.awayColor = getColor.awayColor;
                        }
                      });
                      x.lastDroppedItem = findGames;
                    }
                    if (manualScheduleOn) {
                      let startTime = formatDayStartTime.format("hh:mm a");
                      newGame.venueid = x.venueId;
                      newGame.courtid = x.id;
                      newGame.date = courtDate.date;
                      newGame.startTime = startTime;
                      newGame.timeslot = startTime;
                      x.dataPoints = await checkSchedule({
                        input: newGame,
                        getGeneralRestricition: generalRestriction,
                        getRestrictions: getRestrictions,
                        event: eventDetail,
                        venueLocation: x.venueLocation,
                        totalScheduleGames,
                        manualSettings,
                        sendDefaultRules,
                        sendGreenBorderRules,
                      });
                    }
                  }
                } else {
                  x.courtSlotIsvisible = false;
                  x.difference = 0;
                }
                // for draft mode commented
                if (requirements.length > 0) {
                  let findOneStaff = requirements.filterpop((game) => {
                    if (
                      game.courtid == x.id &&
                      JSON.parse(JSON.stringify(prevDate)) ==
                        JSON.parse(JSON.stringify(game.date))
                    ) {
                      return game;
                    }
                  });
                  if (!x.gamesOnGivenDate) {
                    x.gamesOnGivenDate = [];
                  }
                  if (findOneStaff.length > 0) {
                    let staff = findOneStaff[0];
                    x.lastDroppedItemStaff = {
                      id: staff._id,
                      name: `${staff?.allotedstaff}/${staff?.staffrequiredcount}`,
                      role: "Staff",
                      type: "STAFFS",
                    };
                    x.publishedViewStaff = {
                      id: staff._id,
                      name: `${staff?.allotedstaff}/${
                        staff?.publishedStaffrequiredcount ??
                        staff?.staffrequiredcount
                      }`,
                      role: "Staff",
                      type: "STAFFS",
                    };
                    x.totalReferees = staff?.refereecount;
                    x.totalClockManagers = staff?.clockmanagercount;
                    x.totalScoreKeepers = staff?.scorekeepercount;
                    x.publishedRefereecount =
                      staff?.publishedRefereecount ?? staff?.refereecount;
                    x.publishedScorekeepercount =
                      staff?.publishedScorekeepercount ??
                      staff?.scorekeepercount;
                    x.publishedClockmanagercount =
                      staff?.publishedClockmanagercount ??
                      staff?.clockmanagercount;
                    x.assignedReferees = staff?.referee?.length;
                    x.assignedClockManagers = staff?.clockmanager?.length;
                    x.assignedScoreKeepers = staff?.scorekeeper?.length;
                    x.totalStaff = staff?.staffrequiredcount;
                    x.publishedStaffrequiredcount =
                      staff?.publishedStaffrequiredcount ??
                      staff?.staffrequiredcount;
                  }
                }
              }
              let gamesOnGivenDate = allGamesCopy.filterpop((game) => {
                if (
                  game.id == x.id && // is actually courtid not gameid
                  JSON.parse(JSON.stringify(prevDate)) ==
                    JSON.parse(JSON.stringify(game.date))
                ) {
                  return game;
                }
              });
              x.gamesOnGivenDate = x.gamesOnGivenDate.concat(gamesOnGivenDate);
              if (staffShifts.length > 0) {
                let findShifts = staffShifts.filterpop((shift) => {
                  if (
                    shift.subvenueId == x.id &&
                    JSON.parse(JSON.stringify(prevDate)).split("T")[0] ==
                      JSON.parse(JSON.stringify(shift.startDateTime)).split(
                        "T"
                      )[0]
                  ) {
                    return shift;
                  }
                });
                if (findShifts.length) {
                  x.staffShifts = staffShiftCounts(findShifts);
                }
              }
            }
            let endCheck = incrementTimeSane(
              newStartTime,
              eventDetail.gameDuration
            );
            let endCheckTime = moment(endCheck, "hh:mm:a");
            if (moment(endCheckTime).isAfter(formatDayLastTime)) {
              break;
            }
            timeslots.push({ time: newStartTime, courts: newAvl });
            if (moment(formatDayStartTime).isSameOrAfter(formatDayLastTime)) {
              break;
            }
            newStartTime = incrementTimeSane(
              newStartTime,
              eventDetail.gameDuration
            );
            formatDayStartTime = moment(newStartTime, "hh:mm:a");
          }
          if (!gridCount) {
            for (let x of timeslots) {
              for (let court of x.courts) {
                if (court.difference > 0) {
                  timeslots[0].courts.map((single) => {
                    if (single._id == court._id) {
                      single.difference = court.difference;
                      return single;
                    } else {
                      return single;
                    }
                  });
                }
                delete court.datesAvailable;
                delete court.venueLocation;
              }
            }
          }

          datesArray.push({
            date: formattedDate,
            isVisible: true,
            timeslots,
          });
        }
        iterate++;
      }
    }
    return { datesArray, counter };
  } catch (error) {
    logger.error("eventSchedule.controller.getEventGrid: failed", { error });
    throw error;
  }
};

async function getScheduleGamesByEventId(eventId) {
  const pipeline = [
    {
      $match: {
        eventid: eventId,
        isPracticeGame: false,
      },
    },
    ...lookupBracketStages,
    ...makeLookupOpponentsStages(),
    {
      $project: makeSimpleProject([
        "teams",
        "bracket",
        "date",
        "eventid",
        "timeslot",
        "gridTimeSlot",
        ...scheduleGamesModelExhibitionFields,
        ...scheduleGamesModelPlaceholderFields,
        ...scheduleGamesModelTournamentsFields,
      ]),
    },
  ];
  const result = await ScheduleGamesModel.aggregate(pipeline);
  await addBracketFieldsToGames(result, {
    deleteBracketFieldAfterwards: true,
    abbreviatedName: true,
  });
  return result;
}

// working here
async function checkSchedule({
  input,
  getGeneralRestricition,
  getRestrictions,
  event,
  venueLocation,
  totalScheduleGames,
  manualSettings,
  sendDefaultRules = [],
  sendGreenBorderRules = [],
}) {
  try {
    let { gameDuration } = event;

    let result = input;
    let teamsArray = input.teamsArray;
    let customRules = [];
    let defaultRules = sendDefaultRules;
    let greenBorderRules = sendGreenBorderRules;
    let teamAhasGame = totalScheduleGames.some((game) => {
      if (
        JSON.stringify(new Date(game.date)) ==
          JSON.stringify(new Date(input.date)) &&
        (game.teams[0].teamid == teamsArray[0] ||
          game.teams[1].teamid == teamsArray[0]) &&
        input.timeslot == game.timeslot
      ) {
        return game;
      }
    });
    if (teamAhasGame) {
      return {
        body: "#F14E56",
        border: "",
      };
    }
    let teamBhasGame = totalScheduleGames.some((game) => {
      if (
        JSON.stringify(new Date(game.date)) ==
          JSON.stringify(new Date(input.date)) &&
        (game.teams[0].teamid == teamsArray[1] ||
          game.teams[1].teamid == teamsArray[1]) &&
        input.timeslot == game.timeslot
      ) {
        return game;
      }
    });

    if (teamBhasGame) {
      return {
        body: "#F14E56",
        border: "",
      };
    }
    result.blockTeamsArray = JSON.parse(JSON.stringify(result.blockTeamsArray));
    let coachGames = totalScheduleGames.filter((game) => {
      if (
        JSON.stringify(new Date(game.date)) ==
          JSON.stringify(new Date(input.date)) &&
        (result.blockTeamsArray.includes(game.teams[0].teamid.toString()) ||
          result.blockTeamsArray.includes(game.teams[1].teamid.toString())) &&
        input.timeslot == game.timeslot
      ) {
        return game;
      }
    });
    if (coachGames.length > 0) {
      customRules.push("team");
    }

    if (getRestrictions.length > 0) {
      getRestrictions = JSON.parse(JSON.stringify(getRestrictions));
      for (let item of getRestrictions) {
        if (
          item.restriction === "blockout" &&
          moment(item.date).isSame(moment(result.date))
        ) {
          let slotTime = moment(result.startTime.toString(), "hh:mm a");
          let checkStartTime = moment(item.startTime, "hh:mm a");
          let checkEndTime = moment(item.endTime, "hh:mm a");
          let endGameTime = incrementTimeSane(
            result.startTime.toString(),
            gameDuration
          );
          let endGameMoment = moment(endGameTime, "hh:mm a");
          if (
            (slotTime.isSameOrAfter(checkStartTime) ||
              endGameMoment.isAfter(checkStartTime)) &&
            slotTime.isSameOrBefore(checkEndTime)
          ) {
            customRules.push("blockOut");
          }
        }
        if (item.restriction === "venueV2" && manualSettings.venueOn) {
          if (item.courtIds.length > 0) {
            if (!item.courtIds.includes(result.courtid.toString())) {
              customRules.push("venueV2");
            }
          }
        }
        if (
          item.restriction === "availabilityV2" &&
          manualSettings.datesAvailabilityOn
        ) {
          let dayFlag = true;
          let modifiedDate = new Date(result.date).toISOString().split("T")[0];
          let slotTime = moment(result.startTime.toString(), "hh:mm a");
          if (item.specificDay.length > 0) {
            for (let singleDate of item.specificDay) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");
              singleDate.date = new Date(singleDate.date)
                .toISOString()
                .split("T")[0];

              if (
                moment(singleDate.date).format("YYYY-MM-DD") ==
                moment(modifiedDate).format("YYYY-MM-DD")
              ) {
                if (singleDate.available) {
                  // even though its true but its not available on that date
                  customRules.push("dateTime");
                  break;
                }
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime)
                ) {
                  dayFlag = false;
                  greenBorderRules.push("availabilityV2");
                } else {
                  customRules.push("availabilityV2");
                }
              }
            }
          }
          if (item.standardAvailability.length > 0) {
            let dayMatched = false;
            for (let singleDate of item.standardAvailability) {
              if (
                singleDate.day ===
                moment(modifiedDate).format("ddd").toLowerCase()
              ) {
                dayMatched = true;
                break;
              }
            }
            if (!dayMatched && dayFlag) {
              customRules.push("availabilityV2");
            }
            for (let singleDate of item.standardAvailability) {
              let checkStartTime = moment(singleDate.startTime, "hh:mm a");
              let checkEndTime = moment(singleDate.endTime, "hh:mm a");
              if (
                singleDate.day ===
                  moment(modifiedDate).format("ddd").toLowerCase() &&
                dayFlag
              ) {
                if (
                  slotTime.isSameOrAfter(checkStartTime) &&
                  slotTime.isSameOrBefore(checkEndTime)
                ) {
                  greenBorderRules.push("availabilityV2");
                } else {
                  customRules.push("availabilityV2");
                }
              }
            }
          }
        }
      }
    }

    if (
      !getGeneralRestricition.allowBackToBackOn &&
      manualSettings.allowBackToBackOn
    ) {
      let checkSlots = new Set();
      let nextTime = incrementTimeSane(input.timeslot, gameDuration);
      let prevTime = reduceTime(input.timeslot, gameDuration);
      checkSlots.add(nextTime);
      checkSlots.add(prevTime);
      let checkPrevious = totalScheduleGames.some((game) => {
        if (
          JSON.stringify(new Date(game.date)) ==
            JSON.stringify(new Date(input.date)) &&
          (result.blockTeamsArray.includes(game.teams[0].teamid.toString()) ||
            result.blockTeamsArray.includes(game.teams[1].teamid.toString())) &&
          checkSlots.has(game.gridTimeSlot)
        ) {
          return game;
        }
      });
      if (checkPrevious) {
        defaultRules.push("allowBackToBackOn");
      } else {
        greenBorderRules.push("allowBackToBackOn");
      }
    }

    if (getGeneralRestricition.travel > 0 && manualSettings.travelOn) {
      for (let singleTeam of result.teams) {
        let venueOn = await getNearestVenueByMinutesInTravel({
          teamCoordinates: singleTeam.coordinates,
          venueLocation: [venueLocation],
          minutes: getGeneralRestricition.travel,
        });
        if (venueOn.length > 0) {
          greenBorderRules.push("venueOn");
        } else {
          defaultRules.push("venueOn");
        }
      }
    }
    let body = "#B8F1C9";
    if (customRules.length > 0) {
      body = "#F14E56";
    } else {
      switch (defaultRules.length) {
        case 3:
          body = "#F57E85";
          break;
        case 2:
          body = "#F9B0B4";
          break;
        case 1:
          body = "#FDE1E2";
          break;
        case 0:
          body = "#B8F1C9";
          break;
        default:
          body = "#F14E56";
      }
    }
    return {
      body: body,
      border:
        greenBorderRules.length > 0 && body !== "#B8F1C9" ? "#B8F1C9" : "",
    };
  } catch (error) {
    logger.error(error);
    return {
      body: "",
      border: "",
    };
  }
}
const checkIfDefaultRulesSet = async (req, res) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Please provide Event id.");
    }
    let restriction = await GeneralRestrictionModel.findOne({
      event: req.params.event,
      isDeleted: false,
    }).lean();
    if (!restriction?.createdBy) {
      return sendResponse(res, true, 200, `Default Rule not set.`, {
        is_default_rule_set: false,
      });
    }
    return sendResponse(res, true, 200, "Restriction found successfully.", {
      is_default_rule_set: true,
    });
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

const addManualScheduleSettings = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const checkEvent = await EventModel.findById(req.params.event)
      .select("_id")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    req.body.event = req.params.event;
    let manualSettings = await ManualSchedulerSettingsModel.findOneAndUpdate(
      { event: req.params.event },
      { $set: req.body },
      { new: true, upsert: true }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Manual Schedule Settings added successfully.",
      manualSettings
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const getManualScheduleSettings = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const checkEvent = await EventModel.findById(req.params.event)
      .select("_id")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    let manualSettings = await ManualSchedulerSettingsModel.findOne({
      event: req.params.event,
    }).lean();
    if (!manualSettings) {
      manualSettings = await ManualSchedulerSettingsModel.create({
        event: req.params.event,
      });
    }

    return sendResponse(
      res,
      true,
      200,
      "Manual Schedule Settings fetched successfully.",
      manualSettings
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const addCustomRule = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const check = await EventModel.findById(req.params.event).lean();
    if (!check) {
      return sendResponse(res, true, 404, "Event not found.");
    }

    req.validated.createdBy = req.user.id;
    req.validated.updatedBy = req.user.id;
    req.validated.event = req.params.event;
    if (
      (req.validated.date &&
        req.validated.date <
          new Date(check.startDate.toISOString().split("T")[0] + "Z")) ||
      req.validated.date > check.endDate
    ) {
      return sendResponse(
        res,
        true,
        400,
        "Date should be within event start date and end date."
      );
    }

    let newArray, teamsData;
    let canContinue = false;

    // check for venue and courts , games & availability condition only //
    let conditions = {
      event: req.params.event,
      restriction: req.validated.restriction,
      teams: { $in: req.validated.teams },
      isDeleted: false,
    };

    // check for matchup specific restriction only //
    if (req.validated.restriction == "matchupsV2") {
      delete conditions.teams;
      let teams = [
        ...req.body.matchupAboveTeamIds,
        ...req.body.matchupBelowTeamIds,
      ];
      conditions.teams = {
        $size: teams.length,
        $all: teams,
      };
    }

    let checkRestriction = await SpecificRestrictionModel.find(
      conditions
    ).lean();

    if (checkRestriction.length > 0) {
      newArray = checkRestriction.map(function (t) {
        return t.teams;
      });
      let filteredTeamsDta = newArray.flat().filter(function (n) {
        return req.validated.teams
          ? req.validated.teams
          : [
              ...req.validated.matchupAboveTeamIds,
              ...req.validated.matchupBelowTeamIds,
            ].indexOf(n.toString()) !== -1;
      });
      teamsData = await TeamModel.find({
        _id: { $in: filteredTeamsDta },
      })
        .select("name")
        .lean();
    } else {
      canContinue = true;
    }

    if (!canContinue) {
      let teamsName = "";
      if (teamsData.length > 1) {
        teamsName = ` ${teamsData.reduce(function (a, b) {
          return (a.name || a) + ", " + b.name;
        })}  Teams already added in same restriction`;
      } else {
        teamsName = ` ${teamsData[0].name} Team already added in same restriction`;
      }
      return sendResponse(res, true, 404, teamsName);
    }

    let setData = { ...req.validated };
    let findOneCondition = {
      event: req.params.event,
      divisionIds: req.validated.divisionIds,
      restriction: req.validated.restriction,
      teams: req.validated.teams,
    };

    if (req.validated.restriction == "matchupsV2") {
      setData.teams = [
        ...req.validated.matchupAboveTeamIds,
        ...req.validated.matchupBelowTeamIds,
      ];
      findOneCondition.teams = [
        ...req.validated.matchupAboveTeamIds,
        ...req.validated.matchupBelowTeamIds,
      ];
    }

    // update or insert restriction
    let restriction = await SpecificRestrictionModel.findOneAndUpdate(
      findOneCondition,
      { $set: setData, isDeleted: "false" },
      { new: true, upsert: true }
    ).lean();
    await RestrictionStatusModel.deleteMany({
      restrictionid: restriction._id,
    });
    await customRuleStatus({ restriction });
    return sendResponse(
      res,
      true,
      200,
      "Schedule restriction added successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const getCustomRule = async (req, res) => {
  try {
    let condition = {
      isDeleted: false,
    };
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Event params is required.");
    }
    req.params.event
      ? (condition.event = mongoose.Types.ObjectId(req.params.event))
      : {};
    req.query.division
      ? (condition["$or"] = [
          {
            divisionIds: { $in: [mongoose.Types.ObjectId(req.query.division)] },
          },
          { division: mongoose.Types.ObjectId(req.query.division) },
        ])
      : {};

    req.query.restriction
      ? (condition.restriction = {
          $regex: req.query.restriction,
          $options: "i",
        })
      : {};
    req.query.team
      ? (condition.teams = { $in: [mongoose.Types.ObjectId(req.query.team)] })
      : {};
    let filter = {};
    req.query.gender
      ? (filter.gender =
          req.query.gender.charAt(0).toUpperCase() + req.query.gender.slice(1))
      : {};
    let restrictions = await SpecificRestrictionModel.aggregate([
      {
        $match: condition,
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams",
          foreignField: "_id",
          as: "teamsData",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventTeamName",
                pipeline: [
                  {
                    $match: {
                      event: mongoose.Types.ObjectId(req.params.event),
                    },
                  },
                  {
                    $project: {
                      registeredName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventTeamName",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                name: "$eventTeamName.registeredName",
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "matchupAboveTeamIds",
          foreignField: "_id",
          as: "matchupAboveTeamsDetails",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventTeamName",
                pipeline: [
                  {
                    $match: {
                      event: mongoose.Types.ObjectId(req.params.event),
                    },
                  },
                  {
                    $project: {
                      registeredName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventTeamName",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                name: "$eventTeamName.registeredName",
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "matchupBelowTeamIds",
          foreignField: "_id",
          as: "matchupBelowTeamDetails",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                localField: "_id",
                foreignField: "team",
                as: "eventTeamName",
                pipeline: [
                  {
                    $match: {
                      event: mongoose.Types.ObjectId(req.params.event),
                    },
                  },
                  {
                    $project: {
                      registeredName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventTeamName",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                name: "$eventTeamName.registeredName",
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          divisionIds: {
            $cond: {
              if: {
                //   $gt: [{ $size: "$divisionIds" }, 0],
                $eq: ["$restriction", "blockout"],
              },
              then: "$division",
              else: "$divisionIds",
            },
          },
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "divisionIds",
          foreignField: "_id",
          as: "divisionDetail",
          pipeline: [
            {
              $match: filter,
            },
          ],
        },
      },
      {
        $match: {
          divisionDetail: {
            $ne: [],
          },
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueIds",
          foreignField: "_id",
          as: "venueData",
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtIds",
          foreignField: "_id",
          as: "courtData",
        },
      },
      {
        $addFields: {
          venueNames: {
            $reduce: {
              input: "$venueData",
              initialValue: [],
              in: {
                $concatArrays: ["$$value", ["$$this.venueName"]],
              },
            },
          },
          courtsNames: {
            $reduce: {
              input: "$courtData",
              initialValue: [],
              in: {
                $concatArrays: ["$$value", ["$$this.courtName"]],
              },
            },
          },
        },
      },
      {
        $project: {
          restriction: 1,
          teamsData: 1,
          date: 1,
          startTime: 1,
          endTime: 1,
          gamesCountMax: 1,
          gamesCountMin: 1,
          gamesPerDay: 1,
          gamesPerWeek: 1,
          venueNames: 1,
          courtsNames: 1,
          standardAvailability: 1,
          specificDay: 1,
          matchupBelowTeamDetails: 1,
          matchupAboveTeamsDetails: 1,
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "Schedule restriction found successfully.",
      restrictions,
      restrictions.length
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

const updateCustomRuleById = async (req, res, next) => {
  try {
    if (!req.params.id) {
      return sendResponse(
        res,
        false,
        422,
        "Specific restriction id params is required."
      );
    }
    let restriction, newArray, teamsData;
    let canContinue = false;
    restriction = await SpecificRestrictionModel.findOne({
      _id: req.params.id,
      isDeleted: false,
    }).lean();

    if (!restriction) {
      return sendResponse(
        res,
        false,
        404,
        `Specific restriction with given ${req.params.id} not found.`
      );
    }

    let conditions = {
      event: restriction.event,
      restriction: req.body.restriction,
      teams: { $in: req.body.teams },
      isDeleted: false,
    };

    // check for matchup specific restriction only //
    if (req.body.restriction == "matchupsV2") {
      delete conditions.teams;
      let teams = [
        ...req.body.matchupAboveTeamIds,
        ...req.body.matchupBelowTeamIds,
      ];
      conditions.teams = {
        $size: teams.length,
        $all: teams,
      };
    }
    restriction = await SpecificRestrictionModel.find(conditions).lean();
    if (restriction.length > 0) {
      // check here if  teams are already added for same restriction type
      let filteredArray = restriction.filter(function (n) {
        if (n._id.toString() != req.params.id.toString()) {
          // filter out for other restriction id
          return n;
        }
      });
      if (filteredArray.length > 0) {
        // send teams name already added
        newArray = filteredArray.map(function (t) {
          return t.teams;
        });
        let filteredTeamsDta = newArray.flat().filter(function (n) {
          return req.body.teams
            ? req.body.teams
            : [
                ...req.body.matchupAboveTeamIds,
                ...req.body.matchupBelowTeamIds,
              ].indexOf(n.toString()) !== -1;
        });
        teamsData = await TeamModel.find({
          _id: { $in: filteredTeamsDta },
        })
          .select("name")
          .lean();
      } else {
        canContinue = true;
      }
    } else {
      canContinue = true;
    }
    if (!canContinue) {
      let teamsName = "";
      if (teamsData.length > 1) {
        teamsName = ` ${teamsData.reduce(function (a, b) {
          return (a.name || a) + ", " + b.name;
        })}  already added in same restriction`;
      } else {
        teamsName = ` ${teamsData[0].name} Teams already added in same restriction`;
        // if (dateTimeLimitMessageBool) {
        //   teamsName = ` ${teamsData[0].name} Team already added  in either Time Limit or Date Time restriction`;
        // }
      }
      return sendResponse(res, true, 404, teamsName);
    }

    let setData = { ...req.body };
    if (req.body.restriction == "matchupsV2") {
      setData.teams = [
        ...req.body.matchupAboveTeamIds,
        ...req.body.matchupBelowTeamIds,
      ];
    }
    restriction = await SpecificRestrictionModel.findByIdAndUpdate(
      req.params.id,
      { $set: setData },
      { new: true }
    ).lean();
    await RestrictionStatusModel.deleteMany({
      restrictionid: restriction._id,
    });
    await customRuleStatus({ restriction });

    return sendResponse(
      res,
      true,
      200,
      "Restriction updated successfully.",
      restriction
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const exportScheduledDetails = async (req, res, next) => {
  try {
    let condition = {};
    let sheets = [];
    let finalData;
    let teamsId;
    if (!req.params.event) {
      return sendResponse(res, false, 422, "Event params is required.");
    }

    if (!req.query.type) {
      return sendResponse(
        res,
        false,
        422,
        "Please select at least one export option."
      );
    }
    let exportType = req.query.type.split(",");
    let eventId = req.params.event;

    const checkEvent = await EventModel.findById(eventId)
      .select("gameDuration potentialDaysOfPlay requirement")
      .lean();

    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }

    req.params.event
      ? (condition.eventid = mongoose.Types.ObjectId(req.params.event))
      : {};
    let remainingCondition = {
      event: mongoose.Types.ObjectId(req.params.event),
    };
    if (
      req.query.teamsId &&
      req.query.teamsId != "" &&
      exportType[0] == "teamsData"
    ) {
      teamsId = req.query.teamsId.split(",");
      condition["teams.teamid"] = {
        $in: teamsId.map((id) => mongoose.Types.ObjectId(id)),
      };
      remainingCondition["team"] = condition["teams.teamid"];
    }

    if (exportType.includes("scheduledData")) {
      req.query.mode = "published";
    }
    if (exportType.includes("scheduledDataDraftMode")) {
      req.query.mode = "draft";
    }
    finalData = await getschdeuledGamesData(
      condition,
      eventId,
      checkEvent,
      exportType
    );
    if (exportType.length >= 1) {
      if (exportType.includes("scheduledData")) {
        sheets.push({
          name: "scheduledData",
          data: finalData.scheduledData,
        });
      }
      if (exportType.includes("scheduledDataDraftMode")) {
        sheets.push({
          name: "scheduledDataDraftMode",
          data: finalData.scheduledDataDraftMode,
        });
      }
      if (exportType.includes("teamsData")) {
        sheets.push({
          name: "teamsData",
          data: finalData.teamsDataCollection,
          repeatMatchupCounts: finalData.repeatMatchupTeams,
        });
      }
      if (exportType.includes("participantsDetail")) {
        sheets.push({
          name: "participantsDetail",
          data: finalData.participantsDetail,
          eventRequirements: finalData.eventRequirements,
          eaventWaiver: finalData.eaventWaiver,
        });
      }
      if (exportType.includes("lite")) {
        sheets.push({
          name: "teamsDataLite",
          data: finalData.participantsDetail,
        });
      }
    } else if (exportType[0] == "scheduledData") {
      sheets[0] = { name: "scheduledData", data: finalData.scheduledData };
    } else if (exportType[0] == "participantsDetail") {
      sheets[0] = {
        name: "participantsDetail",
        data: finalData.participantsDetail,
        eventRequirements: finalData.eventRequirements,
        eaventWaiver: finalData.eaventWaiver,
      };
    } else if (exportType[0] == "lite") {
      sheets[0] = {
        name: "teamsDataLite",
        data: finalData.participantsDetail,
      };
    } else {
      sheets[0] = {
        name: "teamsData",
        data: finalData.teamsDataCollection,
        repeatMatchupCounts: finalData.repeatMatchupTeams,
      };
    }

    const teamCondition = {
      event: mongoose.Types.ObjectId(req.params.event),
    };
    if (exportType.includes("teamsData")) {
      let teamDetails = await getTeamsDetails(teamCondition);
      if (teamDetails.length > 0) {
        for (let sheet of sheets) {
          if (sheet.name == "teamsData") {
            sheet.data = teamDetails;
          }
        }
      }
    }
    let participantsDetail = [
      { header: "Division", key: "divisionName", width: 30 },
      { header: "EVENT TEAM NAME", key: "registeredName", width: 30 },
      { header: "App Team Name", key: "name", width: 30 },
      { header: "Role", key: "role", width: 30 },
      { header: "First Name", key: "firstName", width: 30 },
      { header: "Last Name", key: "lastName", width: 20 },
      { header: "Email", key: "email", width: 30 },
      { header: "Phone", key: "phone", width: 20 },
    ];
    // Set column headers
    if (finalData.eventRequirements?.length > 0) {
      for (let requirement of finalData.eventRequirements) {
        if (requirement == "AAU Number") {
          participantsDetail.push({ header: "AAU#", key: "aau", width: 20 });
        }
        if (requirement == "Grade Verification") {
          participantsDetail.push({
            header: "Grade Verification",
            key: "gf",
            width: 20,
          });
        }
        if (requirement == "Birth Certificate") {
          participantsDetail.push({
            header: "Birth Certificate",
            key: "bc",
            width: 20,
          });
        }
        if (requirement == "1099") {
          participantsDetail.push({
            header: "1099",
            key: "oneNine",
            width: 20,
          });
        }
      }

      if (
        finalData.eaventWaiver[0].length > 0 ||
        finalData.eaventWaiver[1].length > 0
      ) {
        participantsDetail.push({
          header: "Event Waiver",
          key: "ew",
          width: 20,
        });
      }
    }
    const url = await uploadExcelToS3(
      sheets,
      eventId,
      teamsId,
      participantsDetail
    );
    return sendResponse(
      res,
      true,
      200,
      "Excel file generated successfully.",
      url
    );
  } catch (error) {
    logger.error(
      "eventSchedule.controller.exportScheduledDetails: internal error",
      { error }
    );
    next(error);
  }
};

const getschdeuledGamesData = async (
  condition,
  eventId,
  checkEvent,
  exportType
) => {
  try {
    let scheduledData = [];
    let scheduledDraftData = [];
    let getParticipantsDetails = [];
    let eventRequirements = [];
    let playerEventWaiver = [];
    let coachEventWaiver = [];
    if (
      exportType.includes("participantsDetail") ||
      exportType.includes("lite")
    ) {
      //fetching all requirements selected in event
      let allPlayersRequirements = [];
      let allCoachRequirements = [];
      if (checkEvent?.requirement.length > 0) {
        for (let requirement of checkEvent.requirement) {
          if (requirement.role == "player") {
            //check if requirement for AAU?
            let requirementSetupData = await RequirementSetupModel.findById(
              requirement.requirementSetupId
            );
            if (requirementSetupData) {
              allPlayersRequirements.push(
                mongoose.Types.ObjectId(requirementSetupData?._id)
              );
              if (requirementSetupData.requirementSetupType == "waiver") {
                playerEventWaiver.push(requirementSetupData._id.toString());
              }
              eventRequirements.push(requirementSetupData.name);
            } else {
              allPlayersRequirements.push(
                mongoose.Types.ObjectId(requirement?.requirementSetupId)
              );
            }
          }

          if (requirement.role == "coach") {
            //check if requirement for AAU?
            let requirementSetupData = await RequirementSetupModel.findById(
              requirement.requirementSetupId
            ).lean();
            if (requirementSetupData) {
              allCoachRequirements.push(
                mongoose.Types.ObjectId(requirementSetupData?._id)
              );
              eventRequirements.push(requirementSetupData.name);
              if (requirementSetupData.requirementSetupType == "waiver") {
                coachEventWaiver.push(requirementSetupData._id.toString());
              }
            } else {
              allCoachRequirements.push(
                mongoose.Types.ObjectId(requirement?.requirementSetupId)
              );
            }
          }
        }
      }
      getParticipantsDetails = await EventRegistrationModel.aggregate([
        {
          $match: {
            event: mongoose.Types.ObjectId(eventId),
          },
        },
        makeLookup(
          "specificrestrictions",
          "team",
          "teams",
          "specificrestrictionsData",
          {
            pipeline: [
              {
                $match: {
                  restriction: "availabilityV2",
                  event: mongoose.Types.ObjectId(eventId),
                },
              },
              {
                $project: {
                  specificDay: 1,
                },
              },
            ],
          }
        ),
        {
          $unwind: {
            path: "$specificrestrictionsData",
            preserveNullAndEmptyArrays: true,
          },
        },
        getDivisionData("divisions", "division", "_id", "divisionData"),
        {
          $unwind: {
            path: "$divisionData",
            preserveNullAndEmptyArrays: true,
          },
        },
        makeLookup("teams", "team", "_id", "teamDetails", {}),
        {
          $replaceRoot: {
            newRoot: {
              $mergeObjects: [
                {
                  $arrayElemAt: ["$teamDetails", 0],
                },
                "$$ROOT",
              ],
            },
          },
        },
        makeLookup("schedulegames", "team", "teams.teamid", "scheduleDetails", {
          pipeline: [
            {
              $match: {
                eventid: mongoose.Types.ObjectId(eventId),
              },
            },
          ],
        }),
        {
          $lookup: {
            from: "teamroles",
            let: {
              teams: "$team",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$teamId", "$$teams"],
                      },
                      {
                        $eq: ["$role", "player"],
                      },
                      {
                        $eq: ["$isDeleted", false],
                      },
                    ],
                  },
                },
              },
              {
                $match: {
                  status: {
                    $ne: "Declined",
                  },
                },
              },
              makeLookup("profiles", "profileId", "_id", "playerData", {
                pipeline: [
                  makeLookup("users", "accountId", "_id", "accountData", {
                    pipeline: [
                      {
                        $project: {
                          phone: 1,
                        },
                      },
                    ],
                  }),
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
              }),
              {
                $unwind: {
                  path: "$playerData",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $addFields: {
                  profileId: {
                    $ifNull: ["$profileId", "$_id"],
                  },
                },
              },
              {
                $lookup: {
                  from: "requirements",
                  localField: "profileId",
                  foreignField: "profileId",
                  let: {
                    userID: "$profileId",
                    teamRoleID: "$_id",
                  },
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$status", "submitted"],
                            },
                            {
                              $or: [
                                {
                                  $eq: ["$profileId", "$$userID"],
                                },
                                {
                                  $eq: ["$teamRoleId", "$$teamRoleID"],
                                },
                              ],
                            },
                          ],
                        },
                      },
                    },
                    makeLookup(
                      "requirementsetups",
                      "requirementTypeId",
                      "_id",
                      "documentType",
                      {
                        pipeline: [
                          {
                            $match: {
                              $expr: {
                                $and: [
                                  {
                                    $in: ["player", "$applicableRoles"],
                                  },
                                  {
                                    $in: ["$_id", allPlayersRequirements],
                                  },
                                ],
                              },
                            },
                          },
                        ],
                      }
                    ),
                    {
                      $unwind: {
                        path: "$documentType",
                        preserveNullAndEmptyArrays: false,
                      },
                    },
                    {
                      $project: {
                        url: {
                          $ifNull: ["$attachment", []],
                        },
                        key: {
                          $ifNull: [
                            "$documentType.requirementSetupType",
                            "$documentType.name",
                          ],
                        },
                        status: "$status",
                        dateOfBirth: {
                          $ifNull: ["$requirementBody", ""],
                        },
                        AAUnumber: {
                          $ifNull: ["$requirementBody", ""],
                        },
                        graduationYear: {
                          $ifNull: ["$requirementBody", ""],
                        },
                        signDate: {
                          $ifNull: ["$signDate", ""],
                        },
                        requirementBody: {
                          $ifNull: ["$requirementBody", ""],
                        },
                        requirementSetupType: {
                          $ifNull: ["$documentType.requirementSetupType", ""],
                        },
                        setupId: "$documentType._id",
                      },
                    },
                  ],
                  as: "userDocuments",
                },
              },
              {
                $project: {
                  _id: {
                    $ifNull: ["$playerData._id", "$_id"],
                  },
                  firstName: {
                    $ifNull: ["$playerData.firstName", "$name"],
                  },
                  lastName: {
                    $ifNull: ["$playerData.lastName", ""],
                  },
                  profileImage: {
                    $ifNull: ["$playerData.profileImage", ""],
                  },
                  name: {
                    $ifNull: ["$playerData.name", "$name"],
                  },
                  email: {
                    $ifNull: ["$playerData.email", ""],
                  },
                  phone: {
                    $ifNull: ["$playerData.accountData.phone", "$mobileNumber"],
                  },
                  role: {
                    $ifNull: ["$role", ""],
                  },
                  status: {
                    $ifNull: ["$status", ""],
                  },
                  birthdate: {
                    $ifNull: ["$playerData.birthdate", ""],
                  },
                  jerseyNumber: {
                    $ifNull: ["$jersey", ""],
                  },
                  position: {
                    $ifNull: ["$position", ""],
                  },
                  grade: {
                    $ifNull: ["$playerData.grade", ""],
                  },
                  auuCardNumber: {
                    $ifNull: [
                      "$requirementData.requirementBody",
                      {
                        $ifNull: [
                          "$teamRoleRequirementData.requirementBody",
                          "",
                        ],
                      },
                    ],
                  },
                  documents: {
                    $ifNull: ["$userDocuments", []],
                  },
                },
              },
            ],
            as: "playerDetails",
          },
        },
        makeLookup("teamroles", "team", "teamId", "coachDetails", {
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $or: [
                        {
                          $eq: ["$role", "coach"],
                        },
                        {
                          $eq: ["$role", "assistantCoach"],
                        },
                      ],
                    },
                  ],
                },
              },
            },
            makeLookup("profiles", "profileId", "_id", "userData", {
              pipeline: [
                makeLookup("users", "accountId", "_id", "accountData", {
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                        email: 1,
                      },
                    },
                  ],
                }),
                {
                  $unwind: {
                    path: "$accountData",
                    preserveNullAndEmptyArrays: false,
                  },
                },
                {
                  $project: {
                    _id: 1,
                    firstName: 1,
                    lastName: 1,
                    profileImage: 1,
                    email: 1,
                    phone: "$accountData.phone",
                  },
                },
              ],
            }),
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                profileId: {
                  $ifNull: ["$profileId", "$_id"],
                },
              },
            },
            {
              $lookup: {
                from: "requirements",
                let: {
                  userID: "$profileId",
                  teamRoleID: "$_id",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$status", "submitted"],
                          },
                          {
                            $or: [
                              {
                                $eq: ["$profileId", "$$userID"],
                              },
                              {
                                $eq: ["$teamRoleId", "$$teamRoleID"],
                              },
                            ],
                          },
                        ],
                      },
                    },
                  },
                  makeLookup(
                    "requirementsetups",
                    "requirementTypeId",
                    "_id",
                    "documentType",
                    {
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $in: ["coach", "$applicableRoles"],
                                },
                                {
                                  $in: ["$_id", allCoachRequirements],
                                },
                              ],
                            },
                          },
                        },
                      ],
                    }
                  ),
                  {
                    $unwind: {
                      path: "$documentType",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $project: {
                      url: {
                        $ifNull: ["$attachment", []],
                      },
                      key: {
                        $ifNull: [
                          "$documentType.requirementSetupType",
                          "$documentType.name",
                        ],
                      },
                      status: "$status",
                      dateOfBirth: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      AAUnumber: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      graduationYear: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      signDate: {
                        $ifNull: ["$signDate", ""],
                      },
                      requirementBody: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      requirementSetupType: {
                        $ifNull: ["$documentType.requirementSetupType", ""],
                      },
                      setupId: "$documentType._id",
                    },
                  },
                ],
                as: "userDocuments",
              },
            },
            {
              $project: {
                _id: {
                  $ifNull: ["$userData._id", ""],
                },
                firstName: {
                  $ifNull: ["$userData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$userData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
                email: {
                  $ifNull: ["$userData.email", ""],
                },
                role: {
                  $cond: {
                    if: {
                      $eq: ["$role", "assistantCoach"],
                    },
                    then: "Assistant coach",
                    else: "$role",
                  },
                },
                auuCardNumber: {
                  $ifNull: [
                    "$requirementData.requirementBody",
                    {
                      $ifNull: ["$teamRoleRequirementData.requirementBody", ""],
                    },
                  ],
                },
                phone: {
                  $ifNull: ["$userData.phone", "$mobileNumber"],
                },
                //if phone not exist giving phone number which was used to invite in team
                documents: {
                  $ifNull: ["$userDocuments", []],
                },
              },
            },
          ],
        }),
        makeLookup("teamroles", "team", "teamId", "otherDetails", {
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: {
                  $nin: ["coach", "assistantCoach", "player", "guestPlayer"],
                },
              },
            },
            makeLookup("profiles", "profileId", "_id", "userData", {
              pipeline: [
                makeLookup("users", "accountId", "_id", "accountData", {
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                      },
                    },
                  ],
                }),
                {
                  $unwind: {
                    path: "$accountData",
                    preserveNullAndEmptyArrays: false,
                  },
                },
                {
                  $lookup: {
                    from: "requirements",
                    let: {
                      userID: "$_id",
                    },
                    pipeline: [
                      {
                        $match: {
                          $expr: {
                            $and: [
                              {
                                $eq: ["$status", "submitted"],
                              },
                              {
                                $eq: ["$profileId", "$$userID"],
                              },
                            ],
                          },
                        },
                      },
                      makeLookup(
                        "requirementsetups",
                        "requirementTypeId",
                        "_id",
                        "documentType",
                        {}
                      ),
                      {
                        $unwind: {
                          path: "$documentType",
                          preserveNullAndEmptyArrays: false,
                        },
                      },
                      {
                        $project: {
                          url: {
                            $ifNull: ["$attachment", []],
                          },
                          key: {
                            $ifNull: [
                              "$documentType.requirementSetupType",
                              "$documentType.name",
                            ],
                          },
                          status: "$status",
                          dateOfBirth: {
                            $ifNull: ["$dateOfBirth", ""],
                          },
                          AAUnumber: {
                            $ifNull: ["$AAUnumber", ""],
                          },
                          graduationYear: {
                            $ifNull: ["$graduationYear", ""],
                          },
                          signDate: {
                            $ifNull: ["$signDate", ""],
                          },
                        },
                      },
                    ],
                    as: "userDocuments",
                  },
                },
                {
                  $project: {
                    _id: 1,
                    firstName: 1,
                    lastName: 1,
                    profileImage: 1,
                    email: 1,
                    zip: 1,
                    phone: "$accountData.phone",
                    status: 1,
                    gender: 1,
                    mailingAddress: 1,
                    height: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    name: 1,
                    userDocuments: 1,
                    __v: 1,
                  },
                },
              ],
            }),
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                _id: {
                  $ifNull: ["$userData._id", ""],
                },
                firstName: {
                  $ifNull: ["$userData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$userData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
                email: {
                  $ifNull: ["$userData.email", ""],
                },
                role: {
                  $cond: {
                    if: {
                      $eq: ["$role", "programManager"],
                    },
                    then: "Program manager",
                    else: "$role",
                  },
                },
                phone: {
                  $ifNull: ["$userData.phone", "$mobileNumber"],
                },
                // $ifNull: ["$userData.phone", "$mobileNumber"] }, //if phone not exist giving phone number which was used to invite in team
                zip: {
                  $ifNull: ["$userData.zip", ""],
                },
                status: {
                  $ifNull: ["$userData.status", ""],
                },
                gender: {
                  $ifNull: ["$userData.gender", ""],
                },
                location: {
                  $ifNull: ["$userData.location", {}],
                },
                mailingAddress: {
                  $ifNull: ["$userData.mailingAddress", {}],
                },
                height: {
                  $ifNull: ["$userData.height", ""],
                },
                createdAt: {
                  $ifNull: ["$userData.createdAt", ""],
                },
                updatedAt: {
                  $ifNull: ["$userData.updatedAt", ""],
                },
                name: {
                  $ifNull: ["$userData.name", "$name"],
                },
                __v: {
                  $ifNull: ["$userData.__v", ""],
                },
                documents: {
                  $ifNull: ["$userData.userDocuments", []],
                },
              },
            },
          ],
        }),
        {
          $addFields: {
            blockOutDates: {
              $function: {
                body: function (blockoutDateTime) {
                  let result = [];
                  if (blockoutDateTime && blockoutDateTime.length > 0) {
                    for (let i = 0; i < blockoutDateTime.length; i++) {
                      let dd = new Date(blockoutDateTime[i].date);
                      result.push(
                        dd.getMonth() +
                          1 +
                          "/" +
                          dd.getDate() +
                          "/" +
                          dd.getFullYear()
                      );
                    }
                  }
                  return result.join(", ");
                },
                args: ["$specificrestrictionsData.specificDay"],
                lang: "js",
              },
            },
          },
        },
        makeLookup("profiles", "sendEmailToId", "_id", "emailSentProfile"),
        makeSetArrayElem0("emailSentProfile"),
        makeLookup("profiles", "createdBy", "_id", "creator"),
        makeSetArrayElem0("creator"),
        {
          $project: {
            teamId: {
              $toString: "$team",
            },
            blockOutDates: 1,
            name: 1,
            playerDetails: 1,
            coachDetails: 1,
            otherDetails: 1,
            divisionId: "$division",
            logo: {
              $ifNull: ["$logo", ""],
            },
            coachNotes: {
              $ifNull: ["$coachNotes", ""],
            },
            abbr: 1,
            divisionName: "$divisionData.divisionName",
            gamesCount: { $size: "$scheduleDetails" },
            minimumGamePerteam: 1,
            registeredName: 1,
            registrant: {
              $ifNull: [
                {
                  $concat: [
                    "$emailSentProfile.firstName",
                    " ",
                    "$emailSentProfile.lastName",
                  ],
                },
                { $concat: ["$creator.firstName", " ", "$creator.lastName"] },
              ],
            },
            registrantEmail: {
              $ifNull: ["$emailSentProfile.email", "$creator.email"],
            },
          },
        },
      ]);
    }
    let scheduledMatches = await getScheduledGamesData(condition);

    if (scheduledMatches.length > 0) {
      let copyScheduleMatches = JSON.parse(JSON.stringify(scheduledMatches));
      let publishedOnly = copyScheduleMatches
        .filter((game) => game.gameStatus != "publishedDraft")
        .map((game) => {
          if (game.singleDayCourtGames > 0) {
            game.refreeNeeded = game.publishedRefereecount;
            game.scoreKeeperNeeded = game.publishedScorekeepercount;
            game.cloackManagerNeeded = game.publishedClockmanagercount;
          }
          return game;
        });
      scheduledData = scheduledData.concat(publishedOnly);
    }

    let generalRestriction = await GeneralRestrictionModel.find({
      event: eventId,
    }).lean();
    let { result, error } = await runWorker(
      WORKER_THREADS_HANDLER.exportExcelData,
      {
        scheduledData: JSON.stringify(scheduledData),
        generalRestriction: JSON.stringify(generalRestriction),
        getParticipantsDetails: JSON.stringify(getParticipantsDetails),
        eventRequirements: JSON.stringify(eventRequirements),
        playerEventWaiver: JSON.stringify(playerEventWaiver),
        coachEventWaiver: JSON.stringify(coachEventWaiver),
        exportType: JSON.stringify(exportType),
        checkEvent: JSON.stringify(checkEvent),
      }
    );
    if (
      scheduledMatches.length > 0 &&
      exportType.includes("scheduledDataDraftMode")
    ) {
      let excludeIsMoved = scheduledMatches.filter((game) => !game.isMoved);
      scheduledDraftData = excludeIsMoved;
      let draftData = await runWorker(WORKER_THREADS_HANDLER.exportExcelData, {
        scheduledData: JSON.stringify(scheduledDraftData),
        generalRestriction: JSON.stringify(generalRestriction),
        getParticipantsDetails: JSON.stringify(getParticipantsDetails),
        eventRequirements: JSON.stringify(eventRequirements),
        playerEventWaiver: JSON.stringify(playerEventWaiver),
        coachEventWaiver: JSON.stringify(coachEventWaiver),
        exportType: JSON.stringify(exportType),
        checkEvent: JSON.stringify(checkEvent),
      });
      if (draftData.error) {
        throw draftData.error;
      }
      if (draftData.result) {
        result.scheduledDataDraftMode = draftData.result.scheduledData;
      }
    }

    if (error) {
      throw error;
    }

    return result;
  } catch (error) {
    logger.error(
      "eventSchedule.controller.getschdeuledGamesData / exportExcelData: Internal error",
      { error }
    );
    throw error;
  }
};

const uploadExcelToS3 = async (
  sheets,
  eventId,
  teamsId,
  participantsDetail
) => {
  try {
    const stream = new Stream.PassThrough();
    const workbook = new ExcelJs.stream.xlsx.WorkbookWriter({ stream: stream });
    // it should work for either one and both sheets
    for (const element of sheets) {
      // Define worksheet
      const worksheet = workbook.addWorksheet(element.name);
      if (element.name == "participantsDetail") {
        worksheet.columns = participantsDetail;
      } else {
        worksheet.columns = exportExcelHeader[element.name];
      }

      let newCells;

      for (let y = 0; y < element?.data?.length; y++) {
        let row = element.data[y];
        if (element.name == "teamsData") {
          row.teamId = row.teamId.toString();
          let canSkip = true;
          if (Array.isArray(teamsId) && teamsId.length > 0) {
            if (teamsId.includes(row.teamId)) {
              canSkip = false;
            }
            if (canSkip) {
              continue;
            }
          }
          row.repeatMatchups = 0;
          // add repaeatMatchups value for each team
          if (element.repeatMatchupCounts.hasOwnProperty(row.teamId)) {
            let getMaxRepeat = Object.values(
              element.repeatMatchupCounts[row.teamId]
            );
            row.repeatMatchups = Math.max(...getMaxRepeat);
          }

          // add homePercentage for each team in a row
          let perc =
            (row.teamHomeCount * 100) /
            (row.unPublishedScheduledGames + row.publishedGames);
          if (isNaN(perc)) {
            perc = 0;
          }
          row.homePercentage = Math.round(perc) + "%";

          // over / Under calculations  minGames  totalGames
          if (row.minGames == row.totalGames) {
            row.overUnder = 0;
          }
          if (row.totalGames < row.minGames || row.totalGames > row.minGames) {
            row.overUnder = row.totalGames - row.minGames;
          }
        }

        if (element.name == "teamsDataLite") {
          if (row.coachDetails.length > 0) {
            let filteredCoach = row.coachDetails.filter((coach) => {
              return coach.role == "coach";
            });
            row["coachName"] =
              filteredCoach[0]?.firstName + " " + filteredCoach[0]?.lastName;
            row["coachEmail"] = filteredCoach[0]?.email;
          }
        }

        if (element.name == "participantsDetail") {
          let getAllPlayerRequirements = [];
          if (row.playerDetails.length > 0) {
            for (let player of row.playerDetails) {
              newCells = {
                divisionName: row["divisionName"],
                registeredName: row["registeredName"],
                name: row["name"],
                role: player.role,
                firstName: player.firstName,
                lastName: "",
                email: "",
                phone: "",
              };
              if (player.documents.length > 0) {
                for (let document of player.documents) {
                  getAllPlayerRequirements.push(document.key);
                  if (
                    document.requirementSetupType == "waiver" &&
                    element.eaventWaiver[0].includes(
                      document.setupId.toString()
                    )
                  ) {
                    getAllPlayerRequirements.push("waiver");
                  }
                  if (document.key == "AAU Number") {
                    newCells["aau"] = document.requirementBody;
                  }
                }

                if (getAllPlayerRequirements.includes("Grade Verification")) {
                  newCells["gf"] = "Submitted";
                } else {
                  newCells["gf"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("Birth Certificate")) {
                  newCells["bc"] = "Submitted";
                } else {
                  newCells["bc"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("1099")) {
                  newCells["oneNine"] = "Submitted";
                } else {
                  newCells["oneNine"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("waiver")) {
                  newCells["ew"] = "Submitted";
                } else {
                  newCells["ew"] = "Not Submitted";
                }
              } else {
                newCells["aau"] = "";
                newCells["gf"] = "Not Submitted";
                newCells["bc"] = "Not Submitted";
                newCells["oneNine"] = "Not Submitted";
                newCells["ew"] = "Not Submitted";
              }
              getAllPlayerRequirements = [];
              worksheet.addRow(newCells).commit();
            }
          }

          if (row.otherDetails.length > 0) {
            newCells = {};
            for (let otherData of row.otherDetails) {
              if (otherData.role != "guardian") {
                newCells = {
                  divisionName: row["divisionName"],
                  registeredName: row["registeredName"],
                  name: row["name"],
                  role: otherData.role,
                  firstName: otherData.firstName,
                  lastName: otherData.lastName,
                  email: otherData.email,
                  phone: otherData.phone,
                };
                for (let x = 0; x < otherData.documents.length; x++) {
                  newCells["aau"] = "";
                  newCells["gf"] = "";
                  newCells["bc"] = "";
                  newCells["oneNine"] = "";
                  newCells["ew"] = "";
                }
                worksheet.addRow(newCells).commit();
              }
            }
          }

          if (row.coachDetails.length > 0) {
            newCells = {};
            let getAllPlayerRequirements = [];
            for (let coachData of row.coachDetails) {
              newCells = {
                divisionName: row["divisionName"],
                registeredName: row["registeredName"],
                name: row["name"],
                role: coachData.role,
                firstName: coachData.firstName,
                lastName: coachData.lastName,
                email: coachData.email,
                phone: coachData.phone,
              };
              if (coachData.documents.length > 0) {
                for (let document of coachData.documents) {
                  getAllPlayerRequirements.push(document.key);
                  if (
                    document.requirementSetupType == "waiver" &&
                    element.eaventWaiver[0].includes(
                      document.setupId.toString()
                    )
                  ) {
                    getAllPlayerRequirements.push("waiver");
                  }
                  if (document.key == "AAU Number") {
                    newCells["aau"] = document.requirementBody;
                  }
                }
                if (getAllPlayerRequirements.includes("Grade Verification")) {
                  newCells["gf"] = "Submitted";
                } else {
                  newCells["gf"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("Birth Certificate")) {
                  newCells["bc"] = "Submitted";
                } else {
                  newCells["bc"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("1099")) {
                  newCells["oneNine"] = "Submitted";
                } else {
                  newCells["oneNine"] = "Not Submitted";
                }
                if (getAllPlayerRequirements.includes("waiver")) {
                  newCells["ew"] = "Submitted";
                } else {
                  newCells["ew"] = "Not Submitted";
                }
              } else {
                newCells["aau"] = "";
                newCells["gf"] = "Not Submitted";
                newCells["bc"] = "Not Submitted";
                newCells["oneNine"] = "Not Submitted";
                newCells["ew"] = "Not Submitted";
              }
              getAllPlayerRequirements = [];
              worksheet.addRow(newCells).commit();
            }
          }
        } else {
          worksheet.addRow(row).commit();
        }
      }
      // Commit all changes
      worksheet.commit();
    }
    workbook.commit();
    let s3FolderName = "importGames";
    let file = eventId + "-" + Date.now() + ".xlsx";
    // Upload to s3
    const key = `${s3FolderName}/${file}`;
    const params = {
      Bucket: `${S3_BUCKET}`,
      Key: key,
      Region: S3_BUCKET_REGION,
      Body: stream,
    };
    const uploaded = await s3.upload(params).promise();
    return uploaded.Location;
  } catch (error) {
    logger.error("eventSchedule.controller.uploadExcelToS3 : Internal error", {
      error,
    });
    throw new Error(error.message || "uploadExcelToS3 failed!");
  }
};

const addAutoScheduleSettings = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const checkEvent = await EventModel.findById(req.params.event)
      .select("_id")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    req.body.event = req.params.event;
    let autoSettings = await AutoSchedulerSettingsModel.findOneAndUpdate(
      { event: req.params.event },
      { $set: req.body },
      { new: true, upsert: true }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Auto Schedule Settings added successfully.",
      autoSettings
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const getAutoScheduleSettings = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const checkEvent = await EventModel.findById(req.params.event)
      .select("_id")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    let autoSettings = await AutoSchedulerSettingsModel.findOne({
      event: req.params.event,
    }).lean();
    if (!autoSettings) {
      autoSettings = await AutoSchedulerSettingsModel.create({
        event: req.params.event,
      });
    }

    return sendResponse(
      res,
      true,
      200,
      "Auto Schedule Settings fetched successfully.",
      autoSettings
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const addVenueSorting = async (req, res, next) => {
  try {
    if (!req.params.event) {
      return sendResponse(res, true, 422, "Event params is required.");
    }
    const checkEvent = await EventModel.findById(req.params.event)
      .select("_id")
      .lean();
    if (!checkEvent) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    req.body.createdBy = req.user.id;
    req.body.updatedBy = req.user.id;
    req.body.event = req.params.event;
    await VenueSortingModel.findOneAndUpdate(
      { event: req.params.event },
      {
        $set: {
          venueids: req.body.venueids,
        },
      },
      { new: true, upsert: true }
    ).lean();

    return sendResponse(
      res,
      true,
      200,
      "Venue Sorting Settings added successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const getGames = async ({ condition }) => {
  const passthroughFields = [
    "eventid",
    "pairname",
    "divisionid",
    "date",
    "status",
    "autoschedule",
    "staffRequirementdetail",
    "leftCell",
    "rightCell",
    "isPairUp",
    "startTime",
    "endTime",
    "gameDuration",
    "manual",
    "isMobileCoachUpdatedScore",
    ...scheduleGamesModelExhibitionFields,
    ...scheduleGamesModelPlaceholderFields,
    ...scheduleGamesModelTournamentsFields,
  ];

  try {
    let pipeline = [
      {
        $match: condition,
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
                            divisionName: 1,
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
                      role: "coach",
                      isDeleted: false,
                      status: { $ne: "Declined" },
                    },
                  },
                  {
                    $sort: { status: 1, createdAt: -1 },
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
                        $ifNull: ["$coachData.firstName", "$name"],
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
        },
      },
      {
        $lookup: {
          from: "eventhighlighters",
          localField: "leftCellHighlighterId",
          foreignField: "_id",
          as: "leftCell",
          pipeline: [
            {
              $project: {
                _id: 1,
                highlightColorHex: 1,
                fontColorHex: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "eventhighlighters",
          localField: "rightCellHighlighterId",
          foreignField: "_id",
          as: "rightCell",
          pipeline: [
            {
              $project: {
                _id: 1,
                highlightColorHex: 1,
                fontColorHex: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          leftCell: {
            $arrayElemAt: ["$leftCell", 0],
          },
          rightCell: {
            $arrayElemAt: ["$rightCell", 0],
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
            "gridTimeSlot",
            "venueid",
            "courtid",
            "timeslot",
            "isMoved",
          ]),
        },
      },
      ...lookupBracketStages,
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
        $lookup: {
          from: "events",
          localField: "eventid",
          foreignField: "_id",
          as: "eventDetail",
        },
      },
      {
        $addFields: {
          generalrestrictions: {
            $first: "$generalrestrictions",
          },
          eventDetail: {
            $first: "$eventDetail",
          },
        },
      },
      ...makeLookupOpponentsStages(),
      {
        $project: {
          ...makeSimpleProject([
            ...passthroughFields,
            "publishedOn",
            "teams",
            "bracket",
            "opponent1",
            "opponent2",
          ]),
          gameDuration: {
            $ifNull: ["$gameDuration", "$eventDetail.gameDuration"],
          },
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
          scheduledStatus: "scheduled",
          name: "$pairname",
          manual: { $ifNull: ["$manual", false] },
          // Note that this (infuriatingly) sets gameId to _id, so it is
          // confusing the ScheduledGameModel with the GameModel. For
          // tournaments we need to know the GameModel ID, so we copy that
          // over to tournamentGameId.  We should unpick this and stop
          // putting the wrong IDs in the wrong fields.
          tournamentGameId: "$gameId",
          gameId: "$_id",
          time: { $ifNull: ["$gridTimeSlot", "$timeslot"] },
          id: "$courtid",
          eventName: "$eventDetail.name",
          courtId: "$courtid",
          leftCell: {
            $ifNull: ["$leftCell", ""],
          },
          rightCell: {
            $ifNull: ["$rightCell", ""],
          },
          isPairUp: {
            $ifNull: ["$isPairUp", false],
          },
          isHomeExhibition: true,
          isAwayExhibition: true,
          isMoved: 1,
          gamesOnGivenDate: [],
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "divisionid",
          foreignField: "_id",
          as: "divisionData",
          pipeline: [
            {
              $project: {
                divisionName: 1,
                gender: 1,
                selectedLevel: 1,
                referees: 1,
                statMgrs: 1,
                clockMgrs: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          divisionData: {
            $first: "$divisionData",
          },
        },
      },
      ...teamBasedRestrictions(),
    ];
    const result = await ScheduleGamesModel.aggregate(pipeline);
    await addBracketFieldsToGames(result, {
      deleteBracketFieldAfterwards: true,
      abbreviatedName: true,
    });
    return result;
  } catch (err) {
    logger.error("eventSchedule.controller.getGames: failed", { error: err });
    throw err;
  }
};

const gameColors = async ({ game, home, away, team1, team2 }) => {
  try {
    let homeTeam = game.teams[0].home ? game.teams[0] : game.teams[1];
    let awayTeam = !game.teams[0].home ? game.teams[0] : game.teams[1];
    let result = {};
    result.homeColor = "";
    result.awayColor = "";
    if (homeTeam._id === home) {
      result.homeColor = "#3F48CC";
    }
    if (homeTeam._id === away) {
      result.homeColor = "#FF7F27";
    }
    if (awayTeam._id === home) {
      result.awayColor = "#3F48CC";
    }
    if (awayTeam._id === away) {
      result.awayColor = "#FF7F27";
    }
    if (result.homeColor || result.awayColor) {
      return result;
    }
    if (homeTeam?.coachProfileId === team1?.profileId.toString()) {
      result.homeColor = "#9A9FE4";
    }
    if (homeTeam?.coachProfileId === team2?.profileId.toString()) {
      result.homeColor = "#FFC5A2";
    }
    if (awayTeam?.coachProfileId === team1?.profileId.toString()) {
      result.awayColor = "#9A9FE4";
    }
    if (awayTeam?.coachProfileId === team2?.profileId.toString()) {
      result.awayColor = "#FFC5A2";
    }
    return result;
  } catch (error) {
    logger.error(error);
    return {
      homeColor: "",
      awayColor: "",
    };
  }
};

/**
 * @param {*} res
 * @param {*} next
 * @description  gridTimeSlotsFlattened
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
const gridTimeSlotsFlattened = async (req, res, next) => {
  try {
    const { event, startDate, endDate } = req.params;
    let eventDetail = await EventModel.findOne({ _id: event }).lean();
    if (!eventDetail) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    eventDetail.gameDuration =
      parseInt(req.query.gridDuration) || eventDetail.gameDuration;
    let courtIdArr = eventDetail.courtId;
    if (req.query.courts) {
      courtIdArr = req.query.courts.split(",");
      courtIdArr = courtIdArr.map((x) => mongoose.Types.ObjectId(x));
    }
    let result = [];
    if (req.body.match) {
      result = await getEventGrid({
        event,
        startDate,
        endDate,
        courtIdArr,
        eventDetail,
        match: req.body.match,
        mode: req.query.mode ? req.query.mode : "edit",
      });
      let output = [];
      for (let x of result.datesArray) {
        for (let [index, y] of x.timeslots.entries()) {
          let newObj = {
            ...x,
            ...y,
          };
          delete newObj.timeslots;
          if (index == 0) {
            let nullObj = JSON.parse(JSON.stringify(newObj));
            nullObj.time = null;
            output.push(nullObj);
          }
          output.push(newObj);
        }
      }
      return sendResponse(
        res,
        true,
        200,
        "Scheduler timeslot grids fetched successfully.",
        output,
        result.counter
      );
    }
    result = await getEventGrid({
      event,
      startDate,
      endDate,
      courtIdArr,
      eventDetail,
    });
    let output = [];
    for (let x of result.datesArray) {
      for (let [index, y] of x.timeslots.entries()) {
        let newObj = {
          ...x,
          ...y,
        };
        delete newObj.timeslots;
        if (index == 0) {
          let nullObj = JSON.parse(JSON.stringify(newObj));
          nullObj.time = null;
          output.push(nullObj);
        }
        output.push(newObj);
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Scheduler timeslot grids fetched successfully.",
      output,
      result.counter
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

// to remove filtered elements from array and return filtered elements
Array.prototype.filterpop = function (fn) {
  let filteredValues = [];
  for (let i = this.length - 1; i >= 0; i--) {
    if (fn(this[i])) {
      filteredValues.push(this.splice(i, 1)[0]);
    }
  }
  return filteredValues;
};

let getModifiedCourtData = async (output, prevDate) => {
  let availableCourts = [];
  for (let x of output) {
    let modifiedArray = JSON.parse(JSON.stringify(x));
    modifiedArray.datesAvailable = x.datesAvailable.filterpop((singleDate) => {
      if (singleDate.date == JSON.parse(JSON.stringify(prevDate))) {
        return singleDate;
      }
    });
    availableCourts.push(modifiedArray);
  }
  return availableCourts;
};

module.exports = {
  gridTimeSlotsFlattened,
  getTimeslots,
  addRestriction,
  getRestrictionById,
  deleteRestrictionById,
  getGeneralRestrictionsByEventId,
  addGeneralRestrictionsByEventId,
  gridTimeSlots,
  gridTimeCount,
  checkIfDefaultRulesSet,
  addManualScheduleSettings,
  getManualScheduleSettings,
  addCustomRule,
  getCustomRule,
  updateCustomRuleById,
  exportScheduledDetails,
  addAutoScheduleSettings,
  getAutoScheduleSettings,
  addVenueSorting,
  getGames,
  getRestrictionByEventId,
  updateRestrictionById,
};
