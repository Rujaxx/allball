const { sendResponse } = require("../../helpers/requestHandler.helper");
const LeaderboardModel = require("../leaderboard/leaderboard.model");
const { LEADERBOARD_STATIC_DATA } = require("../../config/leaderboard.config");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * @description             Create a new leaderboard into application
 */
exports.createLeaderboard = async (req, res, next) => {
  try {
    if (!req.body.teamId)
      return sendResponse(res, true, 422, "TeamId is not allowed to be empty.");

    let createdBy = req.user.id;
    const leaderboardData = req.body;
    const getLeaderboardSetting = await LeaderboardModel.findOne({
      teamId: req.body.teamId,
    });
    if (!getLeaderboardSetting) {
      const saveLeaderboard = await LeaderboardModel.create({
        ...leaderboardData,
        createdBy: createdBy,
      });
      return sendResponse(
        res,
        true,
        200,
        "Leaderboard created successfully.",
        saveLeaderboard
      );
    }
    await LeaderboardModel.updateOne(
      { teamId: req.body.teamId },
      {
        $set: {
          leaderboardPoints: req.body.leaderboardPoints,
          updatedBy: req.user.id,
        },
      }
    );
    return sendResponse(res, true, 200, "Leaderboard updated successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getAllLeaderBoards
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get all leaderboards from application
 * @returns {Object}
 */
exports.getAllLeaderBoards = async (req, res, next) => {
  try {
    if (req.query.teamId) {
      let getLeaderboardByTeam = await LeaderboardModel.findOne({
        teamId: req.query.teamId,
      }).lean();
      if (!getLeaderboardByTeam)
        return sendResponse(res, true, 200, "No records found.");

      return sendResponse(
        res,
        true,
        200,
        "Leaderboards's list.",
        getLeaderboardByTeam
      );
    }
    return sendResponse(
      res,
      true,
      200,
      "Leaderboards's list.",
      LEADERBOARD_STATIC_DATA
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getLeaderboardById
 * @param {objectId} id     leaderboard Id to get leaderboard data
 * @description             Get leaderboard By Id from the application
 * @returns {Object}
 */
exports.getLeaderboardById = async (req, res, next) => {
  try {
    let result = await LeaderboardModel.findById(req.params.id).lean();
    return sendResponse(
      res,
      true,
      200,
      "Selected leaderboard all detail.",
      result
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} id     Leaderboard Id to update Leaderboard data
 * @param {*} res
 * @param {*} next
 * @description             Update leaderboard into the application
 */
exports.updateLaderboard = async (req, res, next) => {
  try {
    req.validated.updatedBy = req.user.id;
    let data = req.validated;
    let result = await LeaderboardModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: data,
      },
      { new: true }
    );
    return sendResponse(
      res,
      true,
      200,
      "Leaderboard updated successfully.",
      result
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method deleteLeaderboard
 * @param {objectId} id     Leaderboard Id to delete leaderboard
 * @description             Delete leaderboard into the application
 * @returns {message}
 */
exports.deleteLeaderboard = async (req, res, next) => {
  try {
    await LeaderboardModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          isDeleted: true,
        },
      },
      { new: true }
    );
    return sendResponse(res, true, 200, "Leaderboard deleted successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};
