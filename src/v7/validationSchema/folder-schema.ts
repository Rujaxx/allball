import { NextFunction, Request, Response } from "express";
import Joi from "joi";
import { sendResponse } from "../helpers/requestHandler.helper";
import { validateMongoObjectId } from "./rules";

interface Req extends Request {
  validated?: {
    sportCategoryId: string;
    organizationId?: string;
    teamId?: string;
    profileId?: string;
    isPublic?: boolean;
    page: boolean;
    size: string;
  };
}

interface CreateEmptyFolderReq extends Request {
  validated?: {
    name: string;
    description?: string;
    folderCatalogId?: string;
    sportSubcategoryId: string;
  };
}

const getFoldersByLibraryCategoryValidation = async (req: Req, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | void> => {
  try {
    const schema = Joi.object({
      sportCategoryId: Joi.string().required(),
      organizationId: Joi.string().optional(),
      teamId: Joi.string().optional(),
      profileId: Joi.string().optional(),
      isPublic: Joi.bool().optional(),
      page: Joi.number().required().min(1),
      size: Joi.number().required().min(0),
    });

    const { value, error } = schema.validate(req.query);

    if (error) {
      return sendResponse(res, false, 400, error.details[0].message);
    }

    await validateMongoObjectId(req.query.sportCategoryId as string);

    // Set the variable in the request for validated data
    req.validated = value;

    next();
  } catch (error) {
    next(error);
  }
};


const createEmptyFolderInputValidation = async (req: CreateEmptyFolderReq, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | void> => {
  try {
    const schema = Joi.object({
      name: Joi.string().required(),
      sportSubcategoryId: Joi.string().required(),
      description: Joi.string().optional(),
      folderCatalogId: Joi.string().optional(),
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

export { getFoldersByLibraryCategoryValidation, createEmptyFolderInputValidation };