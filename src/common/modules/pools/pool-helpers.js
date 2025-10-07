const lookupPoolIdsForDivisionStages = [
  {
    $lookup: {
      from: "pools",
      localField: "_id",
      foreignField: "divisionId",
      as: "poolIds",
      pipeline: [
        {
          $match: {
            isDeleted: { $ne: true },
          },
        },
      ],
    },
  },
  {
    $set: {
      poolIds: "$poolIds._id",
    },
  },
];

module.exports = {
  lookupPoolIdsForDivisionStages,
};
