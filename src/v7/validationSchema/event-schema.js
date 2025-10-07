const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const validateMongoObjectId = require("./rules/validateMongoObjectId.rule");

function validateDate(testdate) {
  var date_regex = /^\d{2}\/\d{2}\/\d{4}$/;
  return date_regex.test(testdate);
}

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

const addWebEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      name: Joi.string().required(),
      eventType: Joi.string().max(25),
      sportId: Joi.string().allow(""),
      gender: Joi.array(),
      gameDuration: Joi.number().min(15).max(120),
      format: Joi.string().max(25),
      openTo: Joi.string(),
      startDate: Joi.date(),
      endDate: Joi.date(),
      registrationOpenDate: Joi.date(),
      registrationDeadline: Joi.date().allow(""),
      eventLateFeeRegistrationDeadline: Joi.date(),
      eventMarketingStartDate: Joi.date(),
      standardPrice: Joi.number(),
      additonalPricingInfo: Joi.string().max(90).allow("").messages({
        "string.max":
          "Additional price information must be less than or equal to 90 characters.",
      }),
      lateRegistrationFee: Joi.number(),
      minNumberOfGamesPerTeam: Joi.number(),
      exposeRegisterTeams: Joi.number(),
      potentialDaysOfPlay: Joi.array(),
      blockoutsDates: Joi.array().items(Joi.date()),
      locationDesc: Joi.string(),
      centralLocation: Joi.string(),
      address: Joi.string(),
      city: Joi.string().allow(""),
      state: Joi.string().allow(""),
      zip: Joi.string().allow(""),
      eventShortDescription: Joi.string(),
      eventGeneralInfo: Joi.string(),
      skillLevel: Joi.array(),
      participation: Joi.object(),
      cutOffDeadline: Joi.date().allow(""),
      importRules: Joi.object(),
      periods: Joi.string(),
      periodLength: Joi.number(),
      freeThrows: Joi.string(),
      variances: Joi.string(),
      timeouts: Joi.string(),
      timeoutsPerSpecific: Joi.string(),
      fullTimeoutsPer: Joi.number(),
      thirtySecTimeoutsPer: Joi.number(),
      clockStoppage: Joi.string(),
      halftimeLength: Joi.number(),
      shotClock: Joi.string(),
      foulingOut: Joi.number(),
      variancesSec: Joi.string(),
      fullCourtPress: Joi.string(),
      technicalFouls: Joi.string(),
      coachRules: Joi.string(),
      forfeitRules: Joi.string(),
      otherRules: Joi.string(),
      referees: Joi.string(),
      grade: Joi.string().allow(""),
      statMgrs: Joi.string(),
      clockMgrs: Joi.string(),
      basePay: Joi.array(),
      refereeAdvDescription: Joi.string().allow(""),
      birthCertificate: Joi.boolean(),
      permissionSlips: Joi.boolean(),
      gradeVerification: Joi.boolean(),
      AAUcard: Joi.boolean(),
      vaccineCards: Joi.boolean(),
      waiver: Joi.boolean(),
      advertiseRefStartDate: Joi.date().allow(null),
      advertiseRefEndDate: Joi.date().allow(null),
      contactUsPhone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .allow("")
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      contactUsEmail: Joi.string().email().allow("").messages({
        "string.email": "Please add an valid contact email.",
      }),
      eventPerGameCosting: Joi.array().items(
        Joi.object({
          minimumGames: Joi.number().min(1),
          cost: Joi.number().required(),
        })
      ),
      requirement: Joi.array().items(
        Joi.object({
          role: Joi.string(),
          requirementSetupId: Joi.string(),
        })
      ),
      paymentInstruction: Joi.string().allow(""),
      gradeSchoolYear: Joi.string().allow(""),
      participationRules: Joi.string().allow(""),
      spectatorRules: Joi.string().allow(""),
      registrationReceiptEmail: Joi.string().email().allow("").messages({
        "string.email": "Please add an valid registration receipt email.",
      }),
      minimumNumberPlayersToRegister: Joi.number(),
      inviteCode: Joi.string().allow(""),
      allowBlockoutDates: Joi.boolean(),
      allowPlayerProfilePictures: Joi.boolean(),
      teamFoulsReset: Joi.string()
        .allow("")
        .valid("atTheHalf", "atTheQuarter", "never"),
      scoreSetting: Joi.number().allow(""),
    }).options({ allowUnknown: true });

    let modifiedDates = [];
    if (req.body.blockoutsDates) {
      if (req.body.blockoutsDates.length > 0) {
        for (let x of req.body.blockoutsDates) {
          if (validateDate(x)) {
            x = x + "z";
            modifiedDates.push(x);
          }
        }
      }
      req.body.blockoutsDates = modifiedDates;
    }

    if (validateDate(req.body.startDate)) {
      req.body.startDate = req.body.startDate + "z";
    }
    if (validateDate(req.body.endDate)) {
      req.body.endDate = req.body.endDate + "z";
    }
    if (validateDate(req.body.registrationOpenDate)) {
      req.body.registrationOpenDate = req.body.registrationOpenDate + "z";
    }
    if (validateDate(req.body.registrationDeadline)) {
      req.body.registrationDeadline = req.body.registrationDeadline + "z";
    }
    if (validateDate(req.body.eventLateFeeRegistrationDeadline)) {
      req.body.eventLateFeeRegistrationDeadline =
        req.body.eventLateFeeRegistrationDeadline + "z";
    }
    if (validateDate(req.body.cutOffDeadline)) {
      req.body.cutOffDeadline = req.body.cutOffDeadline + "z";
    }
    if (validateDate(req.body.advertiseRefStartDate)) {
      req.body.advertiseRefStartDate = req.body.advertiseRefStartDate + "z";
    }
    if (validateDate(req.body.advertiseRefEndDate)) {
      req.body.advertiseRefEndDate = req.body.advertiseRefEndDate + "z";
    }

    if (validateDate(req.body.eventMarketingStartDate)) {
      req.body.eventMarketingStartDate = req.body.eventMarketingStartDate + "z";
    }

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    req.validated.userId = req.user.id;
    req.validated.createdBy = req.user.id;
    next();
  } catch (error) {
    next(error);
  }
};

const updateWebEventValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      name: Joi.string(),
      status: Joi.string(),
      divisionsId: Joi.array(),
      venuesId: Joi.array(),
      teamsId: Joi.array(),
      refereesId: Joi.array(),
      eventType: Joi.string().max(25),
      gameDuration: Joi.number().min(15).max(120),
      gender: Joi.array(),
      format: Joi.string().max(25),
      openTo: Joi.string(),
      startDate: Joi.date(),
      endDate: Joi.date(),
      eventLateFeeRegistrationDeadline: Joi.date(),
      eventMarketingStartDate: Joi.date(),
      registrationOpenDate: Joi.date(),
      registrationDeadline: Joi.date().allow(""),
      standardPrice: Joi.number(),
      additonalPricingInfo: Joi.string().max(90).allow("").messages({
        "string.max":
          "Additional price information must be less than or equal to 90 characters.",
      }),
      lateRegistrationFee: Joi.number(),
      minNumberOfGamesPerTeam: Joi.number(),
      potentialDaysOfPlay: Joi.array(),
      blockoutsDates: Joi.array().items(Joi.date()),
      locationDesc: Joi.string(),
      centralLocation: Joi.string(),
      address: Joi.string(),
      city: Joi.string().allow(""),
      state: Joi.string().allow(""),
      zip: Joi.string().allow(""),
      eventShortDescription: Joi.string(),
      eventGeneralInfo: Joi.string(),
      skillLevel: Joi.array(),
      participation: Joi.object(),
      cutOffDeadline: Joi.date().allow(""),
      importRules: Joi.object(),
      periods: Joi.string(),
      periodLength: Joi.number(),
      freeThrows: Joi.string(),
      variances: Joi.string(),
      timeouts: Joi.string(),
      timeoutsPerSpecific: Joi.string(),
      fullTimeoutsPer: Joi.number(),
      thirtySecTimeoutsPer: Joi.number(),
      clockStoppage: Joi.string(),
      halftimeLength: Joi.number(),
      shotClock: Joi.string(),
      foulingOut: Joi.number(),
      variancesSec: Joi.string(),
      fullCourtPress: Joi.string(),
      technicalFouls: Joi.string(),
      coachRules: Joi.string(),
      forfeitRules: Joi.string(),
      otherRules: Joi.string(),
      referees: Joi.string(),
      grade: Joi.string().allow(""),
      statMgrs: Joi.string(),
      clockMgrs: Joi.string(),
      basePay: Joi.array(),
      refereeAdvDescription: Joi.string().allow(""),
      birthCertificate: Joi.boolean(),
      permissionSlips: Joi.boolean(),
      gradeVerification: Joi.boolean(),
      AAUcard: Joi.boolean(),
      vaccineCards: Joi.boolean(),
      waiver: Joi.boolean(),
      advertiseRefStartDate: Joi.date().allow(null),
      advertiseRefEndDate: Joi.date().allow(null),
      contactUsPhone: Joi.string()
        .pattern(/^\+(\d{2}|\d{1}|\d{3})?\d{10}$/)
        .allow("")
        .messages({
          "string.pattern.base": "Invalid phone number.",
        }),
      contactUsEmail: Joi.string().email().allow("").messages({
        "string.email": "Please add an valid contact email.",
      }),
      eventPerGameCosting: Joi.array().items(
        Joi.object({
          minimumGames: Joi.number().min(1),
          cost: Joi.number().required(),
        })
      ),
      requirement: Joi.array().items(
        Joi.object({
          role: Joi.string(),
          requirementSetupId: Joi.string(),
        })
      ),
      paymentInstruction: Joi.string().allow(""),
      gradeSchoolYear: Joi.string().allow(""),
      participationRules: Joi.string().allow(""),
      spectatorRules: Joi.string().allow(""),
      registrationReceiptEmail: Joi.string().email().allow("").messages({
        "string.email": "Please add an valid registration receipt email.",
      }),
      minimumNumberPlayersToRegister: Joi.number(),
      inviteCode: Joi.string().allow(""),
      allowBlockoutDates: Joi.boolean(),
      freeThrowsDetails: Joi.string().allow(""),
      scoreSetting: Joi.number().allow(""),
    }).options({ allowUnknown: true });

    let modifiedDates = [];
    if (req.body.blockoutsDates) {
      if (req.body.blockoutsDates.length > 0) {
        for (let x of req.body.blockoutsDates) {
          if (validateDate(x)) {
            x = x + "z";
            modifiedDates.push(x);
          }
        }
      }
      req.body.blockoutsDates = modifiedDates;
    }
    if (validateDate(req.body.startDate)) {
      req.body.startDate = req.body.startDate + "z";
    }
    if (validateDate(req.body.endDate)) {
      req.body.endDate = req.body.endDate + "z";
    }
    if (validateDate(req.body.registrationOpenDate)) {
      req.body.registrationOpenDate = req.body.registrationOpenDate + "z";
    }
    if (validateDate(req.body.registrationDeadline)) {
      req.body.registrationDeadline = req.body.registrationDeadline + "z";
    }
    if (validateDate(req.body.eventLateFeeRegistrationDeadline)) {
      req.body.eventLateFeeRegistrationDeadline =
        req.body.eventLateFeeRegistrationDeadline + "z";
    }
    if (validateDate(req.body.cutOffDeadline)) {
      req.body.cutOffDeadline = req.body.cutOffDeadline + "z";
    }
    if (validateDate(req.body.advertiseRefStartDate)) {
      req.body.advertiseRefStartDate = req.body.advertiseRefStartDate + "z";
    }
    if (validateDate(req.body.advertiseRefEndDate)) {
      req.body.advertiseRefEndDate = req.body.advertiseRefEndDate + "z";
    }

    if (validateDate(req.body.eventMarketingStartDate)) {
      req.body.eventMarketingStartDate = req.body.eventMarketingStartDate + "z";
    }

    await validateMongoObjectId(req.params.id);
    const check = req.body;
    check.id = req.params.id;
    const { value, error } = schema.validate(check);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // set the variable in the request for validated data
    req.validated = value;
    req.validated.updatedBy = req.user.id;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  updateWebEventValidation,
  addWebEventValidation,
  getByEventIdValidation,
};
