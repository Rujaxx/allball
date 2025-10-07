const mongoose = require("mongoose");
const moment = require("moment");
const ObjectId = require("mongoose").Types.ObjectId;

const EventModel = require("../modules/event/event.model").default;
const staffRequirements = require("../modules/schedulegames/staffRequirements.model");
const DivisionModel = require("../modules/division/division.model");
const CourtModel = require("../modules/court/court.model").default;
const TeamModel = require("../modules/teams/team.model").default;
const EventRegistration =
  require("../modules/eventRegistration/eventRegistration.model").default;
const CourtsAvailability =
  require("../modules/court/courtAvailability.model").default;
const userModel = require("../modules/userAuth/user.model");
const VenueModel = require("../modules/venue/venue.model").default;
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;

const { incrementTimeSane } = require("./incrementTime");
const { createPracticeGameInvitations } = require("./createGameInvitations");
const { stringIsYes } = require("../../common/helpers/string-utils");
const {
  gameWithoutPublishedDraftExists,
  latestEditCheckForPublishedDraft,
  addToGameHistory,
} = require("./draftMode.helper");
const {
  getGameResult,
  validateConfictingTimings,
} = require("./scheduleMatch.helper");
const {
  schedulegameRestrictionsHelper,
} = require("./schedulegamesRestrictions.helper");

const schedulegame = async (
  data,
  eventid,
  userId,
  eventDetail,
  organizationid
) => {
  let response = {
    error: false,
    message: "",
  };
  let notFound = [];
  let inValid = [];
  let otherMessage = [];
  let moreThan = [];
  try {
    data.venueid = data.venue;
    data.courtid = data.court;
    data.timeslot = data.time;
    // validations for empty
    data.date = new Date(data.date);
    data.date.setSeconds(0);
    if (data.emptyColumns.length > 0) {
      response.error = true;
      notFound = [...data.emptyColumns];
    }
    if (isValidTime(data.time) === false) {
      if (moment(data.time, "YYYY-MM-DD").isValid() == false) {
        data.timeslot = data.time;
        response.error = true;
        inValid.push("time");
      }
    }
    if (moment(data.date, "YYYY-MM-DD", true).isValid() == false) {
      response.error = true;
      inValid.push("date");
    }

    if (isValidTime(data.time) === true) {
      data.timeslot = data.time;
    }

    if (moment(data.time, "YYYY-MM-DD").isValid() == true) {
      data.timeslot = parseTimeSlot(data.time);
    }

    // check for blockout dates
    let eventAvailability = await EventModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(eventid),
        },
      },
      {
        $project: {
          dates: {
            $filter: {
              input: "$blockoutsDates",
              as: "reply",
              cond: {
                $eq: ["$$reply", new Date(data.date)],
              },
            },
          },
        },
      },
    ]);
    if (moment(data.date, "YYYY-MM-DD", true).isValid()) {
      if (
        moment(eventDetail.startDate.toISOString().split("T")[0]).isAfter(
          moment(data.date.toISOString().split("T")[0])
        ) ||
        moment(eventDetail.endDate.toISOString().split("T")[0]).isBefore(
          moment(data.date.toISOString().split("T")[0])
        ) ||
        eventAvailability[0]?.dates.length > 0
      ) {
        response.error = true;
        otherMessage.push(
          "There are no time slots available on the selected date"
        );
      }
    }

    if (data.venue) {
      let venueCondition = {};
      if (!isValidObjectId(data.venue)) {
        venueCondition.venueName = data.venue;
        venueCondition.isDelete = false;
      }
      if (isValidObjectId(data.venue)) {
        venueCondition._id = mongoose.Types.ObjectId(data.venue);
        venueCondition.isDelete = false;
      }
      let getVenueData = await VenueModel.aggregate([
        {
          $match: {
            ...venueCondition,
          },
        },
        {
          $lookup: {
            from: "courtavailabilities",
            localField: "_id",
            foreignField: "venueId",
            as: "veneueResult",
            pipeline: [
              {
                $match: {
                  organizationid: mongoose.Types.ObjectId(organizationid),
                },
              },
            ],
          },
        },
        {
          $project: {
            _id: 1,
            venueName: 1,
          },
        },
      ]);
      if (getVenueData.length > 0) {
        if (!isValidObjectId(data.venue)) {
          getVenueData = getVenueData.filter(
            (value) =>
              data.venue
                .toLowerCase()
                .substr(0, data.venue.toLowerCase().indexOf("<"))
                .trim() ==
              value.venueName
                .toLowerCase()
                .substr(0, value.venueName.toLowerCase().indexOf("<"))
                .trim()
          );
          if (getVenueData.length > 1) {
            response.error = true;
            moreThan.push("venue");
          }
        }
        let venueIds = getVenueData.map((index) => index._id.toString());
        let eventVenueId = venueIds.filter((value) =>
          eventDetail.venuesId.toString().includes(value.toString())
        );
        if (eventVenueId.length > 0) {
          data.venueid = eventVenueId[0];
          if (data.court) {
            let courtCondition = {};
            if (!isValidObjectId(data.court)) {
              courtCondition.courtName = {
                $regex: data.court.replace(/[-[\]{}()*+?.,\\/^$|#\s]/g, "\\$&"),
                $options: "i",
              };
              courtCondition.isDelete = false;
              courtCondition.venueId = mongoose.Types.ObjectId(eventVenueId[0]);
            }

            if (isValidObjectId(data.court)) {
              courtCondition._id = mongoose.Types.ObjectId(data.court);
              courtCondition.isDelete = false;
              courtCondition.venueId = mongoose.Types.ObjectId(eventVenueId[0]);
            }

            let getCourtData = await CourtModel.find(courtCondition);
            if (getCourtData.length > 0) {
              if (!isValidObjectId(data.court)) {
                getCourtData = getCourtData.filter(
                  (value) =>
                    data.court
                      .toLowerCase()
                      .substr(0, data.court.toLowerCase().indexOf("<"))
                      .trim() ==
                    value.courtName
                      .toLowerCase()
                      .substr(0, value.courtName.toLowerCase().indexOf("<"))
                      .trim()
                );
                if (getCourtData.length > 1) {
                  response.error = true;
                  moreThan.push("court");
                }
              }
              data.courtid = getCourtData[0]._id;
            } else {
              response.error = true;
              notFound.push("court");
            }
          } else {
            response.error = true;
            notFound.push("court");
          }
        } else {
          response.error = true;
          notFound.push("venue");
        }
      } else {
        response.error = true;
        notFound.push("venue");
      }
    } else {
      response.error = true;
      notFound.push("venue");
    }

    if (data.venue) {
      let modifiedVenueArr = eventDetail.venuesId.filter(function (element) {
        if (element.toString() == data.venueid.toString()) {
          return element;
        }
      });

      if (modifiedVenueArr.length == 0) {
        response.error = true;
        notFound.push("venue");
      }
    }

    if (data.court) {
      let modifiedCourtArr = eventDetail.courtId.filter(function (element) {
        if (element.toString() == data.courtid.toString()) {
          return element;
        }
      });

      if (modifiedCourtArr.length == 0) {
        response.error = true;
        notFound.push("court");
      }
    }

    // Query for data about the home and away teams
    // - If ID was provided, use it to find the team
    // - Else, assume name was provided and try to find team by name
    let homeTeamData;
    let awayTeamData;

    // Get Home Team data
    let homeTeamObj = {};
    if (data.teams[0]) {
      if (!isValidObjectId(data.teams[0])) {
        homeTeamObj.event = eventid;
        homeTeamObj.registeredName = {
          $regex: data.teams[0]
            .toString()
            .replace(/[-[\]{}()*+?.,\\/^$|#\s]/g, "\\$&"),
          $options: "i",
        };
        homeTeamData = await EventRegistration.find(homeTeamObj);
        homeTeamData = homeTeamData.filter(
          (value) =>
            data.teams[0].toString().toLowerCase() ==
            value.registeredName.toLowerCase()
        );
      } else {
        homeTeamObj.event = eventid;
        homeTeamObj.team = data.teams[0];
        homeTeamData = await EventRegistration.find(homeTeamObj);
      }

      if (homeTeamData.length == 0) {
        response.error = true;
        notFound.push("homeTeam");
      }
      if (homeTeamData.length > 1) {
        response.error = true;
        moreThan.push(" homeTeam");
      }
    }

    // Get Away Team data
    let awayTeamCond = {};
    if (data.teams[1]) {
      if (!isValidObjectId(data.teams[1])) {
        awayTeamCond.event = eventid;
        awayTeamCond.registeredName = {
          $regex: data.teams[1]
            .toString()
            .replace(/[-[\]{}()*+?.,\\/^$|#\s]/g, "\\$&"),
          $options: "i",
        };
        awayTeamData = await EventRegistration.find(awayTeamCond);
        awayTeamData = awayTeamData.filter(
          (value) =>
            data.teams[1].toString().toLowerCase() ==
            value.registeredName.toLowerCase()
        );
      } else {
        awayTeamCond.event = eventid;
        awayTeamCond.team = data.teams[1];
        awayTeamData = await EventRegistration.find(awayTeamCond);
      }

      if (awayTeamData.length == 0) {
        response.error = true;
        notFound.push("awayTeam");
      }

      if (awayTeamData.length > 1) {
        response.error = true;
        moreThan.push("awayTeam");
      }
    }

    // Confirm that home and away teams are either "placeholder" teams or are different from one another
    if (
      homeTeamData &&
      awayTeamData &&
      homeTeamData.length === 1 &&
      awayTeamData.length === 1 &&
      !homeTeamData[0].isPlaceholder &&
      !awayTeamData[0].isPlaceholder &&
      homeTeamData[0].team === awayTeamData[0].team
    ) {
      response.error = true;
      otherMessage.push(`homeTeam and awayTeam both are same`);
    }

    let validations = [];
    if (response.error) {
      if (notFound.length > 0) {
        validations.push(`${removeDuplicates(notFound).join("/")} not found`);
      }
      if (inValid.length > 0) {
        validations.push(`${removeDuplicates(inValid).join("/")} is invalid`);
      }
      if (moreThan.length > 0) {
        validations.push(
          `There is more than one ${removeDuplicates(moreThan).join(
            "/"
          )} found that matches the name you entered. Please make sure all names are unique in your event`
        );
      }
      if (otherMessage.length > 0) {
        validations.push(otherMessage.join("/"));
      }
      response.message = validations.join(",");
      response.error = true;
      return response;
    }

    data.teams[0] = homeTeamData[0].team;
    data.divisionid = homeTeamData[0].division;
    data.homeTeamName = homeTeamData[0].registeredName;

    data.teams[1] = awayTeamData[0].team;
    data.awayDivisionid = awayTeamData[0].division;
    data.awayTeamName = awayTeamData[0].registeredName;
    data.pairname = data.homeTeamName + " vs " + data.awayTeamName;
    const divisionCheck = await DivisionModel.find({
      _id: [data.divisionid, data.awayDivisionid],
    })
      .sort("-divisionGameDuration")
      .lean();
    eventDetail.gameDuration =
      divisionCheck[0].divisionGameDuration ||
      data.gameDuration ||
      eventDetail.gameDuration;
    data.gameDuration = eventDetail.gameDuration;

    let condition = {};

    const allGames = await ScheduleGamesModel.find({
      date: data.date,
      courtid: data.courtid,
      organizationid: eventDetail.organizationid,
      isPracticeGame: false,
      ...condition,
    }).lean();
    let checkAgain = validateConfictingTimings(
      allGames,
      data.timeslot,
      data.gameDuration,
      eventid
    );
    if (checkAgain) {
      response.error = true;
      const getEventName = await EventModel.findOne({
        _id: checkAgain.eventid,
      }).lean();
      const eventString = getEventName?.name ? ` for ${getEventName.name}` : ``;
      otherMessage.push(
        `This court is already booked between ${checkAgain.startTime} and ${checkAgain.endTime}${eventString}.`
      );
    }

    // Check if the teams on the new game are already scheduled for another game at the requested time

    // First, check if either of the teams that were added is a "placeholder" team and if so, remove it from the list of teams to check
    let conflictingTeamIds = [];
    if (
      homeTeamData &&
      homeTeamData.length === 1 &&
      !homeTeamData[0].isPlaceholder
    ) {
      conflictingTeamIds.push(homeTeamData[0].team);
    }
    if (
      awayTeamData &&
      awayTeamData.length === 1 &&
      !awayTeamData[0].isPlaceholder
    ) {
      conflictingTeamIds.push(awayTeamData[0].team);
    }

    // Next, query for any existing scheduled games involving these teams on the requested date
    const findAllGamesOnDay = await ScheduleGamesModel.find({
      date: data.date,
      eventid: eventid, //To avoid double schedule on same court in different events
      "teams.teamid": { $in: conflictingTeamIds },
      isPracticeGame: false,
      ...condition,
    });

    // Finally, check if any of the existing games are at the same time as the new game
    const conflictingTimeExists = validateConfictingTimings(
      findAllGamesOnDay,
      data.timeslot,
      data.gameDuration,
      eventid
    );
    if (conflictingTimeExists) {
      let dateFormat = new Date(data.date);

      // Methods on Date Object will convert from UTC to users timezone
      // Set minutes to current minutes (UTC) + User local time UTC offset

      dateFormat.setMinutes(
        dateFormat.getMinutes() + dateFormat.getTimezoneOffset()
      );

      // Now we can use methods on the date obj without the timezone conversion

      let dateStr = dateFormat.toDateString();
      response.error = true;
      otherMessage.push(
        `Game is already scheduled for given teams on ${dateStr} at ${data.timeslot.toUpperCase()}`
      );
    }

    // Check if the venue and court of the new game is already scheduled at the requested time
    let venueAvailable = await checkVenueAvailability(
      data.courtid,
      userId,
      data.date,
      eventDetail.potentialDaysOfPlay,
      eventDetail.gameDuration,
      data.timeslot
    );
    // when no given date is available of court to schedule
    if (!venueAvailable.status && venueAvailable.dates.length == 0) {
      response.error = true;
      otherMessage.push("Court is not available on given Date");
    }

    let formatVenueLt = "";
    data.gridTimeSlot = data.timeslot;
    data.mobileOverRide = data.timeslot;
    if (venueAvailable.dates.length > 0) {
      for (let singleDay of eventDetail.potentialDaysOfPlay) {
        let prevDate = new Date(data.date);
        prevDate = prevDate.toISOString();
        prevDate = prevDate.split("T")[0];
        // check week day of given date with potential event day
        if (singleDay.day === moment(prevDate).format("ddd").toLowerCase()) {
          let formatDayStartTime = moment(
            singleDay.earliestStartTime,
            "hh:mm a"
          ); // day start time
          let formatDayLastTime = moment(data.timeslot, "hh:mm a"); // timeslot
          let splitVenueTime = venueAvailable.dates[0].time.split("-");
          let formatVeneuStartTime = moment(splitVenueTime[0], "hh:mm a"); // start time of court for given date.
          formatVenueLt = moment(splitVenueTime[1], "hh:mm a");
          // Moment<2023-09-15T19:00:00+05:30>    Moment<2023-09-15T09:29:00+05:30>
          if (
            formatDayLastTime.isBefore(formatDayStartTime) ||
            formatDayLastTime.isBefore(formatVeneuStartTime)
          ) {
            response.error = true;
            otherMessage.push(
              "The court is not available at the selected time"
            );
          }
        }
      }
    }

    let endTime = incrementTimeSane(data.timeslot, eventDetail.gameDuration);
    // venue
    if (moment(endTime, "hh:mm a").isAfter(formatVenueLt)) {
      response.error = true;
      otherMessage.push("The court is not available at the selected time");
    }

    data.gridTimeSlot = data.timeslot;
    data.mobileOverRide = data.timeslot;

    // If any validation errors were found, return the errors
    if (response.error) {
      if (otherMessage.length > 0) {
        validations.push(otherMessage.join(","));
      }
      response.message = validations.join(",");
      response.error = true;
      return response;
    }

    let checkStaffRequirement = await staffScheduleData(
      data.date,
      data.courtid,
      eventid
    );

    let staffRequirementId, allotedStaffForSchedule;
    if (checkStaffRequirement) {
      staffRequirementId = checkStaffRequirement._id;
      // update alloted staff to schedule
    } else {
      // insert staff requiirement data into model
      allotedStaffForSchedule = 0;
      let staffrequirementCount = await getDivionStaffCount(data.divisionid);
      let obj = {
        eventid: eventid,
        staffrequiredcount: parseInt(staffrequirementCount.staffCount),
        refereecount: parseInt(staffrequirementCount.referees),
        scorekeepercount: parseInt(staffrequirementCount.statMgrs),
        clockmanagercount: parseInt(staffrequirementCount.clockMgrs),
        allotedstaff: allotedStaffForSchedule,
        courtid: data.courtid,
        venueid: data.venueid,
        date: data.date,
      };
      let staffrequirementData = await staffRequirements.create(obj);
      staffRequirementId = staffrequirementData._id;
    }
    data.staffRequirementdetail = staffRequirementId;
    let result = await gameWithoutPublishedDraftExists(data);
    if (!result) {
      data = await latestEditCheckForPublishedDraft(data);
    }
    let teamsArray = data.teams;
    data.teams = [
      { teamid: teamsArray[0].toString(), home: true },
      { teamid: teamsArray[1].toString() },
    ];
    data.startTime = data.timeslot;
    data.eventid = eventid;
    data.endTime = incrementTimeSane(data.timeslot, eventDetail.gameDuration);
    data.isHomeExhibition = stringIsYes(data.homeExhibition);
    data.isAwayExhibition = stringIsYes(data.awayExhibition);
    if (!result) {
      result = await ScheduleGamesModel.create(data);
    }
    createPracticeGameInvitations([result]);
    if (result) {
      // check if result is not null
      await addToGameHistory(result);
    }
    const team1 = await TeamModel.findById(teamsArray[0]).lean();
    const team2 = await TeamModel.findById(teamsArray[1]).lean();
    const team1Reg = await EventRegistration.findOne({
      event: result.eventid,
      team: teamsArray[0],
    }).lean();
    const team2Reg = await EventRegistration.findOne({
      event: result.eventid,
      team: teamsArray[1],
    }).lean();
    if (team1Reg && team2Reg) {
      teamsArray = JSON.parse(JSON.stringify(teamsArray));
      condition.isMoved = false;
      await schedulegameRestrictionsHelper({
        eventid: result.eventid,
        gameDuration: data.gameDuration,
        result,
        team1,
        team2,
        condition,
        affectedGameIds: [],
        teamsArray,
        team1Reg,
        team2Reg,
        manualAssistantOn: false,
      });
    }

    const results = await getGameResult(result._id);
    if (results) {
      result = results[0];
    }
    response.error = false;
    response.message = "ok";
    response.result = result;
    return response;
  } catch (err) {
    response.error = true;
    response.message = err;
    return response;
  }
};

let checkTimeSlotAccordingToGrid = async (
  potentialDaysOfPlay,
  date,
  courtTimeRange,
  gameDuration,
  timeslot
) => {
  let startTime, lastTime;
  let checkArray = [];
  let days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  let newDate = date.toISOString().split("T")[0];
  let potentialDayExist = false;
  if (potentialDaysOfPlay) {
    for (let potentialDay of potentialDaysOfPlay) {
      if (potentialDay.day === days[moment(newDate).format("d")]) {
        potentialDayExist = true;
        startTime = potentialDay.earliestStartTime;
        lastTime = potentialDay.latestStartTime;
      }
    }

    let initialCourtTime = courtTimeRange.split("-")[0];
    let formatInitial = moment(initialCourtTime, "hh:mm a");
    let finalCourtTime = courtTimeRange.split("-")[1];
    let formatFinalCourtTime = moment(finalCourtTime, "hh:mm a");

    let formatDayStartTime = moment(startTime, "hh mm a");
    let formatDayLastTime = moment(lastTime, "hh mm a");
    let formatteddata = moment(timeslot, "hh:mm a");
    let endGameTime = formatteddata.clone().add(gameDuration, "minutes");
    if (
      formatteddata.isBetween(
        formatDayStartTime,
        formatDayLastTime,
        undefined,
        []
      ) &&
      formatteddata.isBetween(
        formatInitial,
        formatFinalCourtTime,
        undefined,
        []
      ) &&
      endGameTime.isBetween(
        formatDayStartTime,
        formatDayLastTime,
        undefined,
        []
      ) &&
      endGameTime.isBetween(formatInitial, formatFinalCourtTime, undefined, [])
    ) {
      return true;
    }
  }
  if (checkArray.length > 0) {
    if (!potentialDayExist) {
      return "stop";
    } else {
      return false;
    }
  }
};

let checkVenueAvailability = async (
  courtid,
  userId,
  date,
  potentialDays,
  gameDuration,
  timeslot
) => {
  // get organization id
  let userData = await userModel.findById(userId);
  let organizationid = userData.organizationid;
  let newDate = new Date(date);

  let courtAvailability = await CourtsAvailability.aggregate([
    {
      $match: {
        courtId: mongoose.Types.ObjectId(courtid),
        organizationid: mongoose.Types.ObjectId(organizationid),
      },
    },
    {
      $project: {
        dates: {
          $filter: {
            input: "$availability",
            as: "reply",
            cond: {
              $eq: [
                "$$reply.date",
                new Date(newDate.toISOString().split("T")[0]),
              ],
            },
          },
        },
      },
    },
  ]);
  if (courtAvailability[0].dates.length > 0) {
    let modifiedArray = [];
    const sortedDates = courtAvailability[0].dates.sort((a, b) => {
      a = moment(a.time.split("-"), "hh:mm a");
      b = moment(b.time.split("-"), "hh:mm a");
      return a - b;
    });
    let dateObj = null;
    for (const singleDate of sortedDates) {
      let startTime = moment(singleDate.time.split("-")[0], "hh:mm a");
      let endTime = moment(singleDate.time.split("-")[1], "hh:mm a");
      if (!dateObj || startTime > moment(dateObj.endTime, "hh:mm a")) {
        dateObj = {
          ...singleDate,
          startTime,
          endTime,
        };
        modifiedArray.push(dateObj);
      } else {
        dateObj.endTime = moment.max(
          moment(dateObj.endTime, "hh:mm a"),
          endTime
        );
        dateObj.time =
          dateObj.startTime.format("hh:mm a") +
          "-" +
          dateObj.endTime.format("hh:mm a");
      }
    }
    for (const singleDate of modifiedArray) {
      let filterResult = await checkTimeSlotAccordingToGrid(
        potentialDays,
        date,
        singleDate.time,
        gameDuration,
        timeslot
      );
      if (filterResult == "stop") {
        return { status: false, dates: [] };
      } else if (filterResult) {
        return { status: true, dates: [singleDate] };
      }
    }
    return { status: false, dates: modifiedArray };
  } else {
    return { status: false, dates: [] };
  }
};

let staffScheduleData = async (date, courtid, eventid) => {
  let data = await staffRequirements.findOne({
    date: date,
    courtid: courtid,
    eventid: eventid,
  });
  return data;
};

let getDivionStaffCount = async (divisionid) => {
  let divisionData = await DivisionModel.findById(divisionid);
  let count = {
    staffCount: 0,
    referees: 0,
    statMgrs: 0,
    clockMgrs: 0,
  };
  if (divisionData) {
    count.staffCount =
      parseInt(divisionData.referees) +
      parseInt(divisionData.statMgrs) +
      parseInt(divisionData.clockMgrs);

    count.referees = parseInt(divisionData.referees);
    count.statMgrs = parseInt(divisionData.statMgrs);
    count.clockMgrs = parseInt(divisionData.clockMgrs);
  }
  return count;
};

function isValidObjectId(id) {
  if (ObjectId.isValid(id)) {
    if (String(new ObjectId(id)) === id) return true;
  }
  return false;
}

function parseTimeSlot(timeSlot) {
  let formated = timeSlot.toISOString().split("T")[1];
  let formatteddata = moment(formated, "hh:mm a");
  return moment(formatteddata).format("hh:mm a");
}

function isValidTime(str) {
  const regex = new RegExp(/((1[0-2]|0?[1-9]):([0-5][0-9]) ?([AaPp][Mm]))/);
  if (str == null) {
    return false;
  }
  return regex.test(str);
}

function removeDuplicates(arr) {
  return arr.filter((item, index) => arr.indexOf(item) === index);
}

module.exports = {
  schedulegame,
};
