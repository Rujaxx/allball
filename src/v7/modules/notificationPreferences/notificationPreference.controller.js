const { sendResponse } = require("../../helpers/requestHandler.helper");
const validateMongoObjectId = require("../../validationSchema/rules/validateMongoObjectId.rule");
const mongoose = require("mongoose");
const moment = require("moment");
const logger = require("../../../../app-config/utills/winston.util");
const NotificationPreferenceModel = require("./notificationPreferences.model");
const { NOTIFICATION_PREFERENCES } = require("../../config/constants");
const ProfileModel = require("../profile/profile.modal");
/**
 * Description: update notification preference
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.updateNotificationPreferences = async (req, res, next) => {
  try {
    await validateMongoObjectId(req.body.userId);

    let notificationPreference = await NotificationPreferenceModel.findById({
      _id: req.query.id,
    });

    if (!notificationPreference) {
      return sendResponse(res, false, 404, "No records found.");
    }
    let profileData = await ProfileModel.findById(req.body.userId).lean();

    req.body.accountId = profileData.accountId;
    notificationPreference =
      await NotificationPreferenceModel.findByIdAndUpdate(
        req.query.id,
        {
          $set: {
            ...req.body,
          },
        },
        { new: true }
      );

    return sendResponse(
      res,
      true,
      200,
      "Notification preference updated successfully.",
      notificationPreference
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get notification preference
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getNotificationPreferences = async (req, res, next) => {
  try {
    await validateMongoObjectId(req.query.userId);

    let profileData = await ProfileModel.findById(req.query.userId).lean();
    req.body.accountId = profileData.accountId;
    let notificationPreference = await NotificationPreferenceModel.findOne({
      accountId: profileData.accountId,
    });

    if (!notificationPreference) {
      notificationPreference = await NotificationPreferenceModel.create({
        accountId: profileData.accountId,
        notificationPreferences: NOTIFICATION_PREFERENCES,
      });
    }

    return sendResponse(
      res,
      true,
      200,
      "Notification preference fetched successfully.",
      notificationPreference
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
