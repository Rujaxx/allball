const ChatGroup = require("./chatGroups.model");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const { validateMongoObjectId } = require("../../validationSchema/rules");
const {
  createChatGroupForTeamDuringLeagueRegistration,
} = require("../../helpers/cometChat.helper");
const logger = require("../../../../app-config/utills/winston.util");
/**
 * @method seederSaveDivisionData
 * @description Save division into application
 * @returns {Object}
 */

exports.saveChatGroups = async (req, res) => {
  try {
    await validateMongoObjectId(req.body.teamId);
    const obj = {
      teamId: req.body.teamId,
      groupId: req.body.groupId,
    };
    const chatGroupsData = await ChatGroup.create(obj);
    return sendResponse(
      res,
      true,
      200,
      "Chat group saved successfully.",
      chatGroupsData
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error.", error);
  }
};

exports.createWebGroup = async (req, res) => {
  try {
    const { groupId, eventId } = req.body;

    //this will save data in chatGroups table
    await createChatGroupForTeamDuringLeagueRegistration({ groupId, eventId });

    return sendResponse(res, true, 200, "Chat group saved successfully.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error.", error);
  }
};
