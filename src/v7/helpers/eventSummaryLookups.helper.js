const {
  makeLookup,
  makeLookupUnwind,
} = require("../../common/helpers/mongo-utils");

/**
 * Make a $lookup for schdeuled games with eventid followed by pipeline condtion
 * @param {string} as
 * @param {object} condition
 */
exports.scheduleGameLookUp = (as, condition) => {
  return makeLookup("schedulegames", "_id", "eventid", as, {
    pipeline: [
      {
        $match: condition,
      },
    ],
  });
};

/**
 * Make a $lookup for gender based condtion within divsion only.
 * @param {string} as
 * @param {string} gender
 */
exports.divsionBasedGenderLookUp = (as, gender) => {
  return makeLookup("divisions", "divisionsId", "_id", as, {
    pipeline: [
      {
        $match: {
          gender: {
            $regex: gender,
            $options: "i",
          },
        },
      },
    ],
  });
};

const getTeamRoleLookup = () => {
  return {
    $lookup: {
      from: "teamroles",
      localField: "team",
      foreignField: "teamId",
      as: "players",
      pipeline: [
        {
          $match: {
            isDeleted: false,
            status: { $in: ["Accepted", "Pending"] },
            role: "player",
          },
        },
      ],
    },
  };
};
/**
 * Make a $lookup for players within event on the basis of gender
 * @param {string} gender
 * @param {string} as
 */
exports.playerLoopkupForGenderInEvent = (as, innerLookupAs, gender) => {
  return {
    $lookup: {
      from: "eventregistrations",
      let: {
        eventId: "$_id",
      },
      pipeline: [
        ...makeLookupUnwind("divisions", "division", "_id", innerLookupAs),
        {
          $match: {
            $expr: {
              $and: [
                {
                  $eq: ["$event", "$$eventId"],
                },
                {
                  $eq: [`$${innerLookupAs}.gender`, gender],
                },
              ],
            },
          },
        },
        getTeamRoleLookup(),
        {
          $group: {
            _id: "$event",
            count: {
              $sum: { $size: ["$players"] },
            },
          },
        },
      ],
      as: as,
    },
  };
};

/**
 * Make a $lookup followed by an conditions in pipeline for players basis of gender based on division
 *
 * @param {string} as
 * @param {string} innerLookupAs
 * @param {string} gender
 * @param {object} condition
 */
exports.playerLoopkupForGenderTeams = (
  as,
  innerLookupAs,
  gender,
  condition
) => {
  return {
    $lookup: {
      from: "eventregistrations",
      let: {
        eventId: "$_id",
      },
      pipeline: [
        ...makeLookupUnwind("divisions", "division", "_id", innerLookupAs),
        {
          $match: {
            $expr: {
              $and: [
                {
                  $eq: ["$event", "$$eventId"],
                },
                condition,
                {
                  $eq: [`$${innerLookupAs}.gender`, gender],
                },
              ],
            },
          },
        },
      ],
      as: as,
    },
  };
};

/**
 * Make a $lookup for event on the basis of different expression by eventid
 *
 * @param {string} as
 * @param {object} condtion
 */
exports.eventRegistrationLookUp = (as, condtion) => {
  return {
    $lookup: {
      from: "eventregistrations",
      let: {
        eventId: "$_id",
      },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: condtion,
            },
          },
        },
      ],
      as: as,
    },
  };
};
