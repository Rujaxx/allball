const mongoose = require("mongoose");

const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const { validateMongoObjectId } = require("../../../v7/validationSchema/rules");
const ScheduleGamesModel = require("../../../v7/modules/schedulegames/schedulegames.model").default;
const StatModel = require("../../../v7/modules/scoreboard/stat.model");
const { Gender } = require("../../helpers/constants");
const {
  makeGroupFirst,
  makeProjectByFieldName,
  makeSimpleProject,
  makeSortSkipLimitStages,
} = require("../../helpers/mongo-utils");
const DivisionModel = require("../../../v7/modules/division/division.model");
const EventRegistration = require("../../../v7/modules/eventRegistration/eventRegistration.model").default;
const EventModel = require("../../../v7/modules/event/event.model").default;
const {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} = require("../../../v7/modules/schedulegames/schedulegames-model-helpers");
const {
  addBracketFieldsToGames,
  lookupBracketStages,
} = require("../brackets/bracketLookups");
const {
  lookupCalendarHistoryScoresStages,
} = require("../../calendar/calendar-helpers");
const { makeLookupOpponentsStages } = require("../game/game.helper");
const {
  getLeaderboardPoints,
} = require("../../leaderboard/leaderboard.helper");
const { getTeamIdsByPoolId } = require("../pools/poolTeams");
const { lookupPoolIdsForDivisionStages } = require("../pools/pool-helpers");
const {
  getRecordTeamStandings,
  getHomeAwayStanding,
  makeStandingsResult,
  standingsCalcWLStatsStage,
  standingsProjectTeamStats,
  standingsProjectWLTCounts,
  standingsWinPercentageCalcRounded,
} = require("../../standings/standings.helper");
const { STANDINGS_CATEGORY } = require("../../standings/standings-constants");

const logger = require("../../../v7/utils/winston.util").default;

exports.getMyLeaguesAllVenues = async (req, res) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.query.eventId);

    let allLeaguesVenues = await EventRegistration.findOne({
      event: req.query.eventId,
    })
      .populate([
        {
          path: "event",
          select: ["venuesId"],
          populate: [
            {
              path: "venuesId",
              match: { isDelete: false }, //conditon added for deleted venue
              select: ["venueName", "venueLogo"],
            },
          ],
        },
      ])
      .lean()
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skipData);
    if (!allLeaguesVenues) {
      return sendResponse(res, false, 404, "League not found.");
    }
    allLeaguesVenues = JSON.parse(JSON.stringify(allLeaguesVenues));
    if (
      allLeaguesVenues.event &&
      allLeaguesVenues.event.venuesId &&
      allLeaguesVenues.event.venuesId.length > 0
    ) {
      allLeaguesVenues.event.venuesId = allLeaguesVenues.event.venuesId.sort(
        (a, b) => {
          const nameA = a.venueName.toUpperCase(); // ignore upper and lowercase
          const nameB = b.venueName.toUpperCase(); // ignore upper and lowercase
          if (nameA < nameB) {
            return -1;
          }
          if (nameA > nameB) {
            return 1;
          }

          // names must be equal
          return 0;
        }
      );
    }
    let allLeaguesVenuesCount = await EventRegistration.findOne({
      event: req.query.eventId,
    })
      .populate([
        {
          path: "event",
          select: ["venuesId"],
          populate: [{ path: "venuesId", select: ["venueName"] }],
        },
      ])
      .countDocuments();

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "League venues fetched successfully.",
        totalRecords: allLeaguesVenuesCount,
        data: allLeaguesVenues,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "League venues fetched successfully.",
      allLeaguesVenues,
      allLeaguesVenuesCount
    );
  } catch (error) {
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.getMyLeagueSchedule = async (req, res, next) => {
  try {
    if (!req.query.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.query.eventId);

    let divisionCondition = {
      isDelete: false,
    };
    const gender = req.query.gender;
    if (gender === "Male") {
      divisionCondition.gender = "Male";
    } else if (gender === "Female") {
      divisionCondition.gender = "Female";
    }
    let condition = {};
    if (req.query?.divisionid) {
      condition["$or"] = req.query?.divisionid
        ? [
            { divisionid: mongoose.Types.ObjectId(req.query.divisionid) },
            { awayDivisionid: mongoose.Types.ObjectId(req.query.divisionid) },
          ]
        : {};
    }

    const pipeline = [
      {
        $match: {
          eventid: mongoose.Types.ObjectId(req.query.eventId),
          status: "published",
          ...condition,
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
            {
              $lookup: {
                from: "eventregistrations",

                as: "eventRegisterData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$team", "$$teamId"],
                          },
                          {
                            $eq: ["$event", "$$eventId"],
                          },
                        ],
                      },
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
                path: "$eventRegisterData",
                preserveNullAndEmptyArrays: true,
              },
            },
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
          sortTime: {
            $first: "$STARTIME",
          },
          ...makeGroupFirst([
            "eventid",
            "timestampDate",
            "startTimestamp",
            "endTimestamp",
            "pairname",
            "divisionid",
            "isGameCompleted",
            "isGameTie",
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
            "isMobileCoachUpdatedScore",
            ...scheduleGamesModelExhibitionFields,
            ...scheduleGamesModelPlaceholderFields,
            ...scheduleGamesModelTournamentsFields,
          ]),
        },
      },
      {
        $addFields: {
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
      ...lookupCalendarHistoryScoresStages,
      {
        $addFields: {
          "teams.selectedStatScores": {
            $ifNull: ["$calendarHistoryScores.teamsScores", []],
          },
          "teams.isMobileCoachUpdatedScore": "$isMobileCoachUpdatedScore",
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
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueData",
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
          path: "$venueData",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...lookupBracketStages,
      {
        $group: {
          _id: {
            date: "$date",
            timeslot: "$timeslot",
            // courtid:"$courtid"
          },
          match: {
            $push: {
              divisionName: "$division.divisionName",
              divisionId: "$division._id",
              ...makeProjectByFieldName([
                "scheduleId",
                "teams",
                "isGameCompleted",
                "isGameTie",
                "courtData",
                "venueData",
                "createdAt",
                "bracket",
                ...scheduleGamesModelExhibitionFields,
                ...scheduleGamesModelPlaceholderFields,
                ...scheduleGamesModelTournamentsFields,
              ]),
            },
          },
          totalgames: {
            $sum: 1,
          },
          ...makeGroupFirst([
            "eventid",
            "venueid",
            "courtid",
            "timestampDate",
            "startTimestamp",
            "endTimestamp",
          ]),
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
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          STARTIME: {
            $function: {
              body: function (startTime) {
                if (startTime) {
                  const [time, modifier] = startTime.split(" ");
                  let [hours] = time.split(":");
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
        $group: {
          _id: "$_id.date",
          matches: {
            $push: {
              pairs: "$match",
              timeSlot: "$_id.timeslot",
              startTimestamp: { $ifNull: ["$startTimestamp", ""] },
              courtData: "$courtData",
              venueData: "$venueData",
            },
          },
          totalgames: {
            $sum: "$totalgames",
          },
          ...makeGroupFirst(["eventid", "venueid", "courtid", "STARTIME"]),
          eventDateTimeStamp: {
            $first: { $ifNull: ["$timestampDate", ""] },
          },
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
                venueName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: true,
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
                ...makeSimpleProject([
                  "name",
                  "locationDesc",
                  "centralLocation",
                  "address",
                  "city",
                  "state",
                  "zip",
                  "location",
                ]),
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
      ...makeLookupOpponentsStages(),
      {
        $set: {
          matches: {
            $sortArray: {
              input: "$matches",
              sortBy: { startTimestamp: 1 },
            },
          },
        },
      },
      {
        $sort: {
          _id: 1,
        },
      },
      {
        $addFields: {
          "event.venueName": {
            $ifNull: ["$venueData.venueName", ""],
          },
        },
      },
    ];
    const data = await ScheduleGamesModel.aggregate(pipeline);
    for (const dateData of data) {
      for (const match of dateData.matches) {
        await addBracketFieldsToGames(match.pairs, {
          deleteBracketFieldAfterwards: true,
        });
      }
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "League schedule fetched successfully.",
        totalRecords: 0,
        data,
        from: "getMyLeagueSchedule",
        divisionid: req.query?.divisionid,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "League schedule fetched successfully.",
      data
    );
  } catch (error) {
    next(error);
  }
};

exports.getMyLeagueAllDivisions = async (req, res) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    //Changed league Id to event Id as it totally based on event Id irrespective of league
    if (!req.query.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.query.eventId);

    //find all divisions for this league registered event
    let condition = {};
    condition.eventId = mongoose.Types.ObjectId(req.query.eventId);
    condition.isDelete = false;
    const gender = req.query.gender;
    if (gender && !Gender.includes(gender)) {
      return sendResponse(res, false, 422, "Invalid gender.");
    }
    if (gender === "Male") {
      condition.gender = "Male";
    } else if (gender === "Female") {
      condition.gender = "Female";
    }

    const pipelineStart = [
      {
        $match: { ...condition },
      },
      {
        $addFields: {
          totalMinMaxAge: {
            $add: [
              {
                $toDouble: "$minAge",
              },
              {
                $toDouble: "$maxAge",
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          let: {
            eventID: "$eventId",
            divisionID: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$event", "$$eventID"],
                    },
                    {
                      $eq: ["$division", "$$divisionID"],
                    },
                  ],
                },
              },
            },
          ],
          as: "registeredTeams",
        },
      },
      {
        $unwind: {
          path: "$registeredTeams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          let: {
            teamId: "$registeredTeams.team",
            eventId: "$eventId",
            divisionId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$team", "$$teamId"], // Match team in eventTeams
                    },
                    {
                      $eq: ["$event", "$$eventId"], // Match event in eventTeams
                    },
                    {
                      $eq: ["$division", "$$divisionId"], // Match event in eventTeams
                    },
                  ],
                },
              },
            },
          ],

          as: "filteredTeamsWithDivisions",
        },
      },
      {
        $match: {
          filteredTeamsWithDivisions: {
            $ne: [],
          },
        },
      },
      {
        $unwind: {
          path: "$filteredTeamsWithDivisions",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: "$_id",
          ...makeGroupFirst([
            "eventId",
            "gender",
            "basedOn",
            "minAge",
            "maxAge",
            "cost",
            "baseCost",
            "referees",
            "statMgrs",
            "clockMgrs",
            "level",
            "isDelete",
            "customName",
            "customDivision",
            "selectedLevel",
            "createdAt",
            "updatedAt",
            "divisionName",
            "__v",
            "totalMinMaxAge",
          ]),
        },
      },
      ...makeSortSkipLimitStages(divisionsSortOrder, skipData, limit),
    ];

    const pipeline = [
      ...pipelineStart,
      {
        $lookup: {
          from: "eventregistrations",
          let: {
            eventID: "$eventId",
            divisionID: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$event", "$$eventID"],
                    },
                    {
                      $eq: ["$division", "$$divisionID"],
                    },
                  ],
                },
              },
            },
          ],
          as: "registeredTeamsCount",
        },
      },
      ...lookupPoolIdsForDivisionStages,
      {
        $project: {
          ...makeSimpleProject([
            "_id",
            "eventId",
            "gender",
            "basedOn",
            "minAge",
            "maxAge",
            "cost",
            "baseCost",
            "referees",
            "statMgrs",
            "clockMgrs",
            "level",
            "isDelete",
            "customName",
            "customDivision",
            "selectedLevel",
            "createdAt",
            "updatedAt",
            "divisionName",
            "totalMinMaxAge",
            "__v",
            "poolIds",
          ]),
          divisionTeamsCount: {
            $size: "$registeredTeamsCount",
          },
        },
      },
    ];

    const divisions = await DivisionModel.aggregate(pipeline);
    if (divisions.length < 1) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: true,
          statusCode: 404,
          statusMessage: "League divisions not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 422, "League divisions not found.");
    }
    const divisionsCount = await DivisionModel.aggregate(pipelineStart);

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "League divisions fetched successfully.",
        totalRecords: divisionsCount.length,
        data: divisions,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "League divisions fetched successfully.",
      divisions,
      divisionsCount.length
    );
  } catch (error) {
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.getMyLeagueAllTeamsByDivisionId = async (req, res) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    //Changed league Id to event Id as it totally based on event Id irrespective of league
    if (!req.query.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.query.eventId);

    if (!req.query.divisionId) {
      return sendResponse(res, true, 422, "Division id required.");
    }
    await validateMongoObjectId(req.query.divisionId);

    let allTeams = await EventRegistration.find({
      event: req.query.eventId,
      division: req.query.divisionId,
      isDeleted: false,
    })
      .populate([
        { path: "division", select: ["divisionName"] },
        { path: "team", select: ["name", "logo"] },
      ])
      .lean()
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skipData);
    let allTeamsCount = await EventRegistration.find({
      event: req.query.eventId,
      division: req.query.divisionId,
      isDeleted: false,
    }).countDocuments();
    if (allTeams.length < 1) {
      return sendResponse(
        res,
        true,
        422,
        "Registered teams to division not found."
      );
    }
    return sendResponse(
      res,
      true,
      200,
      "Registered teams to division fetched successfully.",
      allTeams,
      allTeamsCount
    );
  } catch (error) {
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.getMyLeagueAllTeamsByDivisions = async (req, res) => {
  try {
    //Changed league Id to event Id as it totally based on event Id irrespective of league
    if (!req.query.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.query.eventId);
    const event = await EventModel.findById(req.query.eventId).select([
      "standings",
    ]);

    const STANDINGS_SORT_FIELDS = {
      winPercentage: -1,
      wonCount: -1,
      PD: -1,
      name: 1,
    };

    if (event && event.standings != "includeWinCount") {
      delete STANDINGS_SORT_FIELDS["wonCount"];
    }

    const eventId = mongoose.Types.ObjectId(req.query.eventId);
    const pipeline = [
      {
        $match: {
          eventId,
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          let: {
            eventID: "$eventId",
            divisionID: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$event", eventId],
                    },
                    {
                      $eq: ["$division", "$$divisionID"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 0,
              },
            },
            {
              $lookup: {
                from: "teams",
                localField: "team",
                foreignField: "_id",
                as: "teamDetail",
                pipeline: [
                  {
                    $project: makeSimpleProject(["name", "logo"]),
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$teamDetail",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $match: {
                teamDetail: {
                  $ne: [],
                },
              },
            },
            {
              $project: {
                ...makeSimpleProject(["event", "division", "registeredName"]),
                _id: "$teamDetail._id",
                name: { $ifNull: ["$registeredName", "$teamDetail.name"] },
                logo: "$teamDetail.logo",
              },
            },
            {
              $lookup: {
                from: "schedulegames",
                let: {
                  eventId: "$event",
                  divisionId: "$division",
                  teamId: "$_id",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$eventid", eventId],
                          },
                          // {
                          //   $eq: ["$divisionid", "$$divisionId"],
                          // },
                          {
                            $or: [
                              {
                                $eq: ["$divisionid", "$$divisionId"],
                              },
                              {
                                $eq: ["$awayDivisionid", "$$divisionId"],
                              },
                            ],
                          },
                          {
                            $eq: ["$status", "published"],
                          },
                          {
                            $eq: ["$isPracticeGame", false],
                          },
                          {
                            $or: [
                              {
                                $eq: [
                                  {
                                    $first: "$teams.teamid",
                                  },
                                  "$$teamId",
                                ],
                              },
                              {
                                $eq: [
                                  {
                                    $last: "$teams.teamid",
                                  },
                                  "$$teamId",
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $addFields: {
                      isGameTie: {
                        $cond: {
                          if: {
                            $eq: [
                              {
                                $arrayElemAt: ["$teams.score", 0],
                              },
                              {
                                $arrayElemAt: ["$teams.score", 1],
                              },
                            ],
                          },
                          then: true,
                          else: false,
                        },
                      },
                      unTouchGameTie: {
                        $cond: {
                          if: {
                            $and: [
                              {
                                $eq: [
                                  {
                                    $arrayElemAt: ["$teams.score", 0],
                                  },
                                  0,
                                ],
                              },
                              {
                                $eq: [
                                  {
                                    $arrayElemAt: ["$teams.score", 1],
                                  },
                                  0,
                                ],
                              },
                            ],
                          },
                          then: true,
                          else: false,
                        },
                      },
                    },
                  },
                  {
                    $project: makeSimpleProject([
                      "eventid",
                      "teams",
                      "isGameCompleted",
                      "isGameTie",
                      "unTouchGameTie",
                      "isHomeExhibition",
                      "isAwayExhibition",
                      "isMobileCoachUpdatedScore",
                    ]),
                  },
                ],
                as: "games",
              },
            },
            // //facet
            {
              $facet: {
                hasGames: [
                  {
                    $match: {
                      games: {
                        $ne: [],
                      },
                    },
                  },
                  {
                    $unwind: {
                      path: "$games",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  // unwind teams
                  {
                    $unwind: {
                      path: "$games.teams",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  //addFields
                  {
                    $addFields: {
                      "games.teams.isGameCompleted": "$games.isGameCompleted",
                      "games.teams.isGameTie": "$games.isGameTie",
                      "games.teams.unTouchGameTie": "$games.unTouchGameTie",
                      "games.teams.isMobileCoachUpdatedScore":
                        "$games.isMobileCoachUpdatedScore",
                      "games.teams.isExhibition": {
                        $cond: {
                          if: "$games.teams.home",
                          then: "$games.isHomeExhibition",
                          else: "$games.isAwayExhibition",
                        },
                      },
                    },
                  },
                  //group
                  {
                    $group: {
                      _id: "$games.teams.teamid",
                      teamsData: {
                        $addToSet: "$games.teams",
                      },
                      ...makeGroupFirst(["name", "logo"]),
                      eventId: {
                        $first: "$event",
                      },
                      divisionId: {
                        $first: "$division",
                      },
                    },
                  },
                  standingsCalcWLStatsStage,
                  {
                    $project: {
                      ...standingsProjectWLTCounts,
                    },
                  },
                  {
                    $project: {
                      ...standingsProjectTeamStats,
                      winPercentage: standingsWinPercentageCalcRounded,
                    },
                  },
                  //team name and logo
                  {
                    $lookup: {
                      from: "teams",
                      let: { eventId: "$eventId" },
                      localField: "_id",
                      foreignField: "_id",
                      as: "teamDetail",
                      pipeline: [
                        {
                          $lookup: {
                            from: "eventregistrations",
                            let: { teamId: "$_id" },
                            as: "eventRegisterData",
                            pipeline: [
                              {
                                $match: {
                                  $expr: {
                                    $and: [
                                      {
                                        $eq: ["$team", "$$teamId"],
                                      },
                                      {
                                        $eq: ["$event", eventId],
                                      },
                                    ],
                                  },
                                },
                              },
                              {
                                $project: {
                                  registeredName: 1,
                                  PF: 1,
                                  PA: 1,
                                  PD: 1,
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$eventRegisterData",
                            preserveNullAndEmptyArrays: true,
                          },
                        },
                      ],
                    },
                  },
                  //unwind teams
                  {
                    $unwind: {
                      path: "$teamDetail",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  //project 5
                  {
                    $project: {
                      ...makeSimpleProject([
                        "_id",
                        "totalCount",
                        "wonCount",
                        "lossCount",
                        "tieCount",
                        "winPercentage",
                      ]),
                      name: {
                        $ifNull: [
                          "$teamDetail.eventRegisterData.registeredName",
                          "$teamDetail.name",
                        ],
                      },
                      logo: "$teamDetail.logo",
                      PF: "$teamDetail.eventRegisterData.PF",
                      PA: "$teamDetail.eventRegisterData.PA",
                      PD: "$teamDetail.eventRegisterData.PD",
                    },
                  },
                ],
                noGames: [
                  {
                    $match: {
                      games: {
                        $eq: [],
                      },
                    },
                  },
                  {
                    $addFields: {
                      totalCount: 0,
                      wonCount: 0,
                      lossCount: 0,
                      tieCount: 0,
                      winPercentage: 0,
                      PF: 0,
                      PD: 0,
                      PA: 0,
                    },
                  },
                  {
                    $project: makeSimpleProject([
                      "name",
                      "logo",
                      "_id",
                      "totalCount",
                      "wonCount",
                      "lossCount",
                      "tieCount",
                      "winPercentage",
                      "PF",
                      "PA",
                      "PD",
                    ]),
                  },
                ],
              },
            },
            {
              $project: {
                registeredTeams: {
                  $concatArrays: ["$hasGames", "$noGames"],
                },
              },
            },
          ],
          as: "registeredTeams",
        },
      },
      {
        $unwind: {
          path: "$registeredTeams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          registeredTeams: "$registeredTeams.registeredTeams",
        },
      },
      // new pipeline stages added
      {
        $unwind: {
          path: "$registeredTeams",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          let: {
            teamId: "$registeredTeams._id",
            eventId: "$eventId",
            divisionId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$team", "$$teamId"], // Match team in eventTeams
                    },
                    {
                      $eq: ["$event", eventId], // Match event in eventTeams
                    },
                    {
                      $eq: ["$division", "$$divisionId"], // Match event in eventTeams
                    },
                  ],
                },
              },
            },
          ],
          as: "filteredTeamsWithDivisions",
        },
      },
      {
        $unwind: {
          path: "$filteredTeamsWithDivisions",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $group: {
          _id: "$_id",
          ...makeGroupFirst([
            "gender",
            "divisionName",
            "minAge",
            "maxAge",
            "level",
          ]),
          registeredTeams: {
            $addToSet: "$registeredTeams",
          },
        },
      },
      //sort order
      {
        $set: {
          registeredTeams: {
            $sortArray: {
              input: "$registeredTeams",
              sortBy: STANDINGS_SORT_FIELDS,
            },
          },
        },
      },
      {
        $addFields: {
          registeredTeams: {
            $map: {
              input: "$registeredTeams",
              as: "team",
              in: {
                name: "$$team.name",
                wonCount: "$$team.wonCount",
                tieCount: "$$team.tieCount",
                winPercentage: "$$team.winPercentage",
                totalCount: "$$team.totalCount",
                lossCount: "$$team.lossCount",
                _id: "$$team._id",
                logo: "$$team.logo",
              },
            },
          },
        },
      },
      {
        $addFields: {
          totalMinMaxAge: {
            $add: [
              {
                $toDouble: "$minAge",
              },
              {
                $toDouble: "$maxAge",
              },
            ],
          },
        },
      },
      sortDivisionsStage,
      {
        $project: makeSimpleProject([
          "_id",
          "divisionName",
          "gender",
          "registeredTeams",
        ]),
      },
    ];
    const result = await DivisionModel.aggregate(pipeline);
    if (result.length < 1) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: true,
          statusCode: 404,
          statusMessage: "Divisions not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 422, "Divisions not found.");
    }

    for (let division of result) {
      let headToHeadData = await makeStandingsResult(
        { eventId },
        division.registeredTeams,
        division.registeredTeams.length
      );

      division.registeredTeams = headToHeadData.teamsStandings;
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage:
          "Registered teams to all divisions fetched successfully.",
        totalRecords: 0,
        data: result,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Registered teams to all divisions fetched successfully.",
      result
    );
  } catch (error) {
    logger.error(`getMyLeagueAllTeamsByDivision: failed: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

//https://www.figma.com/file/i4CnWQJX7X0gc8ztIG0qd6/Baller-App?node-id=3653%3A105474 figma screen
exports.getMyLeagueAllTeamsStandingByDivisionId = async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit) : 500;
    const page = req.query.page ? parseInt(req.query.page) : 1;
    const skipData = limit * (page - 1);

    req.query.limit = limit;
    req.query.skipData = skipData;

    let result;
    const validLeagueTypes = ["record", "winPer", ""];
    const validTypes = ["all", "", "division", "pool"];

    const event = await EventModel.findById(req.query.eventId).select([
      "standings",
    ]);

    req.query.standings = event.standings;
    if (
      validLeagueTypes.includes(req.query.leagueType) &&
      validTypes.includes(req.query.type)
    ) {
      result = await getRecordTeamStandings(req.query);
    } else {
      result = await getHomeAwayStanding(req.query);
    }
    const teamIdsByPoolId = await getTeamIdsByPoolId(
      req.query.eventId,
      req.query.divisionId
    );

    const data = {
      categories: STANDINGS_CATEGORY,
      teamsStandings: result.teamsStandings,
      teamIdsByPoolId,
    };

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage:
          "Registered teams standings to division fetched successfully.",
        totalRecords: result.totalCount,
        data,
        divisionId: req.query.divisionId,
        leagueType: req.query.leagueType,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Registered teams standings to division fetched successfully.",
      data,
      result.totalCount
    );
  } catch (error) {
    logger.error(`getMyLeagueAllTeamsStandingByDivisionId: failed: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

// Division detail teams leaderboard
exports.getMyLeagueTeamsLeaderBoard = async (req, res) => {
  try {
    let condition = {
      divisionId: mongoose.Types.ObjectId(req.query.divisionId),
    };
    let eventIds = [];
    if (req.query.eventId) {
      req.query.eventId = req.query.eventId.split(",");
      req.query.eventId.map((eventId) => {
        eventIds.push(mongoose.Types.ObjectId(eventId));
      });
      condition.eventId = {
        $in: eventIds,
      };
    }

    const getTeamLeaderboard = await StatModel.aggregate([
      {
        $match: {
          ...condition,
          teamId: { $exists: true },
        },
      },
      {
        $lookup: {
          from: "stattypes",
          localField: "statTypeId",
          foreignField: "_id",
          as: "statData",
          pipeline: [
            {
              $project: makeSimpleProject([
                "_id",
                "groupId",
                "uniqueKey",
                "pointValue",
              ]),
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$statData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "statgroups",
          localField: "statData.groupId",
          foreignField: "_id",
          as: "groupData",
          pipeline: [
            {
              $project: makeSimpleProject(["_id", "uniqueKey"]),
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$groupData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            teamId: "$teamId",
          },
          points: {
            $sum: {
              $cond: [
                {
                  $eq: ["$groupData.uniqueKey", "points"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          thirdPoints: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    {
                      $eq: ["$statData.uniqueKey", "thirdPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          ft: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "onePoints"],
                },
                1,
                0,
              ],
            },
          },
          asst: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "asst"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          stl: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "stl"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          twoPoints: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    {
                      $eq: ["$statData.uniqueKey", "twoPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          offReb: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "offReb"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          defReb: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "defReb"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          blk: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "blk"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          to: {
            $sum: {
              $cond: [
                {
                  $eq: ["$statData.uniqueKey", "to"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          fouls: {
            $sum: {
              $cond: [
                {
                  $eq: ["$groupData.uniqueKey", "fouls"],
                },
                "$statData.pointValue",
                0,
              ],
            },
          },
          missThirdPoints: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    {
                      $eq: ["$statData.uniqueKey", "missThirdPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          misstwoPoints: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    {
                      $eq: ["$statData.uniqueKey", "misstwoPoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          missFt: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    {
                      $eq: ["$statData.uniqueKey", "missonePoints"],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "_id.teamId",
          foreignField: "_id",
          as: "teamData",
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                let: {
                  teamId: "$_id",
                },
                as: "eventRegisterData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$team", "$$teamId"],
                          },
                          {
                            $eq: [
                              "$event",
                              mongoose.Types.ObjectId(eventIds[0]),
                            ],
                          },
                        ],
                      },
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
                path: "$eventRegisterData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: makeSimpleProject([
                "name",
                "logo",
                "eventRegisterData",
              ]),
            },
          ],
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
          _id: 0,
          teamId: "$teamData._id",
          teamName: {
            $ifNull: [
              "$teamData.eventRegisterData.registeredName",
              "$teamData.name",
            ],
          },
          teamLogo: {
            $ifNull: ["$teamData.logo", ""],
          },
          ...makeSimpleProject([
            "points",
            "ft",
            "asst",
            "thirdPoints",
            "twoPoints",
            "offReb",
            "defReb",
            "stl",
            "blk",
            "to",
            "fouls",
            "missThirdPoints",
            "misstwoPoints",
            "missFt",
          ]),
          totaltwoPoints: {
            $ifNull: [
              {
                $add: ["$twoPoints", "$misstwoPoints"],
              },
              0,
            ],
          },
          totalThirdPoints: {
            $ifNull: [
              {
                $add: ["$thirdPoints", "$missThirdPoints"],
              },
              0,
            ],
          },
          totalFts: {
            $ifNull: [
              {
                $add: ["$ft", "$missFt"],
              },
              0,
            ],
          },
        },
      },
      {
        $project: {
          _id: 0,
          ...makeSimpleProject([
            "teamId",
            "teamName",
            "teamLogo",
            "points",
            "ft",
            "missFt",
            "totalFts",
            "twoPoints",
            "misstwoPoints",
            "totaltwoPoints",
            "thirdPoints",
            "missThirdPoints",
            "totalThirdPoints",
            "asst",
            "stl",
            "defReb",
            "offReb",
            "fouls",
            "blk",
            "to",
          ]),
          ftPercentage: {
            $cond: {
              if: {
                $eq: ["$totalFts", 0],
              },
              then: 0,
              else: {
                $multiply: [
                  {
                    $divide: ["$ft", "$totalFts"],
                  },
                  100,
                ],
              },
            },
          },
          thirdPointsPercentage: {
            $cond: {
              if: {
                $eq: ["$totalThirdPoints", 0],
              },
              then: 0,
              else: {
                $multiply: [
                  {
                    $divide: ["$thirdPoints", "$totalThirdPoints"],
                  },
                  100,
                ],
              },
            },
          },
          twoPointsPercentage: {
            $cond: {
              if: {
                $eq: ["$totaltwoPoints", 0],
              },
              then: 0,
              else: {
                $multiply: [
                  {
                    $divide: ["$twoPoints", "$totaltwoPoints"],
                  },
                  100,
                ],
              },
            },
          },
        },
      },
      {
        $project: {
          ...makeSimpleProject([
            "_id",
            "teamId",
            "teamName",
            "teamLogo",
            "points",
            "ft",
            "totalFts",
            "twoPoints",
            "totaltwoPoints",
            "thirdPoints",
            "totalThirdPoints",
            "asst",
            "stl",
            "defReb",
            "offReb",
            "fouls",
            "blk",
            "to",
          ]),
          ftPercentage: {
            $round: ["$ftPercentage", 2],
          },
          thirdPointsPercentage: {
            $round: ["$thirdPointsPercentage", 2],
          },
          twoPointsPercentage: {
            $round: ["$twoPointsPercentage", 2],
          },
        },
      },
    ]);
    if (!getTeamLeaderboard.length > 0){

      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: false,
          statusCode: 400,
          statusMessage: "No teams found.",
          totalRecords: 0,
          from: "getMyLeagueTeamsLeaderBoard",
          divisionid: req.query.divisionId,
        };
      }
      return sendResponse(res, false, 400, "No teams found.");
    }

    let leaderboardPoints = await getLeaderboardPoints();

    let result = {
      getTeamLeaderboard: getTeamLeaderboard,
      leaderboardPoints: leaderboardPoints,
    };

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Teams leaderboard fetched successfully.",
        totalRecords: 0,
        data: result,
        from: "getMyLeagueTeamsLeaderBoard",
        divisionid: req.query.divisionId,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Teams leaderboard fetched successfully.",
      result
    );
  } catch (err) {
    logger.error(`getMyLeagueTeamsLeaderBoard: failed: ${err}`);
    return sendResponse(res, false, 500, "Internal Server Error", err);
  }
};

const divisionsSortOrder = {
  gender: 1,
  totalMinMaxAge: 1,
  level: 1,
};

const sortDivisionsStage = {
  $sort: divisionsSortOrder,
};
