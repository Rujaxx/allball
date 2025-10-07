const Joi = require("joi");

exports.logMessageSchema = Joi.object({
  msg: Joi.string().required(),
  level: Joi.string().required().allow("debug", "info", "warn", "error").only(),
  data: Joi.object().optional(),
  uiVersion: Joi.string().optional(),
});
