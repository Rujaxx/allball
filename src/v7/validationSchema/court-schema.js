const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
// const CourtModel = require("../modules/court/court.model").default;
const { validateMongoObjectId } = require("./rules");

const addCourtValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      courtName: Joi.string().min(2).max(50).required().trim(),
      seatingRows: Joi.string().allow("").required().trim(),
      baselineDistance: Joi.string().allow("").required().trim(),
      sidelineDistance: Joi.string().allow("").required().trim(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // let result = await CourtModel.countDocuments({
    //   courtName: req.body.courtName,
    //   isDelete: false,
    // });
    // let validateValue = result > 0 ? false : true;
    // if (!validateValue) {
    //   return sendResponse(
    //     res,
    //     false,
    //     422,
    //     "Court name already exists. Please try with different."
    //   );
    // }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateCourtValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      courtName: Joi.string().min(2).max(50).allow("").trim(),
      seatingRows: Joi.string().allow("").trim(),
      baselineDistance: Joi.string().allow("").trim(),
      sidelineDistance: Joi.string().allow("").trim(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // let result = await CourtModel.countDocuments({
    //   courtName: req.body.courtName,
    //   isDelete: false,
    //   _id: { $ne: req.params.id },
    // });
    // let validateValue = result > 0 ? false : true;
    // if (!validateValue) {
    //   return sendResponse(
    //     res,
    //     false,
    //     422,
    //     "Court name already exists. Please try with different."
    //   );
    // }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const getCourtValidation = async (req, res, next) => {
  try {
    await validateMongoObjectId(req.params.id);
    // set the variable in the request for validated data
    //  req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const getCourtAvailabilityValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      venueId: Joi.string().required().trim(),
    });

    const { value, error } = schema.validate(req.query);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    await validateMongoObjectId(req.query.venueId);
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateCourtAvailabilityValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      updatedCourtAvailability: Joi.required(),
    });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    await validateMongoObjectId(req.params.id);
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateSingleCourtAvailabilityValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      venueId: Joi.string().required(),
      availability: Joi.required(),
    });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    await validateMongoObjectId(req.params.id);

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addCourtValidation,
  updateCourtValidation,
  getCourtAvailabilityValidation,
  updateCourtAvailabilityValidation,
  getCourtValidation,
  updateSingleCourtAvailabilityValidation,
};
