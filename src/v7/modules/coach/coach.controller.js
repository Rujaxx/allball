const { sendResponse } = require("../../helpers/requestHandler.helper");
const CoachModel = require("../userAuth/user.model");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * Description: get all Coaches
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getAllCoaches = async (req, res, next) => {
  try {
    let query;
    query = CoachModel.find({
      isDelete: "false",
      status: "active",
      role: "coach",
    });

    // Sort
    if (req.query.sort) {
      const sortBy = req.query.sort.split(",").join(" ");
      query = query.sort(sortBy);
    } else {
      query = query.sort("-createdAt");
    }

    //search by name query
    if (req.query.name != null && req.query.name != "") {
      query = query.regex("name", new RegExp(req.query.name, "i"));
    }

    // Pagination
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 500;
    const startIndex = (page - 1) * limit;
    const total = await CoachModel.countDocuments();

    query = query.skip(startIndex).limit(limit);

    // Executing query
    const coaches = await query;

    return sendResponse(res, true, 200, "Coach found successfully", {
      coaches,
      total,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get coach by id
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getCoach = async (req, res, next) => {
  try {
    let coach = await CoachModel.findOne({
      _id: req.validated.id,
      isDelete: "false",
      role: "coach",
    });

    if (!coach) {
      return sendResponse(res, false, 404, "Coach not found");
    }

    return sendResponse(res, true, 200, "Coach found Successfully", {
      coach,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: delete coach by id
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.deleteCoach = async (req, res, next) => {
  try {
    const { id } = req.validated;
    const coach = await CoachModel.findById(id);
    if (!coach) {
      return sendResponse(res, false, 404, "Coach not found");
    }

    const update = await CoachModel.findByIdAndUpdate(
      id,
      {
        isDelete: true,
        active: false,
      },
      { new: true, runValidators: true }
    );

    return sendResponse(res, true, 200, "Coach deleted successfully", {
      update,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
