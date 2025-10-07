const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const getCoachValidation = async (req, res, next) => {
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

module.exports = {
  getCoachValidation,
};
