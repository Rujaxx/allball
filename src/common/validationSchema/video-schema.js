const Joi = require("joi");

exports.createVideoSchema = Joi.object({
  gameId: Joi.string().required(),
  deviceId: Joi.string().optional(),
  videoType: Joi.string().required().valid("live", "recorded", "reel"),
  videoLengthInSeconds: Joi.number().optional(),
  videoResolution: Joi.string().optional(),
  status: Joi.string().optional().valid("pending"),
});

exports.patchVideoSchema = Joi.object({
  status: Joi.string().optional().valid("pending"),
  liveStreamVideoId: Joi.string().optional(),
});
