const Joi = require("joi");
const VenueModel = require("../modules/venue/venue.model").default;
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const addVenueValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      venueName: Joi.string()
        .messages({
          "string.pattern.base": "Please enter an valid venue name.",
        })
        .required()
        .trim(),
      defaultTimeIncrement: Joi.string(),
      paymentTerms: Joi.string(),
      days: Joi.string(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    let result = await VenueModel.countDocuments({
      venueName: req.body.venueName,
      isDelete: false,
    });
    let validateValue = result > 0 ? false : true;
    if (!validateValue) {
      return sendResponse(
        res,
        false,
        422,
        "Venue name already exists. Please try with different."
      );
    }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateVenueValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      venueName: Joi.string()
        .messages({
          "string.pattern.base": "Please enter an valid venue name.",
        })
        .required()
        .trim(),
      defaultTimeIncrement: Joi.string(),
      paymentTerms: Joi.string(),
      days: Joi.string(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    let result = await VenueModel.countDocuments({
      venueName: req.body.venueName,
      isDelete: false,
      _id: { $ne: req.params.id },
    });
    let validateValue = result > 0 ? false : true;
    if (!validateValue) {
      return sendResponse(
        res,
        false,
        422,
        "Venue name already exists. Please try with different."
      );
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const getVenueValidation = async (req, res, next) => {
  try {
    await validateMongoObjectId(req.params.id);
    // set the variable in the request for validated data
    //  req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addVenueValidation,
  updateVenueValidation,
  getVenueValidation,
};
