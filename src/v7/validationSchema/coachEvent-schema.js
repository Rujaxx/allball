const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const createCoachEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventName: Joi.string().required().trim(),
      eventType: Joi.string().required(),
      myTeam: Joi.string(),
      arrivalTime: Joi.string().required(),
      startTime: Joi.string().required(),
      endTime: Joi.string().required(),
      recurring: Joi.object(),
      location: Joi.object(),
      address: Joi.object(),
      pushNotification: Joi.boolean(),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);
    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const createBulkCoachEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventName: Joi.string().required().trim(),
      eventType: Joi.string().required(),
      myTeams: Joi.array(),
      arrivalTime: Joi.string().required(),
      startTime: Joi.string().required(),
      endTime: Joi.string().required(),
      recurring: Joi.object(),
      location: Joi.object(),
      address: Joi.object(),
      pushNotification: Joi.boolean(),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);
    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateCoachEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventName: Joi.string().trim(),
      eventType: Joi.string().required(),
      myTeam: Joi.string(),
      date: Joi.date(),
      arrivalTime: Joi.string(),
      startTime: Joi.string(),
      endTime: Joi.string(),
      location: Joi.object({
        coordinates: Joi.array()
          .length(2) // Ensure coordinates array has exactly two values
          .required()
          .messages({
            "array.base": "Coordinates must be an array",
            "array.length":
              "Coordinates must have exactly two values (longitude, latitude)",
            "any.required": "Coordinates are required",
          }),
      }),
      address: Joi.object(),
      pushNotification: Joi.boolean(),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);
    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    if (value.location.coordinates.filter(Boolean).length == 0) {
      return sendResponse(res, false, 422, "Please select a valid venue.");
    }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateNotesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventId: Joi.string().trim(),
      prePractice: Joi.string().trim(),
      postPractice: Joi.string().trim(),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    await validateMongoObjectId(req.body.eventId);

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const acceptEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventId: Joi.string().required().trim(),
      gameType: Joi.string().required().trim(),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);
    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    await validateMongoObjectId(req.body.eventId);
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const declineEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventId: Joi.string().required().trim(),
      reason: Joi.string().required().trim(),
      gameType: Joi.string().required().trim(),
    }).options({ allowUnknown: true });
    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    await validateMongoObjectId(req.body.eventId);
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const sendPnEventRsvpValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      role: Joi.string().required(),
      eventType: Joi.string().required(),
      teamId: Joi.string().required(),
      eventId: Joi.string().required(),
    });
    const { value, error } = schema.validate(req.body);
    await validateMongoObjectId(req.body.teamId);
    await validateMongoObjectId(req.body.eventId);
    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createCoachEventValidation,
  updateCoachEventValidation,
  createBulkCoachEventValidation,
  acceptEventValidation,
  declineEventValidation,
  updateNotesValidation,
  sendPnEventRsvpValidation,
};
