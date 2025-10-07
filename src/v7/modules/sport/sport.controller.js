const { sendResponse } = require("../../helpers/requestHandler.helper");
const logger = require("../../../../app-config/utills/winston.util");
const SportModel = require("../scoreboard/sport.model");

exports.getAllSports = async (req, res, next) => {
  try {
    const sports = await SportModel.find().sort("name");
    const total = await SportModel.countDocuments();

    return sendResponse(res, true, 200, "Sports found successfully", {
      sports,
      total,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getSportById = async (req, res, next) => {
  try {
    const sport = await SportModel.findOne({
      _id: req.params.id
    });

    if (!sport) {
      return sendResponse(res, false, 404, "Sport not found");
    }

    return sendResponse(res, true, 200, "Sport found Successfully", {
      sport
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};