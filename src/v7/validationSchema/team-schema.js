const Joi = require("joi");
const { sendResponse } = require("../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("./rules");

const teamValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      name: Joi.string().required(),
      logo: Joi.string().allow(""),
      primaryTeamColor: Joi.string(),
      secondaryTeamColor: Joi.string(),
      tertiaryTeamColor: Joi.string(),
    }).options({ allowUnknown: true });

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

const updateTeamValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      id: Joi.string(),
      name: Joi.string(),
      logo: Joi.string().allow(""),
      primaryTeamColor: Joi.string(),
      secondaryTeamColor: Joi.string(),
      tertiaryTeamColor: Joi.string(),
      status: Joi.string(),
    }).options({ allowUnknown: true });

    await validateMongoObjectId(req.body.id);
    const check = req.body;
    check.id = req.body.id;
    const { value, error } = schema.validate(check);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    //commented as requirement same team name allowed
    // let condition = {
    //   _id: { $ne: req.body.id },
    //   name: req.body.name,
    //   isDelete: false,
    // };
    // let result = await TeamModel.countDocuments(condition);
    // let validateValue = result > 0 ? false : true;
    // if (!validateValue) {
    //   return sendResponse(
    //     res,
    //     false,
    //     422,
    //     "Team name already exists. Please try with different."
    //   );
    // }
    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const getTeamValidation = async (req, res, next) => {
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

const webTeamValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      name: Joi.string().allow(""),
      logo: Joi.string().allow(""),
      primaryTeamColor: Joi.string().allow(""),
      secondaryTeamColor: Joi.string().allow(""),
      tertiaryTeamColor: Joi.string().allow(""),
      minimumGamePerteam: Joi.number(),
      perGameCosting: Joi.number().allow(""),
      divisionCost: Joi.number().allow(""),
      totalEventCosting: Joi.number().allow(""),
    }).options({ allowUnknown: true });

    const { value, error } = schema.validate(req.body);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    // let result = await TeamModel.countDocuments({
    //   name: req.body.name,
    //   isDelete: false,
    // });

    // let validateValue = result > 0 ? false : true;
    // if (!validateValue) {
    //   return sendResponse(
    //     res,
    //     false,
    //     422,
    //     "Team name already exists. Please try with different."
    //   );
    // }

    // set the variable in the request for validated data
    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
};

const updateTeamRoleValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      teamRoleId: Joi.string().required(),
      mobileNumber: Joi.string().required(),
      role: Joi.string().required(),
      name: Joi.string().required(),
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

const uploadGalleryImagesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      teamId: Joi.string().required(),
      galleryImages: Joi.array().items(Joi.string()).required(),
    });

    await validateMongoObjectId(req.body.teamId);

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

const getGalleryImagesValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      teamId: Joi.string().required(),
    });

    await validateMongoObjectId(req.query.teamId);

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

const sendSmsAndPnTeamValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      role: Joi.string().required(),
      teamId: Joi.string().required(),
    });
    const { value, error } = schema.validate(req.body);
    await validateMongoObjectId(req.body.teamId);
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
  teamValidation,
  updateTeamValidation,
  getTeamValidation,
  webTeamValidation,
  getGalleryImagesValidation,
  uploadGalleryImagesValidation,
  sendSmsAndPnTeamValidation,
  updateTeamRoleValidation,
};
