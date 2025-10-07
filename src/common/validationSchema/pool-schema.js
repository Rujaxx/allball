const Joi = require("joi");

const addPoolSchema = Joi.object({
  poolName: Joi.string().max(50).required(),
  divisionId: Joi.string().required(),
  eventId: Joi.string().required(),
});

const addTeamInPoolSchema = Joi.object({
  sourcePoolId: Joi.string().optional(),
  destinationPoolId: Joi.string().required(),
  teamId: Joi.string().required(),
});

const patchPoolSchema = Joi.object({
  poolName: Joi.string().optional(),
});

module.exports = {
  addPoolSchema,
  addTeamInPoolSchema,
  patchPoolSchema,
};
