const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const getScheduleValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      id: Joi.string().required(),
    });

    await validateMongoObjectId(req.query.id);

    const { value, error } = schema.validate(req.query);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const createStaffSchedule = async (req, res, next) => {
  try {
    const schema = Joi.object({
      userId: Joi.string().required(),
      date: Joi.date().required(),
      startTime: Joi.string().required(),
      endTime: Joi.string().required(),
      description: Joi.string().allow(""),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};
const updateStaffSchedule = async (req, res, next) => {
  try {
    const schema = Joi.object({
      userId: Joi.string().required(),
      schedule: Joi.array(),
    });

    await validateMongoObjectId(req.body.userId);

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getScheduleValidation,
  createStaffSchedule,
  updateStaffSchedule,
};
