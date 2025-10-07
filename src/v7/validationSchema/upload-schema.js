const { sendResponse } = require("../helpers/requestHandler.helper");
const path = require("path");
const {
  allowedExtension,
  allowedVideoExtension,
  allowedAudioExtension,
} = require("../config/constants");
const Joi = require("joi");

const uploadTypeValidation = async (req, res, next) => {
  try {
    const schema = Joi.object({
      type: Joi.string().trim().min(1).required(),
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

const uploadValidation = async (req, res, next) => {
  try {
    if (req.files == undefined)
      return sendResponse(res, false, 400, "Please upload a .pdf document.");
    const file = req.files.file;
    if (file.length > 1) {
      for (const element of file) {
        const extensionName = path.extname(element.name);
        if (!allowedExtension.includes(extensionName))
          return sendResponse(
            res,
            false,
            422,
            "The file format is not allowed."
          );
        // Check file size
        if (element.size > process.env.MAX_FILE_UPLOAD) {
          return sendResponse(
            res,
            false,
            400,
            `The file size should be less than 10 Mb.`
          );
        }
      }
    } else {
      const extensionName = path.extname(file.name);
      if (!allowedExtension.includes(extensionName))
        return sendResponse(res, false, 422, "The file format is not allowed.");
      // Check file size
      if (file.size > process.env.MAX_FILE_UPLOAD) {
        return sendResponse(
          res,
          false,
          400,
          `The file size should be less than 10 Mb.`
        );
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};

const uploadVideoValidation = async (req, res, next) => {
  try {
    if (req.files == undefined)
      return sendResponse(res, false, 400, "Upload at least one video.");
    const file = req.files.file;
    if (file.length > 1) {
      for (const element of file) {
        const extensionName = path.extname(element.name);
        if (!allowedVideoExtension.includes(extensionName))
          return sendResponse(
            res,
            false,
            422,
            "The file format is not allowed."
          );
        // Check file size
        if (element.size > process.env.MAX_VIDEO_FILE_UPLOAD) {
          return sendResponse(
            res,
            false,
            400,
            `The file size should be less than 1 GB.`
          );
        }
      }
    } else {
      const extensionName = path.extname(file.name);
      if (!allowedVideoExtension.includes(extensionName))
        return sendResponse(res, false, 422, "The file format is not allowed.");
      // Check file size
      if (file.size > process.env.MAX_VIDEO_FILE_UPLOAD) {
        return sendResponse(
          res,
          false,
          400,
          `The file size should be less than 1 GB.`
        );
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};

const uploadAudioValidation = async (req, res, next) => {
  try {
    if (req.files == undefined)
      return sendResponse(res, false, 400, "Upload at least one song.");
    const file = req.files.file;
    if (file.length > 1) {
      for (const element of file) {
        const extensionName = path.extname(element.name);
        if (!allowedAudioExtension.includes(extensionName.toLowerCase()))
          return sendResponse(
            res,
            false,
            422,
            "The file format is not allowed."
          );
        // Check file size
        if (element.size > process.env.MAX_VIDEO_FILE_UPLOAD) {
          return sendResponse(
            res,
            false,
            400,
            `The file size should be less than 1 GB.`
          );
        }
      }
    } else {
      const extensionName = path.extname(file.name);
      if (!allowedAudioExtension.includes(extensionName.toLowerCase()))
        return sendResponse(res, false, 422, "The file format is not allowed.");
      // Check file size
      if (file.size > process.env.MAX_VIDEO_FILE_UPLOAD) {
        return sendResponse(
          res,
          false,
          400,
          `The file size should be less than 1 GB.`
        );
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};
module.exports = {
  uploadValidation,
  uploadTypeValidation,
  uploadVideoValidation,
  uploadAudioValidation,
};
