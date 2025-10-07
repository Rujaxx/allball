const TeamRoleModel =
  require("../../../v7/modules/teams/teamRole.model").default;
const mongoose = require("mongoose");
const { makeLookup, makeSimpleProject } = require("../../helpers/mongo-utils");

async function getTeamRoleIds(teamIds, profileId, status = "Accepted") {
  const result = [];
  let condition = {
    teamId: { $in: teamIds },
    profileId: mongoose.Types.ObjectId(profileId),
    status,
    isDeleted: false,
  };
  let allTeamRoles = await TeamRoleModel.aggregate([
    {
      $match: {
        ...condition,
      },
    },
    {
      $group: {
        _id: "$teamId",
        teamRoles: {
          $push: {
            _id: "$_id",
            role: "$role",
          },
        },
      },
    },
    {
      $addFields: {
        filteredTeamRole: {
          $function: {
            body: function (teaminvites) {
              const HIGH_PERMISSIONS_ROLES = [
                "coach",
                "programManager",
                "assistantCoach",
              ];
              if (teaminvites.length == 0) {
                return;
              } else if (teaminvites.length > 1) {
                let role;
                for (const invite of teaminvites) {
                  if (HIGH_PERMISSIONS_ROLES.includes(invite.role)) {
                    return [invite];
                  } else {
                    role = invite;
                  }
                }
                return [role];
              } else {
                return teaminvites;
              }
            },
            args: ["$teamRoles"],
            lang: "js",
          },
        },
      },
    },
    {
      $unwind: {
        path: "$filteredTeamRole",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $project: {
        _id: "$filteredTeamRole._id",
        role: "$filteredTeamRole.role",
      },
    },
  ]);

  for (const role of allTeamRoles) {
    if (role) {
      result.push(role._id);
    }
  }
  return result;
}

function lookupTeamsWithCoachDetailsStage(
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

const getTeamRoleLookup = (position, profileAs, teamRoleAs) => {
  return [
    {
      $lookup: {
        from: "profiles",
        let: {
          teamId: "$teamsDetails.teamId",
          userId: `$${position}`,
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$userId"],
              },
            },
          },
          {
            $lookup: {
              from: "teamroles",
              localField: "_id",
              foreignField: "profileId",
              as: "teamInvitesData",
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$teamId", "$$teamId"],
                        },
                        {
                          $eq: ["$profileId", "$$userId"],
                        },
                        {
                          $eq: ["$status", "Accepted"],
                        },
                      ],
                    },
                  },
                },
                {
                  $project: {
                    jersey: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$teamInvitesData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              firstName: 1,
              lastName: 1,
              profileImage: 1,
              jersey: { $ifNull: ["$teamInvitesData.jersey", ""] },
            },
          },
        ],
        as: profileAs,
      },
    },
    {
      $unwind: {
        path: `$${profileAs}`,
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: position,
        foreignField: "_id",
        as: teamRoleAs,
        pipeline: [
          {
            $project: {
              firstName: "$name",
              lastName: "",
              profileImage: "",
              jersey: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: `$${teamRoleAs}`,
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
};
const getTeamRoleStatsDetailsLookup = (role, as, teamId) => {
  return [
    {
      $lookup: {
        from: "teamroles",
        localField: "_id",
        foreignField: "teamId",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $in: ["$role", role],
                  },
                  {
                    $eq: ["$status", "Accepted"],
                  },
                  {
                    $eq: ["$isDeleted", false],
                  },
                ],
              },
            },
          },
          {
            $lookup: {
              from: "stats",
              let: {
                teamId: "$teamId",
                playerId: "$_id",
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
                          $eq: ["$playerId", "$$playerId"],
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
                    as: "statData",
                    pipeline: [
                      {
                        $project: {
                          _id: 1,
                          groupId: 1,
                          uniqueKey: 1,
                          pointValue: 1,
                        },
                      },
                    ],
                  },
                },
                {
                  $unwind: {
                    path: "$statData",
                    preserveNullAndEmptyArrays: true,
                  },
                },
              ],
              as: "gamePoints",
            },
          },
          {
            $unwind: {
              path: "$gamePoints",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $lookup: {
              from: "statgroups",
              localField: "gamePoints.statData.groupId",
              foreignField: "_id",
              as: "groupData",
              pipeline: [
                {
                  $project: {
                    _id: 1,
                    uniqueKey: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$groupData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $group: {
              _id: {
                teamId: "$teamId",
                playerId: "$_id",
              },
              totalPoints: {
                $sum: {
                  $cond: [
                    {
                      $eq: ["$groupData.uniqueKey", "points"],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              thirdPoint: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        {
                          $eq: ["$groupData.uniqueKey", "points"],
                        },
                        {
                          $eq: [
                            "$gamePoints.statData.uniqueKey",
                            "thirdPoints",
                          ],
                        },
                      ],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              fieldGoal: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        {
                          $eq: ["$gamePoints.statData.uniqueKey", "twoPoints"],
                        },
                        {
                          $eq: [
                            "$gamePoints.statData.uniqueKey",
                            "thirdPoints",
                          ],
                        },
                      ],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              totalFtS: {
                $sum: {
                  $cond: [
                    {
                      $eq: ["$gamePoints.statData.uniqueKey", "onePoints"],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              assists: {
                $sum: {
                  $cond: [
                    {
                      $eq: ["$gamePoints.statData.uniqueKey", "asst"],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              steals: {
                $sum: {
                  $cond: [
                    {
                      $eq: ["$gamePoints.statData.uniqueKey", "stl"],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
              totalGameRebounds: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        {
                          $eq: ["$gamePoints.statData.uniqueKey", "offRef"],
                        },
                        {
                          $eq: ["$gamePoints.statData.uniqueKey", "defReb"],
                        },
                      ],
                    },
                    "$gamePoints.statData.pointValue",
                    0,
                  ],
                },
              },
            },
          },
          {
            $lookup: {
              from: "teamroles",
              let: {
                user: "$_id.playerId",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$teamId", mongoose.Types.ObjectId(teamId)],
                        },
                        {
                          $eq: ["$_id", "$$user"],
                        },
                        {
                          $eq: ["$isDeleted", false],
                        },
                      ],
                    },
                  },
                },
                {
                  $project: {
                    _id: 0,
                    role: 1,
                    position: 1,
                    jersey: 1,
                    profileId: 1,
                  },
                },
              ],
              as: "userInviteData",
            },
          },
          {
            $unwind: {
              path: "$userInviteData",
            },
          },
          {
            $lookup: {
              from: "profiles",
              localField: "userInviteData.profileId",
              foreignField: "_id",
              as: "userProfileData",
            },
          },
          {
            $unwind: {
              path: "$userProfileData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              _id: 0,
              invitationId: "$_id",
              teamId: "$_id.teamId",
              userId: "$_id.playerId",
              assists: {
                $ifNull: ["$assists", 0],
              },
              totalGamePoints: {
                $ifNull: ["$totalPoints", 0],
              },
              thirdPoint: {
                $ifNull: ["$thirdPoint", 0],
              },
              steals: {
                $ifNull: ["$steals", 0],
              },
              totalFtS: {
                $ifNull: ["$totalFtS", 0],
              },
              fieldGoal: {
                $ifNull: ["$fieldGoal", 0],
              },
              totalGameRebounds: {
                $ifNull: ["$totalGameRebounds", 0],
              },
              userInviteData: 1,
              name: "$userProfileData.name",
              firstName: "$userProfileData.firstName",
              lastName: "$userProfileData.lastName",
              profileImage: "$userProfileData.profileImage",
            },
          },
        ],
        as: as,
      },
    },
  ];
};

const getPlayerOrTeamCountsLookup = (playerOrTeamFilter) => {
  return [
    {
      $match: {
        ...playerOrTeamFilter,
      },
    },
    makeLookup("stattypes", "statTypeId", "_id", "statTypeData", {
      pipeline: [
        {
          $project: {
            ...makeSimpleProject([
              "_id",
              "uniqueKey",
              "value",
              "pointValue",
              "groupId",
            ]),
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$statTypeData",
        preserveNullAndEmptyArrays: true,
      },
    },
    makeLookup("statgroups", "statTypeData.groupId", "_id", "groupData", {
      pipeline: [
        {
          $project: {
            ...makeSimpleProject(["_id", "uniqueKey"]),
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$groupData",
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
};

const getTeamRolesToSendPN = async (condition, preferenceFilter) => {
  return await TeamRoleModel.aggregate([
    {
      $match: condition,
    },
    makeLookup("profiles", "profileId", "_id", "profileData", {
      pipeline: [
        {
          $match: {
            isDelete: false,
          },
        },
        // Removed same account check as per https://app.asana.com/0/1205200703145273/1206818676611728
        makeLookup("users", "accountId", "_id", "accountData", {
          pipeline: [
            {
              $match: {
                fcmToken: {
                  $exists: true,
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
                      preferenceSetting: preferenceFilter,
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
                timezone: {
                  $ifNull: [
                    "$timezone",
                    {
                      value: "America/Boise",
                      label: "(GMT-6:00) Mountain Time",
                      offset: -6,
                    },
                  ],
                },
                fcmToken: 1,
                preferenceSetting: {
                  $ifNull: ["$setting.preferenceSetting", []],
                },
              },
            },
          ],
        }),
        {
          $unwind: {
            path: "$accountData",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $project: {
            preferenceSetting: "$accountData.preferenceSetting",
            fcmToken: "$accountData.fcmToken",
            timezone: "$accountData.timezone",
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$profileData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $lookup: {
        from: "teams",
        localField: "teamId",
        foreignField: "_id",
        as: "teamData",
        pipeline: [
          {
            $project: {
              name: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $project: {
        preferenceSetting: "$profileData.preferenceSetting",
        fcmToken: "$profileData.fcmToken",
        timezone: "$profileData.timezone",
        teamId: 1,
        teamData: 1,
        profileId: 1,
      },
    },
  ]);
};

const getTeamCoachLastName = () => {
  return [
    {
      $lookup: {
        from: "teamroles",
        localField: "_id",
        foreignField: "teamId",
        as: "coachData",
        pipeline: [
          {
            $match: {
              isDeleted: false,
              role: "coach",
              status: "Accepted",
            },
          },
          {
            $limit: 1,
          },
          {
            $lookup: {
              from: "profiles",
              localField: "profileId",
              foreignField: "_id",
              as: "coachName",
              pipeline: [
                {
                  $project: {
                    lastName: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$coachName",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              lastName: { $ifNull: ["$coachName.lastName", ""] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$coachData",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        teamCoachLastName: { $ifNull: ["$coachData.lastName", ""] },
      },
    },
    {
      $project: {
        coachData: 0,
      },
    },
  ];
};

const getSportData = () => {
  return [
    {
      $lookup: {
        from: "sports",
        localField: "sportId",
        foreignField: "_id",
        as: "sportData",
        pipeline: [
          {
            $project: {
              sportIcon: 1,
              name: 1,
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
  ];
};

/**
 * @async getProfileTeamIds
 * @param {string} profileId
 * @description Function to fetch teamIds of the profile
 * @returns {Promise<array>}
 */
async function getProfileTeamIds(profileId) {
  const profileTeams = await TeamRoleModel.find({
    profileId,
    status: "Accepted",
    isDeleted: false,
  })
    .select("teamId")
    .lean();
  return profileTeams.map((x) => x.teamId);
}

module.exports = {
  getTeamRoleIds,
  lookupTeamsWithCoachDetailsStage,
  getTeamRoleLookup,
  getTeamRoleStatsDetailsLookup,
  getPlayerOrTeamCountsLookup,
  getTeamRolesToSendPN,
  getTeamCoachLastName,
  getSportData,
  getProfileTeamIds,
};
