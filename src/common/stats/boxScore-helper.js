const {
  teamRegisteredName,
} = require("../../v7/helpers/teamRegisteredName.helper");
const { makeSimpleProject, makeLookup } = require("../helpers/mongo-utils");

function generateAddFieldsStageForStatTypes(prefix) {
  return {
    $addFields: {
      points: {
        $cond: {
          if: {
            $in: [
              `$${prefix}.uniqueKey`,
              ["onePoints", "twoPoints", "thirdPoints"],
            ],
          },
          then: { $multiply: [`$${prefix}.pointValue`, `$${prefix}.count`] },
          else: 0,
        },
      },
      ft: {
        $cond: {
          if: { $eq: [`$${prefix}.uniqueKey`, "onePoints"] },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
      fg: {
        $cond: {
          if: { $in: [`$${prefix}.uniqueKey`, ["twoPoints", "thirdPoints"]] },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
      rbnd: {
        $cond: {
          if: { $in: [`$${prefix}.uniqueKey`, ["defReb", "offReb"]] },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
      fouls: {
        $cond: {
          if: {
            $in: [
              `$${prefix}.uniqueKey`,
              ["technicalFoul", "flagrantFoul", "personalFoul"],
            ],
          },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
      missFg: {
        $cond: {
          if: {
            $in: [`$${prefix}.uniqueKey`, ["misstwoPoints", "missThirdPoints"]],
          },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
      missFt: {
        $cond: {
          if: { $eq: [`$${prefix}.uniqueKey`, "missonePoints"] },
          then: `$${prefix}.count`,
          else: 0,
        },
      },
    },
  };
}

function LookupTeamsAsTeamDataStage() {
  return [
    {
      $lookup: {
        from: "teams",
        let: {
          teamObj: "$teams",
          eventId: "$eventid",
        },
        localField: "teams.teamid",
        foreignField: "_id",
        as: "teamData",
        pipeline: [
          ...teamRegisteredName(),
          {
            $project: {
              name: {
                $ifNull: ["$eventRegisterData.registeredName", "$name"],
              },
              eventRegisterName: {
                $ifNull: ["$eventRegisterData.registeredName", ""],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamData",
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
}

function makeLookupAndFilterStatTypeStage(targetField) {
  return [
    makeLookup("stattypes", "sportData._id", "sportId", "statTypeData", {
      pipeline: [
        {
          $lookup: {
            from: "statgroups",
            let: {
              groupId: "$groupId",
            },
            as: "groupData",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$_id", "$$groupId"],
                  },
                },
              },
              {
                $project: {
                  ...makeSimpleProject(["uniqueKey"]),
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
          $project: {
            _id: 0,
            statTypeId: "$_id",
            count: 1,
            status: "$value",
            uniqueKey: "$uniqueKey",
            orderNo: "$orderNo",
            groupId: "$groupId",
            groupName: "$groupData.uniqueKey",
            pointValue: "$pointValue",
          },
        },
      ],
    }),
    {
      $addFields: {
        filteredStatTypes: {
          $filter: {
            input: "$statTypeData",
            as: "attribute",
            cond: {
              $not: {
                $in: ["$$attribute.statTypeId", "$statTypeIds"],
              },
            },
          },
        },
      },
    },
    {
      $addFields: {
        statTypes: {
          $map: {
            input: "$filteredStatTypes",
            as: "pair",
            in: {
              statTypeId: "$$pair.statTypeId",
              orderNo: "$$pair.orderNo",
              uniqueKey: "$$pair.uniqueKey",
              count: 0,
              status: "$$pair.status",
              groupId: "$$pair.groupId",
              groupName: "$$pair.groupName",
            },
          },
        },
        [targetField]: {
          $map: {
            input: `$${targetField}`,
            as: "pair",
            in: {
              statTypeId: "$$pair.statTypeId",
              orderNo: "$$pair.orderNo",
              uniqueKey: "$$pair.uniqueKey",
              count: "$$pair.count",
              status: "$$pair.status",
              groupId: "$$pair.groupId",
              groupName: "$$pair.groupName",
            },
          },
        },
      },
    },
  ];
}

function AddFieldsToSkipFouls(groupIds) {
  return {
    $addFields: {
      stats: {
        $filter: {
          input: "$stats",
          as: "attribute",
          cond: {
            $not: {
              $and: [
                {
                  $in: ["$$attribute.groupId", groupIds],
                },
              ],
            },
          },
        },
      },
    },
  };
}

function makeLookupUnwindSportData() {
  return [
    {
      $addFields: {
        sportUniqueKey: "basketBall",
      },
    },
    makeLookup("sports", "sportUniqueKey", "uniqueKey", "sportData", {
      pipeline: [
        {
          $project: makeSimpleProject(["_id"]),
        },
      ],
    }),
    {
      $unwind: {
        path: "$sportData",
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
}

function makeGroupSum(keys) {
  return Object.fromEntries((keys || []).map((k) => [k, { $sum: `$${k}` }]));
}

function createLookupPipeline(checkPlayerIdField, isOnlyTeamStat, statsFilter) {
  const pipeline = [
    {
      $match: {
        $expr: {
          $and: [
            { $eq: ["$calendarEventId", "$$calendarEventId"] },
            { $eq: ["$teamId", "$$teamId"] },
            {
              $cond: {
                if: { $ne: [statsFilter.quarter, null] },
                then: { $eq: ["$quarter", statsFilter.quarter] },
                else: true,
              },
            },
            {
              $cond: {
                if: { $ne: [statsFilter.recordedById, null] },
                then: { $in: ["$recordedById", statsFilter.recordedById] },
                else: true,
              },
            },
            { $eq: ["$isOnlyTeamStat", isOnlyTeamStat] },
            {
              $in: ["$userStatEntrySession", statsFilter.userStatEntrySession],
            },
          ],
        },
      },
    },
    {
      $project: {
        ...makeSimpleProject(["playerId", "statTypeId"]),
      },
    },
    {
      $group: {
        _id: "$statTypeId",
        count: { $sum: 1 },
      },
    },
    makeLookup("stattypes", "_id", "_id", "statTypeResult", {
      pipeline: [
        {
          $project: {
            ...makeSimpleProject([
              "value",
              "uniqueKey",
              "pointValue",
              "orderNo",
              "groupId",
            ]),
          },
        },
      ],
    }),
    {
      $unwind: {
        path: "$statTypeResult",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "statgroups",
        let: { groupId: "$statTypeResult.groupId" },
        as: "groupData",
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ["$_id", "$$groupId"] }] },
            },
          },
          {
            $project: {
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
      $project: {
        _id: 0,
        statTypeId: "$_id",
        count: 1,
        status: "$statTypeResult.value",
        uniqueKey: "$statTypeResult.uniqueKey",
        orderNo: "$statTypeResult.orderNo",
        groupId: "$statTypeResult.groupId",
        groupName: "$groupData.uniqueKey",
        pointValue: "$statTypeResult.pointValue",
      },
    },
  ];
  if (checkPlayerIdField) {
    pipeline[0].$match.$expr.$and.push({ $eq: ["$playerId", "$$playerId"] });
  }
  return pipeline;
}

module.exports = {
  generateAddFieldsStageForStatTypes,
  LookupTeamsAsTeamDataStage,
  makeLookupAndFilterStatTypeStage,
  AddFieldsToSkipFouls,
  makeLookupUnwindSportData,
  makeGroupSum,
  createLookupPipeline,
};
