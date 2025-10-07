const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const getRefereeValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      id: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.id);

    const { value, error } = schema.validate(req.params);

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

const createPaymentOverride = async (req, res, next) => {
  try {
    const schema = Joi.object({
      staffId: Joi.string().required(),
      startDate: Joi.date().required(),
      amount: Joi.number().required(),
      endDate: Joi.date().allow(""),
      type: Joi.string().required(),
      description: Joi.string().allow(""),
    });

    await validateMongoObjectId(req.body.staffId);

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
const updatePaymentOverride = async (req, res, next) => {
  try {
    const schema = Joi.object({
      staffId: Joi.string().required(),
      startDate: Joi.date().required(),
      endDate: Joi.date().allow(""),
      amount: Joi.number().required(),
      type: Joi.string().required(),
      description: Joi.string().allow(""),
    });

    await validateMongoObjectId(req.params.id);
    // await validateMongoObjectId(req.body.staffId);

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

const sendInvitationValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      email: Joi.string().email().allow("").messages({
        "string.empty": "Please add an email.",
        "string.email": "Please add an valid email.",
      }),
      phone: Joi.string()
        // .pattern(/^([+]\d{2})?\d{10}$/, "Phone number")
        .allow(""),
      // .messages({
      //   "string.pattern.base": "Invalid phone number.",
      // }),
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

module.exports = {
  getRefereeValidation,
  createPaymentOverride,
  updatePaymentOverride,
  sendInvitationValidation,
};
