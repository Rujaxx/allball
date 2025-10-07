const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const { default: mongoose } = require("mongoose");

exports.getRequirementInfo = async (selectedTeam, profileId) => {
  try {
    let teamId = selectedTeam;
    let pendingRequirement = false;
    let coachPendingRequirement = false;

    let userRole = await TeamRoleModel.findOne({
      teamId: teamId,
      profileId: profileId,
      status: "Accepted",
      isDeleted: false,
    })
      .lean()
      .select(["role"]);

    const currentDate = new Date();
    currentDate.setDate(currentDate.getDate() - 30);
    let conditionForTeamIdAndIsDeleted = [
      {
        $eq: ["$isDeleted", false],
      },
      {
        $eq: ["$teamId", mongoose.Types.ObjectId(teamId)],
      },
    ];
    let commonPipeline = [
      {
        $lookup: {
          from: "requirements",
          let: {
            userID: "$profileId",
            teamId: "$teamId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$profileId", "$$userID"],
                    },
                    {
                      $eq: ["$status", "required"],
                    },
                    {
                      $gt: ["$createdAt", currentDate],
                    },
                  ],
                },
              },
            },
            {
              $addFields: {
                teamID: "$$teamId",
              },
            },
            {
              $lookup: {
                from: "eventregistrations",
                let: {
                  requirementTypeId: "$requirementTypeId",
                },
                localField: "teamID",
                foreignField: "team",
                as: "teamDocumentType",
                pipeline: [
                  {
                    $lookup: {
                      from: "events",
                      localField: "event",
                      foreignField: "_id",
                      as: "eventData",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $in: [
                                "$$requirementTypeId",
                                "$requirement.requirementSetupId",
                              ],
                            },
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
                ],
              },
            },
            {
              $unwind: {
                path: "$teamDocumentType",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "requirementsetups",
                localField: "requirementTypeId",
                foreignField: "_id",
                as: "documentType",
              },
            },
            {
              $unwind: {
                path: "$documentType",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $sort: {
                createdAt: -1,
              },
            },
          ],
          as: "userRequirements",
        },
      },
      {
        $lookup: {
          from: "requirements",
          let: {
            teamRoleID: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$teamRoleId", "$$teamRoleID"],
                    },
                    {
                      $eq: ["$status", "required"],
                    },
                    {
                      $gt: ["$createdAt", currentDate],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "requirementsetups",
                localField: "requirementTypeId",
                foreignField: "_id",
                as: "documentType",
              },
            },
            {
              $unwind: {
                path: "$documentType",
                preserveNullAndEmptyArrays: false,
              },
            },
          ],
          as: "teamRoleRequirements",
        },
      },
      {
        $addFields: {
          profileRequirements: {
            $size: "$userRequirements",
          },
          teamRoleRequirement: {
            $size: "$teamRoleRequirements",
          },
        },
      },
      {
        $match: {
          $or: [
            {
              profileRequirements: {
                $gt: 0,
              },
            },
            {
              teamRoleRequirement: {
                $gt: 0,
              },
            },
          ],
        },
      },
    ];
    let teamRequirements = await TeamRoleModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              ...conditionForTeamIdAndIsDeleted,
              //giving new array as a guestPlayers
              {
                $ne: ["$role", "guestPlayer"],
              },
            ],
          },
        },
      },
      {
        $addFields: {
          profileId: {
            $ifNull: ["$profileId", "$_id"],
          },
        },
      },
      ...commonPipeline,
    ]);
    if (userRole && userRole.role === "coach") {
      if (teamRequirements.length > 0) {
        coachPendingRequirement = true;
      }
    } else {
      let profileRequirements = await TeamRoleModel.aggregate([
        {
          $match: {
            $expr: {
              $and: [
                ...conditionForTeamIdAndIsDeleted,
                //giving new array as a guestPlayers
                {
                  $eq: ["$profileId", mongoose.Types.ObjectId(profileId)],
                },
              ],
            },
          },
        },
        ...commonPipeline,
      ]);
      if (profileRequirements.length > 0) {
        pendingRequirement = true;
      }
    }

    return {
      pendingRequirement: pendingRequirement,
      coachPendingRequirement: coachPendingRequirement,
    };
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};
