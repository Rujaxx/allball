const ActionLog = require("../modules/actionLogs/actionlogs.model");
const UserModel = require("../modules/userAuth/user.model");
const ProfileModel = require("../modules/profile/profile.modal");
const UserOrganizationModel = require("../modules/organization/userOrganization.model").default;
// Validation logic
function validateActionLog({
  method,
  apiEndpoint,
  targetTable,
  token,
  createdby,
  reqBody,
}) {
  if (
    !method ||
    !apiEndpoint ||
    !targetTable ||
    !token ||
    !createdby ||
    !reqBody
  ) {
    return {
      status: false,
      statusCode: 400,
      totalRecords: 0,
      statusMessage:
        "method, apiEndpoint, table , token , req.body are required",
    };
  }
  return null; // Indicates validation passed
}

// Save action log function
const saveActionLog = async (
  method,
  apiEndpoint,
  targetTable,
  organizationId,
  token,
  createdby,
  reqBody,
  response
) => {
  try {
    const validationError = validateActionLog({
      method,
      apiEndpoint,
      targetTable,
      token,
      createdby,
      reqBody,
    });
    if (validationError) {
      return validationError;
    }

    if (organizationId == "" || organizationId == undefined) {
      let profileData = await ProfileModel.findById(createdby).lean();
      let userData = await UserModel.findOne({
        _id: profileData?.accountId,
      }).lean();
      if (userData && userData.organizationAdded == true) {
        organizationId = await UserOrganizationModel.findOne({
          userid: createdby,
        }).select("organizationid");
      } else {
        organizationId = "";
      }
    }
    const newActionLog = new ActionLog({
      method,
      apiEndpoint,
      targetTable,
      organizationId,
      token,
      createdby,
      reqBody,
      response,
    });
    const savedActionLog = await newActionLog.save();

    return {
      status: true,
      statusCode: 200,
      totalRecords: 1,
      data: savedActionLog._id,
      statusMessage: "Action log saved successfully",
    };
  } catch (error) {
    console.error("Error saving action log:", error);
    throw error;
  }
};

module.exports = { saveActionLog };
