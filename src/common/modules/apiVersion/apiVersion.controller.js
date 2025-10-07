const ProfileModel = require("../../../v7/modules/profile/profile.modal");
const UserModel = require("../../../v7/modules/userAuth/user.model");
const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");

/**
 * @param {apiVersion} req     Req Body
 * @param {*} res
 * @param {*} next
 * @description             to update api version in db
 */
exports.updateApiVersion = async (req, res, next) => {
  try {
    let findProfile = await ProfileModel.findById(req.user.id)
      .select("accountId")
      .lean();
    if (!findProfile) {
      return sendResponse(res, false, 404, "Profile not found.");
    }
    const string = req.baseUrl;
    const regex = /api\/v(\d+)/;
    const match = string.match(regex);

    if (match && findProfile.accountId) {
      await UserModel.findByIdAndUpdate(findProfile.accountId, {
        $set: {
          apiVersion: match[1],
        },
      });
    }

    return sendResponse(
      res,
      true,
      200,
      "User api version updated successfully."
    );
  } catch (err) {
    next(err);
  }
};
