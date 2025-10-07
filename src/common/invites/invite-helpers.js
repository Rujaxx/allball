const mongoose = require("mongoose");

const { makeInOrEqForIds } = require("../helpers/mongo-utils");

function lookupCoachEventInviteForRecipientStages(teamInviteIds, recipientId) {
  return [
    {
      $lookup: {
        from: "coacheventinvites",
        localField: "_id",
        foreignField: "coachEvent",
        as: "invites",
        pipeline: [
          {
            $match: {
              teamInvite: makeInOrEqForIds(teamInviteIds),
              isDeleted: false,
              recipient: mongoose.Types.ObjectId(recipientId),
            },
          },
          {
            $project: {
              status: 1,
              reason: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$invites",
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
}

/**
 * @param withTeamRoleFilter Set to true to include a clause that filters
 * the teamRole to just the role / profileId. Default is to leave all fields
 * in there.
 * @param role Set to include a role filter in the teamRole lookup. Omit this
 * to allow all roles.
 */
function lookupCoachEventInviteStage({ withTeamRoleFilter, role } = {}) {
  return {
    $lookup: {
      from: "coacheventinvites",
      localField: "_id",
      foreignField: "coachEvent",
      as: "eventInviteData",
      pipeline: [
        {
          $match: {
            isDeleted: false,
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "teamInvite",
            foreignField: "_id",
            as: "teamRole",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  ...(role ? { role } : {}),
                },
              },
              ...(withTeamRoleFilter
                ? [
                    {
                      $project: {
                        role: 1,
                        profileId: 1,
                      },
                    },
                  ]
                : []),
            ],
          },
        },
        {
          $unwind: {
            path: "$teamRole",
          },
        },
        {
          $project: {
            userId: { $ifNull: ["$teamRole.profileId", ""] },
            role: "$teamRole.role",
            status: 1,
            reason: { $ifNull: ["$reason", ""] },
          },
        },
      ],
    },
  };
}

function lookupCoachEventRsvpStages() {
  return [
    lookupCoachEventRsvpStage("notGoingRsvp", "Not Going"),
    lookupCoachEventRsvpStage("goingRsvp", "Going"),
    lookupCoachEventRsvpStage("mayBeRsvp", "Maybe"),
  ];
}

/**
 * TODO: This is very similar to lookupCoachEventInviteStage above, so merge
 * them.
 */
function lookupCoachEventRsvpStage(as, status) {
  return {
    $lookup: {
      from: "coacheventinvites",
      localField: "_id",
      foreignField: "coachEvent",
      as,
      pipeline: [
        {
          $lookup: {
            from: "teamroles",
            localField: "teamInvite",
            foreignField: "_id",
            as: "teamRole",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  role: "player",
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamRole",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $match: {
            isDeleted: false,
            status,
          },
        },
        {
          $project: {
            _id: 1,
          },
        },
      ],
    },
  };
}

function lookupEventInviteAndRoleStage(teamIds) {
  return {
    $lookup: {
      from: "gameinvites",
      localField: "_id",
      foreignField: "calendarEventId",
      as: "eventInviteData",
      pipeline: [
        {
          $match: {
            $expr: makeInOrEqForIds("$teamId", teamIds),
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "teamInvite",
            foreignField: "_id",
            as: "teamRole",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                },
              },
              {
                $project: {
                  role: 1,
                  profileId: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamRole",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $project: {
            userId: { $ifNull: ["$teamRole.profileId", ""] },
            role: { $ifNull: ["$teamRole.role", ""] },
            status: 1,
            reason: { $ifNull: ["$reason", ""] },
          },
        },
      ],
    },
  };
}

function lookupGameInviteStages(teamIds, teamInviteIds, recipientId) {
  return [
    {
      $lookup: {
        from: "gameinvites",
        localField: "_id",
        foreignField: "calendarEventId",
        as: "invites",
        pipeline: [
          {
            $match: {
              teamInvite: { $in: teamInviteIds },
              recipient: mongoose.Types.ObjectId(recipientId),
              teamId: { $in: teamIds },
            },
          },
          /// adding to limit for most recent respond in case of user has multiple teams(Not sure if these could be real scenario)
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
        path: "$invites",
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
}

function lookupPlayerRsvpStages(teamIds) {
  return [
    lookupRsvpStage("playersPendingRSVP", teamIds, "Maybe"),
    lookupRsvpStage("playersGoingRSVP", teamIds, "Going"),
    lookupRsvpStage("playersNotGoingRSVP", teamIds, "Not Going"),
  ];
}

function lookupRsvpStage(as, teamIds, status) {
  return {
    $lookup: {
      from: "gameinvites",
      localField: "_id",
      foreignField: "calendarEventId",
      as,
      pipeline: [
        {
          $lookup: {
            from: "teamroles",
            localField: "teamInvite",
            foreignField: "_id",
            as: "teamRole",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  role: "player",
                },
              },
              {
                $project: {
                  role: 1,
                  profileId: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamRole",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $match: {
            $expr: {
              $and: [
                {
                  $eq: ["$status", status],
                },
                makeInOrEqForIds("$teamId", teamIds),
              ],
            },
          },
        },
      ],
    },
  };
}

const projectCoachRsvpCounts = {
  notGoingRSVP: { $size: "$notGoingRsvp" },
  goingRSVP: { $size: "$goingRsvp" },
  maybeRSVP: { $size: "$mayBeRsvp" },
};

const projectPlayerRsvpCounts = {
  goingRSVP: { $size: "$playersGoingRSVP" },
  notGoingRSVP: { $size: "$playersNotGoingRSVP" },
  maybeRSVP: { $size: "$playersPendingRSVP" },
};

const getUpcomingMatchCond = (updatedDate) => {
  return {
    $match: {
      $or: [
        {
          timestampDate: {
            $gt: new Date(updatedDate),
          },
        },
        {
          $or: [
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
                  startTimestamp: {
                    $gt: new Date(updatedDate),
                  },
                },
              ],
            },
            //live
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
                  startTimestamp: {
                    $lte: new Date(updatedDate),
                  },
                },
                {
                  endTimestamp: {
                    $gte: new Date(updatedDate),
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  };
};

const getMongoTimeConvertFunction = (time, fieldName) => {
  const newFieldName = fieldName || "TIME"; // Use provided fieldName or default to "TIME"
  return {
    $addFields: {
      [newFieldName]: {
        $function: {
          body: `function (startTime) {
          if (startTime) {
            const [time, modifier] = startTime.split(" ");

            let [hours, minutes] = time.split(":");

            if (hours === "12") {
              hours = "00";
            }

            if (modifier?.toLowerCase() === "pm") {
              hours = parseInt(hours, 10) + 12;
            }

            return (hours * 60 * 60 * 1000) + (minutes * 60 * 1000);

          }
        }`,
          args: [`$${time}`],
          lang: "js",
        },
      },
    },
  };
};

const mongoDateAdjustmentFromGivenTimezone = (date, timezone) => {
  return [
    {
      $addFields: {
        minutesOffsetNY: {
          $dateToString: {
            date: `$${date}`,
            timezone,
          },
        },
      },
    },
    {
      $addFields: {
        newDate: { $dateFromString: { dateString: "$minutesOffsetNY" } },
      },
    },
    {
      $addFields: {
        //Added to sort on only Y-M-D not timestamp
        convertedDate: {
          $dateToString: { format: "%Y-%m-%d", date: "$newDate" },
        },
      },
    },
  ];
};
module.exports = {
  lookupCoachEventInviteForRecipientStages,
  lookupCoachEventInviteStage,
  lookupCoachEventRsvpStages,
  lookupEventInviteAndRoleStage,
  lookupGameInviteStages,
  lookupPlayerRsvpStages,
  projectCoachRsvpCounts,
  projectPlayerRsvpCounts,
  getUpcomingMatchCond,
  getMongoTimeConvertFunction,
  mongoDateAdjustmentFromGivenTimezone,
};
