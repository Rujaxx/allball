const CourtsAvailabilityModel = require("../modules/court/courtAvailability.model").default;

/**
 * @async
 * @function getCourtAvailability
 * @param {Object} condition
 * @param {Date} startDate
 * @param {Date} endDate
 * @returns {Promise<boolean>}
 * @description returns cPromise<ourt availability based on condition filter.
 */
exports.getCourtAvailability = async ({
  condition,
  startDate,
  endDate,
  sortDate = 1,
}) => {
  try {
    return await CourtsAvailabilityModel.aggregate([
      {
        $match: {
          ...condition,
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "result",
          pipeline: [
            {
              $addFields: {
                floorRating: {
                  $ifNull: ["$floorRating", ""],
                },
              },
            },
            {
              $project: {
                courtRating: { $ifNull: ["$courtRating", 0] },
                floorRating: {
                  $cond: {
                    if: {
                      $eq: ["$floorRating", ""],
                    },
                    then: 0,
                    else: "$floorRating",
                  },
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $sort: {
          "result.courtRating": -1,
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueId",
          foreignField: "_id",
          as: "venueDetails",
          pipeline: [
            {
              $project: {
                venueLocation: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          venueDetails: { $arrayElemAt: ["$venueDetails", 0] },
        },
      },
      // {
      //   $sort: {
      //     costPerHour: 1,
      //   },
      // },
      {
        $set: {
          availability: {
            $sortArray: {
              input: "$availability",
              sortBy: { date: sortDate },
            },
          },
        },
      },
      {
        $project: {
          availability: {
            $filter: {
              input: "$availability",
              as: "reply",
              cond: {
                $and: [
                  { $gte: ["$$reply.date", new Date(startDate)] },
                  {
                    $lte: ["$$reply.date", new Date(endDate)],
                  },
                ],
              },
            },
          },
          courtRating: "$result.courtRating",
          venueId: 1,
          courtId: 1,
          venueDetails: 1,
        },
      },
    ]);
  } catch (error) {
    console.log(error);
    return new Error(error.message);
  }
};
