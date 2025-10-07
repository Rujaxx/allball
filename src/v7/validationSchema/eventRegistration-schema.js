const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const eventRegistrationVallidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      team: Joi.string().required(),
      event: Joi.string().required(),
      players: Joi.array().unique().required(),
      division: Joi.string().required(),
      sendPushNotification: Joi.boolean(),
      termsAndCondition: Joi.boolean(),
      privacy: Joi.boolean(),
      minimumGamePerteam: Joi.number(),
      perGameCosting: Joi.number(),
      divisionCost: Joi.number(),
      totalEventCosting: Joi.number(),
      venmoUsername: Joi.string().allow(""),
      checkNumber: Joi.string().allow(""),
      paymentNotes: Joi.string().allow(""), //added becouse this is not madnatory in credit card method
    }).options({ allowUnknown: true });

    // set the variable in the request for validated data
    if (
      req.body.blockoutDateTimeTimezone &&
      req.body.blockoutDateTimeTimezone.length > 0
    ) {
      let dates = [];
      for (let date of req.body.blockoutDateTimeTimezone) {
        let obj = {
          date: new Date(date.date).toISOString(),
          endTime: new Date(date.endTime).toISOString(),
          startTime: new Date(date.startTime).toISOString(),
        };
        dates.push(obj);
      }
      req.body.blockoutDateTimeTimezone = dates;
    }

    if (req.body.paymentReportedDateTimezone) {
      req.body.paymentReportedDateTimezone = new Date(
        req.body.paymentReportedDateTimezone
      ).toISOString();
    }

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

const updateFilterVallidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      filterPreferences: Joi.array().items().required(),
    });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }
    if (!req.body.filterPreferences.length > 0)
      return sendResponse(
        res,
        false,
        422,
        "Filter preferences not allowed to be empty."
      );
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const eventByIdVallidation = async (req, res, next) => {
  try {
    if (!req.query.eventId)
      return sendResponse(res, false, 422, "Event id not empty.");

    await validateMongoObjectId(req.query.eventId);
    next();
  } catch (error) {
    next(error);
  }
};

const divisionStandingVallidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      type: Joi.string(),
      leagueType: Joi.string(),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.query.eventId);
    await validateMongoObjectId(req.query.divisionId);
    const { value, error } = schema.validate(req.query);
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
  eventRegistrationVallidation,
  updateFilterVallidation,
  eventByIdVallidation,
  divisionStandingVallidation,
};
