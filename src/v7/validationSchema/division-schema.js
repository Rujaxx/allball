const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const DivisionModel = require("../modules/division/division.model");

const addDivisionValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      divisionName: Joi.string().max(50).required(),
      gender: Joi.string().max(50).required(),
      basedOn: Joi.string().max(50),
      minAge: Joi.string().max(50),
      maxAge: Joi.string().max(50),
      referees: Joi.number().max(50).required(),
      statMgrs: Joi.number().max(50).required(),
      clockMgrs: Joi.number().max(50).required(),
      eventId: Joi.string().required(),
      // minGrade: Joi.string().max(50),
      // maxGrade: Joi.string().max(50).required(),
      level: Joi.string().max(50).required(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    let result = await DivisionModel.countDocuments({
      eventId: req.body.eventId,
      gender: req.body.gender,
      level: req.body.level,
      minAge: req.body.minAge,
      maxAge: req.body.maxAge,
      isDelete: false,
    });
    let validateValue = result > 0 ? false : true;
    if (!validateValue) {
      return sendResponse(
        res,
        false,
        422,
        "Division already exists. Please try with different values."
      );
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateDivisionValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      gender: Joi.string().max(50).required(),
      basedOn: Joi.string().max(50),
      minAge: Joi.string().max(50),
      maxAge: Joi.string().max(50),
      referees: Joi.number().max(50).required(),
      statMgrs: Joi.number().max(50).required(),
      clockMgrs: Joi.number().max(50).required(),
      eventId: Joi.string().required(),
      // minGrade: Joi.string().max(50),
      // maxGrade: Joi.string().max(50).required(),
      level: Joi.string().max(50).required(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    let result = await DivisionModel.countDocuments({
      eventId: req.body.eventId,
      gender: req.body.gender,
      level: req.body.level,
      minAge: req.body.minAge,
      maxAge: req.body.maxAge,
      isDelete: false,
      _id: { $ne: req.params.id },
    });
    let validateValue = result > 0 ? false : true;
    if (!validateValue) {
      return sendResponse(
        res,
        false,
        422,
        "Division already exists. Please try with different values."
      );
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addDivisionValidation,
  updateDivisionValidation,
};
