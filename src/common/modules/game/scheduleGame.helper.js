const BracketModel = require("../brackets/bracket.model");
const CourtModel = require("../../../v7/modules/court/court.model").default;
const EventModel = require("../../../v7/modules/event/event.model").default;
const GameModel = require("../../../v7/modules/game/game.model").default;
const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const VenueModel = require("../../../v7/modules/venue/venue.model").default;

const { incrementTimeSane } = require("../../../v7/helpers/incrementTime");

const getRegisterNameLookup = () => {
  return [
    {
      $lookup: {
        from: "eventregistrations",
        let: { eventId: "$$eventId" },
        localField: "_id",
        foreignField: "team",
        as: "registeredData",
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$event", "$$eventId"],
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
        path: "$registeredData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        name: { $ifNull: ["$registeredData.registeredName", "$name"] },
        appTeamName: "$name",
        eventTeamName : "$registeredData.registeredName",
      },
    },
  ];
};

/**
 * @param {object} condition
 * @return {Promise<ScheduleGamesModel[]>}
 */
function getPublishedGames(condition) {
  return ScheduleGamesModel.aggregate([
    {
      $match: {
        ...condition,
      },
    },
    {
      $addFields: {
        homeTeam: {
          $first: "$teams.teamid",
        },
        awayTeam: {
          $last: "$teams.teamid",
        },
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: "homeTeam",
        foreignField: "teamId",
        as: "homeTeamRoles",
        pipeline: [
          {
            $match: {
              status: "Accepted",
              isDeleted: false,
            },
          },
          {
            $lookup: {
              from: "profiles",
              localField: "profileId",
              foreignField: "_id",
              as: "profileData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                  },
                },
                {
                  $project: {
                    accountId: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$profileData",
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "profileData.accountId",
              foreignField: "_id",
              as: "userData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                    fcmToken: {
                      $ne: "",
                    },
                  },
                },
                {
                  $lookup: {
                    from: "notificationpreferences",
                    localField: "_id",
                    foreignField: "accountId",
                    as: "setting",
                    pipeline: [
                      {
                        $addFields: {
                          preferenceSetting: {
                            $filter: {
                              input: "$notificationPreferences",
                              as: "setting",
                              cond: {
                                $eq: ["$$setting.pnType", "events_game"],
                              },
                            },
                          },
                        },
                      },
                    ],
                  },
                },
                {
                  $unwind: {
                    path: "$setting",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    fcmToken: {
                      $ifNull: ["$fcmToken", ""],
                    },
                    preferenceSetting: {
                      $ifNull: [
                        "$setting.preferenceSetting",
                        [{ isActive: true }],
                      ],
                    },
                  },
                },
                {
                  $addFields: {
                    isActiveStatus: {
                      $first: "$preferenceSetting.isActive",
                    },
                  },
                },
                {
                  $match: {
                    isActiveStatus: true,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$userData",
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $project: {
              userData: 1,
              teamId: 1,
              profileId: 1,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teams",
        let: { eventId: "$eventid" },
        localField: "homeTeam",
        foreignField: "_id",
        as: "homeTeamData",
        pipeline: [...getRegisterNameLookup()],
      },
    },
    {
      $unwind: {
        path: "$homeTeamData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "chatgroups",
        localField: "homeTeam",
        foreignField: "teamId",
        as: "homeTeamChatGroup",
        pipeline: [
          {
            $match: {
              groupId: /psa/,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: "awayTeam",
        foreignField: "teamId",
        as: "awayTeamRoles",
        pipeline: [
          {
            $match: {
              status: "Accepted",
              isDeleted: false,
            },
          },
          {
            $lookup: {
              from: "profiles",
              localField: "profileId",
              foreignField: "_id",
              as: "profileData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                  },
                },
                {
                  $project: {
                    accountId: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$profileData",
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "profileData.accountId",
              foreignField: "_id",
              as: "userData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                    fcmToken: {
                      $ne: "",
                    },
                  },
                },
                {
                  $lookup: {
                    from: "notificationpreferences",
                    localField: "_id",
                    foreignField: "accountId",
                    as: "setting",
                    pipeline: [
                      {
                        $addFields: {
                          preferenceSetting: {
                            $filter: {
                              input: "$notificationPreferences",
                              as: "setting",
                              cond: {
                                $eq: ["$$setting.pnType", "events_game"],
                              },
                            },
                          },
                        },
                      },
                    ],
                  },
                },
                {
                  $unwind: {
                    path: "$setting",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    fcmToken: {
                      $ifNull: ["$fcmToken", ""],
                    },
                    preferenceSetting: {
                      $ifNull: [
                        "$setting.preferenceSetting",
                        [{ isActive: true }],
                      ],
                    },
                  },
                },
                {
                  $addFields: {
                    isActiveStatus: {
                      $first: "$preferenceSetting.isActive",
                    },
                  },
                },
                {
                  $match: {
                    isActiveStatus: true,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$userData",
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $project: {
              userData: 1,
              teamId: 1,
              profileId: 1,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teams",
        let: { eventId: "$eventid" },
        localField: "awayTeam",
        foreignField: "_id",
        as: "awayTeamData",
        pipeline: [...getRegisterNameLookup()],
      },
    },
    {
      $unwind: {
        path: "$awayTeamData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "chatgroups",
        localField: "awayTeam",
        foreignField: "teamId",
        as: "awayTeamChatGroup",
        pipeline: [
          {
            $match: {
              groupId: /psa/,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "events",
        localField: "eventid",
        foreignField: "_id",
        as: "eventData",
        pipeline: [
          {
            $project: {
              name: 1,
              timezone: 1,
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
        from: "divisions",
        localField: "divisionid",
        foreignField: "_id",
        as: "homeDivision",
        pipeline: [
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
        path: "$homeDivision",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "divisions",
        localField: "awayDivisionid",
        foreignField: "_id",
        as: "awayDivision",
        pipeline: [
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
        path: "$awayDivision",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "gamersvps",
        let: {
          date: "$date",
          eventId: "$eventid",
        },
        localField: "staffRequirementdetail",
        foreignField: "staffRequirementId",
        as: "staffData",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$scheduleDate", "$$date"],
                  },
                  {
                    $eq: ["$eventid", "$$eventId"],
                  },
                ],
              },
            },
          },
          {
            $lookup: {
              from: "profiles",
              localField: "profileId",
              foreignField: "_id",
              as: "profileData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                  },
                },
                {
                  $project: {
                    accountId: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$profileData",
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "profileData.accountId",
              foreignField: "_id",
              as: "userData",
              pipeline: [
                {
                  $match: {
                    isDelete: false,
                    fcmToken: {
                      $ne: "",
                    },
                  },
                },
                {
                  $lookup: {
                    from: "notificationpreferences",
                    localField: "_id",
                    foreignField: "accountId",
                    as: "setting",
                    pipeline: [
                      {
                        $addFields: {
                          preferenceSetting: {
                            $filter: {
                              input: "$notificationPreferences",
                              as: "setting",
                              cond: {
                                $eq: ["$$setting.pnType", "events_game"],
                              },
                            },
                          },
                        },
                      },
                    ],
                  },
                },
                {
                  $unwind: {
                    path: "$setting",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    fcmToken: {
                      $ifNull: ["$fcmToken", ""],
                    },
                    preferenceSetting: {
                      $ifNull: [
                        "$setting.preferenceSetting",
                        [{ isActive: true }],
                      ],
                    },
                  },
                },
                {
                  $addFields: {
                    isActiveStatus: {
                      $first: "$preferenceSetting.isActive",
                    },
                  },
                },
                {
                  $match: {
                    isActiveStatus: true,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$userData",
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $project: {
              userData: 1,
              profileId: "$staffId",
            },
          },
        ],
      },
    },
    {
      $addFields: {
        homeTeamChatGroup: {
          $map: {
            input: "$homeTeamChatGroup",
            as: "group",
            in: "$$group.groupId",
          },
        },
      },
    },
    {
      $addFields: {
        awayTeamChatGroup: {
          $map: {
            input: "$awayTeamChatGroup",
            as: "group",
            in: "$$group.groupId",
          },
        },
      },
    },
    {
      $project: {
        homeTeamData: 1,
        homeTeamChatGroup: 1,
        homeTeamRoles: 1,
        awayTeamData: 1,
        awayTeamChatGroup: 1,
        awayTeamRoles: 1,
        date: 1,
        startTime: 1,
        eventData: 1,
        staffData: 1,
        homeDivision: 1,
        awayDivision: 1,
        teams: 1,
        status: 1,
      },
    },
  ]);
}

async function createScheduleGamePlaceholder({
  eventId,
  venueId,
  courtId,
  bracketId,
  date,
  timeslot,
  placeholderName,
  placeholderNameTeam0,
  placeholderNameTeam1,
  gameDuration,
  divisionId
}) {
  const event = await EventModel.findById(eventId).lean();
  const venue = await VenueModel.findById(venueId).lean();
  const court = await CourtModel.findById(courtId).lean();
  const bracket = bracketId
    ? await BracketModel.findById(bracketId).lean()
    : undefined;

  if (!event || !venue || !court || (bracketId && !bracket)) {
    throw new Error("Invalid ID");
  }

  const game = await GameModel.create({
    bracketId,
    isPlaceholder: true,
    status: 0,
  });
  gameDuration = gameDuration || event.gameDuration;
  return ScheduleGamesModel.create({
    gameId: game._id,
    eventid: eventId,
    venueid: venueId,
    courtid: courtId,
    bracketId,
    divisionid: bracket?.divisionId || divisionId || undefined,
    date,
    startTime: timeslot,
    endTime: incrementTimeSane(timeslot, gameDuration),
    timeslot,
    isPlaceholder: true,
    placeholderName,
    placeholderNameTeam0,
    placeholderNameTeam1,
    teams: [
      {
        home: true,
        score: 0,
      },
      {
        score: 0,
      },
    ],
    gameDuration,
  });
}

/**
 * @param {ObjectId} bracketId
 * @param {ObjectId} groupId
 * @param {number} roundNumber
 * @param {number} gameInRoundNumber
 * @return {Promise<ScheduleGamesModel[]>} Note that this can be a list
 * even though it's nominally for a single bracket slot, because there
 * can be draft and published versions of the same game.
 */
function getScheduleGamesByRoundNumber(
  bracketId,
  groupId,
  roundNumber,
  gameInRoundNumber
) {
  return ScheduleGamesModel.find({
    bracketId,
    groupId,
    roundNumber,
    gameInRoundNumber,
  })
    .lean()
    .exec();
}

module.exports = {
  createScheduleGamePlaceholder,
  getPublishedGames,
  getRegisterNameLookup,
  getScheduleGamesByRoundNumber,
};
