const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const getByEventIdValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      event: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.event);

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
const getByIdValidation = async (req, res, next) => {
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

const createGeneralRestrictions = async (req, res, next) => {
  try {
    const schema = Joi.object({
      event: Joi.string().required(),
      gamesPerWeek: Joi.number().min(0),
      gamesPerDay: Joi.number().min(0).max(7),
      sameCityOn: Joi.boolean().allow(null),
      sameOrganizationOn: Joi.boolean().allow(null),
      allowBackToBackOn: Joi.boolean().allow(null),
      sameCityW: Joi.number().min(0),
      sameOrgW: Joi.number().min(0),
      teamclosestW: Joi.number().min(0),
      gamesPerDayWeightage: Joi.number().min(0),
      gamesPerWeekWeightage: Joi.number().min(0),
      allowBackToBackWeightage: Joi.number().min(0),
      shortestOrFurthest: Joi.string().allow(null),
      minimumTimeB2BWeightage: Joi.number(),
      travel: Joi.number(),
      travelWeightage: Joi.number(),
      showHide: Joi.boolean(),
    });

    await validateMongoObjectId(req.params.event);

    req.body.event = req.params.event;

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

const createSpecificRestrictions = async (req, res, next) => {
  try {
    const schema = Joi.object({
      restriction: Joi.string().required(),
      data: Joi.array().items(
        Joi.object({
          division: Joi.string(),
          teams: Joi.array().min(1),
          venue: Joi.string(),
          court: Joi.string(),
          date: Joi.date(),
          dateTime: Joi.array().items(
            Joi.object({
              startTime: Joi.string(),
              endTime: Joi.string(),
              date: Joi.date(),
              gameCountPerDay: Joi.number(),
            })
          ),
          time: Joi.string(),
          gamesCount: Joi.number().min(1),
          gamesCountMin: Joi.number().min(1),
          gamesCountMax: Joi.number(),
          refereeLevel: Joi.string(),
          courtLevel: Joi.number(),
        })
      ),
    });

    await validateMongoObjectId(req.params.event);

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

const addCustomRuleSchema = async (req, res, next) => {
  try {
    const schema = Joi.object({
      restriction: Joi.string().required(),
        teams: Joi.array().min(1),
        date: Joi.date(),
        dateTime: Joi.array().items(
          Joi.object({
            startTime: Joi.string(),
            endTime: Joi.string(),
            date: Joi.date(),
            gameCountPerDay: Joi.number(),
          })
        ),
        time: Joi.string(),
        gamesCount: Joi.number().min(1),
        gamesCountMin: Joi.number().min(1),
        gamesCountMax: Joi.number(),
        refereeLevel: Joi.string(),
        courtLevel: Joi.number(),
        courtIds: Joi.array().min(1),
        venueIds: Joi.array().min(1),
        divisionIds: Joi.array().min(1),
        gamesCountMin:Joi.number(),
        gamesCountMax :Joi.number(),
        gamesPerDay:Joi.number().allow(""),
        gamesPerWeek :Joi.number().allow(""),
        backToBackGames: Joi.string().allow(""),
        specificDay: Joi.array().items(
          Joi.object({
            startTime: Joi.string().allow(""),
            endTime: Joi.string().allow(""),
            date: Joi.date(),
            available: Joi.bool(),
          })
        ),
        standardAvailability: Joi.array().items(
          Joi.object({
            startTime: Joi.string(),
            endTime: Joi.string(),
            day: Joi.string(),
            available: Joi.bool(),
          })
        ),
        matchupAboveTeamIds: Joi.array().min(1),
        matchupBelowTeamIds: Joi.array().min(1),
    });

    await validateMongoObjectId(req.params.event);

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

const createManualSchedulerSettings = async (req, res, next) => {
  try {
    const schema = Joi.object({
      event: Joi.string().required(),
      venueOn: Joi.boolean(),
      gamesPerWeekOn: Joi.boolean(),
      gamesPerDayOn: Joi.boolean(),
      travelOn: Joi.boolean(),
      allowBackToBackOn: Joi.boolean(),
      datesAvailabilityOn: Joi.boolean(),
    });

    await validateMongoObjectId(req.params.event);

    req.body.event = req.params.event;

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
const createAutoSchedulerSettings = async (req, res, next) => {
  try {
    const schema = Joi.object({
      event: Joi.string().required(),
      breakGsc: Joi.boolean(),
    });

    await validateMongoObjectId(req.params.event);

    req.body.event = req.params.event;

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
  getByEventIdValidation,
  createGeneralRestrictions,
  getByIdValidation,
  createSpecificRestrictions,
  createManualSchedulerSettings,
  addCustomRuleSchema,
  createAutoSchedulerSettings
};
