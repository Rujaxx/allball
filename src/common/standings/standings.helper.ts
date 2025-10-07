import mongoose, { PipelineStage } from "mongoose";

import ScheduleGamesModel from "../../v7/modules/schedulegames/schedulegames.model"
import EventRegistrationModel from "../../v7/modules/eventRegistration/eventRegistration.model";
import EventModel from "../../v7/modules/event/event.model";
import PoolModel from "../../common/modules/pools/pool.model";

import {
  getEventRegistrations,
} from "../modules/eventRegistration/eventRegistration.helper"

import logger from "../../v7/utils/winston.util"

/**
 * @param eventId
 * @param {string} divisionId
 * @param {"home"|"away"} [type]
 * @param {boolean} [includeUnscheduledTeams]
 * @param {number} [limit]
 * @param {number} [skipData]
 * @param {string} standings
 * @return {Promise<{teamsStandings: *, totalCount: *}>}
 */
export const getRecordTeamStandings = async ({
  eventId,
  divisionId,
  type,
  includeUnscheduledTeams,
  limit,
  skipData,
  standings,
}: any) => {
  try {
    
    // If we weren't given a standings string (true for the call from bracketSeeding)
    // then query the event to see what the standings value should be
    if (typeof standings !== "string") {
      const event =  await EventModel.findById(new mongoose.Types.ObjectId(eventId))
        .select("standings")
        .lean();
      if (event) {
        standings = event.standings;
      }
    }
    
    const pipeline = makePipelineForStandings({
      eventId,
      divisionId,
      type,
      standings,
    });
    const totalRecords = await ScheduleGamesModel.aggregate(pipeline);
    if (limit) {
      pipeline.push({ $limit: limit }, { $skip: skipData });
    }
    const scheduledGamesData = await ScheduleGamesModel.aggregate(pipeline);
    return await makeStandingsResult(
      { eventId, divisionId, includeUnscheduledTeams, standings },
      scheduledGamesData,
      totalRecords.length
    );
  } catch (error) {
    logger.error("getRecordTeamStandings: failed", { error });
    throw error;
  }
};

export async function addUnscheduledTeams(eventId: string, divisionId: string, scheduledGamesData: any) {
  const registeredTeams = await getEventRegistrations(eventId, divisionId);
  if (registeredTeams.length === scheduledGamesData.length) {
    return scheduledGamesData;
  }
  const scheduledTeamIds = new Set(
    scheduledGamesData.map((x: any) => x._id.toString())
  );
  return [
    ...scheduledGamesData,
    ...registeredTeams.flatMap((reg) => {
      const teamId = reg.team.toString();
      return scheduledTeamIds.has(teamId)
        ? []
        : [makeBlankStandingsForTeam(reg)];
    }).sort((a, b) => a.name.localeCompare(b.name)), // Sort these teams by name since they don't have any other sorts yet
  ];
}

export function makeBlankStandingsForTeam(reg: any) {
  return {
    _id: reg.team,
    name: reg.registeredName || reg.teamDetail?.name,
    logo: reg.teamDetail?.logo,
    divisionid: reg.division,
    totalCount: 0,
    totalExhibitionCount: 0,
    wonCount: 0,
    lossCount: 0,
    tieCount: 0,
    totalHomeCount: 0,
    totalAwayCount: 0,
    winPercentage: 0.0,
    PF: 0,
    PD: 0,
    PA: 0,
    teamRegistrationId: reg._id,
  };
}

export const getHomeAwayStanding = async (data: any) => {
  try {
    const pipeline = makePipelineForStandings(data, true);
    const totalRecords = await ScheduleGamesModel.aggregate(pipeline);
    pipeline.push({ $limit: data.limit }, { $skip: data.skipData });
    const resultData = await ScheduleGamesModel.aggregate(pipeline);
    return await makeStandingsResult(data, resultData, totalRecords.length);
  } catch (error) {
    logger.error("getHomeAwayStanding: failed", { error });
    throw error;
  }
};

/**
 * @param {string} eventId
 * @param {string} divisionId
 * @param {"home"|"away"} [type]
 * @param {boolean} [withTeamFilter=false] True to include a home/away filter
 * @param {string} standings
 * based on the given `type`.
 * @return object[]
 */
export function makePipelineForStandings(
  { eventId, divisionId, type, standings }: any,
  withTeamFilter = false
) {
  const pipeline = makeInitialPipelineForStandings({
    eventId,
    divisionId,
  });
  if (withTeamFilter) {
    pipeline.push(makeStageToFilterTeamsByType(type));
  }
  pipeline.push(groupTeamsStage);
  const calcs = makePipelineToCalcStandings({ eventId, divisionId, standings });
  pipeline.push(...calcs);
  return pipeline;
}

/**
 * @param {string} eventIdStr
 * @param {string} divisionIdStr
 * @return object[]
 */
function makeInitialPipelineForStandings({
  eventId: eventIdStr,
  divisionId: divisionIdStr,
}: any) {
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const divisionId = new mongoose.Types.ObjectId(divisionIdStr);
  return [
    {
      $match: {
        eventid: eventId,
        $or: [
          {
            divisionid: divisionId,
          },
          {
            awayDivisionid: divisionId,
          },
        ],
        isPracticeGame: false,
        status: "published",
      },
    },
    {
      $project: {
        teams: true,
        isGameCompleted: true,
        isGameTie: true,
        isHomeExhibition: true,
        isAwayExhibition: true,
        eventid: true,
        isMobileCoachUpdatedScore: true,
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
      $unwind: {
        path: "$teams",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        teamId: "$teams.teamid",
      },
    },
    {
      $lookup: {
        from: "teams",
        let: {
          eventId: "$eventid",
          teamId: "$teamId",
        },
        localField: "teamId",
        foreignField: "_id",
        as: "teams.teamid",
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
                          $eq: ["$event", eventId],
                        },
                      ],
                    },
                  },
                },
                {
                  $project: {
                    ...standingsProjectOverrideWinPercentages,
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
              overrideWinPercentageMin:
                "$eventRegisterData.overrideWinPercentageMin",
              overrideWinPercentageMax:
                "$eventRegisterData.overrideWinPercentageMax",
              name: {
                $ifNull: ["$eventRegisterData.registeredName", "$name"],
              },
              logo: 1,
            },
          },
        ],
      },
    },
    ...standingsCrossReferenceTeamsStages,
  ] as PipelineStage[];
}

/**
 * Some pipeline stages for the part of the standings calculations where
 * we unwind the teams list for each game and put values on the teams
 * records for calculating the various stats.
 */
export const standingsCrossReferenceTeamsStages = [
  {
    $unwind: {
      path: "$teams.teamid",
      preserveNullAndEmptyArrays: true,
    },
  },
  {
    $addFields: {
      "teams.isGameCompleted": "$isGameCompleted",
      "teams.isGameTie": "$isGameTie",
      "teams.unTouchGameTie": "$unTouchGameTie",
      "teams.isExhibition": {
        $cond: {
          if: "$teams.home",
          then: "$isHomeExhibition",
          else: "$isAwayExhibition",
        },
      },
      "teams.isMobileCoachUpdatedScore": "$isMobileCoachUpdatedScore",
    },
  },
];

export function makeStageToFilterTeamsByType(type: string) {
  return {
    $match: {
      "teams.home": type === "home",
    },
  };
}

export const standingsProjectPointsFields = {
  
  PA: true,
  PF: true,
  PD: true,
};

export const standingsProjectPointsFieldsWithZeroing = {
  PA: {
    $ifNull: ["$PA", 0],
  },
  PF: {
    $ifNull: ["$PF", 0],
  },
  PD: {
    $ifNull: ["$PD", 0],
  },
};

// Note that divisionid is not used by the pipelines in this file, but it
// is used by getTeamStandingByEvent (which for no good reason is not in
// this file).
export const standingsCalcWLStatsStage = {
  $project: {
    divisionid: true,
    teamRegistration: true,
    wonData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $ne: ["$$item.isExhibition", true],
            },
            {
              $eq: ["$$item.won", true],
            },
          ],
        },
      },
    },
    lossData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $ne: ["$$item.isExhibition", true],
            },
            {
              $eq: ["$$item.won", false],
            },
            {
              $eq: ["$$item.isGameTie", false],
            },
          ],
        },
      },
    },
    tieData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $ne: ["$$item.isExhibition", true],
            },
            {
              $eq: ["$$item.isGameTie", true],
            },
          ],
        },
      },
    },
    unTouchGameTieData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $ne: ["$$item.isExhibition", true],
            },
            {
              $eq: ["$$item.unTouchGameTie", true],
            },
          ],
        },
      },
    },
    totalData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $ne: ["$$item.isExhibition", true],
            },
          ],
        },
      },
    },
    totalExhibitionData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $and: [
            {
              $or: [
                { $eq: ["$$item.isGameCompleted", true] },
                {
                  $and: [
                    { $eq: ["$$item.isGameCompleted", false] },
                    { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                  ],
                },
              ],
            },
            {
              $eq: ["$$item.isExhibition", true],
            },
          ],
        },
      },
    },
    totalHomeData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $eq: ["$$item.home", true],
        },
      },
    },
    totalAwayData: {
      $filter: {
        input: "$teamsData",
        as: "item",
        cond: {
          $eq: ["$$item.home", false],
        },
      },
    },
    record: {
      $size: "$teamsData",
    },
    ...standingsProjectPointsFields,
  },
};

const groupTeamsStage = {
  $group: {
    _id: {
      teamId: "$teams.teamid",
    },
    teamsData: {
      $push: "$teams",
    },
  },
};

/**
 * @param {string} eventIdStr
 * @param {string} divisionIdStr
 * @return object[]
 */
export function makePipelineToCalcStandings({
  eventId: eventIdStr,
  divisionId: divisionIdStr,
  standings,
}: any) {
  const standingsSortStage: any = {
    $sort: {
      winPercentage: -1,
      wonCount: -1,
      PD: -1,
      name: 1,
    },
  };

  if (standings != "includeWinCount") {
    delete standingsSortStage.$sort["wonCount"];
  }
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const divisionId = new mongoose.Types.ObjectId(divisionIdStr);
  return [
    standingsCalcWLStatsStage,
    {
      $project: {
        _id: "$_id.teamId._id",
        name: "$_id.teamId.name",
        logo: "$_id.teamId.logo",
        ...standingsProjectOverrideWinPercentages,
        ...standingsProjectWLTCounts,
      },
    },
    {
      $project: {
        ...standingsProjectTeamStats,
        winPercentage: standingsWinPercentageCalcRounded,
      },
    },
    //new add stage teams show with unique divisions
    {
      $lookup: {
        from: "eventregistrations",
        let: {
          teamId: "$_id",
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
                    $eq: ["$division", divisionId], // Match event in eventTeams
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
      $project: {
        filteredTeamsWithDivisions: 0,
      },
    },
    {
      $unionWith: {
        coll: "eventregistrations",
        pipeline: [
          {
            $match: {
              event: eventId,
              division: divisionId,
            },
          },
          {
            $lookup: {
              from: "teams",
              let: {
                registeredName: "$registeredName",
              },
              localField: "team",
              foreignField: "_id",
              as: "team",
              pipeline: [
                {
                  $project: {
                    name: {
                      $ifNull: ["$$registeredName", "$name"],
                    },
                    logo: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$team",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              team: 1,
              division: 1,
              event: 1,
            },
          },
          {
            $lookup: {
              from: "schedulegames",
              let: {
                divisionId: "$division",
                eventId: "$event",
                teamId: "$team._id",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          isPracticeGame: false,
                        },
                        {
                          isGameCompleted: true,
                        },
                        {
                          $eq: ["status", "published"],
                        },
                        {
                          $eq: ["$eventid", eventId],
                        },
                        {
                          $eq: ["$divisionid", divisionId],
                        },
                        {
                          $in: ["$$teamId", "$teams.teamid"],
                        },
                      ],
                    },
                  },
                },
                {
                  $project: {
                    teams: 1,
                    isGameCompleted: 1,
                    isHomeExhibition: 1,
                    isAwayExhibition: 1,
                    calendarEventId: "_id",
                  },
                },
              ],
              as: "games",
            },
          },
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
              tieCount: 0,
              lossCount: 0,
              winPercentage: 0,
            },
          },
          {
            $project: {
              ...standingsProjectTeamStats,
              _id: "$team._id",
              name: "$team.name",
              logo: "$team.logo",
              winPercentage: true,
            },
          },
        ],
      },
    },
    {
      $group: {
        _id: {
          _id: "$_id",
        },
        totalCount: {
          $first: "$totalCount",
        },
        name: {
          $first: "$name",
        },
        logo: {
          $first: "$logo",
        },
        wonCount: {
          $first: "$wonCount",
        },
        lossCount: {
          $first: "$lossCount",
        },
        tieCount: {
          $first: "$tieCount",
        },
        winPercentage: {
          $first: "$winPercentage",
        },
        overrideWinPercentageMin: {
          $first: "$overrideWinPercentageMin",
        },
        overrideWinPercentageMax: {
          $first: "$overrideWinPercentageMax",
        },
      },
    },
    {
      $project: {
        ...standingsProjectTeamStats,
        _id: "$_id._id",
        winPercentage: true,
      },
    },
    {
      $group: {
        _id: "$_id",
        totalCount: {
          $first: "$totalCount",
        },
        name: {
          $first: "$name",
        },
        logo: {
          $first: "$logo",
        },
        wonCount: {
          $first: "$wonCount",
        },
        lossCount: {
          $first: "$lossCount",
        },
        tieCount: {
          $first: "$tieCount",
        },
        winPercentage: {
          $first: "$winPercentage",
        },
        overrideWinPercentageMin: {
          $first: "$overrideWinPercentageMin",
        },
        overrideWinPercentageMax: {
          $first: "$overrideWinPercentageMax",
        },
      },
    },
    {
      $lookup: {
        from: "eventregistrations",
        let: {
          team: "$_id",
          event: eventId,
          division: divisionId,
        },
        as: "result",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$team", "$$team"],
                  },
                  {
                    $eq: ["$event", eventId],
                  },
                  {
                    $eq: ["$division", divisionId],
                  },
                ],
              },
            },
          },
          {
            $project: {
              ...standingsProjectOverrideWinPercentages,
              ...standingsProjectPointsFieldsWithZeroing,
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
      $project: {
        ...standingsProjectTeamStats,
        winPercentage: true,
        PF: "$result.PF",
        PA: "$result.PA",
        PD: "$result.PD",
      },
    },
    standingsSortStage,
  ] as PipelineStage[];
}

export const standingsWinPercentageCalc = {
  $cond: {
    if: {
      $or: [
        {
          $eq: ["$totalCount", 0],
        },
        {
          $eq: [{ $subtract: ["$totalCount", "$unTouchGameTieCount"] }, 0],
        },
      ],
    },
    then: 0,
    else: {
      $multiply: [
        {
          $divide: [
            "$wonCount",
            { $subtract: ["$totalCount", "$unTouchGameTieCount"] },
          ],
        },
        100,
      ],
    },
  },
};

export const standingsWinPercentageCalcRounded = {
  $round: [standingsWinPercentageCalc, 2],
};

export const standingsProjectWLTCounts = {
  totalCount: {
    $size: "$totalData",
  },
  wonCount: {
    $size: "$wonData",
  },
  unTouchGameTieCount: {
    $size: "$unTouchGameTieData",
  },
  lossCount: {
    $size: "$lossData",
  },
  tieCount: {
    $size: "$tieData",
  },
  totalHomeCount: {
    $size: "$totalHomeData",
  },
  totalAwayCount: {
    $size: "$totalAwayData",
  },
  totalExhibitionCount: {
    $size: "$totalExhibitionData",
  },
};

export const standingsProjectOverrideWinPercentages = {
  overrideWinPercentageMin: true,
  overrideWinPercentageMax: true,
};

export const standingsProjectTeamStats = {
  _id: true,
  name: true,
  logo: true,
  totalCount: true,
  totalExhibitionCount: true,
  wonCount: true,
  lossCount: true,
  tieCount: true,
  totalHomeCount: true,
  totalAwayCount: true,
  teamRegistrationId: true,
  ...standingsProjectOverrideWinPercentages,
  ...standingsProjectPointsFields,
};

/**
 * @param {string} eventId
 * @param {string} divisionId
 * @param {boolean} [includeUnscheduledTeams]
 * @param {string} [standings]
 * @param {object[]} resultData
 * @param {number} totalCount
 * @return {Promise<{teamsStandings: object[], totalCount}>}
 */
export async function makeStandingsResult(
  { eventId, divisionId, includeUnscheduledTeams, standings }: any,
  resultData: any,
  totalCount: any
) {
  const sortedRecords = await resolveHeadToHeadTiebreaks(eventId, resultData, standings);
  
  const teamsStandings = includeUnscheduledTeams
    ? await addUnscheduledTeams(eventId, divisionId, sortedRecords)
    : sortedRecords;

  return {
    teamsStandings,
    totalCount,
  };
}

/**
 * Iterate over all the given results (which must already be sorted by
 * winPercentage), find those that have equal winPercentage, and use
 * head-to-head results between those teams as a tie-breaker.
 *
 * The mini-league only counts in certain circumstances.  See
 * `shouldUseTheseHeadToHeads` below for details.
 *
 * If the mini-league counts, we add `tiebreakWinPercentage` to the rows,
 * giving the result in the mini-league.  This shows up in the webapp's
 * Event Standings tables.
 *
 * @param {string} eventId
 * @param {object[]} resultData
 * @param {string} standings
 * @return {Promise<*|*[]>}
 */
export async function resolveHeadToHeadTiebreaks(eventId: string, resultData: any, standings: string) {
  if (!resultData?.length) {
    return resultData;
  }

  // Get the divisions and pools for each team
  // These are used if head-to-head scenarios arise
  const teamDivisions = await getTeamDivisions(eventId, resultData.map((row: any) => row._id));
  const teamPools = await getTeamPools(eventId);

  const result: any = [];
  let acc = [resultData[0]];
  let lastWP = resultData[0].winPercentage;

  async function handleAccumulatedGroup() {
    if (acc.length >= 2) {
      if (acc[0].winPercentage === 0) {
        // This group all has winPercentage === 0.  This is common when the
        // league has just started, so it is worth optimizing.  It is
        // impossible for either team to have a better head-to-head record
        // because they haven't won a game, so keep them in the provided order
        // (i.e. falling back to PD because the list is provided in
        // [winPercentage, PD] order).
        result.push(...acc);
      } else {
        // If this event is configured to prioritize "wonCount" break the larger
        // group into smaller groups by "wonCount"
        let winCountGroups: any[] = [];
        if (standings === "includeWinCount") {
          let currentGroup: any[] = [];
          for (const row of acc) {
            if (
              currentGroup.length > 0 &&
              row.wonCount !== currentGroup[0].wonCount
            ) {
              winCountGroups.push(currentGroup);
              currentGroup = [row];
            } else {
              currentGroup.push(row);
            }
          }
          if (currentGroup.length > 0) {
            winCountGroups.push(currentGroup);
          }
        } else {
          // If this is not a "Win Count" event, simply put all teams into one group
          winCountGroups.push(acc);
        }

        for (const winCountGroup of winCountGroups) {
          if (winCountGroup.length === 1) {
            result.push(winCountGroup[0]);
            continue;
          } 
          
          // Since there is more than one team with this wonCount,
          // the group needs to be checked for head-to-head eligibility

          // Use the team division lookup from earlier to group these teams by division
          let divisionGroups: {[key: string]: any[]} = {};
          for (const row of winCountGroup) {
            const teamDivision = teamDivisions[row._id.toString()];
            if (!(teamDivision in divisionGroups)) {
              divisionGroups[teamDivision] = [];
            }
            divisionGroups[teamDivision].push(row);
          }

          // Organize the teams in each division into pools
          // Any teams that don't have a specific pool are grouped into pool "A"
          let poolGroupsByDivision: {[key: string]: {[key: string]: any}} = {};
          for (const [divisionId, teams] of Object.entries(divisionGroups)) {
            let firstPool = [];
            let otherPools: {[key: string]: any[]} = {};

            for (const team of teams) {
              const teamPoolId = teamPools[team._id.toString()];
              if (teamPoolId) {
                if (!(teamPoolId in otherPools)) {
                  otherPools[teamPoolId] = [];
                }
                otherPools[teamPoolId].push(team);
              } else {
                firstPool.push(team);
              }
            }

            poolGroupsByDivision[divisionId] = {};

            if (firstPool.length > 0) {
              poolGroupsByDivision[divisionId]["A"] = firstPool;
            }
            for (const [poolId, teams] of Object.entries(otherPools)) {
              poolGroupsByDivision[divisionId][poolId] = teams;
            }
          }

          // Look for head-to-head scenarios in each division
          for (const [divisionId, divisionTeams] of Object.entries(divisionGroups)) {
            // Only check for head-to-heads if there is more than one team
            if (divisionTeams.length === 1) {
              result.push(divisionTeams[0]);
              continue;
            }

            // Loop through all pool groups in this division and check if any need 
            // head-to-head calculations
            for (const [poolId, poolTeams] of Object.entries(poolGroupsByDivision[divisionId])) {
              if (poolTeams.length > 1) {
                const poolTeamIds = poolTeams.map((team: any) => team._id);
                const headToHeads = await getHeadToHeadResults(eventId, poolTeamIds);
                if (shouldUseTheseHeadToHeads(headToHeads, poolTeamIds)) {
                  // If a head-to-head was calculated for this group, update the
                  // poolId and tiebreakWinPercentage fields for each row
                  for (const row of poolTeams) {
                    row.poolId = poolId;
                    // Only the winner of the entire head-to-head group should receive a winPercentage
                    // This ensures that all other teams in the group are ranked by PD
                    row.tiebreakWinPercentage =
                      headToHeads[row._id.toString()]?.winPercentage === 100 ?
                      100 : 
                      0;
                  }
                  poolTeams.sort(headToHeadComparator);
                }
              }
            }

            // We now have a set of pools that are each sorted correctly
            // We need to combine them together into the final division sort

            // To do this, select the first team from each pool and compare them
            // by PD.  The winner of this comparison is next up in the standings.
            // Continue by comparing the next team in the winning pool against the
            // other pools and so on.

            let moreTeamsToSort = true;
            let currentPoolIndexes: {[key: string]: number} = {};
            Object.keys(poolGroupsByDivision[divisionId]).forEach((poolId: string) => currentPoolIndexes[poolId] = 0 );
            
            while (moreTeamsToSort) {
              // Get the next team from each pool and save their pool IDs
              let teamsToCompare: any[] = [];
              let teamPools: {[key: string]: string} = {};
              for (const [poolId, poolTeams] of Object.entries(poolGroupsByDivision[divisionId])) {
                if (currentPoolIndexes[poolId] < poolTeams.length) {
                  const teamToCompare = poolTeams[currentPoolIndexes[poolId]];
                  teamsToCompare.push(teamToCompare);
                  teamPools[teamToCompare._id.toString()] = poolId;
                }
              }

              if (teamsToCompare.length > 0) {
                // Sort these teams by point differential
                teamsToCompare.sort((a: any, b: any) => b.PD - a.PD);

                // Add the winning team to standings results
                result.push(teamsToCompare[0]);

                // Move down the list of the winning team's pool
                currentPoolIndexes[teamPools[teamsToCompare[0]._id.toString()]]++;
              } else {
                moreTeamsToSort = false;
              }
            }
          }
        }
      }
    } else {
      result.push(...acc);
    }
    acc = [];
  }

  for (const row of resultData.slice(1)) {
    if (Math.abs(row.winPercentage - lastWP) > 0.0001) {
      await handleAccumulatedGroup();
    }
    acc.push(row);
    lastWP = row.winPercentage;
  }
  if (acc.length > 0) {
    await handleAccumulatedGroup();
  }

  return result;
}

/**
 * The mini-league only counts if:
 * 1. One team has played everyone and beaten everyone (in which case they
 * have a 100% win percentage in the mini-league by definition).
 *
 * Previously, this was also a requirement:
 * - All teams have played each other
 * This was removed at Kelly's request
 * 
 * @param {{[teamId: string]: object}} headToHeads
 * @param {ObjectId[]} teamIds
 */
export function shouldUseTheseHeadToHeads(headToHeads: any, teamIds: any[]) {
  let hasEveryonePlayedEveryone = true;
  let hasOneTeamBeatenEveryone = false;
  for (const teamIdObj of teamIds) {
    const teamId = teamIdObj.toString();
    const others = new Set(teamIds.map((x) => x.toString()));
    others.delete(teamId);
    const matches = headToHeads[teamId]?.teamsData || [];
    let hasThisTeamBeatenEveryoneTheyPlayed = true;
    for (const match of matches) {
      if (!match.won) {
        hasThisTeamBeatenEveryoneTheyPlayed = false;
      }
      for (const t of match.matchTeams) {
        others.delete(t.teamid.toString());
      }
    }
    if (others.size > 0) {
      hasEveryonePlayedEveryone = false;
    } else if (hasThisTeamBeatenEveryoneTheyPlayed) {
      hasOneTeamBeatenEveryone = true;
    }
  }
  // return hasEveryonePlayedEveryone || hasOneTeamBeatenEveryone;
  return hasOneTeamBeatenEveryone;
}

/**
 * Given a list of team IDs in an event, match them to their division IDs.
 * 
 * Knowing the divisions for these teams will make it easier to 
 * group them by division if head-to-head comparisons are necessary
 * 
 * @param {string} eventId
 * @param {ObjectId[]} teamIds
 * @return {Promise<{[teamId: string]: string]}>}
 */
async function getTeamDivisions(eventId: string, teamIds: string[]) {
  // First query for the divisions of all given teams
  const teamsInfo = await EventRegistrationModel.find({
    event: new mongoose.Types.ObjectId(eventId),
    team: { $in: teamIds },
  })
    .select("team division")
    .lean();

  // Then create an object of team IDs to division IDs
  let teamDivisions : {[key: string] : string} = {};
  for (const team of teamsInfo) {
    teamDivisions[team.team.toString()] = team.division.toString();
  }
  return teamDivisions;
}

/**
 * Given an event ID match any teams in pools to their pool IDs
 * 
 * Pools are typically only stored in the database if there is more than
 * one pool for a given division.  All teams are assumed to be in the first
 * pool of a division unless they are explicitly identified as being in a
 * different pool
 * 
 * Knowing the which teams are in which pools will make it easier to 
 * group teams by pool if head-to-head comparisons are necessary
 * 
 * @param {string} eventId
 * @return {Promise<{[teamId: string]: string]}>}
 */
async function getTeamPools(eventId: string) {
  // First query for all pools in this event that have teams
  const poolsInfo = await PoolModel.find({
    eventId : new mongoose.Types.ObjectId(eventId),
    isDeleted: false,
    teams: { $ne: [] }
  })
    .select("divisionId teams")
    .lean();

  // Then create an object of team IDs to pool IDs
  let teamPools : {[key: string] : string} = {};
  for (const pool of poolsInfo) {
    for (const teamId of pool.teams) {
      teamPools[teamId.toString()] = pool._id.toString();
    }
  }
  return teamPools;
}

/**
 * Look up head-to-head results for the given teams in the given event.
 * Return the win percentage for each team against the rest of this group.
 *
 * This is effectively like a mini standings table for the given teams,
 * and the pipeline is similar to the main one only with a lot of things
 * removed.
 *
 * Only competitive games count here, so exhibitions and practices are
 * completely ignored.
 *
 * Within head-to-head results, the only thing we care about is the win
 * percentage. If those are equal then the next priority for tiebreaks
 * is the PD for each of the teams in the overall standings.
 *
 * This method returns the calculated win percentages, and the raw game
 * data that went into the calcs as teamsData.  The latter is used by
 * `shouldUseTheseHeadToHeads` above.
 *
 * @param {string} eventId
 * @param {ObjectId[]} teamIds
 * @return {Promise<{[teamId: string]: object}>}
 */
export async function getHeadToHeadResults(eventId: string, teamIds: string[]) {
  const pipeline = [
    {
      $match: {
        eventid: new mongoose.Types.ObjectId(eventId),
        isGameCompleted: true,
        isPracticeGame: { $ne: true },
        isHomeExhibition: { $ne: true },
        isAwayExhibition: { $ne: true },
        $expr: {
          $and: [
            {
              $eq: [2, { $size: "$teams" }],
            },
            {
              $in: [{ $arrayElemAt: ["$teams.teamid", 0] }, teamIds],
            },
            {
              $in: [{ $arrayElemAt: ["$teams.teamid", 1] }, teamIds],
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
      $set: { "teams.matchTeams": "$teams" },
    },
    {
      $unwind: {
        path: "$teams",
      },
    },
    {
      $addFields: {
        "teams.isGameCompleted": "$isGameCompleted",
        "teams.isGameTie": "$isGameTie",
        "teams.unTouchGameTie": "$unTouchGameTie",
        "teams.isExhibition": {
          $cond: {
            if: "$teams.home",
            then: "$isHomeExhibition",
            else: "$isAwayExhibition",
          },
        },
        "teams.isMobileCoachUpdatedScore": "$isMobileCoachUpdatedScore",
      },
    },
    {
      $group: {
        _id: {
          teamId: "$teams.teamid",
        },
        teamsData: {
          $push: "$teams",
        },
      },
    },
    {
      $addFields: {
        unTouchGameTieData: {
          $filter: {
            input: "$teamsData",
            as: "item",
            cond: {
              $and: [
                {
                  $or: [
                    { $eq: ["$$item.isGameCompleted", true] },
                    {
                      $and: [
                        { $eq: ["$$item.isGameCompleted", false] },
                        { $eq: ["$$item.isMobileCoachUpdatedScore", true] },
                      ],
                    },
                  ],
                },
                {
                  $ne: ["$$item.isExhibition", true],
                },
                {
                  $eq: ["$$item.unTouchGameTie", true],
                },
              ],
            },
          },
        },
      },
    },
    {
      $set: {
        totalCount: {
          $size: "$teamsData",
        },
        wonCount: {
          $size: {
            $filter: {
              input: "$teamsData",
              as: "item",
              cond: {
                $eq: ["$$item.won", true],
              },
            },
          },
        },
        tieCount: {
          $size: {
            $filter: {
              input: "$teamsData",
              as: "item",
              cond: {
                $eq: ["$$item.isGameTie", true],
              },
            },
          },
        },
        unTouchGameTieCount: {
          $size: "$unTouchGameTieData",
        },
      },
    },
    {
      $set: {
        winPercentage: standingsWinPercentageCalcRounded,
      },
    },
  ];
  const rows = await ScheduleGamesModel.aggregate(pipeline);  
  return Object.fromEntries(
    rows.map((row) => [row._id.teamId.toString(), row])
  );
}

export function headToHeadComparator(teamA: any, teamB: any) {
  const scoreA = teamA.tiebreakWinPercentage || 0;
  const scoreB = teamB.tiebreakWinPercentage || 0;
  const d = scoreB - scoreA;
  if (d !== 0) {
    return d;
  }
  return teamB.PD - teamA.PD;
}