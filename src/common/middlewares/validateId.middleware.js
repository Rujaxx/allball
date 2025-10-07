const mongoose = require("mongoose");

const { sendResponse } = require("../../v7/helpers/requestHandler.helper");

exports.validateIdBody =
  (paramName, optional = false) =>
  async (req, res, next) => {
    try {
      const id = req.body[paramName];
      if (optional && !id) {
        next();
        return;
      }
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return sendResponse(res, false, 422, `Invalid ${paramName}`);
      }
      next();
    } catch (error) {
      next(error);
    }
  };

exports.validateIdParam = (paramName) => async (req, res, next) => {
  try {
    const id = req.params[paramName];
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendResponse(res, false, 422, "Invalid ID in URL");
    }
    next();
  } catch (error) {
    next(error);
  }
};

exports.validateIdQuery =
  (paramName, optional = false) =>
  async (req, res, next) => {
    try {
      const id = req.query[paramName];
      if (optional && !id) {
        next();
        return;
      }
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return sendResponse(
          res,
          false,
          422,
          `Invalid ID in query param ${paramName}`
        );
      }
      next();
    } catch (error) {
      next(error);
    }
  };
