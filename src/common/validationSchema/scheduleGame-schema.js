const Joi = require("joi");

const patchScheduleGameSchema = Joi.object({
  placeholderName: Joi.string().optional(),
  placeholderNameTeam0: Joi.string().optional(),
  placeholderNameTeam1: Joi.string().optional(),
  gameDuration: Joi.number().min(5),
  gridTimeSlot: Joi.string().optional(),
});

module.exports = {
  patchScheduleGameSchema,
};
