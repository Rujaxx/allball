const { sendResponse } = require("../../helpers/requestHandler.helper");
const DocumentTypeModel = require("./requirementType.model");
const requirementSetupData = require("../../seeder/requirementSetup.seeder");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method seederSaveTeamData
 * @description Save event into application
 * @returns {Object}
 */

exports.seederSaveDocumentTypeData = async (req, res) => {
  try {
    const documentTypeData = await DocumentTypeModel.countDocuments();
    if (documentTypeData == 0) {
      await DocumentTypeModel.create(requirementSetupData);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};
