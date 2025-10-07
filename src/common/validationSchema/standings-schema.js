const Joi = require("joi");

exports.standingsOverrideWinPercentageSchema = Joi.object({
  eventId: Joi.string().required(),
  teamId: Joi.string().required(),
  overrideWinPercentageMin: Joi.number().optional().allow(null),
  overrideWinPercentageMax: Joi.number().optional().allow(null),
});
