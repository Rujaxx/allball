const { makeLookup, makeSimpleProject } = require("../../helpers/mongo-utils");
const getUserProject = () => {
  return {
    $project: {
      name: {
        $ifNull: ["$name", ""],
      },
      lastName: {
        $ifNull: ["$lastName", ""],
      },
      firstName: {
        $ifNull: ["$firstName", ""],
      },
      _id: "$teamRoleId",
      profileId: 1,
      profileImage: 1,
      email: 1,
      phone: { $ifNull: ["$phone", ""] },
      countryCode: 1,
      teamName: { $ifNull: ["$teamData.name", ""] },
      teamRolesCount: 1,
    },
  };
};

const getGroupStage = () => {
  return {
    $group: {
      name: { $first: "$name" },
      lastName: { $first: "$lastName" },
      firstName: { $first: "$firstName" },
      _id: "$_id",
      profileImage: { $first: "$profileImage" },
      profileId: { $first: "$profileId" },
      teamRoleId: { $first: "$teamRoleId" },
      email: { $first: "$email" },
      phone: { $first: "$phone" },
      countryCode: { $first: "$countryCode" },
      teamData: { $first: "$teamData" },
      teamRolesCount: { $first: "$teamRolesCount" },
    },
  };
};

const userProfileProjectStage = (type) => {
  let projectStage = {
    $project: {
      name: 1,
      lastName: 1,
      firstName: 1,
      _id: 1,
      profileImage: 1,
      email: 1,
      phone: "$accountData.phone",
      countryCode: "$accountData.countryCode",
    },
  };

  if (type == "relatedProfiles") {
    projectStage.$project.teamRolesCount = { $size: "$teamRolesCount" };
  }

  return projectStage;
};

const relatedProfileTeamRolesFilterStage = (condition) => {
  return {
    $project: {
      _id: 1,
      relatedTeamRoles: {
        $filter: {
          input: "$relatedTeamRole",
          as: "profile",
          cond: condition,
        },
      },
      relatedProfiles: {
        $filter: {
          input: "$relatedProfile",
          as: "profile",
          cond: condition,
        },
      },
    },
  };
};

const getProfileDetailsLookup = (value) => {
  return [
    {
      $lookup: {
        from: "profiles",
        localField: value,
        foreignField: "_id",
        as: value,
        pipeline: [
          {
            $project: {
              firstName: 1,
              lastName: 1,
              profileImage: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: `$${value}`,
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
};

const getUserRatingLookup = () => {
  return [
    {
      $lookup: {
        from: "reviews",
        localField: "_id",
        foreignField: "ratedProfileId",
        as: "callQuantityRating",
        pipeline: [
          {
            $match: {
              ratingType: "callQuantity",
            },
          },
          {
            $group: {
              _id: "$ratedProfileId",
              callQuantity: { $avg: "$rating" },
            },
          },
          {
            $project: {
              callQuantity: { $ifNull: ["$callQuantity", 0] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$callQuantityRating",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "reviews",
        localField: "_id",
        foreignField: "ratedProfileId",
        as: "professionalismRating",
        pipeline: [
          {
            $match: {
              ratingType: "professionalism",
            },
          },
          {
            $group: {
              _id: "$ratedProfileId",
              professionalism: { $avg: "$rating" },
            },
          },
          {
            $project: {
              professionalism: { $ifNull: ["$professionalism", 0] },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$professionalismRating",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        professionalism: {
          $ifNull: ["$professionalismRating.professionalism", 0],
        },
        callQuantity: { $ifNull: ["$callQuantityRating.callQuantity", 0] },
      },
    },
  ];
};

const getUserAllBallGameCondition = () => {
  return [
    {
      $lookup: {
        from: "schedulegames",
        let: {
          scheduleDate: "$scheduleDate",
          eventId: "$eventid",
          staffRequirementId: "$staffRequirementId",
        },
        as: "gameData",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$date", "$$scheduleDate"],
                  },
                  {
                    $eq: ["$eventid", "$$eventId"],
                  },
                  {
                    $eq: ["$status", "published"],
                  },
                  {
                    $eq: ["$staffRequirementdetail", "$$staffRequirementId"],
                  },
                ],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$gameData",
        preserveNullAndEmptyArrays: false,
      },
    },
  ];
};

const getProfileDetailsLookupAndUnwindOnDiffLocalField = (
  localField,
  as,
  profileImage = false
) => {
  let projectFields = profileImage
    ? ["firstName", "lastName", "profileImage"]
    : ["firstName", "lastName"];
  return [
    makeLookup("profiles", localField, "_id", as, {
      pipeline: [
        {
          $project: {
            ...makeSimpleProject(projectFields),
          },
        },
      ],
    }),
    {
      $unwind: {
        path: `$${as}`,
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
};

const getSwapProfilesPipelineFromProfileIds = (kidProfiles, loggedInPhone) => {
  return [
    {
      $match: {
        _id: { $in: kidProfiles },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "accountId",
        foreignField: "_id",
        as: "accountData",
        pipeline: [
          {
            $project: {
              status: 1,
              phone: 1,
              countryCode: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$accountData",
      },
    },
    {
      $match: {
        $expr: {
          $and: [
            {
              $ne: ["$accountData.phone", loggedInPhone],
            },
            {
              $eq: ["$isDelete", false],
            },
          ],
        },
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: "accountData.phone",
        foreignField: "mobileNumber",
        as: "pendingInvite",
        pipeline: [
          {
            $match: {
              status: "Pending",
              isDeleted: false,
            },
          },
        ],
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: "_id",
        foreignField: "profileId",
        as: "myTeam",
        pipeline: [
          {
            $match: {
              status: "Accepted",
              isDeleted: false,
            },
          },
        ],
      },
    },
    {
      $addFields: {
        pendingInviteCount: {
          $size: {
            $ifNull: ["$pendingInvite", []],
          },
        },
        myTeamCount: {
          $size: {
            $ifNull: ["$myTeam", []],
          },
        },
        profileType: { $ifNull: ["$profileType", "child"] },
      },
    },
    {
      $project: {
        _id: 1,
        name: 1,
        firstName: 1,
        lastName: 1,
        profileImage: 1,
        profileType: 1,
        zip: 1,
        phone: "$accountData.phone",
        countryCode: "$accountData.countryCode",
        hasPendingInvites: {
          $cond: {
            if: {
              $gt: ["$pendingInviteCount", 0],
            },
            then: true,
            else: false,
          },
        },
        hasTeams: {
          $cond: {
            if: {
              $gt: ["$myTeamCount", 0],
            },
            then: true,
            else: false,
          },
        },
        status: "$accountData.status",
      },
    },
  ];
};

module.exports = {
  getUserProject,
  getSwapProfilesPipelineFromProfileIds,
  getGroupStage,
  userProfileProjectStage,
  relatedProfileTeamRolesFilterStage,
  getProfileDetailsLookup,
  getUserRatingLookup,
  getUserAllBallGameCondition,
  getProfileDetailsLookupAndUnwindOnDiffLocalField,
};
