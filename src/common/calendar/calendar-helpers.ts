import { PipelineStage } from "mongoose";

export const lookupCalendarHistoryScoresStages: PipelineStage[] = [
  {
    $lookup: {
      from: "calendareventhistories",
      let: { calendarEventId: "$_id" },
      as: "calendarHistoryScores",
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                {
                  $eq: ["$calendarEventId", "$$calendarEventId"],
                },
                {
                  $eq: ["$requestType", "statScores"],
                },
              ],
            },
          },
        },
        {
          $project: {
            teamsScores: 1,
          },
        },
        {
          $sort: {
            updatedAt: -1,
          },
        },
        {
          $limit: 1,
        },
      ],
    },
  },
  {
    $unwind: {
      preserveNullAndEmptyArrays: true,
      path: "$calendarHistoryScores",
    },
  },
];

