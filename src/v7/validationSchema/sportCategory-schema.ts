import Joi from 'joi';
import { Request, Response, NextFunction } from 'express';
import { validateMongoObjectId } from './rules';
import { sendResponse } from '../helpers/requestHandler.helper';

interface ValidatedRequest extends Request {
  validated?: {
    sportId: string;
    isPublicLibrary: boolean;
    organizationId?: string;
    teamId?: string;
    profileId?: string;
  };
}

const getLibrarySportSubcategoriesValidation = async (req: ValidatedRequest, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | void> => {
  try {
    const schema = Joi.object({
      sportId: Joi.string().required(),
      isPublicLibrary: Joi.boolean().required(),
      organizationId: Joi.string().optional(),
      teamId: Joi.string().optional(),
      profileId: Joi.string().optional(),
    });

    const { value, error } = schema.validate(req.query);

    if (error) {
      return sendResponse(res, false, 400, error.details[0].message);
    }

    await validateMongoObjectId(req.query.sportId as string);

    // For non-public library an organizationId or teamId or profileId is required
    if (!value.isPublicLibrary && !(value.organizationId || value.teamId || value.profileId)) {
      return sendResponse(res, false, 400, 'organizationId or teamId or profileId is required for non-public libraries');
    }

    // Set the variable in the request for validated data
    req.validated = value;

    next();
  } catch (error) {
    next(error);
  }
};

export { getLibrarySportSubcategoriesValidation };