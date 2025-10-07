const restrictionStatus = require("./restrictionStatus.model");
const ScheduleGamesModel = require("../schedulegames.model").default;
const { sendResponse } = require("../../../helpers/requestHandler.helper");
const {
  teamBasedRestrictions,
} = require("../../../helpers/scheduleMatch.helper");
const logger = require("../../../../../app-config/utills/winston.util");

/**
 * @param {*} res
 * @param {*} next
 * @description  Override Restriction Status
 * Figma screen Url https://www.figma.com/file/EwrSOW8E746Qck6OcMBB7v/Total-Hoop-App?node-id=2647%3A58352
 */
exports.updateRestrictionStatus = async (req, res, next) => {
  try {
    let restrictionstatusIds = req.params.restrictionstatusid
      ? [req.params.restrictionstatusid]
      : req.body.restrictionstatusIds;

    if (restrictionstatusIds.length < 1) {
      return sendResponse(
        res,
        false,
        422,
        "Restriction status id is required."
      );
    }
    let checkRestriction;
    for (let restrictionstatusid of restrictionstatusIds) {
      checkRestriction = await restrictionStatus
        .findById(restrictionstatusid)
        .lean();
      if (!checkRestriction) {
        return sendResponse(res, false, 404, "Restriction not found.");
      }
      let updateCondition = {
        _id: checkRestriction._id,
      };
      let updateBody = {
        overrideStatus: req.body.override,
        status: req.body.override ? "pass" : "failed",
      };
      if (checkRestriction.gscCode) {
        updateCondition = {
          gscCode: checkRestriction.gscCode,
          restrictionid: checkRestriction.restrictionid,
          scheduleid: checkRestriction.scheduleid,
        };
        updateBody.description = checkRestriction.description;
      }

      await restrictionStatus.updateMany(updateCondition, {
        $set: {
          ...updateBody,
        },
      });
    }

    const updateGameRestrictionStatus = await ScheduleGamesModel.aggregate([
      {
        $match: {
          _id: checkRestriction.scheduleid,
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffRequirementdetail",
          pipeline: [
            {
              $project: {
                staffrequiredcount: 1,
                allotedstaff: 1,
                refereecount: 1,
                scorekeepercount: 1,
                clockmanagercount: 1,
                staffIds: {
                  $concatArrays: ["$referee", "$scorekeeper", "$clockmanager"],
                },
                referee: 1,
                scorekeeper: 1,
                clockmanager: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffRequirementdetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: {
            staffRequirementId: "$staffRequirementdetail._id",
            staffIds: {
              $ifNull: ["$staffRequirementdetail.staffIds", []],
            },
          },
          as: "registered",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffRequirementId", "$$staffRequirementId"],
                    },
                    {
                      $in: ["$staffId", "$$staffIds"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "restrictionstatuses",
          localField: "_id",
          foreignField: "scheduleid",
          as: "restrictionsTotal",
        },
      },
      {
        $lookup: {
          from: "generalrestrictions",
          localField: "eventid",
          foreignField: "event",
          as: "generalrestrictions",
        },
      },
      {
        $addFields: {
          generalrestrictions: {
            $first: "$generalrestrictions",
          },
        },
      },
      {
        $project: {
          staffStatusCount: {
            invited: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Maybe"],
                  },
                },
              },
            },
            registered: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Going"],
                  },
                },
              },
            },
            rejected: {
              $size: {
                $filter: {
                  input: "$registered",
                  as: "staff",
                  cond: {
                    $eq: ["$$staff.status", "Not Going"],
                  },
                },
              },
            },
            total: "$staffRequirementdetail.staffrequiredcount",
          },
          restrictionStatus: {
            failed: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $eq: ["$$restriction.status", "failed"],
                  },
                },
              },
            },
            total: {
              $size: "$restrictionsTotal",
            },
            failedCustom: {
              $size: {
                $filter: {
                  input: "$restrictionsTotal",
                  as: "restriction",
                  cond: {
                    $and: [
                      {
                        $ne: [
                          "$$restriction.restrictionid",
                          "$generalrestrictions._id",
                        ],
                      },
                      { $eq: ["$$restriction.status", "failed"] },
                    ],
                  },
                },
              },
            },
          },
        },
      },
      ...teamBasedRestrictions(),
    ]);

    if (updateGameRestrictionStatus.length < 1) {
      return sendResponse(res, false, 404, "Game not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Override Status updated successfully.",
      updateGameRestrictionStatus[0]
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};
