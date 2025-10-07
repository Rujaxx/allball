const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const scheduleGamesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      date: Joi.date().required(),
      timeslot: Joi.string().required(),
      courtid: Joi.string().required(),
      pairname: Joi.string().required(),
      teams: Joi.array().min(2).max(2).required(),
      divisionid: Joi.string().required(),
      venueid: Joi.string().required(),
      eventid: Joi.string().required(),
      isHomeExhibition: Joi.boolean().optional(),
      isAwayExhibition: Joi.boolean().optional(),
      manual: Joi.boolean().optional(),
      gameDuration: Joi.number().min(5).optional(),
      gridTimeSlot: Joi.string().optional(),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.body.courtid);
    await validateMongoObjectId(req.body.divisionid);
    await validateMongoObjectId(req.body.venueid);
    await validateMongoObjectId(req.params.event);
    req.body.eventid = req.params.event;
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

const getScheduleGamesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      startDate: Joi.date().required(),
      endDate: Joi.date().required(),
      eventid: Joi.string().required(),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.params.event);
    req.body.eventid = req.params.event;
    req.body.endDate = req.params.endDate;
    req.body.startDate = req.params.startDate;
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

const getScheduleGamescountByEvent = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventid: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.event);
    req.body.eventid = req.params.event;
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

const removeStaff = async (req, res, next) => {
  try {
    const schema = Joi.object({
      staffid: Joi.string().required(),
      staffrequirementid: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.staffrequirementid);
    await validateMongoObjectId(req.params.staffid);
    req.body.staffrequirementid = req.params.staffrequirementid;
    req.body.staffid = req.params.staffid;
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

const staffGamesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      date: Joi.date().required(),
      courtid: Joi.string().required(),
      staffid: Joi.string().required(),
      eventid: Joi.string().required(),
      type: Joi.string().required(),
      staffrequiredcount: Joi.number().required(),
      count: Joi.number().required(),
    });

    await validateMongoObjectId(req.body.courtid);
    await validateMongoObjectId(req.body.eventid);
    await validateMongoObjectId(req.params.staffid);
    req.body.staffid = req.params.staffid;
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

const getScheduleGamesdetailsById = async (req, res, next) => {
  try {
    const schema = Joi.object({
      scheduleid: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.scheduleid);
    req.body.scheduleid = req.params.scheduleid;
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

const updateRestrictionStatus = async (req, res, next) => {
  try {
    const schema = Joi.object({
      restrictionstatusid: Joi.string().required(),
      override: Joi.boolean().required(),
    });

    await validateMongoObjectId(req.params.restrictionstatusid);
    req.body.restrictionstatusid = req.params.restrictionstatusid;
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

const updateRestrictionStatusNew = async (req, res, next) => {
  try {
    const schema = Joi.object({
      restrictionstatusIds: Joi.array().required(),
      override: Joi.boolean().required(),
    });

    if (req.body.restrictionstatusIds) {
      for (let id of req.body.restrictionstatusIds) {
        await validateMongoObjectId(id);
      }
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

const autofillStaffGamesScheduleValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      startDate: Joi.date().required(),
      endDate: Joi.date().required(),
      courtIds: Joi.array().required().min(1),
      staffIds: Joi.array().required().min(1),
      type: Joi.string().required(),
      eventid: Joi.string().required(),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.params.event);
    req.body.eventid = req.params.event;
    req.body.endDate = req.params.endDate;
    req.body.startDate = req.params.startDate;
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

const updateTimings = async (req, res, next) => {
  try {
    const schema = Joi.object({
      staffid: Joi.string().required(),
      staffrequirementid: Joi.string().required(),
      startTime: Joi.string().required(),
      endTime: Joi.string().required(),
    });

    await validateMongoObjectId(req.params.staffrequirementid);
    await validateMongoObjectId(req.body.staffid);
    req.body.staffrequirementid = req.params.staffrequirementid;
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

const updatescheduleGamesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      mobileOverRide: Joi.string().optional(),
      isHomeExhibition: Joi.boolean().optional(),
      isAwayExhibition: Joi.boolean().optional(),
    }).options({ allowUnknown: true });
    await validateMongoObjectId(req.params.scheduleid);
    req.body.scheduleid = req.params.scheduleid;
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

const eventIdValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      eventid: Joi.string(),
    });
    await validateMongoObjectId(req.params.eventid);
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

const createPlaceholderSchema = Joi.object({
  date: Joi.date().required(),
  timeslot: Joi.string().required(),
  eventId: Joi.string().required(),
  venueId: Joi.string().required(),
  courtId: Joi.string().required(),
  bracketId: Joi.string(),
  divisionId: Joi.string(),
  placeholderName: Joi.string().required(),
  placeholderNameTeam0: Joi.string().required(),
  placeholderNameTeam1: Joi.string().required(),
  gameDuration: Joi.number().min(5),
  gridTimeSlot: Joi.string().optional(),
});

module.exports = {
  createPlaceholderSchema,
  scheduleGamesValidation,
  getScheduleGamesValidation,
  getScheduleGamescountByEvent,
  staffGamesValidation,
  getScheduleGamesdetailsById,
  updateRestrictionStatus,
  removeStaff,
  autofillStaffGamesScheduleValidation,
  updateTimings,
  updatescheduleGamesValidation,
  eventIdValidation,
  updateRestrictionStatusNew,
};
