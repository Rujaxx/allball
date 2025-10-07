const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const adminLoginValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.empty": "Please add an email.",
        "string.email": "Please add an valid email.",
      }),
      password: Joi.string(),
      role: Joi.string(),
    }).options({ allowUnknown: true });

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

const addSupportContentValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      contentName: Joi.string().required(),
      slug: Joi.string().required(),
    }).options({ allowUnknown: true });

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

const updateSupportContentValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      contentName: Joi.string().required(),
      htmlContent: Joi.string().allow(""),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.params.id);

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
  adminLoginValidation,
  addSupportContentValidation,
  updateSupportContentValidation,
};
