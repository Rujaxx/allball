import mongoose from "mongoose";
import ScheduleGames
  from "../modules/schedulegames/schedulegames.model";
import coachEvent from "../modules/coachEvent/coachEvent.model";
import {
  makeSimpleProject,
  makeSortSkipLimitStages,
  totalCountStage,
} from "../../common/helpers/mongo-utils";
import {
  lookupBracketStages,
} from "../../common/modules/brackets/bracketLookups";
import {
  lookupCalendarHistoryScoresStages,
} from "../../common/calendar/calendar-helpers";
import {
  lookupCoachEventInviteForRecipientStages,
  lookupCoachEventInviteStage,
  lookupCoachEventRsvpStages,
  lookupEventInviteAndRoleStage,
  lookupGameInviteStages,
  lookupPlayerRsvpStages,
  projectCoachRsvpCounts,
  projectPlayerRsvpCounts,
} from "../../common/invites/invite-helpers";
import {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} from "../modules/schedulegames/schedulegames-model-helpers";
import {
  getMongoTimeConvertFunction,
  getUpcomingMatchCond,
  mongoDateAdjustmentFromGivenTimezone,
} from "../../common/invites/invite-helpers.js";
import {
  getQuarterAndLookupStatsAsGameSummaryStage,
  getQuarterUpdateStatTypeId,
  makeLookupStatsAsGameSummaryStage,
} from "../../common/stats/stats-helpers";
import logger from "../../../app-config/utills/winston.util";

import { lookupVenueStages } from "../../common/venues/venue-helpers";
import { ValidatedRequest } from "../routes";
import { checkIfReelsExist } from "../../common/helpers/clipBuilder-helper";
import { RSVP_REASONS } from "../config/constants";
import CoachEventInviteModel from "../modules/coachEvent/coachEventInvitation.model";
import TeamRoleModel from "../modules/teams/teamRole.model";
import GameEventInviteModel from "../modules/coachEvent/gameEventInvitation.model";
import StaffShiftModel from "../modules/staff/staffShift.model";
import { getSportData } from "../../common/modules/teams/team-helpers";
import * as teamController from "../modules/teams/team.controller";
import { utcToZonedTime } from "date-fns-tz";

const sortOrder = {
  convertedDate: 1,
  TIME: 1,
  endTimeMillisec:1,
};

const pastOrder = {
  convertedDate: -1,
  TIME: -1,
  endTimeMillisec: -1,
};

/**
 *
 * @param {string} dateField The name of the field in your data that holds the date value (e.g., "date", "createdDate").
 * @param {string} dateValue The actual date value you want to compare against.
 * @param {string} comparison The comparison operator (e.g., "$gte", "$lt"). Defaults to "$gte" (greater than or equal to).
 * @returns {object} The date query object.
 * @description Builds a object representing a date query with a dynamic comparison operator.
 */
function buildDateQuery(dateField: string, dateValue: string, comparison: string = "$gte") {
  const query = {
    [dateField]: {
      [comparison]: new Date(dateValue)
    }
  };
  return query;
}

/**
 *
 * @param {array} eventTypeFilter Array of Types.
 * @param {array} inputTeamIds Array of teamIds (Mongoose ObjectIds).
 * @param {string|null} updatedDate The actual date value you want to compare against.
 * @param {string|null} comparator The comparison operator (e.g., "$gte", "$lt"). Defaults to "$gte" (greater than or equal to).
 * @returns {object} The coach events query object
 * @description Build coach events query using the improved buildEventsQuery function
 */
function buildEventsQuery(
  eventTypeFilter: mongoose.FilterQuery<any>,
  inputTeamIds: mongoose.Types.ObjectId[],
  updatedDate: string | null = null,
  comparator?: string
) {
  const finalQuery = [];

  if (updatedDate) {
    const dateQuery = buildDateQuery("date", updatedDate, comparator);
    finalQuery.push(dateQuery);
  }

  // Add other filter clauses (always included)
  finalQuery.push({
    isDeleted: false,
  });
  if (eventTypeFilter) {
    finalQuery.push({
      eventType: {
        $in: eventTypeFilter,
      },
    });
  }
  if (inputTeamIds) {
    finalQuery.push({
      myTeam: {
        $in: inputTeamIds,
      },
    });
  }

  return {
    $match: {
      $and: finalQuery,
    },
  };
}

export const getAllEventPipeline = async (
  req: ValidatedRequest,
  eventTypeFilter: mongoose.FilterQuery<any>,
  limit: number,
  skipData: number,
  updatedDate: string,
  timezone: string,
  inputTeamIds: mongoose.Types.ObjectId[],
  potentialGameIds: mongoose.Types.ObjectId[],
  userId: string,
) => {
  try {
    const quarterUpdateStatTypeId = await getQuarterUpdateStatTypeId();
    return [
      buildEventsQuery(
        eventTypeFilter,
        inputTeamIds,
        updatedDate.split("T")[0] + "z",
        "$gte"
      ),
      ...praticeUpcomingStage(updatedDate,timezone,0,limit + skipData),
      ...makePracticeEventLookUpDetailsPages(req,userId),
      {
        $unionWith: {
          coll: "schedulegames",
          pipeline: [
            ...gameUpcomingStage(inputTeamIds, updatedDate, potentialGameIds,timezone, 0, limit + skipData),
            ...makeUpcomingGamesLookupAllDetailsStages({
              quarterUpdateStatTypeId,
              teamId: inputTeamIds,
              teamInviteId: req.query.teamInviteId as string,
              userId: userId,
            }),
          ],
        },
      },
      {
        $addFields: {
          rsvpReasons: RSVP_REASONS,
        }
      },
      ...makeSortSkipLimitStages(sortOrder, skipData, limit),
    ];
  } catch (error: any) {
    throw new Error(error);
  }
};

export const getAllEventPastPipeline = async (
  req: ValidatedRequest,
  eventTypeFilter: mongoose.FilterQuery<any>,
  limit: number,
  skipData: number,
  updatedDate: string,
  timezone: string | undefined,
  inputTeamIds:mongoose.Types.ObjectId[],
  userId: string,
) => {
  try {
    const quarterUpdateStatTypeId =
      await getQuarterUpdateStatTypeId();
    return [
      buildEventsQuery(
        eventTypeFilter,
        inputTeamIds,
        updatedDate,
        "$lte",
      ),
      ...practicePastStage(updatedDate,timezone,0,limit + skipData),
      ...makePracticeEventLookUpDetailsPages(req,userId),
      {
        $unionWith: {
          coll: "schedulegames",
          pipeline: [
            ...gamePastStage(inputTeamIds, updatedDate, timezone, 0, limit + skipData),
            ...makeUpcomingGamesLookupAllDetailsStages({
              quarterUpdateStatTypeId,
              teamId: inputTeamIds,
              teamInviteId: req.query.teamInviteId as string,
              userId: userId,
            }),
          ],
        },
      },
      {
        $addFields: {
          rsvpReasons: RSVP_REASONS,
        }
      },
      ...makeSortSkipLimitStages(pastOrder, skipData, limit),
    ];
  } catch (err: any) {
    throw new Error(err);
  }
};

export const getAllEventPracticeCount = async (req: ValidatedRequest, eventTypeFilter: mongoose.FilterQuery<any>, updatedDate: string,inputTeamIds:mongoose.Types.ObjectId[]) => {
  try {
    let filter;
    let eventCount;
    if (req.query.type === "upcoming") {
      filter = buildEventsQuery(
        eventTypeFilter,
        inputTeamIds,
        updatedDate.split("T")[0] + "z",
        "$gte"
      );
      eventCount = await coachEvent.aggregate([
        filter,
        getUpcomingMatchCond(updatedDate),
        {
          $project: {
            _id: 1,
          },
        },
      ]);
      eventCount = eventCount.length;
    } else {
      filter = buildEventsQuery(
        eventTypeFilter,
        inputTeamIds,
        updatedDate,
        "$lte"
      );
      eventCount = await coachEvent.aggregate([
        filter,
        {
          $match: {
            $or: [
              {
                date: {
                  $lt: new Date(updatedDate.split("T")[0] + "z"),
                },
              },
              {
                $and: [
                  {
                    $and: [
                      {
                        date: {
                          $gte: new Date(updatedDate.split("T")[0] + "Z"),
                        },
                      },
                      {
                        date: {
                          $lte: new Date(updatedDate),
                        },
                      },
                    ],
                  },
                  {
                    endTimestamp: {
                      $lt: new Date(updatedDate),
                    },
                  },
                ],
              },
            ],
          },
        },
        {
          $project: {
            _id: 1,
          },
        },
      ]);
      eventCount = eventCount.length;
    }
    return eventCount;
  } catch (err: any) {
    throw new Error(err);
  }
};

export const getPracticeEvents = async (
  req: ValidatedRequest,
  eventTypeFilter: mongoose.FilterQuery<any>,
  skipData: number,
  limit: number,
  updatedDate: string,
  timezone: string | undefined,
  inputTeamIds : mongoose.Types.ObjectId[],
  userId: string,
) => {
  const isPast = req.query.type == "past"
  const comparator =  isPast ? "$lte" : "$gte";
  const filteringStage = isPast ? practicePastStage(updatedDate,timezone,skipData,limit) : praticeUpcomingStage(updatedDate,timezone,skipData,limit)
  try {
    const pipeline = [
      buildEventsQuery(
        eventTypeFilter,
        inputTeamIds,
        isPast? updatedDate : updatedDate.split("T")[0] + "z" ,
        comparator,
      ),
      ...filteringStage,
      ...makePracticeEventLookUpDetailsPages(req,userId),
      {
        $addFields: {
          rsvpReasons: RSVP_REASONS,
        }
      }
    ];
    return await coachEvent.aggregate(pipeline);
  } catch (err: any) {
    throw new Error(err);
  }
};

const praticeUpcomingStage = (updatedDate: string,timezone: string | undefined,skipData: number,limit: number) => {
 return [
  getUpcomingMatchCond(updatedDate),
  getMongoTimeConvertFunction("startTime"),
  getMongoTimeConvertFunction("endTime","endTimeMillisec"),
  ...mongoDateAdjustmentFromGivenTimezone("date", timezone),
  totalCountStage,
  ...makeSortSkipLimitStages(sortOrder, skipData, limit),
 ]
}

const practicePastStage = (updatedDate: string,timezone: string | undefined,skipData: number,limit: number) => {
  return [
    {
      $match: {
        $or: [
          {
            date: {
              $lt: new Date(updatedDate.split("T")[0] + "z"),
            },
          },
          {
            $and: [
              {
                $and: [
                  {
                    date: {
                      $gte: new Date(updatedDate.split("T")[0] + "Z"),
                    },
                  },
                  {
                    date: {
                      $lte: new Date(updatedDate),
                    },
                  },
                ],
              },
              {
                endTimestamp: {
                  $lt: new Date(updatedDate),
                },
              },
            ],
          },
        ],
      },
    },
    getMongoTimeConvertFunction("startTime"),
    getMongoTimeConvertFunction("endTime","endTimeMillisec"),
    ...mongoDateAdjustmentFromGivenTimezone("timestampDate", timezone),
    totalCountStage,
    ...makeSortSkipLimitStages(pastOrder, skipData, limit),
  ]
}

const projectPracticeEventsStage = {
  $project: {
    ...makeSimpleProject([
      "arrivalTime",
      "startTime",
      "endTime",
      "endTimestamp",
      "startTimestamp",
      "jerseyColor",
      "prePractice",
      "postPractice",
      "coachId",
      "eventName",
      "eventType",
      "myTeam",
      "myTeamDetail",
      "opponentTeam",
      "date",
      "location",
      "address",
      "pushNotification",
      "landmarkLocation",
      "createdBy",
      "isDeleted",
      "createdAt",
      "updatedAt",
      "eventInviteData",
      "recurring",
      "totalCount",
      "convertedDate",
      "TIME",
      "endTimeMillisec"
    ]),
    sportData: {$ifNull: ["$sportData", {}]},
    invitationStatus: { $ifNull: ["$invites.status", "Maybe"] },
    reason: { $ifNull: ["$invites.reason", ""] },
    eventLogo: { $ifNull: ["$eventLogo", ""] },
    eventId: "$_id",
    ...projectCoachRsvpCounts,
    timezone: {
      $ifNull: ["$timezone", {}],
    },
  },
};

export const getAllEventGameCount = async (req: ValidatedRequest, updatedDate: string,inputTeamIds: mongoose.Types.ObjectId[],potentialGameIds: mongoose.Types.ObjectId[]) => {
  try {
    let eventCount;
    if (req.query.type === "upcoming") {
      eventCount = await ScheduleGames.aggregate([
        {
          $match: {
            $expr: {
              $and: [
                {
                  $or: [
                    {
                      $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                    },
                    {
                      $in: [{ $last: "$teams.teamid" }, inputTeamIds],
                    },
                    {
                      $in: ["$_id",potentialGameIds]
                    }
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
        {
          $project: {
            _id: 1,
          },
        },
      ]);
    } else {
      //past game count
      eventCount = await ScheduleGames.aggregate([
        {
          $match: {
            $expr: {
              $and: [
                {
                  $or: [
                    {
                      $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                    },
                    {
                      $in: [{ $last: "$teams.teamid" }, inputTeamIds],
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
              $lte: new Date(updatedDate),
            },
          },
        },
        {
          $match: {
            $or: [
              {
                timestampDate: {
                  $lt: new Date(updatedDate.split("T")[0] + "z"),
                },
              },
              {
                $and: [
                  {
                    $and: [
                      {
                        timestampDate: {
                          $gte: new Date(updatedDate.split("T")[0] + "Z"),
                        },
                      },
                      {
                        timestampDate: {
                          $lte: new Date(updatedDate),
                        },
                      },
                    ],
                  },
                  {
                    endTimestamp: {
                      $lt: new Date(updatedDate),
                    },
                  },
                ],
              },
            ],
          },
        },
        {
          $project: {
            _id: 1,
          },
        },
      ]);
    }
    eventCount = eventCount.length;
    return eventCount;
  } catch (err: any) {
    throw new Error(err);
  }
};

export const getAllEventPipelineForChat = async (
  req: ValidatedRequest,
  events: mongoose.Types.ObjectId[],
  eventTypeFilter: mongoose.FilterQuery<any>,
  limit: number,
  skipData: number
) => {
  try {
    const lookupStatsAsGameSummaryStage =
      await getQuarterAndLookupStatsAsGameSummaryStage();
    const inputTeamIds = (req.query.teamId as string[]).map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    return [
      buildEventsQuery(eventTypeFilter, inputTeamIds),
      ...lookupCoachEventRsvpStages(),
      ...lookupMyTeamDetailStages(),
      lookupCoachEventInviteStage({ withTeamRoleFilter: true, role: null }),
      ...lookupCoachEventInviteForRecipientStages(
        req.query.teamInviteId,
        req.user.id
      ),
      {
        $project: {
          ...makeSimpleProject([
            "arrivalTime",
            "startTime",
            "startTimestamp",
            "endTimestamp",
            "endTime",
            "jerseyColor",
            "prePractice",
            "postPractice",
            "coachId",
            "eventName",
            "eventType",
            "myTeam",
            "myTeamDetail",
            "opponentTeam",
            "date",
            "location",
            "address",
            "pushNotification",
            "landmarkLocation",
            "createdBy",
            "isDeleted",
            "createdAt",
            "updatedAt",
            "eventInviteData",
            "STARTIME",
          ]),
          timezone: {
            $ifNull: ["$timezone", {}],
          },
          invitationStatus: { $ifNull: ["$invites.status", "Maybe"] },
          reason: { $ifNull: ["$invites.reason", ""] },
          ...projectCoachRsvpCounts,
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
                          $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                        },
                        {
                          $in: [{ $last: "$teams.teamid" }, inputTeamIds],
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
            lookupStatsAsGameSummaryStage,
            ...lookupCalendarHistoryScoresStages,
            {
              $addFields: { teamScores: "$teams" },
            },
            lookupTeamsWithCoachDetailsStage(),
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "gameData",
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
              $lookup: {
                from: "divisions",
                localField: "divisionid",
                foreignField: "_id",
                as: "division",
                pipeline: [
                  {
                    $project: {
                      divisionName: { $ifNull: ["$divisionName", ""] },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                preserveNullAndEmptyArrays: true,
                path: "$division",
              },
            },
            ...lookupVenueStages(),
            {
              $unwind: {
                path: "$gameData",
              },
            },
            ...lookupEventRegistrationStages(),
            lookupPlayerPendingCountStage(inputTeamIds, req.user.id),
            ...lookupPlayerRsvpStages(inputTeamIds),
            lookupEventInviteAndRoleStage(inputTeamIds),
            ...lookupGameInviteStages(
              inputTeamIds,
              req.query.teamInviteId,
              req.user.id
            ),
            ...lookupBracketStages,
            {
              $project: {
                ...makeSimpleProject([
                  "bracket",
                  "eventid",
                  "pairname",
                  "teams",
                  "teamScores",
                  "gameData",
                  "publishedOn",
                  "startTimestamp",
                  "endTimestamp",
                  "timeslot",
                  "venue",
                  "eventInviteData",
                  "STARTIME",
                  "isMobileCoachUpdatedScore",
                  ...scheduleGamesModelExhibitionFields,
                  ...scheduleGamesModelPlaceholderFields,
                  ...scheduleGamesModelTournamentsFields,
                ]),
                timezone: {
                  $ifNull: ["$timezone", {}],
                },
                division: { $ifNull: ["$division", {}] },
                date: "$timestampDate",
                startTime: {
                  $ifNull: ["$startTime", ""],
                },
                arrivalTime: {
                  $ifNull: ["$arrivalTime", ""],
                },
                endTime: {
                  $ifNull: ["$endTime", ""],
                },
                invitationStatus: { $ifNull: ["$invites.status", "Maybe"] },
                reason: { $ifNull: ["$invites.reason", ""] },
                isPracticeGame: { $ifNull: ["$isPracticeGame", false] },
                ...projectPlayerRsvpCounts,
                eventType: { $literal: "game" },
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
                selectedStatScores: {
                  $ifNull: ["$calendarHistoryScores.teamsScores", []],
                },
              },
            },
            {
              $match: {
                _id: { $in: events },
              },
            },
          ],
        },
      },
      {
        $sort: { date: 1, startTimestamp: 1 },
      },
      {
        $setWindowFields: {
          output: { total: { $count: {} } },
        },
      },
      { $skip: skipData },
      { $limit: limit },
    ];
  } catch (error: any) {
    throw new Error(error);
  }
};

export const getGameEvents = async (
  req: ValidatedRequest,
  limit: number,
  skipData: number,
  updatedDate: string,
  timezone: string | undefined,
  inputTeamIds:mongoose.Types.ObjectId[],
  potentialGameIds: mongoose.Types.ObjectId[] = [],
  userId :string,
) => {
  try {
    const quarterUpdateStatTypeId = await getQuarterUpdateStatTypeId();
    const filteringStage = req.query.type == "past" ? gamePastStage(inputTeamIds, updatedDate, timezone, skipData, limit) : gameUpcomingStage(inputTeamIds, updatedDate, potentialGameIds,timezone, skipData, limit)
    return await ScheduleGames.aggregate(scheduleGameslistingPipeline(req,filteringStage,inputTeamIds,quarterUpdateStatTypeId,userId));
  } catch (err: any) {
    throw new Error(err);
  }
}

const scheduleGameslistingPipeline = (req: ValidatedRequest, filteringStage: any[], inputTeamIds: mongoose.Types.ObjectId[],quarterUpdateStatTypeId: any,userId:string): mongoose.PipelineStage[] => {
  return [
    ...filteringStage,
    ...makeUpcomingGamesLookupAllDetailsStages({
      quarterUpdateStatTypeId,
      teamId: inputTeamIds,
      teamInviteId: req.query.teamInviteId as string,
      userId: userId,
    }),
  ];
}

const gameUpcomingStage = (inputTeamIds: mongoose.Types.ObjectId[], updatedDate: string, potentialGameIds: mongoose.Types.ObjectId[],timezone: string | undefined, skipData: number, limit: number) => {
  return [
    {
      $match: {
        $expr: {
          $and: [
            {
              $or: [
                {
                  $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                },
                {
                  $in: [{ $last: "$teams.teamid" }, inputTeamIds],
                },
                {
                  $in: ["$_id",potentialGameIds]
                }
              ],
            },
            {
              $eq: ["$status", "published"],
            },
            {
              $gte: ["$timestampDate", new Date(updatedDate.split("T")[0] + "z")]
            }
          ],
        },
      },
    },
    getUpcomingMatchCond(updatedDate),
    getMongoTimeConvertFunction("startTime"),
    getMongoTimeConvertFunction("endTime","endTimeMillisec"),
    ...mongoDateAdjustmentFromGivenTimezone("timestampDate", timezone) as any,
    totalCountStage,
    ...makeSortSkipLimitStages(sortOrder, skipData, limit),
  ]
}

const gamePastStage = (inputTeamIds: mongoose.Types.ObjectId[], updatedDate: string, timezone: string | undefined, skipData: number, limit: number) => {
  return [
    {
      $match: {
        $expr: {
          $and: [
            {
              $or: [
                {
                  $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                },
                {
                  $in: [{ $last: "$teams.teamid" }, inputTeamIds],
                },
              ],
            },
            {
              $eq: ["$status", "published"],
            },
            {
              $lte: ["$timestampDate", new Date(updatedDate)]
            }
          ],
        },
      },
    },
    {
      $match: {
        $or: [
          {
            timestampDate: {
              $lt: new Date(updatedDate.split("T")[0] + "z"),
            },
          },
          {
            $and: [
              {
                $and: [
                  {
                    timestampDate: {
                      $gte: new Date(updatedDate.split("T")[0] + "Z"),
                    },
                  },
                  {
                    timestampDate: {
                      $lte: new Date(updatedDate),
                    },
                  },
                ],
              },
              {
                endTimestamp: {
                  $lt: new Date(updatedDate),
                },
              },
            ],
          },
        ],
      },
    },
    getMongoTimeConvertFunction("startTime"),
    getMongoTimeConvertFunction("endTime","endTimeMillisec"),
    ...mongoDateAdjustmentFromGivenTimezone("timestampDate", timezone) as any,
    totalCountStage,
    ...makeSortSkipLimitStages(pastOrder, skipData, limit),
  ]
}

export function makeUpcomingGamesLookupAllDetailsStages({
  quarterUpdateStatTypeId,
  teamId,
  teamInviteId,
  userId,
}: {
  quarterUpdateStatTypeId: mongoose.Types.ObjectId,
  teamId: mongoose.Types.ObjectId[],
  teamInviteId: mongoose.Types.ObjectId | string,
  userId: mongoose.Types.ObjectId | string,
}) {
  return [
    makeLookupStatsAsGameSummaryStage(quarterUpdateStatTypeId),
    ...lookupCalendarHistoryScoresStages,
    {
      $addFields: { teamScores: "$teams" },
    },
    lookupTeamsWithCoachDetailsStage(),
    {
      $lookup: {
        from: "events",
        localField: "eventid",
        foreignField: "_id",
        as: "gameData",
        pipeline: [
          {
            $project: {
              name: 1,
              logo: 1,
              sportId: 1,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "divisions",
        localField: "divisionid",
        foreignField: "_id",
        as: "division",
        pipeline: [
          {
            $project: {
              divisionName: { $ifNull: ["$divisionName", ""] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        preserveNullAndEmptyArrays: true,
        path: "$division",
      },
    },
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
    ...lookupVenueStages(),
    {
      $unwind: {
        path: "$gameData",
      },
    },
    {
      $addFields: {
        sportId: "$gameData.sportId",
      },
    },
    lookupPlayerPendingCountStage(teamId, userId as string),
    ...lookupPlayerRsvpStages(teamId),
    lookupEventInviteAndRoleStage(teamId),
    ...lookupGameInviteStages(teamId, teamInviteId, userId),
    ...lookupVideoStages,
    ...lookupEventRegistrationStages(),
    ...lookupBracketStages,
    ...getSportData(),
    {
      $project: {
        ...makeSimpleProject([
          "eventid",
          "pairname",
          "teams",
          "bracket",
          "teamScores",
          "gameData",
          "publishedOn",
          "startTimestamp",
          "endTimestamp",
          "timeslot",
          "venue",
          "eventInviteData",
          "STARTIME",
          "TIME",
          "endTimeMillisec",
          "convertedDate",
          "isMobileCoachUpdatedScore",
          "gameModelData",
          "recurring",
          "totalCount",
          ...scheduleGamesModelExhibitionFields,
          ...scheduleGamesModelPlaceholderFields,
          ...scheduleGamesModelTournamentsFields,
        ]),
        sportData: { $ifNull: ["$sportData", {}] },
        eventName: { $ifNull: ["$gameData.name", ""] },
        eventLogo: { $ifNull: ["$gameData.logo", ""] },
        eventId: "$eventid",
        timezone: {
          $ifNull: ["$timezone", {}],
        },
        division: { $ifNull: ["$division", {}] },
        date: "$timestampDate",
        startTime: {
          $ifNull: ["$startTime", ""],
        },
        arrivalTime: {
          $ifNull: ["$arrivalTime", ""],
        },
        endTime: {
          $ifNull: ["$endTime", ""],
        },
        invitationStatus: { $ifNull: ["$invites.status", "Maybe"] },
        reason: { $ifNull: ["$invites.reason", ""] },
        isPracticeGame: { $ifNull: ["$isPracticeGame", false] },
        ...projectPlayerRsvpCounts,
        eventType: { $literal: "game" },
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
      },
    },
    {
      $addFields: {
        rsvpReasons: RSVP_REASONS,
      },
    },
    ...checkIfReelsExist()
  ];
}

function lookupPlayerPendingCountStage(teamId: mongoose.Types.ObjectId[], recipientId: string) {
  return {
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
                  $eq: ["$recipient", new mongoose.Types.ObjectId(recipientId)],
                },
                {
                  $eq: ["$role", "player"],
                },
                {
                  $in: ["$teamId", teamId],
                },
              ],
            },
          },
        },
      ],
    },
  };
}

export function lookupMyTeamDetailStages(as = "myTeamDetail") {
  return [
    lookupTeamsWithCoachDetailsStage(as, "myTeam"),
    {
      $unwind: {
        path: `$${as}`,
      },
    },
  ];
}

export function lookupTeamsWithCoachDetailsStage(
  as = "teams",
  localField = "teams.teamid"
) {
  return {
    $lookup: {
      from: "teams",
      localField,
      foreignField: "_id",
      as,
      pipeline: [
        {
          $lookup: {
            from: "teamroles",
            localField: "_id", // theses is team id
            foreignField: "teamId",
            as: "coachDetails",
            pipeline: [
              {
                $match: {
                  profileId: { $exists: true },
                  isDeleted: false,
                  role: "coach",
                  status: "Accepted",
                },
              },
              {
                $lookup: {
                  from: "profiles",
                  localField: "profileId",
                  foreignField: "_id",
                  as: "coachprofile",
                  pipeline: [
                    {
                      $project: {
                        name: { $ifNull: ["$name", ""] },
                        firstName: { $ifNull: ["$firstName", ""] },
                        lastName: { $ifNull: ["$lastName", ""] },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  preserveNullAndEmptyArrays: true,
                  path: "$coachprofile",
                },
              },
            ],
          },
        },
        {
          $addFields: {
            coachDetails: {
              $arrayElemAt: ["$coachDetails.coachprofile", 0],
            },
          },
        },
        {
          $project: {
            coachDetails: 1,
            name: 1,
            logo: 1,
          },
        },
      ],
    },
  };
}

const lookupVideoStages = [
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
];

export function lookupEventRegistrationStages(){
  return [
    {
      $lookup: {
        from: "eventregistrations",
        let: {
          teams: "$teams",
          eventId: "$eventid",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $in: ["$team", "$$teams._id"],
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
              team: 1,
              registeredName: 1,
            },
          },
        ],
        as: "registeredEvent",
      },
    },
    {
      $addFields: {
        teams: {
          $map: {
            input: "$teams",
            as: "teams",
            in: {
              $mergeObjects: [
                "$$teams",
                {
                  eventRegisterName: {
                    $let: {
                      vars: {
                        matchedEvent: {
                          $arrayElemAt: [
                            {
                              $filter: {
                                input: "$registeredEvent",
                                as: "event",
                                cond: {
                                  $eq: ["$$event.team", "$$teams._id"],
                                },
                              },
                            },
                            0,
                          ],
                        },
                      },
                      in: "$$matchedEvent.registeredName",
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
        teams: {
          $map: {
            input: "$teams",
            as: "team",
            in: {
              $mergeObjects: [
                "$$team",
                {
                  name: {
                    $ifNull: ["$$team.eventRegisterName", "$$team.name"],
                  },
                  eventRegisterName: {
                    $ifNull: ["$$team.eventRegisterName", ""],
                  },
                },
              ],
            },
          },
        },
      },
    },
  ]
};

export const getUpcomingEventsRsvpCount = async (teamIds: any[], userId: string, updatedDate: string) => {
  try {
    const inputTeamIds = (teamIds as string[]).map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    const teamInvites = await TeamRoleModel.aggregate([
      {
        $match: {
          profileId: new mongoose.Types.ObjectId(userId),
          teamId: { $in: inputTeamIds },
          isDeleted: false,
          status: "Accepted",
        },
      },
      {
        $group: {
          _id: {
            teamId: "$teamId",
          },
          invitationId: {
            $first: "$_id",
          },
        },
      },
    ]);
    if (teamInvites.length < 1) {
      return 0; // not a part of any team so returning zero
    }
    const teamInvitesIds = teamInvites.map(x => x.invitationId)
    const filter = buildEventsQuery(
      ["practice", "activity"],
      inputTeamIds,
      updatedDate.split("T")[0] + "z",
      "$gte"
    );
    // find upcoming practice and activity events
    const coachEvents = await coachEvent.aggregate([
      filter,
      getUpcomingMatchCond(updatedDate),
      {
        $project: {
          _id: 1,
        },
      },
    ]);
    // find upcoming games
    const publishedGames = await ScheduleGames.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $or: [
                  {
                    $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                  },
                  {
                    $in: [{ $last: "$teams.teamid" }, inputTeamIds],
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
      getUpcomingMatchCond(updatedDate),
      {
        $project: {
          _id: 1,
        },
      },
    ])

    let gameRsvpCount = 0;
    let coachEventRsvpCount = 0;

    // fetch rsvp count of upcoming games
    if (publishedGames.length > 0) {
      gameRsvpCount = await GameEventInviteModel
        .countDocuments({
          calendarEventId: { $in: publishedGames.map(x => x._id) },
          teamInvite: { $in: teamInvitesIds },
          teamId: { $in: inputTeamIds },
          status: "Maybe",
          isDeleted: false
        })
    }

    // fetch rsvp count of upcoming practice events
    if (coachEvents.length > 0) {
      coachEventRsvpCount = await CoachEventInviteModel.countDocuments(
        {
          coachEvent: { $in: coachEvents.map(x => x._id) },
          teamInvite: { $in: teamInvitesIds },
          status: "Maybe",
          isDeleted: false
        }
      );
    }

    return gameRsvpCount + coachEventRsvpCount
  } catch (error) {
    logger.error("getAllEvent.helper.getUpcomingEventsRsvpCount failed:",{ error })
    return 0;
  }
}

//make team wise rsvp count
type rsvp = {
  teamId: number;
};

type RsvpData = {
  teamId: string;
  pendingCount: number;
};

function countTeamOccurrences(rsvpData: rsvp[]) {
  const pendingEventRsvpData: Record<string, number> = {};
  const result: RsvpData[] = [];

  rsvpData.forEach((rsvp) => {
    pendingEventRsvpData[rsvp.teamId] =
      (pendingEventRsvpData[rsvp.teamId] || 0) + 1;
  });

  for (const [teamId, count] of Object.entries(pendingEventRsvpData)) {
    result.push({ teamId, pendingCount: count });
  }
  return result;
}

export const getTeamWiseUpcomingEventRsvpCount = async (req: any, res: any, next: any, updatedDate: string) => {
  try {
    const userTeams = await teamController.getMyTeams(req, res, next);

    let orgTeamIds = [];
    let orgIds: string[] = [];
    for (let team of userTeams as {
      teamId: string;
      organizationid: string;
      organizationAdded: string;
    }[]) {
      if (
        team.organizationAdded &&
        !orgIds.includes(team.organizationid.toString())
      ) {
        orgTeamIds.push({
          teamId: team.teamId,
          organizationid: team.organizationid,
        });
        orgIds.push(team.organizationid.toString());
      }
    }
    const inputTeamIds = (userTeams as { teamId: string }[]).map(
      (team) => new mongoose.Types.ObjectId(team.teamId)
    );
    const teamInvites = await TeamRoleModel.aggregate([
      {
        $match: {
          profileId: new mongoose.Types.ObjectId(req.query.userId),
          teamId: { $in: inputTeamIds },
          isDeleted: false,
          status: "Accepted",
        },
      },
      {
        $group: {
          _id: {
            teamId: "$teamId",
          },
          invitationId: {
            $first: "$_id",
          },
        },
      },
    ]);
    if (teamInvites.length < 1) {
      return {}; // not a part of any team so returning zero
    }
    const teamInvitesIds = teamInvites.map(x => new mongoose.Types.ObjectId(x.invitationId))
    const filter = buildEventsQuery(
      ["practice", "activity"],
      inputTeamIds,
      updatedDate.split("T")[0] + "z",
      "$gte"
    );
    // find upcoming practice and activity events
    const coachEvents = await coachEvent.aggregate([
      filter,
      getUpcomingMatchCond(updatedDate),
      {
        $project: {
          _id: 1,
        },
      },
    ]);
    // find upcoming games
    const publishedGames = await ScheduleGames.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $or: [
                  {
                    $in: [{ $first: "$teams.teamid" }, inputTeamIds],
                  },
                  {
                    $in: [{ $last: "$teams.teamid" }, inputTeamIds],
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
      getUpcomingMatchCond(updatedDate),
      {
        $project: {
          _id: 1,
        },
      },
    ])

    let gameRsvpData = [];
    let coachEventRsvpData = [];

    // fetch rsvp count of upcoming games
    if (publishedGames.length > 0) {
      gameRsvpData = await GameEventInviteModel
        .find({
          calendarEventId: { $in: publishedGames.map(x => x._id) },
          teamInvite: { $in: teamInvitesIds },
          teamId: { $in: inputTeamIds },
          status: "Maybe",
          isDeleted: false
        })
    }

    
    // fetch rsvp count of upcoming practice events
    if (coachEvents.length > 0) {
      coachEventRsvpData = await CoachEventInviteModel.aggregate([
        {
          $match: {
            coachEvent: { $in: coachEvents.map(x => new mongoose.Types.ObjectId(x._id)) },
            teamInvite: { $in: teamInvitesIds },
            status: "Maybe",
            isDeleted: false
          }
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "teamInvite",
            foreignField: "_id",
            as: "inviteData",
          }
        },
        {
          $unwind: {
            path: "$inviteData",
          },
        },
        {
          $project: {
            teamId: "$inviteData.teamId"
          }
        }
      ]);
    }

    let shiftData = [];
    if(orgTeamIds.length){
      shiftData = await StaffShiftModel.aggregate([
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
                    $in: [
                      "$organizationid",
                      orgTeamIds.map((team) => new mongoose.Types.ObjectId(team?.organizationid)),
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "teams",
                  localField: "organizationid",
                  foreignField: "organizationid",
                  as: "teamData",
                  pipeline: [
                    {
                      $project: {
                        _id: 1,
                      }
                    }
                  ]
                }
              },
              {
                $unwind: {
                  path: "$teamData",
                },
              },
              {
                $project: {
                  teamId: "$teamData._id"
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
                  status: "Pending",
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$shiftRSVP",
          },
        },
        {
          $project: {
            teamId: "$eventData.teamId"
          },
        },
      ]);
    }


    return {
      shiftRsvpData: countTeamOccurrences(shiftData),
      eventRsvpData: countTeamOccurrences([...gameRsvpData, ...coachEventRsvpData])
    }
  } catch (err) {
    logger.error("getAllEvent.helper.getTeamWiseUpcomingRsvpCount failed:", {
      err,
    });
    return {};
  }
};


const makePracticeEventLookUpDetailsPages = (req: ValidatedRequest,userId: string) => {
  return [
    ...lookupCoachEventRsvpStages(),
    lookupCoachEventInviteStage({
      withTeamRoleFilter: true,
      role: null,
    }),
    ...lookupMyTeamDetailStages(),
    ...lookupCoachEventInviteForRecipientStages(req.query.teamInviteId, userId),
    ...getSportData(),
    projectPracticeEventsStage
  ]
}