const mongoose = require("mongoose");
const moment = require("moment");
const StaffRequirementModel = require("../modules/schedulegames/staffRequirements.model");
const DivisionModel = require("../modules/division/division.model");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const CourtsAvailabilityModel =
  require("../modules/court/courtAvailability.model").default;
const EventRegistrationModel =
  require("../modules/eventRegistration/eventRegistration.model").default;
const {
  makeLookup,
  makeGroupFirst,
  makeSimpleProject,
} = require("../../common/helpers/mongo-utils");
const {
  addBracketFieldsToGames,
  lookupBracketStages,
} = require("../../common/modules/brackets/bracketLookups");
const {
  venueDistanceStage,
  lookupVenueStages,
} = require("../../common/venues/venue-helpers");
const {
  makeLookupOpponentsStages,
} = require("../../common/modules/game/game.helper");
const {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} = require("../modules/schedulegames/schedulegames-model-helpers");
const { teamRegisteredName } = require("./teamRegisteredName.helper");
const { checkIfGameIsCompleted } = require("../helpers/scoreboard.helper");

const logger = require("../../../app-config/utills/winston.util");

const getDivisionStaffCount = async (divisionid) => {
  try {
    let divisionData = await DivisionModel.findById(divisionid)
      .select("_id referees statMgrs clockMgrs")
      .lean();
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
  } catch (error) {
    return new Error(error.message);
  }
};
const staffScheduleData = async ({ date, courtid, eventid }) => {
  try {
    let data = await StaffRequirementModel.findOne({
      date: date,
      courtid: courtid,
      eventid: eventid,
    })
      .select("_id")
      .lean();
    return data;
  } catch (error) {
    return new Error(error.message);
  }
};
const updateStaffRequirementsCount = async ({
  staffrequirement,
  divisionDetails,
}) => {
  try {
    staffrequirement = JSON.parse(JSON.stringify(staffrequirement));
    divisionDetails = JSON.parse(JSON.stringify(divisionDetails));
    let {
      refereecount,
      clockmanagercount,
      scorekeepercount,
      staffrequiredcount,
    } = staffrequirement;
    let { referees, statMgrs, clockMgrs } = divisionDetails;
    refereecount =
      refereecount > parseInt(referees) ? refereecount : parseInt(referees);
    clockmanagercount =
      clockmanagercount > parseInt(clockMgrs)
        ? clockmanagercount
        : parseInt(clockMgrs);
    scorekeepercount =
      scorekeepercount > parseInt(statMgrs)
        ? scorekeepercount
        : parseInt(statMgrs);
    let sumTotal = refereecount + clockmanagercount + scorekeepercount;
    staffrequiredcount =
      staffrequiredcount > sumTotal ? staffrequiredcount : sumTotal;
    await StaffRequirementModel.findByIdAndUpdate(
      staffrequirement._id,
      {
        $set: {
          refereecount,
          clockmanagercount,
          scorekeepercount,
          staffrequiredcount,
        },
      },
      { new: true }
    );
  } catch (err) {
    // console.log(err)
    return err;
  }
};

const updateStaffCount = async (allGames) => {
  try {
    let refereecount = 0;
    let scorekeepercount = 0;
    let clockmanagercount = 0;
    let publishedRefereecount = 0;
    let publishedScorekeepercount = 0;
    let publishedClockmanagercount = 0;
    const publishedGamesOnly = allGames.filter(
      (game) => game.status === "published"
    );
    const unMovedGames = allGames.filter((game) => !game.isMoved);

    for (const game of unMovedGames) {
      refereecount = Math.max(
        refereecount,
        parseInt(game?.divisionid.referees ?? game?.divisionData.referees)
      );
      scorekeepercount = Math.max(
        scorekeepercount,
        parseInt(game?.divisionid.statMgrs ?? game?.divisionData.statMgrs)
      );
      clockmanagercount = Math.max(
        clockmanagercount,
        parseInt(game?.divisionid.clockMgrs ?? game?.divisionData.clockMgrs)
      );
    }

    for (const game of publishedGamesOnly) {
      publishedRefereecount = Math.max(
        publishedRefereecount,
        parseInt(game?.divisionid.referees ?? game?.divisionData.referees)
      );
      publishedScorekeepercount = Math.max(
        publishedScorekeepercount,
        parseInt(game?.divisionid.statMgrs ?? game?.divisionData.statMgrs)
      );
      publishedClockmanagercount = Math.max(
        publishedClockmanagercount,
        parseInt(game?.divisionid.clockMgrs ?? game?.divisionData.clockMgrs)
      );
    }
    const staffrequiredcount =
      refereecount + scorekeepercount + clockmanagercount;
    const publishedStaffrequiredcount =
      publishedRefereecount +
      publishedScorekeepercount +
      publishedClockmanagercount;

    return {
      refereecount,
      scorekeepercount,
      clockmanagercount,
      publishedRefereecount,
      publishedScorekeepercount,
      publishedClockmanagercount,
      staffrequiredcount,
      publishedStaffrequiredcount,
    };
  } catch (error) {
    logger.error("scheduleMatch.helper.updateStaffCount internal:error", {
      error,
    });
  }
};

const updateStaffRequirements = async (staffrequirementid) => {
  try {
    let checkNumOfGames = await ScheduleGamesModel.find({
      staffRequirementdetail: staffrequirementid,
    })
      .select("_id divisionid status isMoved")
      .populate({ path: "divisionid" })
      .lean();

    const maxCounts = await updateStaffCount(checkNumOfGames);
    await StaffRequirementModel.updateOne(
      {
        _id: staffrequirementid,
      },
      {
        $set: maxCounts,
      }
    );
  } catch (error) {
    logger.error(
      "scheduleMatch.helper.updateStaffRequirements internal:error",
      { error }
    );
  }
};

/**
 * @async
 * @function getAvailableCourts
 * @param {string} courtId
 * @param {string} organizationid
 * @param {Date} gameDate
 * @returns { Promise <Array> }
 */
const getAvailableCourts = async (courtId, organizationid, gameDate) => {
  try {
    return await CourtsAvailabilityModel.aggregate([
      {
        $match: {
          courtId: courtId,
          organizationid: organizationid,
        },
      },
      {
        $project: {
          datesAvailable: {
            $filter: {
              input: "$availability",
              as: "reply",
              cond: {
                $eq: ["$$reply.date", new Date(gameDate)],
              },
            },
          },
        },
      },
    ]);
  } catch (error) {
    logger.error("scheduleMatch.helper.getAvailableCourts.error", { error });
    return [];
  }
};

/**
 * @async
 * @function updatePastGame
 * @param {array} scheduledGame
 * @description check if manually game  is scheduled on past date from current date
 */
const updateGameToCompleted = async (scheduledGames) => {
  const updatedGamesIds = [];
  for (const scheduledGame of scheduledGames) {
    let timeFlag = checkIfGameIsCompleted(scheduledGame);
    if (timeFlag) {
      updatedGamesIds.push(scheduledGame._id);
    }
  }
  //update game status
  await ScheduleGamesModel.updateMany(
    {
      _id: { $in: updatedGamesIds },
    },
    {
      $set: {
        isGameCompleted: true,
      },
    }
  );
};

/**
 * @function getTeamsDetails
 * @param {object} condition
 * @description Get all teams data on the basis of eventRegistration
 */
const getTeamsDetails = async (condition) => {
  return await EventRegistrationModel.aggregate([
    {
      $match: condition,
    },
    makeLookup("teams", "team", "_id", "teamsDetail", {
      pipeline: [
        makeLookup("teamroles", "_id", "teamId", "coachrole", {
          pipeline: [
            {
              $match: {
                profileId: {
                  $exists: true,
                },
                isDeleted: false,
                role: "coach",
                status: "Accepted",
              },
            },
            makeLookup("profiles", "profileId", "_id", "coachData", {
              pipeline: [
                {
                  $project: {
                    firstName: 1,
                    lastName: 1,
                    name: {
                      $concat: ["$firstName", " ", "$lastName"],
                    },
                  },
                },
              ],
            }),
            {
              $unwind: {
                path: "$coachData",
                preserveNullAndEmptyArrays: true,
              },
            },
          ],
        }),
        {
          $unwind: {
            path: "$coachrole",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            coachName: {
              $ifNull: ["$coachrole.coachData.name", ""],
            },
          },
        },
      ],
    }),
    makeLookup("specificrestrictions", "team", "teams", "maxGamesPerTeam", {
      pipeline: [
        {
          $match: {
            restriction: "gamesV2",
          },
        },
        {
          $project: {
            gamesCountMax: 1,
            teams: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$maxGamesPerTeam",
        preserveNullAndEmptyArrays: true,
      },
    },
    makeLookup("divisions", "division", "_id", "divisionData", {
      pipeline: [
        {
          $project: {
            divisionName: 1,
            _id: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$divisionData",
        preserveNullAndEmptyArrays: true,
      },
    },
    makeLookup(
      "divisions",
      "initialDivision",
      "_id",
      "initialDivisionDetails",
      {
        pipeline: [
          {
            $project: {
              divisionName: 1,
              _id: 1,
            },
          },
        ],
      }
    ),
    {
      $unwind: {
        path: "$initialDivisionDetails",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        unscheduledCount: 0,
        publishedGames: 0,
        totalGames: 0,
        unPublishedScheduledGames: 0,
        repeatMatchup: 0,
        teamHomeCount: 0,
        repeatMatchupCounts: 0,
        paymentStatus: {
          $cond: {
            if: {
              $eq: ["$paid", true],
            },
            then: "Paid",
            else: "Not Paid",
          },
        },
        eventTeamName: "$registeredName",
        divisionid: "$divisionData._id",
      },
    },
    {
      $project: {
        teamId: "$teamsDetail._id",
        teamName: {
          $first: "$teamsDetail.name",
        },
        teamCoach: {
          $first: "$teamsDetail.coachName",
        },
        paymentStatus: 1,
        minGames: "$minimumGamePerteam",
        maxGames: {
          $ifNull: ["$maxGamesPerTeam.gamesCountMax", "-"],
        },
        unscheduledCount: 1,
        publishedGames: 1,
        totalGames: 1,
        unPublishedScheduledGames: 1,
        repeatMatchup: 1,
        teamHomeCount: 1,
        repeatMatchupCounts: 1,
        eventTeamName: 1,
        divisionName: "$divisionData.divisionName",
        divisionid: {
          $toString: "$divisionid",
        },
        initialDivisionName: "$initialDivisionDetails.divisionName",
        initialDivisionid: {
          $toString: { $ifNull: ["$initialDivisionDetails._id", ""] },
        },
        address: {
          $first: "$teamsDetail.address",
        },
        leagueOperatorNotes: {
          $ifNull: ["$leagueOperatorNotes", ""],
        },
        coordinates: {
          $first: "$teamsDetail.location.coordinates",
        },
      },
    },
    {
      $addFields: {
        city: {
          $ifNull: ["$address.city", ""],
        },
        state: {
          $ifNull: ["$address.state", ""],
        },
        zip: {
          $ifNull: ["$address.zip", ""],
        },
        latitude: {
          $ifNull: [{ $last: "$coordinates" }, ""],
        },
        longitude: {
          $ifNull: [{ $first: "$coordinates" }, ""],
        },
      },
    },
  ]);
};

/**
 * @function getDivisionData
 * @param  {string} from
 * @param  {string} localField
 * @param  {string} foreignField
 * @param  {string} as
 * @description Get division data according to teams of games
 */
const getDivisionData = (from, localField, foreignField, as) => {
  return makeLookup(from, localField, foreignField, as, {
    pipeline: [
      {
        $project: {
          divisionName: 1,
          gender: 1,
        },
      },
    ],
  });
};

/**
 * @function getTeamData
 * @param  {string} from
 * @param  {string} localField
 * @param  {string} foreignField
 * @param  {string} as
 * @description Get all teams on the basis of eventRegistration
 */
const getTeamData = (from, localField, foreignField, as) => {
  return makeLookup(from, localField, foreignField, as, {
    pipeline: [
      makeLookup("teamroles", "_id", "teamId", "coachrole", {
        pipeline: [
          {
            $match: {
              profileId: {
                $exists: true,
              },
              isDeleted: false,
              role: "coach",
              status: "Accepted",
            },
          },
          makeLookup("profiles", "profileId", "_id", "coachData", {
            pipeline: [
              {
                $project: {
                  firstName: 1,
                  lastName: 1,
                  name: {
                    $concat: ["$firstName", " ", "$lastName"],
                  },
                },
              },
            ],
          }),
          {
            $unwind: {
              path: "$coachData",
              preserveNullAndEmptyArrays: true,
            },
          },
        ],
      }),
      {
        $unwind: {
          path: "$coachrole",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          coachName: {
            $ifNull: ["$coachrole.coachData.name", ""],
          },
        },
      },
    ],
  });
};

/**
 * @function getStaffNameOfGames
 * @param  {string} from
 * @param  {string} localField
 * @param  {string} foreignField
 * @param  {string} as
 * @description Get Names of staff added
 */
const getStaffNameOfGames = (from, localField, foreignField, as) => {
  return makeLookup(from, localField, foreignField, as, {
    pipeline: [
      {
        $project: {
          name: {
            $concat: ["$firstName", " ", "$lastName"],
          },
        },
      },
    ],
  });
};

/**
 * @async
 * @function getScheduledGamesData
 * @param  {object} condition
 * @description Get all scheduled games data
 */
const getScheduledGamesData = async (condition) => {
  return await ScheduleGamesModel.aggregate([
    {
      $match: condition,
    },
    // event details lookup
    makeLookup("events", "eventid", "_id", "eventsDetail", {
      pipeline: [
        {
          $project: {
            gameDuration: 1,
            potentialDaysOfPlay: 1,
            requirement: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$eventsDetail",
        preserveNullAndEmptyArrays: true,
      },
    },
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
    // Home division detail of scheduled games
    getDivisionData("divisions", "divisionid", "_id", "divisionDetails"),
    // Away division detail of scheduled games
    getDivisionData(
      "divisions",
      "awayDivisionid",
      "_id",
      "awaydivisionDetails"
    ),
    {
      $unwind: {
        path: "$awaydivisionDetails",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $unwind: {
        path: "$divisionDetails",
        preserveNullAndEmptyArrays: true,
      },
    },
    // Venue details lookup
    makeLookup("venues", "venueid", "_id", "venue", {
      pipeline: [
        {
          $project: {
            venueName: 1,
            venueLocation: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$venue",
      },
    },
    // Court details lookup
    makeLookup("courts", "courtid", "_id", "court", {
      pipeline: [
        {
          $project: {
            courtName: 1,
            courtRating: 1,
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$court",
      },
    },
    // Home team data of game
    getTeamData("teams", "leftTeamId", "_id", "leftTeamDetail"),
    {
      $unwind: {
        path: "$leftTeamDetail",
        preserveNullAndEmptyArrays: true,
      },
    },
    // Away team data of game
    getTeamData("teams", "rightTeamId", "_id", "rightTeamDetail"),
    {
      $unwind: {
        path: "$rightTeamDetail",
        preserveNullAndEmptyArrays: true,
      },
    },
    // Get Max games specific restrictions registered of teams
    makeLookup(
      "specificrestrictions",
      "teams.teamid",
      "teams",
      "maxGamesPerTeam",
      {
        pipeline: [
          {
            $match: {
              restriction: "gamesV2",
            },
          },
          {
            $project: {
              gamesCountMax: 1,
              teams: 1,
            },
          },
        ],
      }
    ),
    // Get Staff requirements of events
    makeLookup(
      "staffrequirements",
      "staffRequirementdetail",
      "_id",
      "staffRequirementdetail",
      {
        pipeline: [
          {
            $project: {
              staffrequiredcount: 1,
              allotedstaff: 1,
              refereecount: 1,
              scorekeepercount: 1,
              clockmanagercount: 1,
              publishedRefereecount: 1,
              publishedScorekeepercount: 1,
              publishedClockmanagercount: 1,
              staffIds: {
                $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
              },
              referee: 1,
              scorekeeper: 1,
              clockmanager: 1,
            },
          },
        ],
      }
    ),
    {
      $unwind: {
        path: "$staffRequirementdetail",
        preserveNullAndEmptyArrays: false,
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
    // Get Referee Name added in games
    getStaffNameOfGames(
      "profiles",
      "staffRequirementdetail.referee",
      "_id",
      "refreeDetails"
    ),
    // Get ScoreKeeper Name added in games
    getStaffNameOfGames(
      "profiles",
      "staffRequirementdetail.scorekeeper",
      "_id",
      "scorekeeperDetails"
    ),
    // Get ClockManager Name added in games
    getStaffNameOfGames(
      "profiles",
      "staffRequirementdetail.clockmanager",
      "_id",
      "clockmanagerDetails"
    ),
    venueDistanceStage,
    {
      $addFields: {
        homeTeam: {
          $function: {
            body: function (teams, leftTeamDetail, rightTeamDetail) {
              let teamId;
              let teamsDetail = [leftTeamDetail, rightTeamDetail];
              if (teams[0].home) {
                teamId = teams[0].teamid;
              } else {
                teamId = teams[1].teamid;
              }
              if (teamsDetail[0]?._id.toString() === teamId?.toString()) {
                return teamsDetail[0]?.name || "T1";
              } else {
                return teamsDetail[1]?.name || "T2";
              }
            },
            args: ["$teams", "$leftTeamDetail", "$rightTeamDetail"],
            lang: "js",
          },
        },
      },
    },
    {
      $addFields: {
        staffData: {
          $function: {
            body: function (
              refreeDetails,
              scorekeeperDetails,
              clockmanagerDetails,
              staffRequirementdetail,
              maxGamesPerTeam,
              teams
            ) {
              let refree = Array.prototype.map
                .call(refreeDetails, function (item) {
                  return item.name;
                })
                .join(", ");
              let scoreKeeper = Array.prototype.map
                .call(scorekeeperDetails, function (item) {
                  return item.name;
                })
                .join(", ");
              let cloack = Array.prototype.map
                .call(clockmanagerDetails, function (item) {
                  return item.name;
                })
                .join(", ");
              let leftTeam = "-";
              let rightTeam = "-";
              if (maxGamesPerTeam.length > 0) {
                maxGamesPerTeam[0].teams.forEach((matchupTeams) => {
                  if (matchupTeams.toString() === teams[0].teamid?.toString()) {
                    leftTeam = maxGamesPerTeam[0].gamesCountMax;
                  }
                  if (matchupTeams.toString() === teams[1].teamid?.toString()) {
                    rightTeam = maxGamesPerTeam[0].gamesCountMax;
                  }
                });
              }
              return {
                refree: refreeDetails.length > 0 ? refree : "",
                refreeFilled:
                  refreeDetails.length +
                  "/" +
                  staffRequirementdetail.refereecount,
                scoreKeeper: scorekeeperDetails.length > 0 ? scoreKeeper : "",
                scoreKeeperFilled:
                  scorekeeperDetails.length +
                  "/" +
                  staffRequirementdetail.scorekeepercount,
                cloack: clockmanagerDetails.length > 0 ? cloack : "",
                cloackFilled:
                  clockmanagerDetails.length +
                  "/" +
                  staffRequirementdetail.clockmanagercount,
                leftTeam: leftTeam,
                rightTeam: rightTeam,
              };
            },
            args: [
              "$refreeDetails",
              "$scorekeeperDetails",
              "$clockmanagerDetails",
              "$staffRequirementdetail",
              "$maxGamesPerTeam",
              "$teams",
            ],
            lang: "js",
          },
        },
      },
    },
    makeLookup("restrictionstatuses", "_id", "scheduleid", "restrictions", {}),
    // Get Home team details of game based on registration
    ...teamRegisteredName("lefteventRegistration", {
      teamId: "$leftTeamId",
      eventId: "$eventid",
    }),
    // Get Away team details of game based on registration
    ...teamRegisteredName("righteventRegistration", {
      teamId: "$rightTeamId",
      eventId: "$eventid",
    }),
    makeLookup(
      "schedulegames",
      "staffRequirementdetail._id",
      "staffRequirementdetail",
      "singleDayCourtGames",
      {
        pipeline: [
          {
            $project: {
              status: 1,
            },
          },
          {
            $match: {
              status: "published",
            },
          },
        ],
      }
    ),
    {
      $project: {
        _id: {
          $toString: "$_id",
        },
        courtid: 1,
        gridTimeSlot: 1,
        mobileOverRide: 1,
        startTime: 1,
        eventid: 1,
        date: 1,
        timeslot: 1,
        gameDuration: "$eventsDetail.gameDuration",
        singleDayCourtGames: {
          $size: "$singleDayCourtGames",
        },
        publishedOn: {
          $ifNull: ["$publishedOn", ""],
        },
        status: {
          $switch: {
            branches: [
              {
                case: { $eq: ["$status", "published"] },
                then: "Published",
              },
              {
                case: { $eq: ["$status", "publishedDraft"] },
                then: "Published Draft",
              },
            ],
            default: "Unpublished",
          },
        },
        gameStatus: "$status",
        isMoved: {
          $ifNull: ["$isMoved", false],
        },
        matchType: "League",
        gender: "$divisionDetails.gender",
        leftdivisionName: "$divisionDetails.divisionName",
        rightdivisionName: "$awaydivisionDetails.divisionName",
        divisionid: "$divisionDetails._id",
        poolName: "",
        venueName: "$venue.venueName",
        courtName: "$court.courtName",
        courtRating: "$court.courtRating",
        teamAdistanceWithVenue: "$distanceObj.0",
        teamBdistanceWithVenue: "$distanceObj.1",
        distanceBetweeenTeams: "$distanceObj.2",
        leftTeamName: "$leftTeamDetail.name",
        rightTeamName: "$rightTeamDetail.name",
        leftTeamCoach: {
          $ifNull: ["$leftTeamDetail.coachName", ""],
        },
        rightTeamCoach: {
          $ifNull: ["$rightTeamDetail.coachName", ""],
        },
        coachPair: {
          $concat: [
            "$leftTeamDetail.coachName",
            "-",
            "$rightTeamDetail.coachName",
          ],
        },
        homeTeam: "$homeTeam",
        pairname: {
          $concat: ["$leftTeamDetail.name", " vs ", "$rightTeamDetail.name"],
        },
        refree: "$staffData.refree",
        cloackManager: "$staffData.cloack",
        scoreKeeper: "$staffData.scoreKeeper",
        sameCityFilter: {
          $filter: {
            input: "$restrictions",
            as: "reply",
            cond: {
              $eq: ["$$reply.description", "Same city restriction."],
            },
          },
        },
        sameOrgFilter: {
          $filter: {
            input: "$restrictions",
            as: "reply",
            cond: {
              $eq: ["$$reply.description", "Same organization restriction."],
            },
          },
        },
        leftTeamId: {
          $toString: "$leftTeamId",
        },
        rightTeamId: {
          $toString: "$rightTeamId",
        },
        refreeFilled: "$staffData.refreeFilled",
        scoreKeeperFilled: "$staffData.scoreKeeperFilled",
        cloackFilled: "$staffData.cloackFilled",
        leftTeamPaidStatus: {
          $cond: {
            if: {
              $eq: ["$lefteventRegistration.paid", true],
            },
            then: "Paid",
            else: "Not Paid",
          },
        },
        rightTeamPaidStatus: {
          $cond: {
            if: {
              $eq: ["$righteventRegistration.paid", true],
            },
            then: "Paid",
            else: "Not Paid",
          },
        },
        leftTeamGameTier: "$lefteventRegistration.minimumGamePerteam",
        rightTeamGameTier: "$righteventRegistration.minimumGamePerteam",
        leftTeamMaxGames: "$staffData.leftTeam",
        rightTeamMaxGames: "$staffData.rightTeam",
        rsvpdRefree: {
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
        rsvpdScoreKeeper: {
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
        rsvpdClockManager: {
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
        leftEventTeamName: "$lefteventRegistration.registeredName",
        rightEventTeamName: "$righteventRegistration.registeredName",
        refreeNeeded: "$staffRequirementdetail.refereecount",
        scoreKeeperNeeded: "$staffRequirementdetail.scorekeepercount",
        cloackManagerNeeded: "$staffRequirementdetail.clockmanagercount",
        publishedRefereecount: "$staffRequirementdetail.publishedRefereecount",
        publishedScorekeepercount:
          "$staffRequirementdetail.publishedScorekeepercount",
        publishedClockmanagercount:
          "$staffRequirementdetail.publishedClockmanagercount",
      },
    },
    // Get Name of referee based on resvp
    getStaffNameOfGames("profiles", "rsvpdRefree.staffId", "_id", "rsvpRefree"),
    // Get Name of ScoreKeeper based on resvp
    getStaffNameOfGames(
      "profiles",
      "rsvpdScoreKeeper.staffId",
      "_id",
      "rsvpScoreKeeper"
    ),
    // Get Name of ClockManager based on resvp
    getStaffNameOfGames(
      "profiles",
      "rsvpdClockManager.staffId",
      "_id",
      "rsvpClockManger"
    ),
    {
      $addFields: {
        sameCity: {
          $cond: {
            if: {
              $eq: [
                {
                  $size: "$sameCityFilter",
                },
                0,
              ],
            },
            then: "N/A",
            else: {
              $cond: {
                if: {
                  $eq: [
                    {
                      $first: "$sameCityFilter.status",
                    },
                    "failed",
                  ],
                },
                then: "Broken",
                else: "Kept",
              },
            },
          },
        },
        sameOrg: {
          $cond: {
            if: {
              $eq: [
                {
                  $size: "$sameOrgFilter",
                },
                0,
              ],
            },
            then: "N/A",
            else: {
              $cond: {
                if: {
                  $eq: [
                    {
                      $first: "$sameOrgFilter.status",
                    },
                    "failed",
                  ],
                },
                then: "Broken",
                else: "Kept",
              },
            },
          },
        },
        rsvpStaffData: {
          $function: {
            body: function (rsvpRefree, rsvpScoreKeeper, rsvpClockManger) {
              let refree = Array.prototype.map
                .call(rsvpRefree, function (item) {
                  return item.name;
                })
                .join(", ");
              let scoreKeeper = Array.prototype.map
                .call(rsvpScoreKeeper, function (item) {
                  return item.name;
                })
                .join(", ");
              let cloack = Array.prototype.map
                .call(rsvpClockManger, function (item) {
                  return item.name;
                })
                .join(", ");
              return {
                refree: rsvpRefree.length > 0 ? refree : "",
                cloack: rsvpClockManger.length > 0 ? cloack : "",
                rsvpScoreKeeper: rsvpScoreKeeper.length > 0 ? scoreKeeper : "",
              };
            },
            args: ["$rsvpRefree", "$rsvpScoreKeeper", "$rsvpClockManger"],
            lang: "js",
          },
        },
      },
    },
    {
      $addFields: {
        rsvpRefreeNames: "$rsvpStaffData.refree",
        rsvpScoreKeepersNames: "$rsvpStaffData.rsvpScoreKeeper",
        rsvpClockMangerNames: "$rsvpStaffData.cloack",
      },
    },
    {
      $sort: {
        date: 1,
      },
    },
    {
      $unset: [
        "sameCityFilter",
        "sameOrgFilter",
        "rsvpdRefree",
        "rsvpStaffData",
        "rsvpdScoreKeeper",
        "rsvpdClockManager",
        "rsvpRefree",
        "rsvpScoreKeeper",
        "rsvpClockManger",
        "newGame",
      ],
    },
    ...teamBasedRestrictions(),
  ]);
};

const getGameResult = async (gameid) => {
  const passthroughFields = [
    "eventid",
    "pairname",
    "divisionid",
    "date",
    "timeslot",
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
    "staffRequirementdata",
    "mobileOverRide",
    "gridTimeSlot",
    "leftCellHighlighterId",
    "rightCellHighlighterId",
    "manual",
    "isMoved",
    "previousPublishedGameId",
    "startTime",
    "endTime",
    "gameDuration",
    "isMobileCoachUpdatedScore",
    ...scheduleGamesModelExhibitionFields,
    ...scheduleGamesModelPlaceholderFields,
    ...scheduleGamesModelTournamentsFields,
  ];

  try {
    const pipeline = [
      {
        $match: {
          _id: new mongoose.Types.ObjectId(gameid),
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
                logo: { $ifNull: ["$logo", ""] },
                orgname: { $ifNull: ["$name", ""] },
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
          ...makeGroupFirst(passthroughFields),
          sortTime: {
            $first: "$STARTIME",
          },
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
                refereecount: 1,
                scorekeepercount: 1,
                clockmanagercount: 1,
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
                staffIds: {
                  $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
                },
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
          as: "staffrsvps",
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
      ...makeLookupOpponentsStages(),
      {
        $project: {
          ...makeSimpleProject([
            ...passthroughFields,
            "publishedOn",
            "sortTime",
            "teams",
            "bracket",
            "difference",
            "opponent1",
            "opponent2",
          ]),
          gameDuration: {
            $ifNull: ["$gameDuration", "$eventDetail.gameDuration"],
          },
          staffStatusCount: {
            total: "$staffRequirementdetail.staffrequiredcount",
            registered: {
              $size: {
                $filter: {
                  input: "$staffrsvps",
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
                  input: "$staffrsvps",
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
                  input: "$staffrsvps",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
          },
          staffRequirementdetail: "$staffRequirementdetail._id",
          staffRequirementdata: "$staffRequirementdetail",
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
          status: 1,
          pairname: 1,
          publishedOn: 1,
          date: 1,
          timeslot: 1,
          venueid: 1,
          courtid: 1,
          venueName: "$venue.venueName",
          courtName: "$court.courtName",
          mobileOverRide: {
            $ifNull: ["$mobileOverRide", ""],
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
          isHomeExhibition: true,
          isAwayExhibition: true,
          isMoved: 1,
          leftCell: {
            $ifNull: ["$leftCell", ""],
          },
          rightCell: {
            $ifNull: ["$rightCell", ""],
          },
        },
      },
      {
        $addFields: {
          restrictionStatus: "$restrictions",
        },
      },
      {
        $addFields: {
          // Note that this (infuriatingly) sets gameId to _id, so it is
          // confusing the ScheduledGameModel with the GameModel. For
          // tournaments we need to know the GameModel ID, so we copy that
          // over to tournamentGameId.  We should unpick this and stop
          // putting the wrong IDs in the wrong fields.
          gameId: "$_id",
          tournamentGameId: "$gameId",
        },
      },
      ...teamBasedRestrictions(),
    ];
    const result = await ScheduleGamesModel.aggregate(pipeline);
    await addBracketFieldsToGames(result, {
      abbreviatedName: true,
    });
    return result;
  } catch (error) {
    logger.error("scheduleMatch.helper.getGameResult: internal error", {
      error,
    });
  }
};

const validateConfictingTimings = (games, timeslot, gameDuration, eventId) => {
  const inputStartTime = moment(timeslot, "hh:mm a");
  const inputEndTime = inputStartTime.clone().add(gameDuration, "minutes");
  return games.find((game) => {
    const gameStartTime = moment(game.startTime, "hh:mm a");
    const gameEndTime = moment(game.endTime, "hh:mm a");
    return (
      //checks if the game is of same event and is not moved
      (game.eventid.toString() !== eventId.toString() || !game.isMoved) &&
      //checks if the game is within the timeslot
      (gameStartTime.isBetween(inputStartTime, inputEndTime, undefined, "[)") ||
        gameEndTime.isBetween(inputStartTime, inputEndTime, undefined, "(]") ||
        inputStartTime.isBetween(gameStartTime, gameEndTime, undefined, "()"))
    );
  });
};

const teamBasedRestrictions = () => {
  return [
    {
      $lookup: {
        from: "restrictionstatuses",
        localField: "_id",
        foreignField: "scheduleid",
        as: "draftViewRestrictions",
        pipeline: [
          {
            $match: {
              status: "failed",
              gridView: {
                $ne: "published",
              },
            },
          },
          {
            $unwind: {
              path: "$teamid",
            },
          },
          {
            $group: {
              _id: "$scheduleid",
              teamid: {
                $addToSet: "$teamid",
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
        as: "publishedViewRestrictions",
        pipeline: [
          {
            $match: {
              status: "failed",
              gridView: {
                $ne: "draft",
              },
            },
          },
          {
            $unwind: {
              path: "$teamid",
            },
          },
          {
            $group: {
              _id: "$scheduleid",
              teamid: {
                $addToSet: "$teamid",
              },
            },
          },
        ],
      },
    },
    {
      $addFields: {
        publishedViewRestrictionTeamIds: {
          $ifNull: [
            {
              $first: "$publishedViewRestrictions.teamid",
            },
            [],
          ],
        },
        draftViewRestrictionTeamIds: {
          $ifNull: [
            {
              $first: "$draftViewRestrictions.teamid",
            },
            [],
          ],
        },
      },
    },
  ];
};
module.exports = {
  updateStaffCount,
  updateStaffRequirements,
  getAvailableCourts,
  updateGameToCompleted,
  getTeamsDetails,
  getDivisionData,
  getTeamData,
  getStaffNameOfGames,
  getScheduledGamesData,
  getDivisionStaffCount,
  staffScheduleData,
  updateStaffRequirementsCount,
  getGameResult,
  validateConfictingTimings,
  teamBasedRestrictions,
};
