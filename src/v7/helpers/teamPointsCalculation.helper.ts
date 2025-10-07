import mongoose from "mongoose";

import EventRegistrationModel from "../modules/eventRegistration/eventRegistration.model";
import ScheduleGamesModel from "../modules/schedulegames/schedulegames.model";

import logger from "../../../app-config/utills/winston.util";

export const calculateTeamPointsForGames = async (calendarEventId: string) => {
  try {
    let data = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(calendarEventId),
        },
      },
      {
        $project: {
          _id: 0,
          eventid: 1,
          teamids: "$teams.teamid",
        },
      },
    ]);
    let teamIds = data[0].teamids;
    let eventId = data[0].eventid;
    await calculateStandingsFields(teamIds,eventId);
  } catch (error) {
    logger.error("calculateTeamPointsForGames: internal error", { error });
    throw error;
  }
};

export const calculateStandingsFields = async (teamIds:mongoose.Types.ObjectId[], eventId:string,action:string|undefined="delete") => {
  try{
    const pipeline = [
      {
        $match: {
          eventid: new mongoose.Types.ObjectId(eventId),
          isPracticeGame: false,
          teams: {
            $elemMatch: {
              teamid: {
                $in: teamIds,
              },
            },
          },
        },
      },
      {
        $project: {
          teams: 1,
          eventid: 1,
          calendarEventid: "$_id",
          isMobileCoachUpdatedScore: 1,
          teamsDetails: "$teams",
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
        $project: {
          _id: "$teamId",
          calendarEventId: "$calendarEventid",
          teamsDetails: 1,
          isMobileCoachUpdatedScore: 1,
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          let: {
            eventId: eventId,
            teamId: "$_id",
            isPracticeGame: false,
            calendarEventId: "$calendarEventId",
          },
          as: "otherTeamIds",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$_id", "$$calendarEventId"],
                    },
                    {
                      $gt: [
                        {
                          $size: {
                            $filter: {
                              input: "$teams",
                              as: "team",
                              cond: {
                                $eq: ["$$teamId", "$$team.teamid"],
                              },
                            },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 0,
                teams: "$teams.teamid",
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$otherTeamIds",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          teamIds: "$otherTeamIds.teams",
        },
      },
      {
        $unwind: {
          path: "$teamIds",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            _id: "$_id",
            calendarEventId: "$calendarEventId",
          },
          teamIds: {
            $addToSet: "$teamIds",
          },
          id: {
            $addToSet: "$_id",
          },
          calendarEventId: {
            $first: "$calendarEventId",
          },
          teamsDetails: {
            $first: "$teamsDetails",
          },
          isMobileCoachUpdatedScore: {
            $first: "$isMobileCoachUpdatedScore",
          },
        },
      },
      {
        $project: {
          _id: "$_id._id",
          teamStats: 1,
          teamIds: {
            $setDifference: ["$teamIds", "$id"],
          },
          calendarEventId: 1,
          teamsDetails: 1,
          isMobileCoachUpdatedScore: 1,
        },
      },
      {
        $lookup: {
          from: "statsessions",
          let: {
            calendarEventId: "$calendarEventId",
            id: "$_id",
          },
          as: "statConfirmedId",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $in: ["$$id", "$statConfirmedTeamId"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                sessionId: "$_id",
                _id: 0,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "statsessions",
          let: {
            calendarEventId: "$calendarEventId",
          },
          as: "defaultSessionId",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $eq: ["$isDefault", true],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                sessionId: "$_id",
                _id: 0,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          sessionConfirmedId: {
            $cond: {
              if: {
                $eq: ["$statConfirmedId", []],
              },
              then: "$defaultSessionId",
              else: "$statConfirmedId",
            },
          },
        },
      },
      {
        $project: {
          _id: 1,
          teamStats: 1,
          teamIds: 1,
          calendarEventId: 1,
          sessionConfirmedId: {
            $slice: ["$sessionConfirmedId", 1],
          },
          teamsDetails: 1,
          isMobileCoachUpdatedScore: 1,
        },
      },
      {
        $unwind: {
          path: "$sessionConfirmedId",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          updatedScorePF: {
            $cond: {
              if: "$isMobileCoachUpdatedScore",
              then: {
                $reduce: {
                  input: "$teamsDetails",
                  initialValue: null,
                  in: {
                    $cond: {
                      if: {
                        $eq: ["$$this.teamid", "$_id"],
                      },
                      then: "$$this.score",
                      else: "$$value",
                    },
                  },
                },
              },
              else: "$$REMOVE",
            },
          },
          updatedScorePA: {
            $cond: {
              if: "$isMobileCoachUpdatedScore",
              then: {
                $reduce: {
                  input: "$teamsDetails",
                  initialValue: null,
                  in: {
                    $cond: {
                      if: {
                        $ne: ["$$this.teamid", "$_id"],
                      },
                      then: "$$this.score",
                      else: "$$value",
                    },
                  },
                },
              },
              else: "$$REMOVE",
            },
          },
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            calendarEventId: "$calendarEventId",
            teamId: "$_id",
            sessionId: "$sessionConfirmedId.sessionId",
            eventId: eventId,
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $eq: ["$userStatEntrySession", "$$sessionId"],
                    },
                    {
                      $eq: ["$eventId", "$$eventId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "stattypes",
                localField: "statTypeId",
                foreignField: "_id",
                as: "statTypeResult",
                pipeline: [
                  {
                    $project: {
                      value: 1,
                      uniqueKey: 1,
                      pointValue: 1,
                      orderNo: 1,
                      groupId: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$statTypeResult",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $match: {
                $or: [
                  {
                    "statTypeResult.uniqueKey": "thirdPoints",
                  },
                  {
                    "statTypeResult.uniqueKey": "twoPoints",
                  },
                  {
                    "statTypeResult.uniqueKey": "onePoints",
                  },
                ],
              },
            },
            {
              $group: {
                _id: "$statTypeId",
                count: {
                  $sum: 1,
                },
                pointValue: {
                  $first: "$statTypeResult.pointValue",
                },
              },
            },
          ],
          as: "teamStats",
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            eventId: eventId,
            calendarEventId: "$calendarEventId",
            sessionId: "$sessionConfirmedId.sessionId",
            teamIds: "$teamIds",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$teamId", "$$teamIds"],
                    },
                    {
                      $eq: ["$eventId", "$$eventId"],
                    },
                    {
                      $eq: ["$calendarEventId", "$$calendarEventId"],
                    },
                    {
                      $eq: ["$userStatEntrySession", "$$sessionId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "stattypes",
                localField: "statTypeId",
                foreignField: "_id",
                as: "statTypeResult",
                pipeline: [
                  {
                    $project: {
                      value: 1,
                      uniqueKey: 1,
                      pointValue: 1,
                      orderNo: 1,
                      groupId: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$statTypeResult",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $match: {
                $or: [
                  {
                    "statTypeResult.uniqueKey": "thirdPoints",
                  },
                  {
                    "statTypeResult.uniqueKey": "twoPoints",
                  },
                  {
                    "statTypeResult.uniqueKey": "onePoints",
                  },
                ],
              },
            },
            {
              $group: {
                _id: "$statTypeId",
                count: {
                  $sum: 1,
                },
                pointValue: {
                  $first: "$statTypeResult.pointValue",
                },
              },
            },
          ],
          as: "opponentTeamStats",
        },
      },
      {
        $addFields: {
          teamStats: {
            $cond: {
              if: {
                $not: "$isMobileCoachUpdatedScore",
              },
              then: {
                $map: {
                  input: "$teamStats",
                  as: "teamStat",
                  in: {
                    _id: "$$teamStat._id",
                    PF: {
                      $multiply: ["$$teamStat.pointValue", "$$teamStat.count"],
                    },
                  },
                },
              },
              else: "$teamStats",
            },
          },
          oppStats: {
            $cond: {
              if: {
                $not: "$isMobileCoachUpdatedScore",
              },
              then: {
                $map: {
                  input: "$opponentTeamStats",
                  as: "teamStat",
                  in: {
                    _id: "$$teamStat._id",
                    PA: {
                      $multiply: ["$$teamStat.pointValue", "$$teamStat.count"],
                    },
                  },
                },
              },
              else: "$opponentTeamStats",
            },
          },
        },
      },
      {
        $addFields: {
          PF: {
            $cond: {
              if: {
                $not: "$isMobileCoachUpdatedScore",
              },
              then: {
                $sum: "$teamStats.PF",
              },
              else: "$updatedScorePF",
            },
          },
          PA: {
            $cond: {
              if: {
                $not: "$isMobileCoachUpdatedScore",
              },
              then: {
                $sum: "$oppStats.PA",
              },
              else: "$updatedScorePA",
            },
          },
        },
      },
      {
        $addFields: {
          PD: {
            $subtract: ["$PF", "$PA"],
          },
          sportName: "basketBall",
        },
      },
      {
        $lookup: {
          from: "sports",
          localField: "sportName",
          foreignField: "uniqueKey",
          as: "sportData",
          pipeline: [
            {
              $project: {
                _id: 0,
                maxPointDifferential: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$sportData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          PD: {
            $cond: {
              if: {
                $and: [
                  {
                    $gt: ["$PD", "$sportData.maxPointDifferential"],
                  },
                  {
                    $ne: ["$PD", null],
                  },
                ],
              },
              then: "$sportData.maxPointDifferential",
              else: {
                $cond: {
                  if: {
                    $lt: [
                      "$PD",
                      {
                        $multiply: [-1, "$sportData.maxPointDifferential"],
                      },
                    ],
                  },
                  then: {
                    $multiply: [-1, "$sportData.maxPointDifferential"],
                  },
                  else: "$PD",
                },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: "$_id",
          PF: {
            $sum: "$PF",
          },
          PA: {
            $sum: "$PA",
          },
          PD: {
            $sum: "$PD",
          },
        },
      },
    ];
    const getTeamPoints = await ScheduleGamesModel.aggregate(pipeline);
    for (const teamId of teamIds) {
      const matchingTeamPoint = getTeamPoints.find((teamPoint) =>
        teamPoint._id?.equals(teamId)
      );
      if (matchingTeamPoint) {
        await EventRegistrationModel.updateOne(
          {
            event: eventId,
            team: teamId,
          },
          {
            $set: {
              PF: matchingTeamPoint.PF,
              PA: matchingTeamPoint.PA,
              PD: matchingTeamPoint.PD,
            },
          }
        );
      }
      if(action == 'delete' && !matchingTeamPoint){
        await EventRegistrationModel.updateOne(
          {
            event: eventId,
            team: teamId,
          },
          {
            $set: {
              PF: 0,
              PA: 0,
              PD: 0,
            },
          }
        );
      }
    }
  }catch (error){
    logger.error("calculateTeamPointsForGames: internal error", { error });
    throw error;
  }
}