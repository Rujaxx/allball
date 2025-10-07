import { NextFunction, Request, Response } from "express";
import Joi from "joi";
import { sendResponse } from "../helpers/requestHandler.helper";
import { LibraryResourceLevelEnum } from "../modules/library/enums";
import { fileCreateInput, fileUpdateInput } from "../modules/library/inputs";

interface Req extends Request {
  validated?: fileCreateInput | fileUpdateInput
}

const updateFileInputValidation = async (req: Req, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | void> => {
  try {
    const schema = Joi.object({
      name: Joi.string().optional(),
      level: Joi.string().optional().valid(...Object.values(LibraryResourceLevelEnum)),
      sectionPosition: Joi.number().optional(),
      durationTime: Joi.number().optional(),
      description: Joi.string().optional(),
      creatorComments: Joi.string().optional(),
      setupContent: Joi.string().optional(),
      expectationsContent: Joi.string().optional(),
      makeItHarderContent: Joi.string().optional(),
      makeItEasierContent: Joi.string().optional(),
      coachComments: Joi.string().optional(),
    });

    const { value, error } = schema.validate(req.body);

    if (error) {
      return sendResponse(res, false, 400, error.details[0].message);
    }

    // Set the variable in the request for validated data
    req.validated = value;

    next();
  } catch (error) {
    next(error);
  }
};

const createFileInputValidation = async (req: Req, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | void> => {
  try {
    const schema = Joi.object({
      folderId: Joi.string().required(),
      name: Joi.string().required(),
      level: Joi.string().required().valid(...Object.values(LibraryResourceLevelEnum)),
      sectionId: Joi.string().required(),
      durationTime: Joi.number().required(),
      tags: Joi.array().items(Joi.string().required()).required(),
      equipment: Joi.array().items(Joi.string().required()).optional(),
      description: Joi.string().optional(),
      creatorComments: Joi.string().optional(),
      setupContent: Joi.string().optional(),
      expectationsContent: Joi.string().optional(),
      makeItHarderContent: Joi.string().optional(),
      makeItEasierContent: Joi.string().optional(),
      coachComments: Joi.string().optional(),
    });

    const { value, error } = schema.validate(req.body);

    if (error) {
      return sendResponse(res, false, 400, error.details[0].message);
    }

    // Set the variable in the request for validated data
    req.validated = value;

    next();
  } catch (error) {
    next(error);
  }
};

export { createFileInputValidation, updateFileInputValidation };