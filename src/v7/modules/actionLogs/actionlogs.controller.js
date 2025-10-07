const ActionLogModel = require("./actionlogs.model");
const { sendResponse } = require("../../helpers/requestHandler.helper");

exports.getActionLogs = async (req, res, next) => {
  try {
    const actionLogs = await ActionLogModel.aggregate([
      {
        $lookup: {
          from: "organizations",
          localField: "organizationId",
          foreignField: "_id",
          as: "organzationData",
        },
      },
      {
        $unwind: {
          path: "$organzationData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "createdby",
          foreignField: "_id",
          as: "profileData",
        },
      },
      {
        $unwind: {
          path: "$profileData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          organizationName: {
            $ifNull: ["$organzationData.nameOfOrganization", ""],
          },
          method: 1,
          apiEndpoint: 1,
          targetTable: 1,
          token: 1,
          createdby: {
            $concat: ["$profileData.firstName", " ", "$profileData.lastName"],
          },
          reqBody: 1,
          response: 1,
          createdAt: 1,
        },
      },
    ]);

    if (actionLogs.length > 0) {
      return sendResponse(
        res,
        true,
        200,
        "action logs fetched successfully",
        actionLogs
      );
    } else {
      return sendResponse(res, false, 404, "No action logs found.");
    }
  } catch (error) {
    next(error);
  }
};
