const mongoose = require("mongoose");

const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const DivisionModel = require("../../../v7/modules/division/division.model");
const PoolModel = require("../pools/pool.model");
const TeamModel = require("../../../v7/modules/teams/team.model").default;

const logger = require("../../../../app-config/utills/winston.util");

/**
 * @description Create new Pools inside of division and event IDs
 */
exports.createPool = async (req, res) => {
  try {
    const { poolName, divisionId } = req.validated;
    const existingPoolCount = await PoolModel.countDocuments({
      poolName,
      divisionId,
      isDeleted: { $ne: true },
    });
    if (existingPoolCount > 0) {
      return sendResponse(
        res,
        false,
        409,
        "Pool already exists. Please try with a different name."
      );
    }

    const params = {
      ...req.validated,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    };
    const result = await PoolModel.create(params);
    return sendResponse(res, true, 200, "Pool created.", result);
  } catch (error) {
    logger.error(`createPool: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @description Add multiple team in Pool
 */
exports.addTeamInPool = async (req, res) => {
  const { sourcePoolId, destinationPoolId, teamId } = req.validated;
  try {
    const destinationPool = await PoolModel.findById(destinationPoolId);
    if (!destinationPool) {
      return sendResponse(res, false, 404, "Destination pool not found");
    }

    const team = await TeamModel.findById(teamId);
    if (!team) {
      return sendResponse(res, false, 404, "Team not found");
    }

    if ((destinationPool.teams || []).includes(teamId)) {
      return sendResponse(
        res,
        true,
        422,
        "Team is already added in given pool."
      );
    }

    if (sourcePoolId) {
      await PoolModel.findByIdAndUpdate(
        sourcePoolId,
        { $pull: { teams: teamId } },
        { new: true }
      );
    }
    const newDestPool = await PoolModel.findByIdAndUpdate(
      destinationPoolId,
      { $push: { teams: teamId } },
      { new: true }
    );
    return sendResponse(
      res,
      true,
      200,
      "Team added successfully.",
      newDestPool
    );
  } catch (error) {
    logger.error(`addTeamInPool: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @description get all pools by division Id
 */
exports.getAllPoolTeamsByDivision = async (req, res) => {
  try {
    const division = await DivisionModel.findById(req.params.divisionId);
    if (!division) {
      return sendResponse(res, false, 404, "Division not found");
    }

    const pipeline = [
      {
        $match: {
          isDeleted: { $ne: true },
          divisionId: mongoose.Types.ObjectId(req.params.divisionId),
        },
      },
      lookupTeamRegistrationStage("$eventId"),
      sortPoolsStage,
    ];
    const pools = await PoolModel.aggregate(pipeline);
    return sendResponse(res, true, 200, "OK", pools);
  } catch (error) {
    logger.error(`getAllPoolTeamsByDivision: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.getPoolsByEvent = async (req, res) => {
  const eventId = mongoose.Types.ObjectId(req.params.eventId);
  try {
    const pipeline = [
      {
        $match: {
          isDeleted: { $ne: true },
          eventId,
        },
      },
      lookupTeamRegistrationStage(eventId),
      sortPoolsStage,
    ];
    const pools = await PoolModel.aggregate(pipeline);
    return sendResponse(res, true, 200, "OK", pools);
  } catch (error) {
    logger.error(`getPoolsByEvent: ${error}`);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @description get pool by Id
 */
exports.getPoolDataById = async (req, res) => {
  const { poolId } = req.params;
  try {
    const poolData = await PoolModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(poolId),
          isDeleted: { $ne: true },
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams",
          foreignField: "_id",
          as: "teams",
          pipeline: [
            {
              $project: {
                _id: true,
                name: true,
                logo: true,
              },
            },
          ],
        },
      },
    ]);
    return sendResponse(res, true, 200, "OK", poolData);
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.patchPool = async (req, res, next) => {
  const id = req.params.id;
  try {
    const patch = {};
    for (const k in req.validated) {
      patch[k] = req.validated[k];
    }
    if (Object.keys(patch).length === 0) {
      return sendResponse(res, true, 422, "No fields to patch");
    }
    const model = await PoolModel.findByIdAndUpdate(id, patch, { new: true });
    return sendResponse(res, true, 200, "OK", model);
  } catch (error) {
    logger.error(`patchPool(${id}): ${error}`);
    next(error);
  }
};

exports.deletePool = async (req, res, next) => {
  const id = req.params.id;
  try {
    await PoolModel.findByIdAndUpdate(id, {
      $set: {
        isDeleted: true,
      },
    });

    return res.status(204).send();
  } catch (error) {
    logger.error(`deletePool(${id}): ${error}`);
    next(error);
  }
};

function lookupTeamRegistrationStage(eventId) {
  return {
    $lookup: {
      from: "teams",
      localField: "teams",
      foreignField: "_id",
      as: "teams",
      let: {
        eventId,
      },
      pipeline: [
        {
          $lookup: {
            from: "eventregistrations",
            as: "eventregistrations",
            let: {
              teamId: "$_id",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$team", "$$teamId"],
                      },
                      {
                        $eq: ["$event", "$$eventId"],
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
        projectTeamDetailsStage,
      ],
    },
  };
}

const projectTeamDetailsStage = {
  $project: {
    _id: true,
    name: {
      $ifNull: [{ $first: "$eventregistrations.registeredName" }, "$name"],
    },
    logo: true,
  },
};

/**
 * The sort is important because the first pool is the one where a team
 * is placed by default if they haven't yet been assigned a pool.
 */
const sortPoolsStage = {
  $sort: {
    createdAt: 1,
  },
};
