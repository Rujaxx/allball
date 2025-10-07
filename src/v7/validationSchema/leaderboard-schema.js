const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
// const { validateMongoObjectId } = require("./rules");

const createLeaderboardValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      awardPoints: Joi.boolean(),
      totalGamePoints: Joi.boolean(),
      totalGameRebounds: Joi.boolean(),
      total3s: Joi.boolean(),
      fgPercent: Joi.boolean(),
      threePtPercent: Joi.boolean(),
      reounding: Joi.boolean(),
      steals: Joi.boolean(),
      assists: Joi.boolean(),
      practice3S: Joi.boolean(),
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

module.exports = {
  createLeaderboardValidation,
};
