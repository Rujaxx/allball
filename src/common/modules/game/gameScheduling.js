const mongoose = require("mongoose");

const BracketModel = require("../brackets/bracket.model");
const EventRegistrationModel =
  require("../../../v7/modules/eventRegistration/eventRegistration.model").default;
const GeneralRestrictionModel = require("../../../v7/modules/eventSchedule/generalRestriction.model");
const RestrictionStatusModel = require("../../../v7/modules/schedulegames/restrictionmodule/restrictionStatus.model");
const { getScheduleGamesByRoundNumber } = require("./scheduleGame.helper");
const {
  calcChildGames,
  calcParentGames,
  makeNameForGame,
} = require("../brackets/bracketUtils");
const { sendAlertToSlack } = require("../debugging/debugging-alerts");

const logger = require("../../../../app-config/utills/winston.util");

function findTeamDetailsForScheduling(
  eventId,
  eventRegistrationCondition,
  divisionCondition,
  gamesCondition
) {
  const pipeline = [
    {
      $match: { ...eventRegistrationCondition },
    },
    {
      $lookup: {
        from: "schedulegames",
        localField: "team",
        foreignField: "teams.teamid",
        as: "scheduledgames",
        pipeline: [
          {
            $match: {
              eventid: mongoose.Types.ObjectId(eventId),
              ...gamesCondition,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teams",
        localField: "team",
        foreignField: "_id",
        as: "teamDetails",
        let: {
          registeredName: "$registeredName",
        },
        pipeline: teamDetailsLookupPipeline(false),
      },
    },
    ...pipelineEndStages(divisionCondition),
  ];

  return EventRegistrationModel.aggregate(pipeline);
}

function findTeamDetailsForSchedulingWithVenue(
  eventId,
  eventRegistrationCondition,
  divisionCondition,
  venueLocation,
  gamesCondition
) {
  const pipeline = [
    {
      $match: { ...eventRegistrationCondition },
    },
    {
      $lookup: {
        from: "schedulegames",
        localField: "team",
        foreignField: "teams.teamid",
        as: "scheduledgames",
        pipeline: [
          {
            $match: {
              eventid: mongoose.Types.ObjectId(eventId),
              ...gamesCondition,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teams",
        let: {
          teamId: "$team",
          registeredName: "$registeredName",
        },
        pipeline: [
          {
            $geoNear: {
              near: { type: "Point", coordinates: venueLocation },
              distanceField: "distance",
              distanceMultiplier: 0.00062137,
              spherical: true,
            },
          },
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$teamId"],
              },
            },
          },
          ...teamDetailsLookupPipeline(true),
        ],
        as: "teamDetails",
      },
    },
    ...pipelineEndStages(divisionCondition),
  ];

  return EventRegistrationModel.aggregate(pipeline);
}

function teamDetailsLookupPipeline(withDistance) {
  const distance = withDistance
    ? {
        $round: ["$distance", 2],
      }
    : { $literal: "-" };

  return [
    teamDetailsLookupStage,
    {
      $addFields: {
        coachData: {
          $first: "$coachData",
        },
      },
    },
    {
      $project: {
        orgname: "$name",
        name: {
          $ifNull: ["$$registeredName", "$name"],
        },
        logo: 1,
        location: 1,
        coachId: {
          $ifNull: ["$coachData.profileId", ""],
        },
        coachFirstName: {
          $ifNull: ["$coachData.firstName", ""],
        },
        coachLastName: {
          $ifNull: ["$coachData.lastName", ""],
        },
        coachName: {
          $concat: ["$coachData.firstName", " ", "$coachData.lastName"],
        },
        nameOfVenue: {
          $ifNull: ["$nameOfVenue", ""],
        },
        localSchoolName: {
          $ifNull: ["$localSchoolName", ""],
        },
        address: 1,
        coordinates: "$location.coordinates",
        distance,
        realName: "$name",
        clubName: 1,
        teamid: "$_id", // adding these since FE asked for it.
      },
    },
  ];
}

function pipelineEndStages(divisionCondition) {
  return [
    lookupSpecificRestrictionsStage,
    unwindTeamDetailsStage,
    divisionDetailStage(divisionCondition),
    unwindDivisionDetailStage,
    lookupPoolStage,
    unwindPoolStage,
    addFieldsTeamDetailsStage,
    groupTeamDetailsStage,
    { $sort: { gender: 1, minAgeInt: 1 } },
  ];
}

const teamDetailsLookupStage = {
  $lookup: {
    from: "teamroles",
    localField: "_id",
    foreignField: "teamId",
    as: "coachData",
    pipeline: [
      {
        $match: {
          role: "coach",
          isDeleted: false,
          status: { $ne: "Declined" },
        },
      },
      {
        $sort: {
          status: 1,
          createdAt: -1,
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
            $ifNull: ["$coachData.firstName", "$name"],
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
};

function divisionDetailStage(divisionCondition) {
  return {
    $lookup: {
      from: "divisions",
      localField: "division",
      foreignField: "_id",
      as: "divisionDetail",
      pipeline: [
        {
          $match: divisionCondition,
        },
        {
          $addFields: {
            minAgeInt: { $toInt: "$minAge" },
          },
        },
      ],
    },
  };
}

const unwindDivisionDetailStage = {
  $unwind: {
    path: "$divisionDetail",
  },
};

const lookupSpecificRestrictionsStage = {
  $lookup: {
    from: "specificrestrictions",
    localField: "team",
    foreignField: "teams",
    as: "specificRestriction",
    let: { event: "$event" },
    pipeline: [
      {
        $match: {
          restriction: "gamesV2",
          $expr: ["$event", "$$event"],
        },
      },
    ],
  },
};

const unwindTeamDetailsStage = {
  $unwind: {
    path: "$teamDetails",
  },
};

const lookupPoolStage = {
  $lookup: {
    from: "pools",
    localField: "division",
    foreignField: "divisionId",
    as: "poolDetail",
    let: { team: "$team" },
    pipeline: [
      {
        $match: {
          $expr: {
            $and: [
              { $in: ["$$team", "$teams"] },
              {
                $eq: ["$isDeleted", false],
              },
            ],
          },
        },
      },
    ],
  },
};

const unwindPoolStage = {
  $unwind: {
    path: "$poolDetail",
    preserveNullAndEmptyArrays: true,
  },
};

const addFieldsTeamDetailsStage = {
  $addFields: {
    "teamDetails.division": "$division",
    "teamDetails.poolId": { $ifNull: ["$poolDetail._id", "$division"] },
    "teamDetails.divisionDetail": "$divisionDetail",
    "teamDetails.abbr": "$abbr",
    "teamDetails.blockoutDates": { $ifNull: ["$blockoutDates", []] },
    "teamDetails.paid": "$paid",
    "teamDetails.status": "$status",
    "teamDetails.minimumGamePerteam": "$minimumGamePerteam",
    "teamDetails.schedulecount": { $size: "$scheduledgames" },
    "teamDetails.registeredName": { $ifNull: ["$registeredName", ""] },
    "teamDetails.pendingPairCount": {
      $subtract: ["$minimumGamePerteam", { $size: "$scheduledgames" }],
    },
    "teamDetails.specificRestriction": "$specificRestriction",
  },
};

const groupTeamDetailsStage = {
  $group: {
    _id: "$division",
    divisionName: { $first: "$divisionDetail.name" },
    gender: { $first: "$divisionDetail.gender" },
    minAgeInt: { $first: "$divisionDetail.minAgeInt" },
    teams: { $push: "$teamDetails" },
  },
};

/**
 * Create / update the restrictions that make sure that tournament games
 * are scheduled in the correct order (you must know the winners of the
 * previous games before moving on to the next).
 *
 * @param {ScheduleGamesModel} scheduleGame
 * @param {*} req Just used for error alerting.
 * @return {Promise<ObjectId[]>} The IDs of any affected ScheduleGames.
 */
async function updateTournamentRestrictions(scheduleGame, req = undefined) {
  const lbl = "gameScheduling.updateTournamentRestrictions";
  const {
    _id: scheduleGameId,
    bracketId,
    eventid: eventId,
    startTimestamp,
    endTimestamp,
    groupNumber = 1,
    gameInBracketNumber,
    gameInRoundNumber,
    roundNumber,
  } = scheduleGame;
  try {
    const { bracket, generalRestriction, parentGames, childGames, roundCount } =
      await getRelatedGamesAndOtherDetails(lbl, scheduleGame);
    if (!generalRestriction) {
      return [];
    }

    const parentRules = parentGames.map((g) => {
      // Each parent game has one or two children (consolation games for the
      // losers being the second child), and these can conflict independently,
      // so the rule is indexed depending on whether the current game is the
      // 0th or 1st child. We don't have that information directly here, so
      // the value we use is the groupNumber (consolation games are in a
      // different group).
      //
      // For compat with existing rules, if the groupNumber is 1 we omit it.
      const groupNumStr = groupNumber === 1 ? "" : groupNumber.toString();
      const gGroupId = g.groupId.toString();
      const gRoundCount = bracket.rounds.filter(
        (r) => r.groupId.toString() === gGroupId
      ).length;
      return {
        code: `tournamentOrderingChild${groupNumStr}`,
        description: `${makeNameForGame(
          bracket,
          g.groupNumber,
          g.roundNumber,
          g.gameInRoundNumber,
          g.gameInBracketNumber,
          gRoundCount,
          false
        )} must be before ${makeNameForGame(
          bracket,
          groupNumber,
          roundNumber,
          gameInRoundNumber,
          gameInBracketNumber,
          roundCount,
          false
        )}`,
        game: g,
        isValid: g.endTimestamp - startTimestamp <= 0,
      };
    });

    const childRules = childGames.map((childGame) => {
      // Each child game has two parents, and these can conflict independently,
      // so the rule is indexed depending on whether the current game is the
      // 0th or 1st parent.
      const childSlot = gameInRoundNumber % 2;
      const childGroupId = childGame.groupId.toString();
      const childRoundCount = bracket.rounds.filter(
        (r) => r.groupId.toString() === childGroupId
      ).length;
      return {
        code: `tournamentOrderingParent${childSlot}`,
        description: `${makeNameForGame(
          bracket,
          childGame.groupNumber || 1,
          childGame.roundNumber,
          childGame.gameInRoundNumber,
          childGame.gameInBracketNumber,
          childRoundCount,
          false
        )} must be after ${makeNameForGame(
          bracket,
          groupNumber,
          roundNumber,
          gameInRoundNumber,
          gameInBracketNumber,
          roundCount,
          false
        )}`,
        game: childGame,
        isValid: childGame.startTimestamp - endTimestamp >= 0,
      };
    });

    // The game being scheduled gets mirror rules for the ones applied
    // to its parents and children.
    const gameParentRules = parentRules.map((rule) => {
      const childSlot = rule.game.gameInRoundNumber % 2;
      return {
        ...rule,
        code: `tournamentOrderingParent${childSlot}`,
        game: scheduleGame,
      };
    });
    const gameChildRules = childRules.map((rule) => {
      const groupNum = rule.game.groupNumber || 1;
      const groupNumStr = groupNum === 1 ? "" : groupNum;
      return {
        ...rule,
        code: `tournamentOrderingChild${groupNumStr}`,
        game: scheduleGame,
      };
    });

    const toUpdate = [
      ...parentRules,
      ...childRules,
      ...gameParentRules,
      ...gameChildRules,
    ].filter(Boolean);

    for (const { code, description, game, isValid } of toUpdate) {
      const filter = {
        eventid: eventId,
        scheduleid: game._id,
        gscCode: code,
      };
      const newRestrictionStatus = {
        ...filter,
        description,
        restrictionid: generalRestriction._id,
        status: isValid ? "pass" : "failed",
      };

      await RestrictionStatusModel.findOneAndUpdate(
        filter,
        newRestrictionStatus,
        { upsert: true }
      );
    }

    return [...new Set(toUpdate.map(({ game }) => game._id.toString()))].map(
      mongoose.Types.ObjectId
    );
  } catch (error) {
    const msg = "Failed to update tournament restrictions";
    const meta = { bracketId, scheduleGameId, error };
    logger.error(msg, meta);
    sendAlertToSlack("error", msg, req, meta);
    return [];
  }
}

/**
 * Delete the restrictions put in place by `updateTournamentRestrictions`.
 *
 * @param {ScheduleGamesModel} scheduleGame The ScheduleGamesModel being
 * deleted.
 * @return {Promise<ObjectId[]>} The IDs of any affected ScheduleGames.
 */
async function updateTournamentRestrictionsForUnscheduledGame(scheduleGame) {
  const lbl = "gameScheduling.updateTournamentRestrictionsForUnscheduledGame";

  const { eventid: eventId, groupNumber = 1, gameInRoundNumber } = scheduleGame;

  const { generalRestriction, parentGames, childGames } =
    await getRelatedGamesAndOtherDetails(lbl, scheduleGame);
  if (!generalRestriction) {
    return [];
  }

  const parentRules = parentGames.map((g) => {
    const groupNumStr = groupNumber === 1 ? "" : groupNumber.toString();
    return {
      code: `tournamentOrderingChild${groupNumStr}`,
      game: g,
    };
  });
  const childRules = childGames.map((childGame) => {
    const childSlot = gameInRoundNumber % 2;
    return {
      code: `tournamentOrderingParent${childSlot}`,
      game: childGame,
    };
  });
  const gameParentRules = parentRules.map((rule) => {
    const childSlot = rule.game.gameInRoundNumber % 2;
    return {
      code: `tournamentOrderingParent${childSlot}`,
      game: scheduleGame,
    };
  });
  const gameChildRules = childRules.map((rule) => {
    const groupNum = rule.game.groupNumber || 1;
    const groupNumStr = groupNum === 1 ? "" : groupNum;
    return {
      code: `tournamentOrderingChild${groupNumStr}`,
      game: scheduleGame,
    };
  });

  const toDelete = [
    ...parentRules,
    ...childRules,
    ...gameParentRules,
    ...gameChildRules,
  ].filter(Boolean);

  for (const { code, game } of toDelete) {
    await RestrictionStatusModel.deleteMany({
      eventid: eventId,
      restrictionid: generalRestriction._id,
      scheduleid: game._id,
      gscCode: code,
    });
  }

  return [...new Set(toDelete.map(({ game }) => game._id.toString()))].map(
    mongoose.Types.ObjectId
  );
}

/**
 * Get the parent and child games for the given scheduleGame, and a few other
 * details required by `updateTournamentRestrictions*`.
 *
 * Returns `{}` if something went wrong.
 *
 * @param {string} lbl
 * @param {ScheduleGamesModel} scheduleGame
 * @return {Promise<{roundCount: (number), generalRestriction: GeneralRestrictionModel, childGames: ScheduleGamesModel[], parentGames: ScheduleGamesModel[]}|{}>}
 */
async function getRelatedGamesAndOtherDetails(lbl, scheduleGame) {
  const {
    _id: scheduleGameId,
    bracketId,
    groupId,
    eventid: eventId,
    gameInRoundNumber,
    roundNumber,
  } = scheduleGame;

  const generalRestriction = await GeneralRestrictionModel.findOne({
    event: eventId,
  })
    .select("_id")
    .lean();
  if (!generalRestriction) {
    logger.warn(
      `${lbl}: generalRestriction is missing; not applying tournament restrictions out of fear of what might happen`,
      {
        scheduleGameId,
        eventId,
      }
    );
    return {};
  }

  const bracket = await BracketModel.findById(bracketId).lean();
  if (!bracket) {
    logger.warn(`${lbl}: bracket is missing (deleted?)`, {
      bracketId,
      scheduleGameId,
    });
    return {};
  }
  //
  const group = bracket.groups.find(
    (g) => g._id?.toString() === groupId?.toString()
  );
  if (!group) {
    logger.warn(`${lbl}: group is missing (deleted?)`, {
      bracketId,
      groupId,
      scheduleGameId,
    });
    return {};
  }

  const roundCount = bracket.rounds.filter(
    (r) => r.groupId?.toString() === groupId?.toString()
  ).length;
  const parentGames = await getParentGames(
    bracket,
    group,
    roundNumber,
    gameInRoundNumber
  );
  const childGames = await getChildGames(
    bracket,
    group,
    roundNumber,
    gameInRoundNumber
  );

  return {
    bracket,
    generalRestriction,
    parentGames,
    childGames,
    roundCount,
  };
}

async function getChildGames(bracket, group, roundNumber, gameInRoundNumber) {
  const { _id: bracketId } = bracket;
  const allChildNumbers = calcChildGames(
    bracket,
    group,
    roundNumber,
    gameInRoundNumber
  );
  if (!allChildNumbers.length) {
    // Final / consolation final, so no children.
    return [];
  }
  const result = [];
  for (const childNumbers of allChildNumbers) {
    const {
      groupNumber: childGroupNumber,
      roundNumber: childRoundNumber,
      gameInRoundNumber: childGameInRoundNumber,
    } = childNumbers;
    const groupId = bracket.groups.find((x) => x.number === childGroupNumber);
    if (!groupId) {
      continue;
    }
    const gs = await getScheduleGamesByRoundNumber(
      bracketId,
      groupId,
      childRoundNumber,
      childGameInRoundNumber
    );
    result.push(...gs);
  }
  return result;
}

/**
 * @param {BracketModel} bracket
 * @param group
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {Promise<ScheduleGamesModel[]>}
 */
async function getParentGames(bracket, group, roundNumber, gameInRoundNumber) {
  const bracketId = bracket._id;
  const { number: groupNumber } = group;

  const parentGames = calcParentGames(
    bracket,
    groupNumber,
    roundNumber,
    gameInRoundNumber
  );

  if (!parentGames) {
    // Round 1 game, so no parents.
    return [];
  }

  const result = [];
  for (const parentGame of parentGames) {
    const {
      groupNumber: parentGroupNumber,
      roundNumber: parentRoundNumber,
      gameInRoundNumber: parentGameInRoundNumber,
    } = parentGame;
    const parentGroup = bracket.groups.find(
      (x) => x.number === parentGroupNumber
    );
    if (!parentGroup) {
      continue;
    }
    const gs = await getScheduleGamesByRoundNumber(
      bracketId,
      parentGroup._id,
      parentRoundNumber,
      parentGameInRoundNumber
    );
    result.push(...gs);
  }
  return result;
}

module.exports = {
  findTeamDetailsForScheduling,
  findTeamDetailsForSchedulingWithVenue,
  updateTournamentRestrictions,
  updateTournamentRestrictionsForUnscheduledGame,
};
