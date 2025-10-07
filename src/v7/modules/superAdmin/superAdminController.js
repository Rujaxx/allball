const { sendResponse } = require("../../helpers/requestHandler.helper");
const UserModel = require("../userAuth/user.model");
const VenueModel = require("../venue/venue.model").default;
const CourtModel = require("../court/court.model").default;
const ProfileModel = require("../profile/profile.modal");
const mongoose = require("mongoose");
const AdminModel = require("../userAuth/user.model");
const EventModel = require("../event/event.model.js").default;
const TeamRoleModel = require("../teams/teamRole.model").default;
const { verifyHash } = require("../../helpers/hash.helper");
const { generateJwt } = require("../../helpers/jwt.helper");
const { v4: uuidV4 } = require("uuid");
const moment = require("moment");
const { validateMongoObjectId } = require("../../validationSchema/rules");
const { superAdminUseRoles } = require("../../config/constants");
const {
  JWT_EXPIRE_TIME_UNIT,
  JWT_EXPIRE_TIME,
  JWT_REFRESH_TOKEN_EXPIRE_TIME,
  JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT,
} = require("../../config/jwt.config");

const logger = require("../../../../app-config/utills/winston.util");
const SupportContentModel = require("../superAdmin/supportContent.model");
const EventRegistration = require("../eventRegistration/eventRegistration.model").default;
const {
  makeLookup,
  makeLookupUnwind,
} = require("../../../common/helpers/mongo-utils.js");
const { FRONTEND_APP_URL } = require("../../config/app.config");

/**
 * @method seederSaveAdminData
 * @description Save staff into application
 * @returns {Object}
 */

// exports.seederSaveAdminData = async (req, res) => {
//   try {
//     const adminData = await AdminModel.countDocuments();
//     if (adminData == 0) {
//       await AdminModel.create(ADMIN_DATA);
//     }
//   } catch (error) {
// logger.error(error);
//     return sendResponse(res, true, 500, "Something went wrong.", error);
//   }
// };

exports.adminLogin = async (req, res) => {
  try {
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();
    let adminData = await AdminModel.findOne({ email: req.validated.email })
      .select("+password")
      .lean();
    if (!adminData) {
      return sendResponse(res, true, 400, "Incorrect email.");
    }
    if (adminData.role != "admin") {
      return sendResponse(res, true, 400, "No access.");
    }
    if (!(await verifyHash(req.validated.password, adminData.password))) {
      return sendResponse(res, false, 401, "Incorrect email or password.");
    }

    const token = await generateJwt({
      id: adminData._id,
      name: adminData.name,
      email: adminData.email,
      role: adminData.role,
    });

    if (token === undefined) {
      return sendResponse(
        res,
        false,
        400,
        "Something went wrong please try again."
      );
    }

    return sendResponse(res, true, 200, "Admin login successfully.", {
      adminData,
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 *
 * Handle get all users Get Request
 * @param {*} req
 * @param {*} res
 * @param {*} next
 *
 */

exports.getUsersRoles = async (req, res) => {
  try {
    return sendResponse(
      res,
      true,
      200,
      "User roles fetched successfully.",
      superAdminUseRoles
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

exports.getUserById = async (req, res) => {
  try {
    const usersData = await ProfileModel.findById(req.params.id);
    return sendResponse(
      res,
      true,
      200,
      "User fetched successfully.",
      usersData
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

exports.getUsers = async (req, res, next) => {
  try {
    let limit = parseInt(req.query.limit);
    let page = parseInt(req.query.page);
    let skipData = limit * (page - 1);
    let condition = {};
    let { role } = req.query;
    if (role) role = role.toLowerCase();
    switch (role) {
      case "coach":
        condition.role = { $in: ["coach", "assistantCoach"] };
        break;
      case "player":
        condition.role = "player";
        break;
      case "admin":
        condition.isAdmin = true;
        break;
      case "parent":
        condition.role = "guardian";
        break;
      case "gamestaff":
        condition.role = {
          $nin: [
            "player",
            "guardian",
            "gaurdian",
            "coach",
            "guestPlayer",
            "assistantCoach",
            "referee",
          ],
        };
        break;
      case "programstaff": {
        condition.loginType = { $in: ["email", "google"] };
        break;
      }
      case "referee":
        condition.role = "referee";
        break;
      case "fan":
        condition.role = { $ne: "player" };
        break;
      default:
        condition = {};
    }

    let pipelineForAdminProgramStaff = [],
      pipelineForOthers = [],
      usersDataforAdminProgramStaff = [],
      usersDataforOthers = [],
      totalRecords = 0;

    pipelineForAdminProgramStaff = [
      {
        $match: {
          $or: [
            { isAdmin: true },
            { role: "admin" },
            { loginType: "email" },
            { loginType: "google" },
          ],
        },
      },
      {
        $match: {
          ...condition,
          isDelete: false,
          isAuthorised: true,
        },
      },
      ...makeLookupUnwind("profiles", "defaultProfileId", "_id", "profile", {
        preserveNullAndEmptyArrays: false,
      }),
      {
        $addFields: { email: { $ifNull: ["$email", ""] } },
      },
      {
        $addFields: {
          email: {
            $cond: {
              if: { $eq: ["$email", ""] },
              then: "$profile.email",
              else: "$email",
            },
          },
        },
      },
      {
        $project: {
          _id: "$profile._id", // sending default profile id as id just like others aggregation
          firstName: { $ifNull: ["$profile.firstName", ""] },
          lastName: { $ifNull: ["$profile.lastName", ""] },
          phone: { $ifNull: ["$phone", ""] },
          email: { $ifNull: ["$email", ""] },
          gender: { $ifNull: ["$profile.gender", ""] },
          role: { $ifNull: [{ $ifNull: [role, "$role"] }, ""] },
          status: { $ifNull: ["$status", ""] },
          "mailingAddress.state": {
            $ifNull: ["$profile.mailingAddress.state", ""],
          },
          "mailingAddress.zip": {
            $ifNull: ["$profile.mailingAddress.zip", ""],
          },
        },
      },
      {
        $sort: {
          firstName: 1,
        },
      },
      {
        $setWindowFields: {
          output: {
            total: { $count: {} },
          },
        },
      },
    ];

    usersDataforAdminProgramStaff = await UserModel.aggregate(
      pipelineForAdminProgramStaff
    );
    if (usersDataforAdminProgramStaff.length > 0) {
      totalRecords = usersDataforAdminProgramStaff[0].total;
    }

    pipelineForOthers = [
      {
        $match: {
          ...condition,
          isDeleted: false,
          status: "Accepted",
        },
      },
      ...makeLookupUnwind("profiles", "profileId", "_id", "profile", {
        preserveNullAndEmptyArrays: false,
      }),
      {
        $addFields: {
          "result._id": "$profile._id", // profileId is Id here
          "result.role": { $ifNull: ["$role", ""] },
          "result.firstName": { $ifNull: ["$profile.firstName", ""] },
          "result.lastName": { $ifNull: ["$profile.lastName", ""] },
          "result.phone": { $ifNull: ["$profile.phone", ""] },
          "result.mailingAddress.state": {
            $ifNull: ["$profile.mailingAddress.state", ""],
          },
          "result.mailingAddress.zip": {
            $ifNull: ["$profile.mailingAddress.zip", ""],
          },
          "result.email": { $ifNull: ["$profile.email", ""] },
          "result.gender": { $ifNull: ["$profile.gender", ""] },
        },
      },
      ...makeLookupUnwind("users", "profile.accountId", "_id", "account", {
        preserveNullAndEmptyArrays: true,
      }),
      {
        $match: {
          $expr: {
            $eq: ["$account.isAuthorised", true],
          },
        },
      },
      {
        $addFields: {
          phone: {
            $cond: {
              if: { $eq: ["$account.phone", ""] },
              then: "$profile.phone",
              else: "$account.phone",
            },
          },
        },
      },
      {
        $addFields: {
          "result.status": { $ifNull: ["$account.status", ""] },
          "result.phone": { $ifNull: ["$phone", ""] },
        },
      },
      {
        $group: {
          _id: "$profileId",
          doc: { $first: "$$ROOT" },
        },
      },

      {
        $replaceRoot: { newRoot: "$doc.result" },
      },
      {
        $sort: {
          firstName: 1,
        },
      },
      {
        $setWindowFields: {
          output: {
            total: { $count: {} },
          },
        },
      },
    ];

    usersDataforOthers = await TeamRoleModel.aggregate(pipelineForOthers);
    if (usersDataforOthers.length > 0) {
      totalRecords = usersDataforOthers[0].total;
    }
    let usersData;
    if (!role) {
      usersData = usersDataforOthers.concat(usersDataforAdminProgramStaff);
      totalRecords = usersData.length;

      if (page && limit) {
        usersData = usersData.slice(skipData, skipData + limit);
      }

      return sendResponse(
        res,
        true,
        200,
        "User fetched successfully.",
        usersData,
        totalRecords
      );
    }
    if (role == "admin" || role == "programstaff") {
      usersData = usersDataforAdminProgramStaff;
      totalRecords = usersDataforAdminProgramStaff.length;

      if (page && limit) {
        usersData = usersData.slice(skipData, skipData + limit);
      }

      return sendResponse(
        res,
        true,
        200,
        "User fetched successfully.",
        usersData,
        totalRecords
      );
    } else {
      usersData = usersDataforOthers;
      totalRecords = usersDataforOthers.length;

      if (page && limit) {
        usersData = usersData.slice(skipData, skipData + limit);
      }
      return sendResponse(
        res,
        true,
        200,
        "User fetched successfully.",
        usersData,
        totalRecords
      );
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
/**
 *
 * Handle dashboard get request
 * @param {Object} req        - The HTTP request object.
 * @param {Object} res        - The HTTP response object.
 * @param {Function} next     - The next middleware function.
 *
 */ // group by profile Id and count for role
exports.dashboard = async (req, res, next) => {
  try {
    const totalAdmin = await UserModel.count({
      isAdmin: true,
      isDelete: false,
    });
    const totalReferee = await TeamRoleModel.find({
      role: "referee",
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalCoach = await TeamRoleModel.find({
      role: { $in: ["coach", "assistantCoach"] },
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalParent = await TeamRoleModel.find({
      role: "guardian",
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalPlayer = await TeamRoleModel.find({
      role: "player",
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalGameStaff = await TeamRoleModel.find({
      role: {
        $nin: [
          "player",
          "guardian",
          "coach",
          "guestPlayer",
          "assistantCoach",
          "referee",
        ],
      },
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalProgramStaff = await UserModel.count({
      // role: "programStaff",
      isDelete: false,
      loginType: { $in: ["email", "google"] },
    });
    const totalFan = await TeamRoleModel.find({
      role: { $ne: "player" },
      status: "Accepted",
      isDeleted: false,
    }).distinct("profileId");

    const totalEvent = await EventModel.count({ isDeleted: false });
    const totalVenue = await VenueModel.count({ isDelete: false });

    let data = [
      {
        key: "admin",
        originalKey: "admin",
        count: totalAdmin,
      },
      {
        key: "referee",
        originalKey: "referee",
        count: totalReferee.length,
      },
      {
        key: "coach",
        originalKey: "coach",
        count: totalCoach.length,
      },
      {
        key: "parent",
        originalKey: "parent",
        count: totalParent.length,
      },
      {
        key: "player",
        originalKey: "player",
        count: totalPlayer.length,
      },
      {
        key: "game staff",
        originalKey: "gameStaff",
        count: totalGameStaff.length,
      },
      {
        key: "program staff",
        originalKey: "programStaff",
        count: totalProgramStaff,
      },
      {
        key: "fan",
        originalKey: "fan",
        count: totalFan.length,
      },
      {
        key: "event",
        originalKey: "event",
        count: totalEvent,
      },
      {
        key: "venue",
        originalKey: "venue",
        count: totalVenue,
      },
    ];
    return sendResponse(
      res,
      true,
      200,
      "Dashboard fetched successfully.",
      data
    );
  } catch (err) {
    logger.error(`superAdmin.controller.dashboard: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @function deleteProfile
 * @param {Object} req        - The HTTP request object.
 * @param {Object} res        - The HTTP response object.
 * @param {Function} next     - The next middleware function.
 * @returns {Promise<Boolean>}
 * @description               - Function to delete user account.
 */
exports.deleteProfile = async (req, res, next) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, true, 422, "User id required.");
    }

    validateMongoObjectId(req.params.id);
    await UserModel.findByIdAndUpdate(req.params.id, {
      $set: {
        isDelete: true,
        phone: req.params.id,
      },
    });
    return sendResponse(res, true, 200, "User deleted successfully.");
  } catch (err) {
    logger.error(`superAdmin.controller.deleteProfile: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @function deleteCourt
 * @param {Object} req        - The HTTP request object.
 * @param {Object} res        - The HTTP response object.
 * @param {Function} next     - The next middleware function.
 * @returns {Promise<Boolean>}
 * @description               - Handle delete courts by id get request
 */

exports.deleteCourt = async (req, res) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, true, 422, "Court id required.");
    }
    validateMongoObjectId(req.params.id);

    const court = await CourtModel.findById(req.params.id);

    if (!court) {
      return sendResponse(res, false, 404, "Bracket not found");
    }
    await CourtModel.findByIdAndUpdate(req.params.id, {
      $set: {
        isDelete: true,
      },
    });
    return sendResponse(res, true, 200, "Court Deleted Successfully!");
  } catch (err) {
    logger.error(`superAdmin.controller.deleteCourt: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @function changeStatus
 * @param {Object} req        - The HTTP request object.
 * @param {Object} res        - The HTTP response object.
 * @param {Function} next     - The next middleware function.
 * @returns {Promise<Boolean>}
 * @description               - Handle change user status.
 */

exports.changeStatus = async (req, res) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, true, 422, "User id required.");
    }

    await validateMongoObjectId(req.params.id);
    const profile = await ProfileModel.findById(req.params.id).lean();
    if (!profile) {
      return sendResponse(res, false, 404, "User not found");
    }
    const user = await UserModel.findById(profile.accountId).lean();

    let status = "";
    user.status == "active" ? (status = "inactive") : (status = "active");
    await UserModel.findByIdAndUpdate(user._id, {
      status,
    });
    return sendResponse(res, true, 200, "User status updated successfully.");
  } catch (err) {
    logger.error(`superAdmin.controller.changeStatus: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @function addUser
 * @param {Object} req        - The HTTP request object.
 * @param {Object} res        - The HTTP response object.
 * @param {Function} next     - The next middleware function.
 * @description               - Adds a new user to the system.
 * @returns {Promise<Object>} - A promise that resolves after processing the request.
 */
exports.addUser = async (req, res, next) => {
  try {
    if (req.validated.phone) {
      let checkIfAccountExist = await UserModel.findOne({
        phone: req.validated.phone,
        isDelete: false,
      });
      if (checkIfAccountExist) {
        return sendResponse(res, false, 422, "User already exist");
      }
    }

    const newUser = new UserModel(req.validated);
    const data = await newUser.save();
    req.validated.accountId = data._id;
    const profileData = await ProfileModel.create({ ...req.validated });
    await UserModel.findByIdAndUpdate(data._id, {
      $push: { profiles: profileData._id },
    });
    return sendResponse(res, true, 200, "User added successfully.", data);
  } catch (err) {
    logger.error(`superAdmin.controller.addUser: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @function                      - updateProfile
 * @param {Object} req            - The HTTP request object containing the user ID in req.params.id and updated profile data in req.validated.
 * @param {Object} res            - The HTTP response object.
 * @param {Function} next         - The next middleware function.
 * @description                   - Updates the profile of a user in the system.
 * @returns {Promise<Object>}     - A promise that resolves after processing the request.
 */

exports.updateProfile = async (req, res, next) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, true, 422, "User id required.");
    }

    await validateMongoObjectId(req.params.id);
    const isUpdated = await UserModel.findByIdAndUpdate(
      req.params.id,
      req.validated
    );
    return sendResponse(
      res,
      true,
      200,
      "User updated successfully.",
      isUpdated
    );
  } catch (err) {
    logger.error(`superAdmin.controller.updateProfile: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @async
 * @param {Object} req            - The HTTP request object.
 * @param {Object} res            - The HTTP response object.
 * @param {Function} next         - The next middleware function.
 * @description                   - Fetch all venues from database.
 * @returns {Promise<Array>}      - A promise that resolves after processing the request.
 */
exports.getVenues = async (req, res, next) => {
  try {
    const getVenues = await VenueModel.aggregate([
      {
        $match: {
          isDelete: false,
        },
      },
      makeLookup("courts", "courtId", "_id", "courtInfo"),
      {
        $group: {
          _id: "$_id",
          venueName: { $first: "$venueName" },
          courtId: { $first: "$courtId" },
          createdAt: { $first: "$createdAt" },
          venueAddress: { $first: "$venueAddress" },
          courtInfo: { $first: "$courtInfo" },
          ratings: {
            $push: "$courtInfo.courtRating",
          },
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $project: {
          _id: 1,
          venueName: 1,
          createdAt: 1,
          courtInfo: 1,
          totalCourts: { $size: "$courtId" },
          location: {
            $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
          },
          distance: { $ifNull: ["$distance", "3"] },
          ratings: { $arrayElemAt: ["$ratings", 0] },
          courtCost: { $literal: "red" },
          availabilityDays: { $literal: "10 days" },
        },
      },
    ]);
    let totalRecords = await VenueModel.countDocuments({ isDelete: false });
    return sendResponse(
      res,
      true,
      200,
      "User updated successfully.",
      getVenues,
      totalRecords
    );
  } catch (err) {
    logger.error(`superAdmin.controller.getVenues: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method addVenue
 * @param {string} venueName                Venue name
 * @param {objectId} courtId                Court Id to get court data
 * @param {string} defaultTimeIncrement     Time increment
 * @param {string} paymentTerms             Payment Terms
 * @param {string} days                     Days
 * @param {object} venueAddress             Venue address
 * @param {object} manager                  Manager
 * @param {object} scheduleManager          Schedule manager
 * @param {object} paymentManager           Payment manager
 * @param {object} facilityManager          Facility manager
 * @description                             Add Venue into the application
 * @returns {Promise<Object>}                A promise that resolves after processing the request.
 */

exports.addVenue = async (req, res, next) => {
  try {
    let newVenue = await new VenueModel({
      ...req.body,
      createdBy: req.user.id,
    });
    const saveVenue = await newVenue.save();
    return sendResponse(res, true, 200, "Venue added successfully.", saveVenue);
  } catch (error) {
    logger.error(`superAdmin.controller.addVenue: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @async
 * @function                        - activeTeams
 * @param {Object} req              - The HTTP request object containing query parameters for pagination and date range (req.query.limit, req.query.page, req.query.startOfRange, req.query.endOfRange).
 * @param {Object} res              - The HTTP response object.
 * @param {Function} next           - The next middleware function.
 * @description                     - Retrieves active teams and related information within a specified date range.
 * @returns {Promise<Array>}        - A promise that resolves after processing the request.
 */
exports.activeTeams = async (req, res, next) => {
  try {
    let limit = parseInt(req.query.limit);
    let page = parseInt(req.query.page);
    let skipData = limit * (page - 1);
    if (!req.query.startOfRange) {
      return sendResponse(res, false, 422, "Please select a start date.");
    }
    if (!req.query.endOfRange) {
      return sendResponse(res, false, 422, "Please select a end date.");
    }

    const startDate = req.query.startOfRange;
    const endDate = req.query.endOfRange;

    let currentDate = moment().format("YYYY-MM-DD");
    currentDate = new Date(currentDate);
    let teamRoleMatchAndProject = [
      {
        $match: {
          $and: [
            {
              updatedAt: {
                $gte: new Date(startDate),
              },
            },
            {
              updatedAt: {
                $lte: new Date(endDate),
              },
            },
          ],
        },
      },
      {
        $project: {
          role: 1,
          updatedAt: 1,
        },
      },
    ];

    let pipeline = [
      {
        $match: {
          $and: [
            {
              updatedAt: {
                $gte: new Date(startDate),
              },
            },
            {
              updatedAt: {
                $lte: new Date(endDate),
              },
            },
          ],
          selectedTeam: {
            $exists: true,
          },
        },
      },
      ...makeLookupUnwind("teams", "selectedTeam", "_id", "selectedTeam", {
        preserveNullAndEmptyArrays: false,
      }),
      {
        $group: {
          _id: "$selectedTeam._id",
          teamName: {
            $first: "$selectedTeam.name",
          },
          minGrade: {
            $first: "$selectedTeam.minGrade",
          },
          maxGrade: {
            $first: "$selectedTeam.maxGrade",
          },
          gender: {
            $first: "$selectedTeam.gender",
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "members",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                status: "Accepted",
              },
            },
          ],
        },
      },
      {
        $project: {
          teamName: 1,
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          members: 1,
          players: {
            $filter: {
              input: "$members",
              as: "reply",
              cond: {
                $eq: ["$$reply.role", "player"],
              },
            },
          },
          coaches: {
            $filter: {
              input: "$members",
              as: "reply",
              cond: {
                $or: [
                  {
                    $eq: ["$$reply.role", "coach"],
                  },
                  {
                    $eq: ["$$reply.role", "assistantCoach"],
                  },
                ],
              },
            },
          },
          supportingCast: {
            $filter: {
              input: "$members",
              as: "reply",
              cond: {
                $and: [
                  {
                    $ne: ["$$reply.role", "coach"],
                  },
                  {
                    $ne: ["$$reply.role", "assistantCoach"],
                  },
                  {
                    $ne: ["$$reply.role", "player"],
                  },
                ],
              },
            },
          },
        },
      },
      makeLookup("profiles", "players.profileId", "_id", "activePlayers", {
        pipeline: [...teamRoleMatchAndProject],
      }),
      makeLookup("profiles", "coaches.profileId", "_id", "activeCoaches", {
        pipeline: [...teamRoleMatchAndProject],
      }),
      makeLookup(
        "profiles",
        "supportingCast.profileId",
        "_id",
        "activeSupportingCast",
        {
          pipeline: [...teamRoleMatchAndProject],
        }
      ),
      makeLookup("schedulegames", "_id", "teams.teamid", "scheduleGames"),
      makeLookup("coachevents", "_id", "myTeam", "practiceGames", {
        pipeline: [
          {
            $match: {
              eventType: {
                $ne: "game",
              },
              isDeleted: false,
            },
          },
        ],
      }),
      {
        $project: {
          teamName: 1,
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          players: 1,
          coaches: 1,
          supportingCast: 1,
          activePlayers: 1,
          activeCoaches: 1,
          activeSupportingCast: 1,
          events: {
            $concatArrays: ["$practiceGames", "$scheduleGames"],
          },
        },
      },
      {
        $project: {
          teamName: 1,
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          players: 1,
          coaches: 1,
          supportingCast: 1,
          activePlayers: 1,
          activeCoaches: 1,
          activeSupportingCast: 1,
          futureEvents: {
            $filter: {
              input: "$events",
              as: "reply",
              cond: {
                $gte: ["$$reply.date", currentDate],
              },
            },
          },
          pastEvents: {
            $filter: {
              input: "$events",
              as: "reply",
              cond: {
                $lte: ["$$reply.date", currentDate],
              },
            },
          },
        },
      },
      {
        $project: {
          teamName: 1,
          minGrade: { $ifNull: ["$minGrade", ""] },
          maxGrade: { $ifNull: ["$maxGrade", ""] },
          gender: 1,
          players: { $size: "$players" },
          coaches: { $size: "$coaches" },
          supportingCast: { $size: "$supportingCast" },
          activePlayers: { $size: "$activePlayers" },
          activeCoaches: { $size: "$activeCoaches" },
          activeSupportingCast: { $size: "$activeSupportingCast" },
          futureEvents: { $size: "$futureEvents" },
          pastEvents: { $size: "$pastEvents" },
        },
      },
      {
        $setWindowFields: {
          output: {
            totalDoc: { $count: {} },
          },
        },
      },
    ];

    if (page) pipeline.push({ $skip: skipData });
    if (limit) pipeline.push({ $limit: limit });

    const data = await ProfileModel.aggregate(pipeline);
    let totalRecords = 0;
    if (data.length > 0) {
      totalRecords = data[0].totalDoc;
    }
    return sendResponse(
      res,
      true,
      200,
      "Data fetch successfully!",
      data,
      totalRecords
    );
  } catch (error) {
    logger.error(`superAdmin.controller.activeTeams: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @async
 * @function                        - getTeamsCountsForAdmin
 * @param {Object} req              - The request object.
 * @param {Object} res              - The response object.
 * @param {Function} next           - The next middleware function.
 * @description                     - Retrieves the counts of teams for an admin user based on specified conditions.
 * @returns {Promise<Array>}        - A promise that resolves when the teams counts are retrieved successfully.
 * @throws {Error}                  - If an error occurs while fetching teams counts.
 */
exports.getTeamsCountsForAdmin = async (req, res, next) => {
  try {
    const condition = {
      isDeleted: false,
    };
    const currentUser = await UserModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select(["createdBy", "organizationid", "isAdmin"]);

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let events = [];

    if (currentUser.isAdmin) {
      events = await EventModel.find({ isDeleted: false }).select("_id").lean();
    } else {
      events = await EventModel.find({
        organizationid: currentUser.organizationid,
      })
        .select("_id")
        .lean();
    }

    let eventIds = [];
    if (!req.query.event) {
      eventIds = events.map((x) => mongoose.Types.ObjectId(x._id));
      condition.event = { $in: eventIds };
    } else {
      eventIds = [mongoose.Types.ObjectId(req.query.event)];
      condition.event = { $in: eventIds };
    }
    req.query.division
      ? (condition.division = mongoose.Types.ObjectId(req.query.division))
      : {};
    let filter = {};
    req.query.gender
      ? (filter["divisionDetails.gender"] = {
          $regex: `^${req.query.gender}`,
        })
      : {};
    req.query.status ? (condition.status = req.query.status) : {};

    const team = await EventRegistration.aggregate([
      {
        $match: { ...condition },
      },
      makeLookup("teams", "team", "_id", "teamDetails"),
      makeLookup("schedulegames", "team", "teams.teamid", "scheduledgames", {
        pipeline: [
          {
            $match: {
              eventid: { $in: eventIds },
            },
          },
        ],
      }),
      {
        $addFields: {
          teamcount: {
            $toString: {
              $size: "$scheduledgames",
            },
          },
          minimumGamePerteam: {
            $toString: "$minimumGamePerteam",
          },
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                $arrayElemAt: ["$teamDetails", 0],
              },
              "$$ROOT",
            ],
          },
        },
      },
      makeLookup("teamroles", "team", "teamId", "players", {
        pipeline: [
          {
            $match: {
              status: "Accepted",
              role: "player",
            },
          },
        ],
      }),
      makeLookup("teamroles", "team", "teamId", "coaches", {
        pipeline: [
          {
            $match: {
              status: "Accepted",
              $or: [
                {
                  role: "coach",
                },
                {
                  role: "assistantCoach",
                },
              ],
            },
          },
        ],
      }),
      makeLookup("teamroles", "team", "teamId", "acceptedCoach", {
        pipeline: [
          {
            $match: {
              status: "Accepted",
              isDeleted: false,
              role: "coach",
            },
          },
        ],
      }),
      {
        $addFields: {
          coachDetails: { $arrayElemAt: ["$acceptedCoach", 0] },
        },
      },
      makeLookup("profiles", "coachDetails.profileId", "_id", "coachData"),
      {
        $addFields: {
          coachData: { $arrayElemAt: ["$coachData", 0] },
        },
      },
      makeLookup("events", "event", "_id", "result"),
      makeLookup("divisions", "division", "_id", "divisionDetails"),
      {
        $match: { ...filter },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coaches.profileId",
          foreignField: "_id",
          as: "coachArr",
        },
      },
      {
        $addFields: {
          coach: { $arrayElemAt: ["$coachArr", 0] },
        },
      },
      {
        $unwind: {
          path: "$divisionDetails",
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "createdBy",
          foreignField: "_id",
          as: "registeredByDetail",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
              },
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                name: { $concat: ["$firstName", " ", "$lastName"] },
                phone: "$accountData.phone",
                email: { $ifNull: ["$email", "$accountData.email"] },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$registeredByDetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: { createdBy: "$createdBy", teamId: "$team" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$profileId", "$$createdBy"],
                    },
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                role: 1,
              },
            },
          ],
          as: "registeredByTeamRoles",
        },
      },
      {
        $project: {
          name: { $ifNull: ["$teamNameOnTournaments", "$name"] },
          registeredByTeamRoles: 1,
          registeredByDetail: 1,
          lowerName: {
            $toLower: {
              // to ensure case insensitive sorting
              $ifNull: ["$teamNameOnTournaments", "$name"],
            },
          },
          players: {
            $size: { $ifNull: ["$players", []] },
          },
          coaches: {
            $size: { $ifNull: ["$coaches", []] },
          },
          startDate: "$result.startDate",
          eventName: "$result.name",
          divisionName: {
            $ifNull: ["$divisionDetails.divisionName", ""],
          },
          gender: {
            $ifNull: ["$divisionDetails.gender", ""],
          },
          status: 1,
          paid: 1,
          blockoutDates: 1,
          abbr: 1,
          logo: {
            $ifNull: ["$logo", ""],
          },
          paidDate: {
            $ifNull: ["$paidDate", ""],
          },
          teamId: "$team",
          divisionId: "$division",
          coachName: {
            $ifNull: [
              { $concat: ["$coachData.firstName", " ", "$coachData.lastName"] },
              "No coach",
            ],
          },
          coachId: {
            $ifNull: ["$coachData._id", ""],
          },
          paymentOption: 1,
          paymentNotes: 1,
          paymentReportedDate: { $ifNull: ["$paymentReportedDate", ""] },
          payment: 1,
          city: {
            $ifNull: ["$address.city", ""],
          },
          mailedDate: { $ifNull: ["$mailedDate", ""] },
          checkNumber: { $ifNull: ["$checkNumber", ""] },
          paymentVerifiedDate: { $ifNull: ["$paidDate", ""] },
          mailingAddress: { $ifNull: ["$mailingAddress", {}] },
          venmoUsername: { $ifNull: ["$venmoUsername", ""] },
          teamCount: {
            $concat: ["$teamcount", "/", "$minimumGamePerteam"],
          },
          orgname: "$name",
        },
      },
      {
        $sort: {
          lowerName: 1,
        },
      },
    ]);

    const total = team.length;
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      team,
      total
    );
  } catch (error) {
    logger.error(
      `superAdmin.controller.getTeamsCountsForAdmin: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method addContent
 * @param {string} contentName             Heading of content
 * @param {string} slug                    Content slug which will be handled as (-) separated content name
 * @description                            Add Support Content
 * @returns {Object}
 */
exports.addContent = async (req, res) => {
  try {
    let isSameContentExists = await SupportContentModel.findOne({
      contentName: req.validated.contentName,
      isDelete: false,
    }).lean();
    if (isSameContentExists) {
      return sendResponse(
        res,
        true,
        400,
        "Content Name already exists, Please create another one."
      );
    }

    let isSlugExists = await SupportContentModel.findOne({
      slug: req.validated.slug,
      isDelete: false,
    }).lean();
    if (isSlugExists) {
      return sendResponse(
        res,
        true,
        400,
        "Url of content already exists, Please create another one."
      );
    }

    let newContent = await new SupportContentModel({
      ...req.validated,
      createdBy: req.user.id,
    });
    const saveContent = await newContent.save();

    return sendResponse(
      res,
      true,
      200,
      "Content Added Successfully",
      saveContent
    );
  } catch (error) {
    logger.error("superAdmin.controller.addContent internal error:", { error });
    throw new Error("Add Content Api error");
  }
};

/**
 * @method updateContent
 * @param {string} contentName             Heading of content
 * @param {objectId} id                    Mongo ObjectId of the content saved in DB
 * @param {string} htmlContent             Html content of editor
 * @description                            Update Support Content
 * @returns {Object}
 */
exports.updateContent = async (req, res) => {
  try {
    let isSameContentExists = await SupportContentModel.findOne({
      contentName: req.validated.contentName,
      isDelete: false,
    }).lean();

    if (
      isSameContentExists &&
      isSameContentExists._id.toString() != req.params.id.toString()
    ) {
      return sendResponse(
        res,
        true,
        400,
        "Content Name already exists, Please create another one."
      );
    }

    let isContentUpdated = await SupportContentModel.findByIdAndUpdate(
      req.params.id,
      {
        $set: req.validated,
      },
      { new: true }
    ).lean();
    return sendResponse(
      res,
      true,
      200,
      "Content updated successfully.",
      isContentUpdated
    );
  } catch (error) {
    logger.error("superAdmin.controller.updateContent internal error:", {
      error,
    });
    throw new Error("Update Content Api error");
  }
};

/**
 * @method getAllContent
 * @description                        Return all support content based on pagination
 * @returns {Array}
 */
exports.getAllContent = async (req, res) => {
  try {
    let limit = parseInt(req.query.limit);
    let page = parseInt(req.query.page);
    let skipData = limit * (page - 1);

    let getContents = await SupportContentModel.find({ isDelete: false })
      .lean()
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skipData);
    // Add Web App Url in slug
    getContents.forEach((content) => {
      content.url = `${FRONTEND_APP_URL}/support/${content.slug}`;
    });
    let totalRecords = await SupportContentModel.countDocuments({
      isDelete: false,
    });
    return sendResponse(
      res,
      true,
      200,
      "User fetched successfully.",
      getContents,
      totalRecords
    );
  } catch (error) {
    logger.error("superAdmin.controller.getAllContent internal error:", {
      error,
    });
    throw new Error("Get All Content Api error");
  }
};

/**
 * @method getContentBySlug
 * @description                        get content by slug (URL)
 * @returns {Object}
 */
exports.getContentBySlug = async (req, res) => {
  try {
    if (!req.params.slug) {
      return sendResponse(res, true, 404, "Please provide slug.");
    }

    let isSlugFound = await SupportContentModel.findOne({
      slug: req.params.slug,
      isDelete: false,
    }).lean();

    if (!isSlugFound) {
      return sendResponse(res, true, 400, "Content Not Found.");
    }
    isSlugFound.url = `${FRONTEND_APP_URL}/support/${isSlugFound.slug}`;
    return sendResponse(
      res,
      true,
      200,
      "User fetched successfully.",
      isSlugFound,
      1
    );
  } catch (error) {
    logger.error("superAdmin.controller.getContentBySlug internal error:", {
      error,
    });
    throw new Error("Get Content by Slug Api error");
  }
};

/**
 * @method deleteContentById
 * @param {objectId} id     Content Id  to delete
 * @description             Delete Content by ObjectId
 * @returns {Object}
 */

exports.deleteContentById = async (req, res) => {
  try {
    const contentId = req.params.id;
    if (!contentId) {
      return sendResponse(res, true, 404, "Please provide contentId.");
    }
    await validateMongoObjectId(contentId);
    const getContent = await SupportContentModel.findOne({
      _id: contentId,
      isDelete: false,
    }).lean();
    if (!getContent) {
      return sendResponse(res, true, 404, "Content not found");
    }
    await SupportContentModel.updateOne(
      { _id: contentId },
      {
        $set: {
          isDelete: true,
        },
      }
    );
    return sendResponse(res, true, 200, "Content deleted successfully.");
  } catch (error) {
    logger.error("superAdmin.controller.getContentBySlug internal error:", {
      error,
    });
    throw new Error("Delete Content by Slug Api error");
  }
};
