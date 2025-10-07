const { sendResponse } = require("../../v7/helpers/requestHandler.helper");

exports.validateSchema = (schema) => async (req, res, next) => {
  await validateSchemaHelper(schema, req.body, req, res, next);
};

exports.validateSchemaQueryParams = (schema) => async (req, res, next) => {
  await validateSchemaHelper(schema, req.query, req, res, next);
};

async function validateSchemaHelper(schema, dict, req, res, next) {
  try {
    const { value, error } = schema.validate(dict);

    if (error !== undefined) {
      return sendResponse(res, false, 422, error.details[0].message);
    }

    req.validated = value;
    next();
  } catch (error) {
    next(error);
  }
}
