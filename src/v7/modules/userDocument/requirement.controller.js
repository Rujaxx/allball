const { sendResponse } = require("../../helpers/requestHandler.helper");
const DocumentModel = require("./requirement.model");
const DocumentTypeModel = require("./requirementType.model");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method uploadDocument
 * @description updload Documents into application
 * @returns {Object}
 */

exports.uploadDocument = async (req, res) => {
  try {
    let documentType = await DocumentTypeModel.findOne({
      name: req.validated.name,
    });
    if (documentType == null) {
      documentType = await DocumentTypeModel.create({
        name: req.validated.name,
        description: req.validated.description,
      });
    }
    const document = await DocumentModel.create({
      profileId: req.user.id,
      teamRoleId: req.validated.teamRoleId,
      documentTypeId: documentType._id,
      documentBody: req.validated.documentBody,
    });
    return sendResponse(
      res,
      true,
      200,
      "Document uploaded successfully.",
      document
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getDocumentById
 * @description fetch Document in application
 * @returns {Object}
 */

exports.getDocumentById = async (req, res) => {
  try {
    const document = await DocumentModel.findById(req.params.id);
    return sendResponse(
      res,
      true,
      200,
      "Document Fetched successfully.",
      document
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getAllDocuments
 * @description fetch all Documents  in application
 * @returns {Object}
 */

exports.getAllDocuments = async (req, res) => {
  try {
    const allDocuments = await DocumentModel.aggregate([{ $match: {} }]);
    return sendResponse(
      res,
      true,
      200,
      "All Documents Fetched successfully.",
      allDocuments
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method updateDocument
 * @description update Document in application
 * @returns {Object}
 */

exports.updateDocument = async (req, res) => {
  try {
    await DocumentModel.findByIdAndUpdate(req.params.id, req.validated);
    return sendResponse(res, true, 200, "Document Updated successfully.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method deleteDocument
 * @description delete Document in application
 * @returns {Object}
 */

exports.deleteDocument = async (req, res) => {
  try {
    await DocumentModel.findByIdAndDelete(req.params.id);
    return sendResponse(res, true, 200, "Document Deleted successfully.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};
