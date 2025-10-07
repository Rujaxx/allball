const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");

const deleteDocumentValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      documentId: Joi.string().required().trim(),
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

const leaveTeamValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      teamId: Joi.string().required().trim(),
      userId: Joi.string().allow("").trim(),
      invitationId: Joi.string().allow("").trim(),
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

const uploadDocumentValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      documentType: Joi.string().required().trim(),
      documentValue: Joi.string().required().trim(),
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
  uploadDocumentValidation,
  deleteDocumentValidation,
  leaveTeamValidation,
};
