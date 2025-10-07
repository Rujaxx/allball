// Libraries and Helpers
const { mongoose, isValidObjectId } = require("mongoose");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const { sendSms } = require("../../utils/twilio.util");
const { utcToZonedTime } = require("date-fns-tz");
const moment = require("moment");
const logger = require("../../../../app-config/utills/winston.util");
const FcmNotification = require("../../helpers/fcmNotification");
const firebaseDynamicLink = require("../../helpers/firebaseDynamicLink");
const {
  getUserRatingLookup,
  getUserAllBallGameCondition,
} = require("../../../common/modules/userDetails/userDetails-helper");
const ScheduleGameRSVP = require("./scheduleGameStaffRSVP");
const { validateMongoObjectId } = require("../../validationSchema/rules");
const {
  indexById,
  indexByProperty,
} = require("../../../common/helpers/dict-utils");
const {
  calcGeodistanceLonLat,
} = require("../../../common/helpers/geodistance");
const {
  getMongoTimeConvertFunction,
} = require("../../../common/invites/invite-helpers");
const {
  lookupCalendarHistoryScoresStages,
} = require("../../../common/calendar/calendar-helpers");
const {
  teamRegisteredName,
  projectTeamRegisteredName,
} = require("../../helpers/teamRegisteredName.helper");
// Constants
const STAFF_DATA = require("../../seeder/staff.seeder");
const { LIMIT } = require("../../config/pagination.config");
const { GAME_STAFF_ROLES } = require("../../config/constants");
const {
  addBracketFieldsToGames,
  lookupBracketStages,
} = require("../../../common/modules/brackets/bracketLookups");
const {
  scheduleGamesModelExhibitionFields,
  scheduleGamesModelPlaceholderFields,
  scheduleGamesModelTournamentsFields,
} = require("../schedulegames/schedulegames-model-helpers");
const {
  makeGroupFirst,
  makeSimpleProject,
} = require("../../../common/helpers/mongo-utils");
const {
  checkAvailability,
  addOneDayToDate,
} = require("../../helpers/dateTime.helper");
const {
  staffShiftCounts,
  staffLevelPipeline,
} = require("../../helpers/staff.helper");
// Database Models
const UserModel = require("../userAuth/user.model");
const ProfileModel = require("../profile/profile.modal");
const EventModel = require("../event/event.model").default;
const StaffModel = require("./staff.model");
const StaffInvite = require("./staffInvite.model");
const PaymentOverrideModel = require("./paymentOverride.model");
const paymentOverride = require("./paymentOverride.model");
const EventInvite = require("./eventInvite.model");
const TeamModel = require("../teams/team.model").default;
const TeamInviteModel = require("../teams/teamRole.model").default;
const StaffPay = require("../staff/staffPay.model");
const PayementOverridesModel = require("./paymentOverride.model");
const StaffLevelModel = require("./staff.model");
const schedulegamesModel =
  require("../schedulegames/schedulegames.model").default;
const StaffPayModel = require("./staffPay.model");
const TeamRoleModel = require("../teams/teamRole.model").default;
const NotificationPreference = require("../notificationPreferences/notificationPreferences.model");
const StaffShiftModel = require("./staffShift.model").default;
const StaffShiftRsvpModel = require("./staffShiftRsvp.model").default;
const Availability = require("../availability/availability.model");

/**
 * @method seederSaveStaffData
 * @description Save staff into application
 * @returns {Object}
 */

exports.seederSaveStaffData = async (req, res) => {
  try {
    const staffData = await StaffModel.countDocuments();
    if (staffData == 0) {
      await StaffModel.create(STAFF_DATA);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * Description: get all refrees
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getAllReferees = async (req, res, next) => {
  try {
    let query;
    query = UserModel.find({
      isDelete: "false",
      status: "active",
      role: "gameStaff",
    }).lean();

    // Sort
    if (req.query.sort) {
      const sortBy = req.query.sort.split(",").join(" ");
      query = query.sort(sortBy);
    } else {
      query = query.sort("-createdAt");
    }

    //search by name query
    if (req.query.name != null && req.query.name != "") {
      query = query.regex("name", new RegExp(req.query.name, "i"));
    }

    // Pagination
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 500;
    const startIndex = (page - 1) * limit;
    const total = await UserModel.countDocuments();

    query = query.skip(startIndex).limit(limit);

    // Executing query
    const referees = await query;

    return sendResponse(res, true, 200, "Staff found successfully.", {
      referees,
      total,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get team by id
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getReferee = async (req, res, next) => {
  try {
    let loggedInUser = await UserModel.findById(req.user.id).select([
      "organizationid",
    ]);

    let result = await ProfileModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(req.validated.id),
        },
      },
      {
        $lookup: {
          from: "staffs",
          localField: "_id",
          foreignField: "user",
          as: "staffLevelDetail",
          pipeline: [
            {
              $match: {
                type: "referee",
                organizationid: mongoose.Types.ObjectId(
                  loggedInUser.organizationid
                ), //added to kept staff level organization wise
              },
            },
            {
              $project: {
                level: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffLevelDetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: { userId: "$_id" },
          pipeline: [
            {
              $lookup: {
                from: "schedulegames",
                let: {
                  scheduleDate: "$scheduleDate",
                  eventId: "$eventid",
                  staffRequirementId: "$staffRequirementId",
                },
                as: "gameData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$date", "$$scheduleDate"],
                          },
                          {
                            $eq: ["$eventid", "$$eventId"],
                          },
                          {
                            $eq: ["$status", "published"],
                          },
                          {
                            $eq: [
                              "$staffRequirementdetail",
                              "$$staffRequirementId",
                            ],
                          },
                        ],
                      },
                    },
                  },
                  // {
                  //   $group: {
                  //     _id: {
                  //       eventid: "$eventid",
                  //       date: "$date",
                  //     },
                  //   },
                  // },
                ],
              },
            },
            {
              $unwind: {
                path: "$gameData",
                preserveNullAndEmptyArrays: false,
              },
            },
            { $match: { gameData: { $ne: [] } } },
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffId", "$$userId"],
                    },
                    {
                      $eq: ["$gameStatus", "published"],
                    },
                    {
                      $eq: ["$status", "Going"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                ],
              },
            },
            { $match: { eventData: { $ne: [] } } },
          ],
          as: "myGames",
        },
      },
      {
        $lookup: {
          from: "gamersvps",
          let: { userId: "$_id" },
          pipeline: [
            {
              $lookup: {
                from: "schedulegames",
                let: {
                  scheduleDate: "$scheduleDate",
                  eventId: "$eventid",
                  staffRequirementId: "$staffRequirementId",
                },
                as: "gameData",
                pipeline: [
                  // {
                  //   $match: {
                  //     date: {
                  //       $gte: new Date(
                  //         updatedDate.toISOString().split("T")[0] + "z"
                  //       ),
                  //     },
                  //   },
                  // },
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$date", "$$scheduleDate"],
                          },
                          {
                            $eq: ["$eventid", "$$eventId"],
                          },
                          {
                            $eq: ["$status", "published"],
                          },
                          {
                            $eq: [
                              "$staffRequirementdetail",
                              "$$staffRequirementId",
                            ],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "events",
                      localField: "eventid",
                      foreignField: "_id",
                      as: "event",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $eq: [
                                "$organizationid",
                                mongoose.Types.ObjectId(
                                  loggedInUser.organizationid
                                ),
                              ],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$event",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  // {
                  //   $group: {
                  //     _id: {
                  //       eventid: "$eventid",
                  //       date: "$date",
                  //     },
                  //   },
                  // },
                ],
              },
            },
            {
              $unwind: {
                path: "$gameData",
                preserveNullAndEmptyArrays: false,
              },
            },
            { $match: { gameData: { $ne: [] } } },
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$staffId", "$$userId"],
                    },
                    {
                      $eq: ["$gameStatus", "published"],
                    },
                    {
                      $or: [
                        {
                          $eq: ["$status", "Going"],
                        },
                        {
                          $eq: ["$status", "Maybe"],
                        },
                      ],
                    },
                  ],
                },
              },
            },
          ],
          as: "totalGamesScheduled",
        },
      },
      ...getUserRatingLookup(),
      {
        $lookup: {
          from: "users",
          localField: "accountId",
          foreignField: "_id",
          as: "accountData",
          pipeline: [
            {
              $project: {
                phone: 1,
              },
            },
          ],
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
          name: { $ifNull: ["$name", ""] },
          email: { $ifNull: ["$email", ""] },
          phone: { $ifNull: ["$accountData.phone", ""] },
          profileImage: { $ifNull: ["$profileImage", ""] },
          address: {
            $ifNull: [
              {
                $concat: [
                  "$mailingAddress.street",
                  ",",
                  "$mailingAddress.city",
                  ",",
                  "$mailingAddress.state",
                  ",",
                  "$mailingAddress.zip",
                ],
              },
              "",
            ],
          },
          totalGames: {
            $size: { $ifNull: ["$myGames", []] },
          },
          totalGamesScheduled: {
            $size: { $ifNull: ["$totalGamesScheduled", []] },
          },
          callRating: {
            $round: [{ $ifNull: ["$callQuantity", 0] }, 2],
          },
          professionalRating: {
            $round: [{ $ifNull: ["$professionalism", 0] }, 2],
          },
          trainingLevel: {
            $ifNull: ["$staffLevelDetail.level", 0],
          },
          rating: {
            $round: [
              {
                $divide: [
                  {
                    $sum: ["$callQuantity", "$professionalism"],
                  },
                  2,
                ],
              },
              2,
            ],
          },
          status: 1,
          eligible: {
            $literal: "yes",
          },
          createdAt: 1,
        },
      },
    ]);

    if (result.length < 1) {
      return sendResponse(res, false, 404, "Staff not found.");
    }

    let gameDetails = await ScheduleGameRSVP.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: [mongoose.Types.ObjectId(req.validated.id), "$staffId"],
              },
              // { query ask to from David either we need to show game data when status is going or published
              //   $or: [
              //     {
              //       $eq: ["$status", "Going"],
              //     },
              //     {
              //       $eq: ["$status", "Maybe"],
              //     },
              //   ],
              // },
              {
                $eq: ["$status", "Going"],
              },
              {
                $eq: ["$gameStatus", "published"],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "staffId",
          foreignField: "_id",
          as: "userData",
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          let: {
            scheduleDate: "$scheduleDate",
            eventId: "$eventid",
            staffRequirementId: "$staffRequirementId",
          },
          as: "gameData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$date", "$$scheduleDate"],
                    },
                    {
                      $eq: ["$eventid", "$$eventId"],
                    },
                    {
                      $eq: ["$status", "published"],
                    },
                    {
                      $eq: ["$staffRequirementdetail", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "staffpays",
                let: {
                  // scheduleDate: "$date",
                  // eventId: "$eventid",
                  // organizationid: "$organizationid",
                  gameId: "$_id",
                },
                as: "staffPayData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: [
                              "$staffId",
                              mongoose.Types.ObjectId(req.validated.id),
                            ],
                          },
                          {
                            $eq: ["$gameId", "$$gameId"],
                          },
                          // {
                          //   $eq: ["$isPaid", true],
                          // },
                          // {
                          //   $eq: ["$scheduleDate", "$$scheduleDate"],
                          // },
                          // {
                          //   $eq: ["$eventId", "$$eventId"],
                          // },
                        ],
                      },
                    },
                  },
                  {
                    $addFields: {
                      TotalPay: {
                        $add: ["$pay", "$bonus"],
                      },
                    },
                  },
                  {
                    $project: {
                      paymentDate: 1,
                      TotalPay: 1,
                      deduction: 1,
                      isPaid: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$staffPayData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      logo: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "venues",
                localField: "venueid",
                foreignField: "_id",
                as: "venueData",
                pipeline: [
                  {
                    $project: {
                      venueName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$venueData",
              },
            },
            {
              $lookup: {
                from: "teams",
                localField: "teams.teamid",
                foreignField: "_id",
                as: "teamData",
                pipeline: [
                  {
                    $project: {
                      name: 1,
                      logo: 1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                homeTeam: {
                  $first: "$teamData.name",
                },
              },
            },
            {
              $addFields: {
                homeTeamLogo: {
                  $first: "$teamData.logo",
                },
              },
            },
            {
              $addFields: {
                homeTeamScore: {
                  $first: "$teams.score",
                },
              },
            },
            {
              $addFields: {
                opponentTeam: {
                  $last: "$teamData.name",
                },
              },
            },
            {
              $addFields: {
                opponentTeamScore: {
                  $last: "$teams.score",
                },
              },
            },
            {
              $addFields: {
                opponentTeamLogo: {
                  $last: "$teamData.logo",
                },
              },
            },
            {
              $project: {
                venueData: 1,
                eventData: 1,
                date: 1,
                startTimestamp: 1,
                timestampDate: 1,
                timeslot: 1,
                homeTeam: 1,
                homeTeamLogo: 1,
                opponentTeam: 1,
                opponentTeamLogo: 1,
                homeTeamScore: 1,
                opponentTeamScore: 1,
                staffPayData: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$gameData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          homeTeam: "$gameData.homeTeam",
          homeTeamLogo: "$gameData.homeTeamLogo",
          opponentTeam: "$gameData.opponentTeam",
          opponentTeamLogo: "$gameData.opponentTeamLogo",
          result: {
            $concat: [
              {
                $toString: "$gameData.homeTeamScore",
              },
              " : ",
              {
                $toString: "$gameData.opponentTeamScore",
              },
            ],
          },
          rating: {
            $round: [
              {
                $divide: [
                  {
                    $sum: [
                      "$userData.callQantityAvgRating",
                      "$userData.professionalismAvgRating",
                    ],
                  },
                  2,
                ],
              },
              2,
            ],
          },
          eventName: "$gameData.eventData.name",
          gameTeam: {
            $concat: ["$gameData.homeTeam", " vs ", "$gameData.opponentTeam"],
          },
          venueName: "$gameData.venueData.venueName",
          datePaid: { $ifNull: ["$gameData.staffPayData.paymentDate", "-"] },
          earned: {
            $cond: {
              if: {
                $eq: ["$gameData.staffPayData.isPaid", true],
              },
              then: {
                $subtract: [
                  "$gameData.staffPayData.TotalPay",
                  "$gameData.staffPayData.deduction",
                ],
              },
              else: "-",
            },
          },
          startTimestamp: "$gameData.startTimestamp",
          timestampDate: "$gameData.timestampDate",
          time: "$gameData.timeslot",
          createdAt: { $ifNull: ["$gameData.date", "-"] },
        },
      },
    ]);

    const paymentOverrides = await paymentOverride.aggregate([
      {
        $match: {
          staffId: mongoose.Types.ObjectId(req.validated.id),
          organizationid: mongoose.Types.ObjectId(loggedInUser.organizationid),
        },
      },
      {
        $project: {
          _id: 1,
          staffId: 1,
          type: 1,
          startDate: 1,
          endDate: 1,
          amount: 1,
          description: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ]);

    let data = {
      data: result[0],
      gameDetails: gameDetails,
      payemtOverrides: paymentOverrides,
    };

    return sendResponse(res, true, 200, "Staff found successfully.", data);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: delete team by id
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.deleteReferee = async (req, res, next) => {
  try {
    const { id } = req.validated;
    const refree = await UserModel.findById(id);
    if (!refree) {
      return sendResponse(res, false, 404, "Staff not found.");
    }

    const update = await UserModel.findByIdAndUpdate(
      id,
      {
        isDelete: true,
        active: false,
      },
      { new: true, runValidators: true }
    );

    return sendResponse(res, true, 200, "Staff deleted successfully.", {
      update,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get all refrees
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getStaffCounts = async (req, res, next) => {
  try {
    let condition = {};
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    req.query.type
      ? (condition = {
          $or: [
            {
              staffTypes: { $in: [req.query.type] },
            },
            {
              type: req.query.type,
            },
          ],
        })
      : {};
    req.query.level ? (condition.level = parseInt(req.query.level)) : {};
    req.query.tab ? (condition.ishired = true) : {};
    if (typeof req.query.ishired == "string") {
      if (req.query.ishired == "true") {
        condition.ishired = true;
      } else {
        condition.ishired = false;
      }
    }
    let loggedInUser = await UserModel.findById(req.user.id).select([
      "organizationid",
    ]);
    let result;

    let findTeamRoles = await TeamModel.aggregate([
      {
        $match: {
          organizationid: loggedInUser.organizationid,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "result",
          pipeline: [
            {
              $match: {
                profileId: { $exists: true },
              },
            },
            {
              $project: {
                profileId: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: "$result",
      },
      {
        $project: {
          _id: "$result.profileId",
        },
      },
    ]);

    let profileIds = findTeamRoles.map((x) => x._id);

    if (req.query.eventId) {
      req.query.rating
        ? (condition.rating = {
            $gte: parseFloat(req.query.rating),
            $lt: parseFloat(++req.query.rating),
          })
        : {};

      req.query.rsvp ? (condition.rsvp = req.query.rsvp) : {};
      let event = await EventModel.findById(req.query.eventId);
      let eventCoordinates = event.location.coordinates
        ? event.location.coordinates
        : [0, 0];

      let obj = {
        $geoNear: {
          near: { type: "Point", coordinates: eventCoordinates },
          distanceField: "distance",
          includeLocs: "location",
          distanceMultiplier: 0.00062137,
          spherical: true,
        },
      };

      if (req.query.distance) {
        obj = {
          $geoNear: {
            near: { type: "Point", coordinates: eventCoordinates }, // comented becouse gameStaff role usrs not comming
            distanceField: "distance",
            includeLocs: "location",
            maxDistance: parseInt(req.query.distance * 1609.34), // miles to meter
            distanceMultiplier: 0.00062137,
            spherical: true,
          },
        };
      }
      result = await ProfileModel.aggregate([
        obj,
        {
          $match: { isDelete: false, _id: { $in: profileIds } },
        },
        {
          $lookup: {
            from: "eventinvites",
            localField: "_id",
            foreignField: "staffId",
            as: "staffInvite",
            pipeline: [
              {
                $match: {
                  eventId: mongoose.Types.ObjectId(req.query.eventId),
                },
              },
              {
                $project: {
                  rsvp: 1,
                  type: 1,
                  eventId: 1,
                  ishired: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$staffInvite",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            as: "totalCompletedGames",
            pipeline: [
              {
                $lookup: {
                  from: "schedulegames",
                  let: {
                    scheduleDate: "$scheduleDate",
                    eventId: "$eventid",
                    staffRequirementId: "$staffRequirementId",
                  },
                  as: "gameData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$date", "$$scheduleDate"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: ["$isGameCompleted", true],
                            },
                            {
                              $eq: [
                                "$staffRequirementdetail",
                                "$$staffRequirementId",
                              ],
                            },
                            {
                              $eq: [
                                "$eventid",
                                mongoose.Types.ObjectId(req.query.eventId),
                              ],
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$gameData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      // {
                      //   $eq: ["$status", "Going"],
                      // },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $eq: [
                            "$organizationid",
                            mongoose.Types.ObjectId(
                              loggedInUser.organizationid
                            ),
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              { $match: { eventData: { $ne: [] } } },
            ],
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            as: "totalPaidGames",
            pipeline: [
              {
                $lookup: {
                  from: "schedulegames",
                  let: {
                    scheduleDate: "$scheduleDate",
                    eventId: "$eventid",
                    staffRequirementId: "$staffRequirementId",
                  },
                  as: "gameData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$date", "$$scheduleDate"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: [
                                "$staffRequirementdetail",
                                "$$staffRequirementId",
                              ],
                            },
                            {
                              $eq: [
                                "$eventid",
                                mongoose.Types.ObjectId(req.query.eventId),
                              ],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $lookup: {
                        from: "staffpays",
                        localField: "_id",
                        foreignField: "gameId",
                        as: "paidGames",
                        pipeline: [
                          {
                            $match: {
                              isPaid: true,
                            },
                          },
                        ],
                      },
                    },
                    {
                      $unwind: {
                        path: "$paidGames",
                        preserveNullAndEmptyArrays: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$gameData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      {
                        $eq: ["$status", "Going"],
                      },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $eq: [
                            "$organizationid",
                            mongoose.Types.ObjectId(
                              loggedInUser.organizationid
                            ),
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              { $match: { eventData: { $ne: [] } } },
            ],
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            as: "myGames",
            pipeline: [
              {
                $lookup: {
                  from: "schedulegames",
                  let: {
                    scheduleDate: "$scheduleDate",
                    eventId: "$eventid",
                    staffRequirementId: "$staffRequirementId",
                  },
                  as: "gameData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$date", "$$scheduleDate"],
                            },
                            {
                              $eq: ["$eventid", "$$eventId"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: [
                                "$staffRequirementdetail",
                                "$$staffRequirementId",
                              ],
                            },
                          ],
                        },
                      },
                    },
                    // {
                    //   $group: {
                    //     _id: {
                    //       eventid: "$eventid",
                    //       date: "$date",
                    //     },
                    //   },
                    // },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$gameData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      {
                        $eq: ["$status", "Going"],
                      },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $eq: [
                            "$organizationid",
                            mongoose.Types.ObjectId(
                              loggedInUser.organizationid
                            ),
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              { $match: { eventData: { $ne: [] } } },
            ],
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            as: "myEventStaffScheduleGames",
            pipeline: [
              {
                $lookup: {
                  from: "schedulegames",
                  let: {
                    scheduleDate: "$scheduleDate",
                    eventId: "$eventid",
                    staffRequirementId: "$staffRequirementId",
                  },
                  as: "gameData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$date", "$$scheduleDate"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: [
                                "$staffRequirementdetail",
                                "$$staffRequirementId",
                              ],
                            },
                            {
                              $eq: [
                                "$eventid",
                                mongoose.Types.ObjectId(req.query.eventId),
                              ],
                            },
                          ],
                        },
                      },
                    },
                    // {
                    //   $group: {
                    //     _id: {
                    //       eventid: "$eventid",
                    //       date: "$date",
                    //     },
                    //   },
                    // },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$gameData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      // {
                      //   $eq: ["$status", "Going"],
                      // },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $eq: [
                            "$organizationid",
                            mongoose.Types.ObjectId(
                              loggedInUser.organizationid
                            ),
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              { $match: { eventData: { $ne: [] } } },
            ],
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            pipeline: [
              ...getUserAllBallGameCondition(),
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      // {
                      //   $eq: ["$status", "Going"],
                      // },
                    ],
                  },
                },
              },
            ],
            as: "allBallGames",
          },
        },
        {
          $lookup: {
            from: "staffs",
            localField: "_id",
            foreignField: "user",
            as: "staffLevelDetail",
            pipeline: [
              {
                $match: {
                  type: "referee",
                  organizationid: mongoose.Types.ObjectId(
                    loggedInUser.organizationid
                  ), //added to kept staff level organization wise
                },
              },
              {
                $project: {
                  level: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$staffLevelDetail",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "teams",
            let: { userId: "$_id" },
            as: "orgTeam",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: [
                      "$organizationid",
                      mongoose.Types.ObjectId(loggedInUser.organizationid),
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "teamId",
                  as: "orgTeamInvite",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$profileId", "$$userId"],
                            },
                            // {
                            //   $eq: ["$status", "Accepted"],   // trello -ticket 420 potential staff requirement
                            // },
                          ],
                        },
                      },
                    },
                    {
                      $group: {
                        _id: {
                          profileId: "$profileId",
                        },
                        status: {
                          $first: "$status",
                        },
                        role: {
                          $first: "$role",
                        },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$orgTeamInvite",
                  preserveNullAndEmptyArrays: false,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$orgTeam",
            preserveNullAndEmptyArrays: false,
          },
        },
        ...getUserRatingLookup(),
        {
          $project: {
            // staffInvite: 1,
            name: { $concat: ["$firstName", " ", "$lastName"] },
            type: {
              $ifNull: ["$staffInvite.type", ""],
            },
            totalGames: {
              $size: { $ifNull: ["$allBallGames", []] },
            },
            totalHoopGames: {
              $size: { $ifNull: ["$allBallGames", []] },
            },
            myGames: {
              $size: { $ifNull: ["$myGames", []] },
            },
            level: {
              $ifNull: ["$staffLevelDetail.level", 1],
            },
            rating: {
              $round: [
                {
                  $divide: [
                    {
                      $sum: ["$callQuantity", "$professionalism"],
                    },
                    2,
                  ],
                },
                2,
              ],
            },
            // rating: {
            //   $round: [{ $ifNull: ["$professionalismAvgRating", 0] }, 2],
            // },
            distance: {
              $cond: {
                if: {
                  $in: [33.924, { $ifNull: ["$location", [33.924]] }],
                },
                then: "-",
                else: {
                  $round: ["$distance", 1],
                },
              },
            },
            coachRating: {
              $round: [{ $ifNull: ["$callQantityAvgRating", 0] }, 2],
            },
            status: {
              $ifNull: ["$orgTeam.orgTeamInvite.status", "notInvited"],
            },
            rsvp: {
              $ifNull: ["$staffInvite.rsvp", "notInvited"],
            },
            eventStatus: {
              $literal: "true",
            },
            createdAt: 1,
            profileImage: { $ifNull: ["$profileImage", ""] },
            ishired: {
              $ifNull: ["$staffInvite.ishired", false],
            },
            completedGames: {
              $size: { $ifNull: ["$totalCompletedGames", []] },
            },
            totalPaidGames: {
              $size: { $ifNull: ["$totalPaidGames", []] },
            },
            myEventStaffScheduleGames: {
              $size: { $ifNull: ["$myEventStaffScheduleGames", []] },
            },
          },
        },
        {
          $unionWith: {
            coll: "teams",
            pipeline: [
              {
                $match: {
                  organizationid: mongoose.Types.ObjectId(
                    loggedInUser.organizationid
                  ),
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "teamId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        profileId: null,
                      },
                    },
                    {
                      $project: {
                        mobileNumber: 1,
                        role: 1,
                        status: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $lookup: {
                  from: "eventinvites",
                  localField: "teamRole.mobileNumber",
                  foreignField: "phone",
                  as: "staffInvite",
                  pipeline: [
                    {
                      $match: {
                        eventId: mongoose.Types.ObjectId(req.query.eventId),
                      },
                    },
                    {
                      $project: {
                        rsvp: 1,
                        type: 1,
                        eventId: 1,
                        ishired: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$staffInvite",
                  preserveNullAndEmptyArrays: true,
                },
              },
              {
                $project: {
                  _id: "$teamRole._id",
                  name: "$teamRole.mobileNumber",
                  type: {
                    $ifNull: ["$teamRole.role", ""],
                  },
                  staffTypes: {
                    $ifNull: ["$staffInvite.staffTypes", []],
                  },
                  totalGames: {
                    $size: {
                      $ifNull: ["$allBallGames", []],
                    },
                  },
                  totalHoopGames: {
                    $size: {
                      $ifNull: ["$allBallGames", []],
                    },
                  },
                  myGames: {
                    $size: {
                      $ifNull: ["$myGames", []],
                    },
                  },
                  level: {
                    $ifNull: ["$staffLevelDetail.level", 1],
                  },
                  rating: {
                    $round: [
                      {
                        $divide: [
                          {
                            $sum: [
                              "$callQantityAvgRating",
                              "$professionalismAvgRating",
                            ],
                          },
                          2,
                        ],
                      },
                      2,
                    ],
                  },
                  // rating: {
                  //   $round: [{ $ifNull: ["$professionalismAvgRating", 0] }, 2],
                  // },
                  distance: {
                    $literal: "-",
                  },
                  coachRating: {
                    $round: [
                      {
                        $ifNull: ["$callQantityAvgRating", 0],
                      },
                      2,
                    ],
                  },
                  status: {
                    $ifNull: ["$teamRole.status", "notInvited"],
                  },
                  rsvp: {
                    $ifNull: ["$staffInvite.rsvp", "notInvited"],
                  },
                  eventStatus: {
                    $literal: "true",
                  },
                  createdAt: 1,
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                },
              },
            ],
          },
        },
        {
          $match: { ...condition },
        },
        { $limit: limit },
        { $skip: skipData },
      ]);
    } else {
      req.query.rating
        ? (condition.rating = {
            $gte: parseFloat(req.query.rating),
            $lt: parseFloat(++req.query.rating),
          })
        : {};

      req.query.rsvp ? (condition.status = req.query.rsvp) : {}; //becouse showing team rsvp on rsvp column
      result = await ProfileModel.aggregate([
        {
          $match: { isDelete: false, _id: { $in: profileIds } },
        },
        {
          $lookup: {
            from: "teams",
            let: { userId: "$_id" },
            as: "orgTeam",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: [
                      "$organizationid",
                      mongoose.Types.ObjectId(loggedInUser.organizationid),
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "teamId",
                  as: "orgTeamInvite",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$profileId", "$$userId"],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $group: {
                        _id: {
                          profileId: "$profileId",
                        },
                        status: {
                          $first: "$status",
                        },
                        role: {
                          $first: "$role",
                        },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$orgTeamInvite",
                  preserveNullAndEmptyArrays: false,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$orgTeam",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $lookup: {
            from: "eventinvites",
            localField: "_id",
            foreignField: "staffId",
            as: "staffInvite",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$rsvp", "registered"],
                      },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventId",
                  foreignField: "_id",
                  as: "event",
                  pipeline: [
                    {
                      $match: {
                        organizationid: mongoose.Types.ObjectId(
                          loggedInUser.organizationid
                        ),
                      },
                    },
                    {
                      $project: {
                        _id: 1,
                        name: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$event",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $group: {
                  _id: { staffId: "$staffId" },
                  staffTypes: { $addToSet: "$type" },
                },
              },
              {
                $project: {
                  staffTypes: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$staffInvite",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            pipeline: [
              {
                $lookup: {
                  from: "schedulegames",
                  let: {
                    scheduleDate: "$scheduleDate",
                    eventId: "$eventid",
                    staffRequirementId: "$staffRequirementId",
                  },
                  as: "gameData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $eq: ["$date", "$$scheduleDate"],
                            },
                            {
                              $eq: ["$eventid", "$$eventId"],
                            },
                            {
                              $eq: ["$status", "published"],
                            },
                            {
                              $eq: [
                                "$staffRequirementdetail",
                                "$$staffRequirementId",
                              ],
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$gameData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      {
                        $eq: ["$status", "Going"],
                      },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "events",
                  localField: "eventid",
                  foreignField: "_id",
                  as: "eventData",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $eq: [
                            "$organizationid",
                            mongoose.Types.ObjectId(
                              loggedInUser.organizationid
                            ),
                          ],
                        },
                      },
                    },
                  ],
                },
              },
              { $match: { eventData: { $ne: [] } } },
            ],
            as: "myGames",
          },
        },
        {
          $lookup: {
            from: "gamersvps",
            let: { userId: "$_id" },
            pipeline: [
              ...getUserAllBallGameCondition(),
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$staffId", "$$userId"],
                      },
                      {
                        $eq: ["$gameStatus", "published"],
                      },
                      {
                        $eq: ["$status", "Going"],
                      },
                    ],
                  },
                },
              },
            ],
            as: "allBallGames",
          },
        },
        {
          $lookup: {
            from: "staffs",
            localField: "_id",
            foreignField: "user",
            as: "staffLevelDetail",
            pipeline: [
              {
                $match: {
                  type: "referee",
                  organizationid: mongoose.Types.ObjectId(
                    loggedInUser.organizationid
                  ), //added to kept staff level organization wise
                },
              },
              {
                $project: {
                  level: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$staffLevelDetail",
            preserveNullAndEmptyArrays: true,
          },
        },
        ...getUserRatingLookup(),
        {
          $project: {
            // staffInvite: 1,
            name: { $concat: ["$firstName", " ", "$lastName"] },
            type: {
              $ifNull: ["$orgTeam.orgTeamInvite.role", ""],
            },
            staffTypes: { $ifNull: ["$staffInvite.staffTypes", []] },
            totalGames: {
              $size: { $ifNull: ["$allBallGames", []] },
            },
            totalHoopGames: {
              $size: { $ifNull: ["$allBallGames", []] },
            },
            myGames: {
              $size: { $ifNull: ["$myGames", []] },
            },
            level: {
              $ifNull: ["$staffLevelDetail.level", 1],
            },
            rating: {
              $round: [
                {
                  $divide: [
                    {
                      $sum: ["$callQuantity", "$professionalism"],
                    },
                    2,
                  ],
                },
                2,
              ],
            },
            // rating: {
            //   $round: [{ $ifNull: ["$professionalismAvgRating", 0] }, 2],
            // },
            distance: {
              $literal: "-",
            },
            coachRating: {
              $round: [{ $ifNull: ["$callQantityAvgRating", 0] }, 2],
            },
            status: {
              $ifNull: ["$orgTeam.orgTeamInvite.status", "notInvited"],
            },
            rsvp: {
              $ifNull: ["$staffInvite.rsvp", "notInvited"],
            },
            eventStatus: {
              $literal: "true",
            },
            createdAt: 1,
            profileImage: { $ifNull: ["$profileImage", ""] },
          },
        },
        {
          $unionWith: {
            coll: "teams",
            pipeline: [
              {
                $match: {
                  organizationid: mongoose.Types.ObjectId(
                    loggedInUser.organizationid
                  ),
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "teamId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        profileId: null,
                      },
                    },
                    {
                      $project: {
                        mobileNumber: 1,
                        role: 1,
                        status: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  _id: "$teamRole._id",
                  name: "$teamRole.mobileNumber",
                  type: {
                    $ifNull: ["$teamRole.role", ""],
                  },
                  staffTypes: {
                    $ifNull: ["$staffInvite.staffTypes", []],
                  },
                  totalGames: {
                    $size: {
                      $ifNull: ["$allBallGames", []],
                    },
                  },
                  totalHoopGames: {
                    $size: {
                      $ifNull: ["$allBallGames", []],
                    },
                  },
                  myGames: {
                    $size: {
                      $ifNull: ["$myGames", []],
                    },
                  },
                  level: {
                    $ifNull: ["$staffLevelDetail.level", 1],
                  },
                  rating: {
                    $round: [
                      {
                        $divide: [
                          {
                            $sum: [
                              "$callQantityAvgRating",
                              "$professionalismAvgRating",
                            ],
                          },
                          2,
                        ],
                      },
                      2,
                    ],
                  },
                  // rating: {
                  //   $round: [{ $ifNull: ["$professionalismAvgRating", 0] }, 2],
                  // },
                  distance: {
                    $literal: "-",
                  },
                  coachRating: {
                    $round: [
                      {
                        $ifNull: ["$callQantityAvgRating", 0],
                      },
                      2,
                    ],
                  },
                  status: {
                    $ifNull: ["$teamRole.status", "notInvited"],
                  },
                  rsvp: {
                    $ifNull: ["$staffInvite.rsvp", "notInvited"],
                  },
                  eventStatus: {
                    $literal: "true",
                  },
                  createdAt: 1,
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                },
              },
            ],
          },
        },
        {
          $match: { ...condition },
        },
        { $limit: limit },
        { $skip: skipData },
      ]);
    }
    return sendResponse(res, true, 200, "Staff list.", result, result.length);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
/**
 * Description: get  refrees by event id
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getStaffByEventId = async (req, res, next) => {
  try {
    let condition = {};
    condition._id = mongoose.Types.ObjectId(req.validated.id);
    req.query.rating
      ? (condition.rating = { $regex: req.query.rating, $options: "i" })
      : {};
    req.query.level
      ? (condition.level = { $regex: req.query.level, $options: "i" })
      : {};
    req.query.distance
      ? (condition.distance = { $regex: req.query.distance, $options: "i" })
      : {};
    req.query.type
      ? (condition.type = { $regex: req.query.type, $options: "i" })
      : {};
    let result = await EventModel.aggregate([
      {
        $match: condition,
      },
      {
        $lookup: {
          from: "users",
          localField: "refereesId",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $addFields: {
          "result.type": "Referees",
          "result.distance": "3.5 Mi",
          "result.rating": "4",
          "result.level": "4",
          "result.shift": "2",
        },
      },
      {
        $group: {
          _id: "$_id",
          Staff: {
            $push: "$result",
          },
        },
      },
    ]);

    let output = [];
    if (result.length > 0) {
      if (result[0].Staff != undefined) {
        output = result[0].Staff;
      }
    }

    return sendResponse(res, true, 200, "Staff list in event.", output);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: invite staff by email or phone
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.inviteGameStaff = async (req, res, next) => {
  try {
    if (!req.body.email && !req.body.phone) {
      return sendResponse(res, false, 400, "Please choose invite method.");
    }

    let fcmTokens = [];
    let organizationName;
    // let check;
    let invited;
    let user;
    let usersDefaultId = await UserModel.findById(req.user.id).select([
      "defaultProfileId",
      "organizationid",
    ]);
    if (req.body.phone) {
      invited = await StaffInvite.findOne({
        phone: req.body.phone,
        invitedOrganizationId: usersDefaultId.organizationid,
        isDeleted: false,
      }).lean();
      // checking if invite send for only staff event table, if user exist in user table we have to send invite to that user
      // check = await UserModel.findOne({ phone: req.body.phone }).lean();
      if (invited) {
        return sendResponse(res, false, 400, "Staff already invited.");
      }
      user = await UserModel.findById(req.user.id)
        .populate("organizationid")
        .lean();
      if (!user) {
        return sendResponse(res, false, 404, "User not found.");
      }
      organizationName = "All Ball";
      if (user?.organizationid?.nameOfOrganization) {
        organizationName = user?.organizationid?.nameOfOrganization.replace(
          /(^\w{1})|(\s+\w{1})/g,
          (letter) => letter.toUpperCase()
        );
      }

      //find team of these organization
      let team = await TeamModel.findOne({
        organizationid: user.organizationid,
      });
      if (!team) {
        return sendResponse(
          res,
          false,
          404,
          "Organization virtual team not found."
        );
      }

      //check if already invited but declined org team invite
      let checkDeleteInvite = await StaffInvite.findOne({
        phone: req.body.phone,
        invitedOrganizationId: usersDefaultId.organizationid,
        isDeleted: true,
      }).lean();

      if (checkDeleteInvite) {
        //update already created team invite to pending
        await TeamInviteModel.findOneAndUpdate(
          {
            mobileNumber: req.body.phone,
            teamId: team._id,
            status: "Declined",
          },
          {
            $set: {
              status: "Pending",
            },
          }
        );

        await StaffInvite.findOneAndUpdate(
          {
            phone: req.body.phone,
            invitedOrganizationId: usersDefaultId.organizationid,
            isDeleted: true,
          },
          { $set: { isDeleted: false } }
        );

        let text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate! ${process.env.UNIVERSAL_LINK}`;
        let checkUserExist = await UserModel.findOne({
          phone: req.body.phone,
        });
        if (checkUserExist) {
          let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
          let profile = await ProfileModel.findById(
            checkUserExist.defaultProfileId
          );
          let response = await firebaseDynamicLink(
            profile._id,
            profile.selectedTeam ? profile.selectedTeam : allBallTeam._id,
            "teamInvite"
          );
          text = `${organizationName} has invited you to work at their event! Visit your pending invites to accept. ${response.shortLink}`;
          // text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate! ${response.shortLink}`;
        }
        await sendSms(
          req.body.phone,
          text,
          "Invite game staff module",
          req.route.path
        );

        return sendResponse(res, true, 200, "Staff invited successfully.");
      }
      let text;
      let invitingUser = await UserModel.findOne({ phone: req.body.phone });
      if (!invitingUser) {
        text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate!`;
      } else {
        let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
        let profile = await ProfileModel.findById(
          invitingUser.defaultProfileId
        );
        let response = await firebaseDynamicLink(
          profile._id,
          profile.selectedTeam ? profile.selectedTeam : allBallTeam._id,
          "teamInvite"
        );
        text = `${organizationName} has invited you to work at their event! Visit your pending invites to accept. ${response.shortLink}`;
        // text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate! ${response.shortLink}`;
      }

      //sending PN on org invite
      let notificationPreference = await NotificationPreference.findOne({
        accountId: invitingUser?._id,
      }).lean();
      if (
        (invitingUser?.fcmToken && !notificationPreference) ||
        (invitingUser?.fcmToken &&
          notificationPreference &&
          notificationPreference.notificationPreferences[2].isActive)
      ) {
        fcmTokens.push(invitingUser.fcmToken);
      }
      let obj = {
        profileId: invitingUser ? invitingUser.defaultProfileId : "",
        name: invitingUser ? invitingUser.name : "",
        role: "Referee",
        mobileNumber: req.body.phone,
        teamId: team._id,
        createdBy: usersDefaultId.defaultProfileId,
      };
      await TeamInviteModel.create(obj);

      // const text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate!${process.env.UNIVERSAL_LINK}`;
      //create
      await sendSms(
        req.body.phone,
        text,
        "Invite game staff module",
        req.route.path
      );
    }

    if (fcmTokens.length > 0) {
      FcmNotification(
        `${organizationName} has invited you to register to work in their events!`,
        fcmTokens,
        {
          url: `allball://invitation/teamInvite`,
          pnType: "invitation",
          inviteType: "teamInvite",
        }
      );
    }

    req.body.invitedBy = usersDefaultId.defaultProfileId;
    req.body.invitedOrganizationId = user.organizationid._id; // saving invited organization id in staff invite model to fetch organization base staff's
    await StaffInvite.create(req.body);

    return sendResponse(res, true, 200, "Staff invited successfully.");
  } catch (error) {
    logger.error("staff.controller.inviteGameStaff: internal error", { error });
    next(error);
  }
};

async function updatePayOnPaymentOverride(
  staffId,
  organizationid,
  startDate,
  endDate,
  type,
  amount,
  next
) {
  try {
    if (type == "Game Pay") {
      await StaffPay.updateMany(
        {
          staffId: staffId,
          organizationid: organizationid,
          $and: [
            {
              scheduleDate: { $gte: startDate },
            },
            {
              scheduleDate: { $lte: endDate },
            },
          ],
        },
        {
          $set: {
            pay: amount,
          },
        }
      );
    }

    if (type == "Bonus") {
      await StaffPay.updateMany(
        {
          staffId: staffId,
          organizationid: organizationid,
          scheduleDate: startDate,
        },
        {
          $set: {
            bonus: amount,
          },
        }
      );
    }

    if (type == "Deduction") {
      await StaffPay.updateMany(
        {
          staffId: staffId,
          organizationid: organizationid,
          scheduleDate: startDate,
        },
        {
          $set: {
            deduction: amount,
          },
        }
      );
    }

    return true;
  } catch (err) {
    logger.error(
      "staff.controller.updatePayOnPaymentOverride: internal error",
      { error: err }
    );
    next(err);
  }
}
/**
 * Description: create payment overrides staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.createPaymentOverride = async (req, res, next) => {
  try {
    let paymentOverride;
    const checkStaff = await ProfileModel.findOne({
      _id: req.body.staffId,
      role: "gameStaff",
    });
    if (!checkStaff) {
      return sendResponse(res, false, 400, "User should be game staff.");
    }
    req.validated.startDate = new Date(
      req.validated.startDate.toISOString().split("T")[0] + "z"
    );
    if (req.validated.endDate) {
      req.validated.endDate = new Date(
        req.validated.endDate.toISOString().split("T")[0] + "z"
      );
    }

    let checkStaffPayementOverrideFilter = {
      staffId: req.body.staffId,
      type: req.body.type,
    };

    if (req.body.type == "Bonus" || req.body.type == "Deduction") {
      checkStaffPayementOverrideFilter.startDate = req.validated.startDate;
    } else {
      checkStaffPayementOverrideFilter.$or = [
        {
          $and: [
            { startDate: { $lte: req.validated.startDate } },
            { endDate: { $gte: req.validated.startDate } },
          ],
        },
        {
          $and: [
            { startDate: { $lte: req.validated.endDate } },
            { endDate: { $gte: req.validated.endDate } },
          ],
        },
        {
          $and: [
            { startDate: { $gte: req.validated.startDate } },
            { startDate: { $lte: req.validated.endDate } },
          ],
        },
        {
          $and: [
            { endDate: { $gte: req.validated.startDate } },
            { endDate: { $lte: req.validated.endDate } },
          ],
        },
      ];
    }
    const checkStaffPayementOverride = await PaymentOverrideModel.findOne(
      checkStaffPayementOverrideFilter
    ).lean();
    if (checkStaffPayementOverride) {
      return sendResponse(
        res,
        false,
        400,
        "Payment already saved with this date"
      );
    }
    let organizer = await UserModel.findById(req.user.id);
    //saved organization id, to make it organization specific;
    req.validated.organizationid = organizer.organizationid;
    paymentOverride = await PaymentOverrideModel.create(req.validated);

    let endDate;
    if (req.validated.type == "Game Pay") {
      endDate = req.validated.endDate;
    }
    await updatePayOnPaymentOverride(
      req.body.staffId,
      organizer.organizationid,
      req.validated.startDate,
      endDate,
      req.body.type,
      req.body.amount
    );
    return sendResponse(
      res,
      true,
      200,
      "Payment override saved successfully",
      paymentOverride
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get payment overrides of staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getPaymentOverrideByStaffId = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let organizer = await UserModel.findById(req.user.id);
    const data = await paymentOverride
      .find({
        staffId: req.params.staffId,
        organizationid: organizer.organizationid,
      })
      .lean()
      .limit(limit)
      .skip(skipData)
      .sort({ createdAt: -1 });

    return sendResponse(
      res,
      true,
      200,
      "Payment override found successfully.",
      data,
      data.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: invite staff for event
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.inviteStaffForEvent = async (req, res, next) => {
  try {
    const { refereesId } = req.body;
    let date = new Date();
    let updatedDate = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);
    let fcmTokens = [];
    // sending virtual team invitation to staff if program manager invited staff to event
    let checkEventExist = await EventModel.findById(req.params.id);
    if (!checkEventExist) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    //check event end Date passed?
    if (
      checkEventExist.endDate <
      new Date(updatedDate.toISOString().split("T")[0] + "z")
    ) {
      return sendResponse(res, false, 422, "Event is past the end date.");
    }
    let checkIfVirtualTeamExist;
    if (checkEventExist.organizationid) {
      checkIfVirtualTeamExist = await TeamModel.findOne({
        organizationid: checkEventExist.organizationid,
      });
      if (!checkIfVirtualTeamExist) {
        return sendResponse(
          res,
          false,
          404,
          "Organization virtual team not found."
        );
      }
    }

    let user = await UserModel.findById(req.user.id)
      .populate("organizationid")
      .lean();

    let organizationName = "All Ball";
    if (user?.organizationid?.nameOfOrganization) {
      organizationName = user?.organizationid?.nameOfOrganization.replace(
        /(^\w{1})|(\s+\w{1})/g,
        (letter) => letter.toUpperCase()
      );
    }

    const newarra = [];
    const teamInvites = [];

    let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
    for (let i of refereesId) {
      let staff = await ProfileModel.findById(i);
      if (!staff) {
        let isTeamRoleExist = await TeamRoleModel.findById(i);
        if (isTeamRoleExist) {
          const obj = {
            eventId: req.params.id,
            staffId: "",
            phone: isTeamRoleExist.mobileNumber,
          };
          newarra.push(obj);
          let inviteExist = await EventInvite({
            phone: isTeamRoleExist.mobileNumber,
            eventId: req.params.id,
          });
          if (!inviteExist) {
            await EventInvite.create(newarra);
          }

          let text = `${organizationName} has invited you to register to work in their events!  Download the All Ball app and accept the invitation to participate! ${process.env.UNIVERSAL_LINK}`;

          await sendSms(
            isTeamRoleExist.mobileNumber,
            text,
            "Invite game staff to event module",
            req.route.path
          );
        }
      } else {
        let response = await firebaseDynamicLink(
          i,
          staff.selectedTeam ? staff.selectedTeam : allBallTeam._id,
          "eventInvite"
        );

        const text = `${checkEventExist.name} has invited you to work at their event! Open the All Ball app to accept the invitation. ${response.shortLink}`;

        const obj = {
          invitedBy: user.defaultProfileId,
          eventId: req.params.id,
          staffId: i,
        };
        let checkEventInviteExist = await EventInvite.findOne({
          eventId: req.params.id,
          staffId: i,
          rsvp: { $ne: "rejected" },
        });
        if (!checkEventInviteExist) {
          let staffAccount = await UserModel.findById(staff.accountId).select([
            "fcmToken",
          ]);
          if (staffAccount.fcmToken) {
            fcmTokens.push(staffAccount.fcmToken);
          }
          //check for rejected event invite
          let checkRejectedInvite = await EventInvite.findOne({
            eventId: req.params.id,
            staffId: i,
            rsvp: "rejected",
          });
          if (checkRejectedInvite) {
            await EventInvite.findOneAndUpdate(
              {
                eventId: req.params.id,
                staffId: i,
                rsvp: "rejected",
              },
              {
                $set: {
                  rsvp: "invited",
                },
              }
            );
          } else {
            newarra.push(obj);
          }
        }

        if (staff) {
          let phone;
          //checking if invited staff is child profile if yes then giving parent number in team invite
          let staffUser = await UserModel.findById(staff.accountId);
          const notificationPreference = await NotificationPreference.findOne({
            accountId: staffUser._id,
          }).lean();
          if (
            (staffUser.fcmToken &&
              !fcmTokens.includes(staffUser.fcmToken) &&
              !notificationPreference) ||
            (staffUser.fcmToken &&
              !fcmTokens.includes(staffUser.fcmToken) &&
              notificationPreference &&
              notificationPreference.notificationPreferences[2].isActive)
          ) {
            fcmTokens.push(staffUser.fcmToken);
          }
          phone = staffUser.phone;
          await sendSms(
            phone,
            text,
            "Invite game staff to event module",
            req.route.path
          );
          let inviteObj = {
            profileId: i,
            name: staff.name ? staff.name : "",
            role: "Referee",
            mobileNumber: phone,
            teamId: checkIfVirtualTeamExist._id,
            createdBy: user.defaultProfileId,
          };
          //checking if already have virtual team invitation accepted or pending
          let checkIfInviteExist = await TeamInviteModel.findOne({
            profileId: i,
            $or: [{ status: "Pending" }, { status: "Accepted" }],
          });
          if (!checkIfInviteExist) {
            teamInvites.push(inviteObj);
          }
        }
      }
    }

    if (fcmTokens.length > 0) {
      FcmNotification(
        `${organizationName} has invited you to register to work in their Event ${checkEventExist.name}. Open All Ball now for more details!`,
        fcmTokens,
        {
          url: `allball://invitation/eventInvite`,
          pnType: "invitation",
          inviteType: "eventInvite",
        }
      );
    }

    await TeamInviteModel.create(teamInvites);
    await EventInvite.create(newarra);

    return sendResponse(res, true, 200, "Staff invited to event successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get all payment overrides
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getAllPaymentOverrirde = async (req, res, next) => {
  try {
    let condition = {};
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let data = await paymentOverride
      .find(condition)
      .lean()
      .limit(limit)
      .skip(skipData)
      .sort({ createdAt: -1 });
    if (!data) {
      return sendResponse(res, true, 404, "Payment override not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Payment override found successfully.",
      data,
      data.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get payment overrides of staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getSinglePaymentOverrirdeId = async (req, res, next) => {
  try {
    let data = await paymentOverride.findById(req.params.id).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Payment override not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Payment override found successfully.",
      data
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: update payment overrides
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

exports.updatePaymentOverride = async (req, res, next) => {
  try {
    let getPayementOveride = await paymentOverride
      .findById(req.params.id)
      .lean();
    if (!getPayementOveride) {
      return sendResponse(res, true, 404, "Payment override not found.");
    }
    req.validated.startDate = new Date(
      req.validated.startDate.toISOString().split("T")[0] + "z"
    );

    if (req.validated.endDate) {
      req.validated.endDate = new Date(
        req.validated.endDate.toISOString().split("T")[0] + "z"
      );
    }

    let condition = {
      //  startDate:req.validated.startDate,
      type: req.validated.type,
      staffId: { $eq: mongoose.Types.ObjectId(req.validated.staffId) },
      _id: { $ne: mongoose.Types.ObjectId(req.params.id) },
    };

    if (req.body.type == "Bonus" || req.body.type == "Deduction") {
      condition.startDate = req.validated.startDate;
    } else {
      condition.$or = [
        {
          $and: [
            { startDate: { $lte: req.validated.startDate } },
            { endDate: { $gte: req.validated.startDate } },
          ],
        },
        {
          $and: [
            { startDate: { $lte: req.validated.endDate } },
            { endDate: { $gte: req.validated.endDate } },
          ],
        },
        {
          $and: [
            { startDate: { $gte: req.validated.startDate } },
            { startDate: { $lte: req.validated.endDate } },
          ],
        },
        {
          $and: [
            { endDate: { $gte: req.validated.startDate } },
            { endDate: { $lte: req.validated.endDate } },
          ],
        },
      ];
    }

    let checkPaymentDuplicate = await paymentOverride
      .findOne({
        ...condition,
      })
      .lean();

    if (checkPaymentDuplicate) {
      return sendResponse(
        res,
        false,
        400,
        "Payment already saved with this date"
      );
    }

    let endDate;
    if (req.validated.type == "Game Pay") {
      endDate = req.validated.endDate;
    }

    let organizer = await UserModel.findById(req.user.id);
    //saved organization id, to make it organization specific;
    req.validated.organizationid = organizer.organizationid;

    await updatePayOnPaymentOverride(
      req.body.staffId,
      organizer.organizationid,
      req.validated.startDate,
      endDate,
      req.body.type,
      req.body.amount
    );

    await paymentOverride
      .findByIdAndUpdate(req.params.id, {
        $set: req.validated,
      })
      .lean();
    return sendResponse(
      res,
      true,
      200,
      "Payment override updated successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
/**
 * Description: delete payment overrides
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.deletePaymentOveride = async (req, res, next) => {
  try {
    const getPaymentOveride = await PaymentOverrideModel.findById(
      req.params.id
    );
    if (!getPaymentOveride) {
      return sendResponse(res, true, 404, "Payment override not found.");
    }

    if (getPaymentOveride.type == "Game Pay") {
      let staffPays = await StaffPay.find({
        staffId: getPaymentOveride.staffId,
        organizationid: getPaymentOveride.organizationid,
        $and: [
          {
            scheduleDate: { $gte: getPaymentOveride.startDate },
          },
          {
            scheduleDate: { $lte: getPaymentOveride.endDate },
          },
        ],
      });

      if (staffPays.length > 0) {
        for (let pay = 0; pay < staffPays.length; pay++) {
          let amount;
          let getEventDetail = await EventModel.findById(
            staffPays[pay].eventId
          );

          if (getEventDetail.basePay) {
            if (getEventDetail.basePay.length > 0) {
              amount = getEventDetail.basePay[0].cost
                ? getEventDetail.basePay[0].cost
                : 0;
            }
          }
          await StaffPay.updateMany(
            {
              eventId: staffPays[pay].eventId,
              organizationid: getPaymentOveride.organizationid,
              staffId: getPaymentOveride.staffId,
              scheduleDate: staffPays[pay].scheduleDate,
              isPaid: false,
            },
            {
              $set: {
                pay: amount,
              },
            }
          );
        }
      }
    }

    if (getPaymentOveride.type == "Bonus") {
      await StaffPay.updateMany(
        {
          staffId: getPaymentOveride.staffId,
          scheduleDate: getPaymentOveride.startDate,
          organizationid: getPaymentOveride.organizationid,
          isPaid: false,
        },
        {
          $set: {
            bonus: 0,
          },
        }
      );
    }

    if (getPaymentOveride.type == "Deduction") {
      await StaffPay.updateMany(
        {
          staffId: getPaymentOveride.staffId,
          scheduleDate: getPaymentOveride.startDate,
          organizationid: getPaymentOveride.organizationid,
          isPaid: false,
        },
        {
          $set: {
            deduction: 0,
          },
        }
      );
    }

    await PaymentOverrideModel.deleteOne({
      _id: req.params.id,
    });
    return sendResponse(
      res,
      true,
      200,
      "Payment override deleted successfully."
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getStaffGameDetails = async (req, res, next) => {
  try {
    let staffId = req.query.staffId;
    // let totalRecords = await GameModel.countDocuments({ staffId: staffId });

    let loggedInUser = await UserModel.findById(req.user.id).select([
      "organizationid",
    ]);
    let date = new Date();
    let updatedDate = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);
    // let currentTime = moment(date).format("HH:mm");

    const gameDetails = await StaffPay.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$staffId", mongoose.Types.ObjectId(staffId)],
              },
              {
                $lt: [
                  "$scheduleDate",
                  new Date(updatedDate.toISOString().split("T")[0] + "z"),
                ],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "gameId",
          foreignField: "_id",
          as: "gameDetail",
          pipeline: [
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      googlePay: 1,
                      applePay: 1,
                      elle: 1,
                      squareCash: 1,
                      venmo: 1,
                      check: 1,
                      cash: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventData",
                preserveNullAndEmptyArrays: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$gameDetail",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          eventName: "$gameDetail.eventData.name",
          googlePay: "$gameDetail.eventData.googlePay",
          applePay: "$gameDetail.eventData.applePay",
          elle: "$gameDetail.eventData.elle",
          squareCash: "$gameDetail.eventData.squareCash",
          venmo: "$gameDetail.eventData.venmo",
          check: "$gameDetail.eventData.check",
          cash: "$gameDetail.eventData.cash",
          gameTeam: "$gameDetail.pairname",
          startTime: "$gameDetail.startTime",
          startTimestamp: "$gameDetail.startTimestamp",
          rate: { $ifNull: ["$pay", 0] },
          bonus: { $ifNull: ["$bonus", 0] },
          deduction: {
            $ifNull: ["$deduction", 0],
          },
          paid: "$isPaid",
          datePaid: {
            $ifNull: ["$paymentDate", ""],
          },
          total1: {
            $add: ["$pay", "$bonus"],
          },
          scheduleDate: 1,
          paymentMethod: { $ifNull: ["$paymentMethod", "cash"] },
          timestampDate: 1,
          staffId: 1,
        },
      },
      {
        $addFields: {
          total: { $subtract: ["$total1", "$deduction"] },
        },
      },
    ]);

    let totalRate = 0;
    let totalDeducation = 0;
    let totalBonus = 0;
    let total = 0;
    for (let game of gameDetails) {
      totalRate += game.rate;
      totalDeducation += game.deduction;
      totalBonus += game.bonus;
      total += game.total;
    }

    let result = {
      gameDetails: gameDetails,
      totalRate: `$${totalRate}`,
      totalDeducation: `$${totalDeducation}`,
      totalBonus: `$${totalBonus}`,
      total: `$${total}`,
    };
    if (gameDetails.length > 0) {
      return sendResponse(
        res,
        true,
        200,
        "Staff game details fetched successfully.",
        result,
        gameDetails.length
      );
    } else return sendResponse(res, false, 200, "No staff game details found.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

//refree listing
exports.getStaffPayList = async (req, res, next) => {
  try {
    let search = req.query.search;
    let searchRoles;
    if (search) {
      searchRoles = search.split(",");
    } else {
      searchRoles = GAME_STAFF_ROLES;
    }
    let condition = {
      isDelete: false,
    };
    let loggedInUser = await UserModel.findById(req.user.id).select([
      "organizationid",
    ]);

    let date = new Date();
    let updatedDate = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);
    let result = await ProfileModel.aggregate([
      {
        $match: condition,
      },
      {
        $lookup: {
          from: "teams",
          let: { userId: "$_id" },
          as: "orgTeam",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    "$organizationid",
                    mongoose.Types.ObjectId(loggedInUser.organizationid),
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "orgTeamInvite",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$profileId", "$$userId"],
                          },
                          {
                            $eq: ["$status", "Accepted"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        profileId: "$profileId",
                      },
                      status: {
                        $first: "$status",
                      },
                      role: {
                        $first: "$role",
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$orgTeamInvite",
                preserveNullAndEmptyArrays: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$orgTeam",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $match: {
          $expr: {
            $in: ["$orgTeam.orgTeamInvite.role", searchRoles],
          },
        },
      },
      {
        $lookup: {
          from: "staffpays",
          localField: "_id",
          foreignField: "staffId",
          as: "staffUnPaidPayData",
          pipeline: [
            {
              $match: {
                scheduleDate: {
                  $lt: new Date(updatedDate.toISOString().split("T")[0] + "z"),
                },
              },
            },
            {
              $match: {
                isPaid: false,
              },
            },
            {
              $lookup: {
                from: "schedulegames",
                localField: "gameId",
                foreignField: "_id",
                as: "gameData",
              },
            },
            {
              $match: { gameData: { $ne: [] } },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventId",
                foreignField: "_id",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                ],
              },
            },
            { $match: { eventdata: { $ne: [] } } },
            {
              $group: {
                _id: {
                  staffId: "$staffId",
                },
                totalpay: { $sum: "$pay" },
                totalBonus: { $sum: "$bonus" },
                totalDeduction: { $sum: "$deduction" },
                totalPendingPementCount: { $sum: 1 },
              },
            },
            {
              $addFields: {
                TotalPay: {
                  $add: ["$totalpay", "$totalBonus"],
                },
              },
            },
            {
              $addFields: {
                totalOwed: {
                  $subtract: ["$TotalPay", "$totalDeduction"],
                },
              },
            },
            {
              $project: {
                totalOwed: 1,
                totalPendingPementCount: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffUnPaidPayData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "staffpays",
          localField: "_id",
          foreignField: "staffId",
          as: "staffPaidPayData",
          pipeline: [
            {
              $match: {
                scheduleDate: {
                  $lt: new Date(updatedDate.toISOString().split("T")[0] + "z"),
                },
              },
            },
            {
              $match: {
                isPaid: true,
              },
            },
            {
              $lookup: {
                from: "schedulegames",
                localField: "gameId",
                foreignField: "_id",
                as: "gameData",
              },
            },
            {
              $match: { gameData: { $ne: [] } },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventId",
                foreignField: "_id",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                ],
              },
            },
            { $match: { eventdata: { $ne: [] } } },
            {
              $group: {
                _id: {
                  staffId: "$staffId",
                },
                totalpay: { $sum: "$pay" },
                totalBonus: { $sum: "$bonus" },
                totalDeduction: { $sum: "$deduction" },
                totalPaidPementCount: { $sum: 1 },
              },
            },
            {
              $addFields: {
                TotalPay: {
                  $add: ["$totalpay", "$totalBonus"],
                },
              },
            },
            {
              $addFields: {
                totalPaid: {
                  $subtract: ["$TotalPay", "$totalDeduction"],
                },
              },
            },
            {
              $project: {
                totalPaid: 1,
                totalPaidPementCount: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffPaidPayData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "staffpays",
          localField: "_id",
          foreignField: "staffId",
          as: "totalCompliteGames",
          pipeline: [
            {
              $match: {
                scheduleDate: {
                  $lt: new Date(updatedDate.toISOString().split("T")[0] + "z"),
                },
              },
            },
            {
              $lookup: {
                from: "schedulegames",
                localField: "gameId",
                foreignField: "_id",
                as: "gameData",
                // pipeline: [
                //   // {
                //   //   $match: {
                //   //     isGameCompleted: true,
                //   //   },
                //   // },
                // ],
              },
            },
            {
              $match: { gameData: { $ne: [] } },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventId",
                foreignField: "_id",
                as: "eventdata",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(loggedInUser.organizationid),
                        ],
                      },
                    },
                  },
                ],
              },
            },
            { $match: { eventdata: { $ne: [] } } },
          ],
        },
      },
      {
        $project: {
          name: { $concat: ["$firstName", " ", "$lastName"] },
          profileImage: 1,
          gamesPendingPayment: {
            $ifNull: ["$staffUnPaidPayData.totalPendingPementCount", 0],
          },
          totalOwed: {
            $ifNull: ["$staffUnPaidPayData.totalOwed", 0],
          },
          totalPaid: {
            $ifNull: ["$staffPaidPayData.totalPaid", 0],
          },
          totalGamesCompleted: {
            $size: "$totalCompliteGames",
          },
          createdAt: 1,
        },
      },
    ]);
    if (result.length > 0)
      return sendResponse(res, true, 200, "Staff list.", result, result.length);
    else return sendResponse(res, false, 200, "No staff list found.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @param {} req
 * @param {*} res
 * @param {*} next
 * @description  Referee registration to event
 * Figma screen Url https://www.figma.com/file/i4CnWQJX7X0gc8ztIG0qd6/Baller-App?node-id=4555%3A101182
 */
exports.registerReferee = async (req, res, next) => {
  try {
    let checkIfRegistered = await EventInvite.findOne({
      staffId: req.user.id,
      eventId: req.body.eventId,
      rsvp: "registered",
    });
    if (checkIfRegistered) {
      return sendResponse(res, false, 422, "Already registered.");
    }
    if (!GAME_STAFF_ROLES.includes(req.body.role)) {
      return sendResponse(res, false, 422, "Please select valid role.");
    }
    await validateMongoObjectId(req.body.eventId);
    let checkEventExist = await EventModel.findOne({ _id: req.body.eventId });
    if (!checkEventExist) {
      return sendResponse(res, false, 404, "Event not found.");
    }

    //find organization team of registered event and ato accept team invite to join organization vertual team
    let organizationTeam = await TeamModel.findOne({
      organizationid: checkEventExist.organizationid,
    });

    if (!organizationTeam) {
      return sendResponse(
        res,
        false,
        404,
        "Organization virtual team not found."
      );
    }

    let utcBlockoutDates = [];
    if (req.body.blockoutDates && req.body.blockoutDates.length > 0) {
      for (let date of req.body.blockoutDates) {
        let obj = {
          date: new Date(date.date).toISOString(),
          endTime: new Date(date.endTime).toISOString(),
          startTime: new Date(date.startTime).toISOString(),
        };
        utcBlockoutDates.push(obj);
      }
    }

    // check if any subprofile has event invite
    let allProfiles = await UserModel.findOne({
      phone: req.user.phone,
      isDelete: false,
    }).select(["profiles"]);

    // find if alraeady invite send or not
    let check = await EventInvite.findOne({
      staffId: {
        $in: allProfiles.profiles,
      },
      eventId: req.body.eventId,
      rsvp: "invited",
    });
    if (check) {
      let updateInvite = await EventInvite.findOneAndUpdate(
        { _id: check._id },
        {
          $set: {
            rsvp: "registered",
            type: req.body.role,
            staffId: req.user.id,
          },
        },
        { new: true }
      );

      if (req.body.role == "Referee") {
        let checkStaffLevelEntryExist = await StaffLevelModel.findOne({
          user: req.user.id,
          organizationid: checkEventExist.organizationid,
        });

        if (!checkStaffLevelEntryExist) {
          await StaffLevelModel.create({
            user: req.user.id,
            type: "referee",
            organizationid: checkEventExist.organizationid,
          });
        }
      }

      await TeamInviteModel.findOneAndUpdate(
        {
          teamId: organizationTeam._id,
          profileId: req.user.id,
          $or: [
            {
              isDeleted: false,
            },
            {
              isDeleted: true,
            },
          ],
        },
        {
          $set: {
            status: "Accepted",
            isDeleted: false,
            profileId: req.user.id,
            teamId: organizationTeam._id,
            role: req.body.role,
          },
        },
        { upsert: true, new: true }
      );
      return sendResponse(
        res,
        true,
        200,
        "Registration done succesfully.",
        updateInvite
      );
    }

    //find if rejected invite
    let rejectedInvite = await EventInvite.findOne({
      staffId: req.user.id,
      eventId: req.body.eventId,
      rsvp: "rejected",
    });

    if (rejectedInvite) {
      let updateInvite = await EventInvite.findOneAndUpdate(
        { staffId: req.user.id, eventId: req.body.eventId, rsvp: "rejected" },
        {
          $set: {
            rsvp: "registered",
            type: req.body.role,
            blockoutDates: utcBlockoutDates,
          },
        },
        { new: true }
      );

      //find rejected org team invite
      let checkRejectedTeamInvite = await TeamInviteModel.findOne({
        profileId: req.user.id,
        teamId: organizationTeam._id,
        $or: [
          {
            isDeleted: false,
          },
          {
            isDeleted: true,
          },
        ],
        status: "Declined",
      });

      if (checkRejectedTeamInvite) {
        await TeamInviteModel.updateOne(
          {
            teamId: organizationTeam._id,
            profileId: req.user.id,
            $or: [
              {
                isDeleted: false,
              },
              {
                isDeleted: true,
              },
            ],
          },
          {
            $set: {
              status: "Accepted",
              isDeleted: false,
            },
          }
        );
      }

      return sendResponse(
        res,
        true,
        200,
        "Registration done succesfully.",
        updateInvite
      );
    }

    let createRegistration = await EventInvite.create({
      staffId: req.user.id,
      eventId: req.body.eventId,
      rsvp: "registered",
      type: req.body.role,
      blockoutDates: utcBlockoutDates,
    });

    let checkInviteExist = await TeamInviteModel.findOne({
      profileId: req.user.id,
      teamId: organizationTeam._id,
      status: { $ne: "Declined" },
    });
    if (!checkInviteExist) {
      let obj = {
        profileId: req.user.id,
        name: req.user.name,
        role: req.body.role,
        mobileNumber: req.user.phone,
        teamId: organizationTeam._id,
        status: "Accepted",
        createdBy: req.user.id,
      };
      let teamInvite = await TeamInviteModel.create(obj);

      //as team invitation accepted pushing user id in supportingCast (this not required yet)
      await TeamModel.findByIdAndUpdate(organizationTeam._id, {
        $push: { teamMembers: teamInvite._id },
      });
    }

    if (req.body.role == "Referee") {
      let checkStaffLevelEntryExist = await StaffLevelModel.findOne({
        user: req.user.id,
        organizationid: checkEventExist.organizationid,
      });

      if (!checkStaffLevelEntryExist) {
        await StaffLevelModel.create({
          user: req.user.id,
          type: "referee",
          organizationid: checkEventExist.organizationid,
        });
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Registration done succesfully.",
      createRegistration
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method searchGameStaff
 * @description             get all game staff by search on venue name
 * @returns {Object}
 */
exports.searchGameStaff = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let condition = { role: "gameStaff" };
    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    let gameStaffData = await ProfileModel.find(condition)
      .select(["name", "profileImage"])
      .skip(skipData)
      .limit(limit)
      .lean();
    let refereeCount = await ProfileModel.find(condition).countDocuments();

    if (gameStaffData.length < 1) {
      return sendResponse(res, false, 404, "Game Staff detail not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Game staff fetched successfully.",
      gameStaffData,
      refereeCount
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method declineEventInvite
 * @description             decline event invite comes from web app for game staff
 * @returns {Object}
 */
exports.declineEventInvite = async (req, res, next) => {
  try {
    await validateMongoObjectId(req.query.inviteId);
    let leagueInvite = await EventInvite.findById(req.query.inviteId);

    let checkAnyEventInvite = await EventInvite.findOneAndUpdate(
      {
        staffId: req.user.id,
        eventId: leagueInvite.eventId,
      },
      {
        $set: {
          rsvp: "rejected",
        },
      }
    );

    if (checkAnyEventInvite) {
      return sendResponse(
        res,
        true,
        200,
        "Event invite updated successfully.",
        checkAnyEventInvite
      );
    }

    // if (
    //   leagueInvite &&
    //   leagueInvite.staffId.toString() != req.user.id.toString()
    // ) {
    //   let updateInvite = await EventInvite.create({
    //     staffId: req.user.id,
    //     eventId: leagueInvite.eventId,
    //     rsvp: "rejected",
    //     type: leagueInvite.role,
    //   });

    //   return sendResponse(
    //     res,
    //     true,
    //     200,
    //     "Event invite updated successfully.",
    //     updateInvite
    //   );
    //   // let invitedStaff = await ProfileModel.findById(
    //   //   leagueInvite.staffId
    //   // ).select(["firstName", "lastName"]);
    //   // return sendResponse(
    //   //   res,
    //   //   false,
    //   //   422,
    //   //   `This league invite was comes for ${invitedStaff.firstName} ${invitedStaff.lastName}, so can't accept with other profile.`
    //   // );
    // }
    let updateInvite = await EventInvite.findOneAndUpdate(
      { _id: req.query.inviteId },
      { $set: { rsvp: "rejected", staffId: req.user.id } },
      { new: true }
    );
    return sendResponse(
      res,
      true,
      200,
      "Event invite updated successfully.",
      updateInvite
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

//refree game pay listing
exports.getGamePayList = async (req, res, next) => {
  try {
    let date = new Date();
    let updatedDate = utcToZonedTime(date, req.headers.timezone);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    let result = await StaffPay.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$staffId", mongoose.Types.ObjectId(req.user.id)],
              },
              {
                $lte: ["$timestampDate", new Date(updatedDate)],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "gameId",
          foreignField: "_id",
          as: "game",
          pipeline: [
            {
              $match: {
                $or: [
                  {
                    timestampDate: {
                      $lt: new Date(updatedDate.split("T")[0] + "z"),
                    },
                  },
                  {
                    $and: [
                      {
                        $and: [
                          {
                            timestampDate: {
                              $gte: new Date(updatedDate.split("T")[0] + "Z"),
                            },
                          },
                          {
                            timestampDate: {
                              $lte: new Date(updatedDate),
                            },
                          },
                        ],
                      },
                      {
                        endTimestamp: {
                          $lt: new Date(updatedDate),
                        },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      },
      { $match: { game: { $ne: [] } } },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "eventData",
          pipeline: [
            {
              $project: {
                name: 1,
                logo: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          _id: 0,
          eventName: "$eventData.name",
          TotalPay: {
            $add: ["$pay", "$bonus"],
          },
          createdAt: { $ifNull: ["$timestampDate", "$scheduleDate"] },
          deduction: 1,
          isPaid: 1,
        },
      },
      {
        $project: {
          _id: 0,
          eventName: 1,
          pay: {
            $subtract: ["$TotalPay", "$deduction"],
          },
          isPaid: 1,
          createdAt: 1,
        },
      },
      // {
      //   $group: {
      //     _id: "$createdAt",
      //     pay: { $sum: "$pay" },
      //     totalShifts: { $sum: 1 },
      //     eventName: { $first: "$eventName" },
      //     isPaid: { $first: "$isPaid" },
      //     createdAt: { $first: "$createdAt" },
      //   },
      // },
      // {
      //   $project: {
      //     _id: 0,
      //     pay: 1,
      //     totalShifts: 1,
      //     eventName: 1,
      //     isPaid: 1,
      //     createdAt: 1,
      //   },
      // },
    ]);

    let outPut = [];

    if (result.length > 0) {
      for (let shift of result) {
        let updatedDate = utcToZonedTime(shift.createdAt, req.headers.timezone);
        updatedDate = moment(updatedDate).format("yyyy-MM-DD");
        if (outPut.length < 1) {
          shift.updatedDate = updatedDate;
          shift.totalShifts = 1;
          outPut.push(shift);
        } else {
          let flag = false;
          for (let i of outPut) {
            if (i.updatedDate == updatedDate) {
              flag = true;
              i.totalShifts = i.totalShifts + 1;
              i.pay = i.pay + shift.pay;
            }
          }

          if (flag == false) {
            shift.updatedDate = updatedDate;
            shift.totalShifts = 1;
            outPut.push(shift);
          }
        }
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Game pay list fetched successfully.",
      outPut
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.getStaffGames = async (req, res, next) => {
  try {
    let team = await TeamModel.findOne({
      _id: req.query.teamId,
      organizationAdded: true,
    });
    if (!team) {
      return sendResponse(res, false, 404, "Organization team not found");
    }
    let date = new Date();
    let updatedDate = utcToZonedTime(date, req.headers.timezone);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    const getGames = await ScheduleGameRSVP.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$staffId", mongoose.Types.ObjectId(req.user.id)],
              },
              {
                $eq: ["$gameStatus", "published"],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          let: {
            scheduleDate: "$scheduleDate",
            eventId: "$eventid",
            staffRequirementId: "$staffRequirementId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$date", "$$scheduleDate"],
                    },
                    {
                      $eq: ["$eventid", "$$eventId"],
                    },
                    {
                      $eq: ["$status", "published"],
                    },
                    {
                      $eq: ["$staffRequirementdetail", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $group: {
                _id: {
                  eventid: "$eventid",
                  date: "$date",
                },
                eventid: {
                  $first: "$eventid",
                },
                venueid: {
                  $first: "$venueid",
                },
                teams: {
                  $first: "$teams",
                },
                date: {
                  $first: "$date",
                },
              },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(team.organizationid),
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      logo: 1,
                      eventType: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "venues",
                let: { venueId: "$venueid" },
                pipeline: [
                  {
                    $match: {
                      $expr: { $eq: ["$_id", "$$venueId"] },
                    },
                  },

                  {
                    $project: {
                      venueName: 1,
                    },
                  },
                ],
                as: "venueData",
              },
            },
            {
              $unwind: {
                path: "$venueData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "teams",
                localField: "teams.teamid",
                foreignField: "_id",
                as: "teams",
                pipeline: [
                  {
                    $project: {
                      name: 1,
                    },
                  },
                ],
              },
            },
            {
              $project: {
                teams: 1,
                eventData: 1,
                venueData: 1,
                date: 1,
                timeslot: 1,
              },
            },
          ],
          as: "shiftData",
        },
      },
      {
        $match: { shiftData: { $ne: [] } },
      },
      {
        $unwind: {
          path: "$shiftData",
        },
      },
      {
        $match: {
          timestampDate: {
            $gte: new Date(updatedDate.split("T")[0] + "z"),
          },
        },
      },
      {
        $match: {
          $or: [
            {
              timestampDate: {
                $gt: new Date(updatedDate),
              },
            },
            {
              $or: [
                {
                  $and: [
                    {
                      $and: [
                        {
                          timestampDate: {
                            $gte: new Date(updatedDate.split("T")[0] + "Z"),
                          },
                        },
                        {
                          timestampDate: {
                            $lte: new Date(updatedDate),
                          },
                        },
                      ],
                      // date: {
                      //   $eq: new Date(updatedDate.split("T")[0] + "z"),
                      // },
                    },
                    {
                      startTimestamp: {
                        $gt: new Date(updatedDate),
                      },
                    },
                  ],
                },
                //live
                {
                  $and: [
                    {
                      $and: [
                        {
                          timestampDate: {
                            $gte: new Date(updatedDate.split("T")[0] + "Z"),
                          },
                        },
                        {
                          timestampDate: {
                            $lte: new Date(updatedDate),
                          },
                        },
                      ],
                      // date: {
                      //   $eq: new Date(updatedDate.split("T")[0] + "z"),
                      // },
                    },
                    {
                      startTimestamp: {
                        $lte: new Date(updatedDate),
                      },
                    },
                    {
                      endTimestamp: {
                        $gte: new Date(updatedDate),
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        $addFields: {
          "shiftData.status": "$status",
          "shiftData.shiftId": "$_id",
          "shiftData.startTime": { $ifNull: ["$startTime", ""] },
          "shiftData.endTime": { $ifNull: ["$endTime", ""] },
          "shiftData.date": "$shiftData.date",
          "shiftData.dateTimeStamp": {
            $ifNull: ["$timestampDate", ""],
          },
          "shiftData.endTimeStamp": {
            $ifNull: ["$endTimestamp", ""],
          },
          "shiftData.startTimeStamp": {
            $ifNull: ["$startTimestamp", ""],
          },
        },
      },
      {
        $group: {
          _id: null,
          shiftData: { $push: "$shiftData" },
        },
      },
      {
        $set: {
          shiftData: {
            $sortArray: {
              input: "$shiftData",
              sortBy: { startTimeStamp: 1 },
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          shiftData: 1,
          status: 1,
        },
      },
    ]);

    const getPastShiftGames = await ScheduleGameRSVP.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$staffId", mongoose.Types.ObjectId(req.user.id)],
              },
              {
                $eq: ["$gameStatus", "published"],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          let: {
            scheduleDate: "$scheduleDate",
            eventId: "$eventid",
            staffRequirementId: "$staffRequirementId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$date", "$$scheduleDate"],
                    },
                    {
                      $eq: ["$eventid", "$$eventId"],
                    },
                    {
                      $eq: ["$status", "published"],
                    },
                    {
                      $eq: ["$staffRequirementdetail", "$$staffRequirementId"],
                    },
                  ],
                },
              },
            },
            {
              $group: {
                _id: {
                  eventid: "$eventid",
                  date: "$date",
                },
                eventid: {
                  $first: "$eventid",
                },
                venueid: {
                  $first: "$venueid",
                },
                teams: {
                  $first: "$teams",
                },
                date: {
                  $first: "$date",
                },
              },
            },
            {
              $lookup: {
                from: "events",
                localField: "eventid",
                foreignField: "_id",
                as: "eventData",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: [
                          "$organizationid",
                          mongoose.Types.ObjectId(team.organizationid),
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      logo: 1,
                      eventType: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$eventData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $lookup: {
                from: "venues",
                let: { venueId: "$venueid" },
                pipeline: [
                  {
                    $match: {
                      $expr: { $eq: ["$_id", "$$venueId"] },
                    },
                  },

                  {
                    $project: {
                      venueName: 1,
                    },
                  },
                ],
                as: "venueData",
              },
            },
            {
              $unwind: {
                path: "$venueData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "teams",
                localField: "teams.teamid",
                foreignField: "_id",
                as: "teams",
                pipeline: [
                  {
                    $project: {
                      name: 1,
                    },
                  },
                ],
              },
            },
            {
              $project: {
                teams: 1,
                eventData: 1,
                venueData: 1,
                date: 1,
                timeslot: 1,
              },
            },
          ],
          as: "shiftData",
        },
      },
      {
        $match: { shiftData: { $ne: [] } },
      },
      {
        $unwind: {
          path: "$shiftData",
        },
      },
      {
        $match: {
          timestampDate: {
            $lte: new Date(updatedDate),
          },
        },
      },
      {
        $match: {
          $or: [
            {
              timestampDate: {
                $lt: new Date(updatedDate.split("T")[0] + "z"),
              },
            },
            {
              $and: [
                {
                  $and: [
                    {
                      timestampDate: {
                        $gte: new Date(updatedDate.split("T")[0] + "Z"),
                      },
                    },
                    {
                      timestampDate: {
                        $lte: new Date(updatedDate),
                      },
                    },
                  ],
                  // date: {
                  //   $eq: new Date(updatedDate.split("T")[0] + "z"),
                  // },
                },
                {
                  endTimestamp: {
                    $lt: new Date(updatedDate),
                  },
                },
              ],
            },
          ],
        },
      },
      {
        $addFields: {
          "shiftData.status": "$status",
          "shiftData.shiftId": "$_id",
          "shiftData.startTime": { $ifNull: ["$startTime", ""] },
          "shiftData.endTime": { $ifNull: ["$endTime", ""] },
          "shiftData.date": "$shiftData.date",
          "shiftData.dateTimeStamp": {
            $ifNull: ["$timestampDate", ""],
          },
          "shiftData.endTimeStamp": {
            $ifNull: ["$endTimestamp", ""],
          },
          "shiftData.startTimeStamp": {
            $ifNull: ["$startTimestamp", ""],
          },
        },
      },
      {
        $group: {
          _id: null,
          shiftData: { $push: "$shiftData" },
        },
      },
      {
        $set: {
          shiftData: {
            $sortArray: {
              input: "$shiftData",
              sortBy: { endTimeStamp: -1 },
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          shiftData: 1,
          status: 1,
        },
      },
    ]);
    let getGamesData = {
      shiftData: [],
      pastShiftData: [],
    };
    // for (let shift of getGames[0].shiftData) {
    // let time = moment(shift.timeslot, ["h:mm a"]).format("hh:mm");
    // let [hours, minutes] = time.split(":").map(Number);
    // ++hours;
    // let entTime = hours + ":" + minutes;
    // shift.endTime = moment(entTime, ["h:mm"]).format("hh:mm a");
    // shift.startTime = shift.timeslot;

    if (getGames.length > 0) {
      for (let shift of getGames[0].shiftData) {
        let goingStaff = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Going",
        });

        let noGoingStaff = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Not Going",
        });

        let Maybe = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Maybe",
        });
        shift.totalGoing = goingStaff.length;
        shift.totalNotGoing = noGoingStaff.length;
        shift.totalMayBe = Maybe.length;
        getGamesData.shiftData.push(shift);
      }
    }

    if (getPastShiftGames.length > 0) {
      for (let shift of getPastShiftGames[0].shiftData) {
        let goingStaff = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Going",
        });

        let noGoingStaff = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Not Going",
        });

        let Maybe = await ScheduleGameRSVP.find({
          eventid: shift.eventData._id,
          scheduleDate: shift.date,
          gameStatus: "published",
          status: "Maybe",
        });
        shift.totalGoing = goingStaff.length;
        shift.totalNotGoing = noGoingStaff.length;
        shift.totalMayBe = Maybe.length;
        getGamesData.pastShiftData.push(shift);
      }
    }

    if (!getGames.length && !getPastShiftGames.length) {
      return sendResponse(res, false, 404, "No shifts found");
    }

    return sendResponse(
      res,
      true,
      200,
      "Game shifts fetched successfully.",
      getGamesData
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.getAllShifts = async (req, res, next) => {
  try {
    let team = await TeamModel.findOne({
      _id: req.query.teamId,
      organizationAdded: true,
    });
    if (!team) {
      return sendResponse(res, false, 404, "Organization team not found");
    }
    let date = new Date();
    let updatedDate = utcToZonedTime(date, req.headers.timezone);
    const getGames = await StaffShiftModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: [
                  "$assignedStaffId",
                  mongoose.Types.ObjectId(
                    req.query.userId ? req.query.userId : req.user.id
                  ),
                ],
              },
              {
                $eq: ["$isDeleted", false],
              },
              {
                $or: [
                  {
                    $gte: ["$startDateTime", new Date(updatedDate)],
                  },
                  {
                    $and: [
                      {
                        $lte: ["$startDateTime", new Date(updatedDate)],
                      },
                      {
                        $gte: ["$endDateTime", new Date(updatedDate)],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "eventData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    "$organizationid",
                    mongoose.Types.ObjectId(team.organizationid),
                  ],
                },
              },
            },
            {
              $project: {
                name: 1,
                logo: 1,
                eventType: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueId",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                venueName: 1,
              },
            },
          ],
          as: "venueData",
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "staffshiftrsvps",
          localField: "_id",
          foreignField: "staffShiftId",
          as: "shiftRSVP",
          pipeline: [
            {
              $match: {
                isDeleted: false,
              },
            },
            {
              $project: {
                proposedStartTime: 1,
                proposedEndTime: 1,
                status: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$shiftRSVP",
        },
      },
      {
        $project: {
          eventData: 1,
          venueData: 1,
          startDateTime: {
            $ifNull: ["$shiftRSVP.proposedStartTime", "$startDateTime"],
          },
          endDateTime: {
            $ifNull: ["$shiftRSVP.proposedEndTime", "$endDateTime"],
          },
          status: { $ifNull: ["$shiftRSVP.status", "Pending"] },
        },
      },
      {
        $sort: {
          startDateTime: 1,
        },
      },
    ]);

    const getPastShiftGames = await StaffShiftModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: [
                  "$assignedStaffId",
                  mongoose.Types.ObjectId(
                    req.query.userId ? req.query.userId : req.user.id
                  ),
                ],
              },
              {
                $eq: ["$isDeleted", false],
              },
              {
                $lt: ["$endDateTime", new Date(updatedDate)],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "eventData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    "$organizationid",
                    mongoose.Types.ObjectId(team.organizationid),
                  ],
                },
              },
            },
            {
              $project: {
                name: 1,
                logo: 1,
                eventType: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueId",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                venueName: 1,
              },
            },
          ],
          as: "venueData",
        },
      },
      {
        $unwind: {
          path: "$venueData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "staffshiftrsvps",
          localField: "_id",
          foreignField: "staffShiftId",
          as: "shiftRSVP",
          pipeline: [
            {
              $match: {
                isDeleted: false,
              },
            },
            {
              $project: {
                proposedStartTime: 1,
                proposedEndTime: 1,
                status: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$shiftRSVP",
        },
      },
      {
        $project: {
          eventData: 1,
          venueData: 1,
          startDateTime: {
            $ifNull: ["$shiftRSVP.proposedStartTime", "$startDateTime"],
          },
          endDateTime: {
            $ifNull: ["$shiftRSVP.proposedEndTime", "$endDateTime"],
          },
          status: { $ifNull: ["$shiftRSVP.status", "Pending"] },
        },
      },
      {
        $sort: {
          endDateTime: -1,
        },
      },
    ]);

    if (!getGames.length && !getPastShiftGames.length) {
      return sendResponse(res, false, 404, "No shifts found");
    }

    let getGamesData = {
      shiftData: getGames,
      pastShiftData: getPastShiftGames,
    };
    return sendResponse(
      res,
      true,
      200,
      "Game shifts fetched successfully.",
      getGamesData
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.shiftDetails = async (req, res, next) => {
  try {
    let shift = await StaffShiftModel.findOne({
      _id: req.query.shiftId,
      isDeleted: false,
    });
    if (!shift) {
      return sendResponse(res, false, 404, "Shift not found.");
    }

    let shiftEndTime = moment(shift.endDateTime).format("HH:mm");
    let shiftStartTime = moment(shift.startDateTime).format("HH:mm");
    //find if proposedEndTime exist
    let RSVPData = await StaffShiftRsvpModel.findOne({
      staffShiftId: req.query.shiftId,
      isDeleted: false,
    });
    if (
      RSVPData.proposedEndTime &&
      new Date(RSVPData.proposedEndTime) &&
      RSVPData.proposedStartTime &&
      new Date(RSVPData.proposedStartTime)
    ) {
      shiftEndTime = moment(RSVPData.proposedEndTime).format("HH:mm");
      shiftStartTime = moment(RSVPData.proposedStartTime).format("HH:mm");
    }
    const shiftData = await StaffShiftModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(req.query.shiftId),
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "eventData",
          pipeline: [
            {
              $project: {
                name: 1,
                logo: 1,
                eventType: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$eventData",
          preserveNullAndEmptyArrays: false,
        },
      },
      ...venuePipelineStage,
      {
        $lookup: {
          from: "staffshiftrsvps",
          localField: "_id",
          foreignField: "staffShiftId",
          as: "shiftRSVP",
          pipeline: [
            {
              $match: {
                isDeleted: false,
              },
            },
            {
              $project: {
                proposedStartTime: 1,
                proposedEndTime: 1,
                notes: 1,
                status: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$shiftRSVP",
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          let: {
            courtId: "$subvenueId",
            venueId: "$venueId",
          },
          localField: "eventId",
          foreignField: "eventid",
          as: "gameDetails",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: [
                        "$date",
                        new Date(
                          shift.startDateTime.toISOString().split("T")[0] + "z"
                        ),
                      ],
                    },
                    {
                      $eq: ["$status", "published"],
                    },
                    {
                      $eq: ["$isPracticeGame", false],
                    },
                    {
                      $eq: ["$venueid", "$$venueId"],
                    },
                    {
                      $eq: ["$courtid", "$$courtId"],
                    },
                  ],
                },
              },
            },
            getMongoTimeConvertFunction("endTime"),
            {
              $addFields: {
                END_TIME: "$TIME",
              },
            },
            getMongoTimeConvertFunction("startTime"),
            {
              $match: {
                $expr: {
                  $and: [
                    { $lt: ["$TIME", shiftEndTime] },
                    { $gte: ["$TIME", shiftStartTime] },
                  ],
                },
              },
            },
            ...lookupCalendarHistoryScoresStages,
            {
              $unwind: "$teams",
            },
            {
              $lookup: {
                from: "teams",
                let: { teamObj: "$teams", eventId: "$eventid" },
                localField: "teams.teamid",
                foreignField: "_id",
                as: "teams",
                pipeline: [
                  ...teamRegisteredName(),
                  {
                    $project: {
                      ...projectTeamRegisteredName(),
                      logo: 1,
                      teamid: "$_id",
                      home: "$$teamObj.home",
                      score: "$$teamObj.score",
                      won: "$$teamObj.won",
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                teams: {
                  $arrayElemAt: ["$teams", 0],
                },
                selectedStatScores: {
                  $ifNull: ["$calendarHistoryScores.teamsScores", []],
                },
              },
            },
            {
              $group: {
                _id: "$_id",
                teams: {
                  $push: "$teams",
                },
                divisionid: {
                  $first: "$divisionid",
                },
                startTime: {
                  $first: "$startTime",
                },
                endTime: {
                  $first: "$endTime",
                },
                selectedStatScores: {
                  $first: "$selectedStatScores",
                },
                isMobileCoachUpdatedScore: {
                  $first: "$isMobileCoachUpdatedScore",
                },
                TIME: {
                  $first: "$TIME",
                },
                isGameCompleted: {
                  $first: "$isGameCompleted",
                },
                bracketId: {
                  $first: "$bracketId",
                },
                ...makeGroupFirst([
                  ...scheduleGamesModelExhibitionFields,
                  ...scheduleGamesModelPlaceholderFields,
                  ...scheduleGamesModelTournamentsFields,
                  "isPlaceholder",
                ]),
              },
            },
            {
              $lookup: {
                from: "divisions",
                localField: "divisionid",
                foreignField: "_id",
                as: "divisionData",
                pipeline: [
                  {
                    $project: {
                      divisionName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: "$divisionData",
            },
            {
              $sort: {
                TIME: 1,
              },
            },
            ...lookupBracketStages,
            {
              $project: {
                endTime: 1,
                startTime: 1,
                teams: 1,
                divisionData: 1,
                selectedStatScores: 1,
                isMobileCoachUpdatedScore: 1,
                isGameCompleted: 1,
                bracket: 1,
                bracketId: 1,
                isPlaceholder: 1,
                ...makeSimpleProject([
                  ...scheduleGamesModelExhibitionFields,
                  ...scheduleGamesModelPlaceholderFields,
                  ...scheduleGamesModelTournamentsFields,
                ]),
              },
            },
          ],
        },
      },
      {
        $project: {
          eventData: 1,
          venueData: 1,
          courtData: 1,
          staffType: 1,
          startDateTime: {
            $ifNull: ["$shiftRSVP.proposedStartTime", "$startDateTime"],
          },
          endDateTime: {
            $ifNull: ["$shiftRSVP.proposedEndTime", "$endDateTime"],
          },
          status: {
            $ifNull: ["$shiftRSVP.status", "Pending"],
          },
          notes: {
            $ifNull: ["$shiftRSVP.notes", ""],
          },
          gameDetails: 1,
        },
      },
    ]);

    await addBracketFieldsToGames(shiftData[0]?.gameDetails, {
      deleteBracketFieldAfterwards: true,
      abbreviatedName: true,
    });

    return sendResponse(
      res,
      true,
      200,
      "Shift data fetched successfully.",
      shiftData[0]
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

async function updateStaffPay(
  staffid,
  organizationid,
  eventid,
  type,
  date,
  staffRequirementId,
  next,
  // eslint-disable-next-line no-unused-vars
  req
) {
  try {
    //finone udapte upsert
    if ((staffid, eventid)) {
      let pay;
      let bonus;
      let deduction = 0;

      //find payment overrides entry for given date with type Bonus
      let checkIfBonusPaymentOverridesExist =
        await PayementOverridesModel.findOne({
          staffId: staffid,
          type: "Bonus",
          startDate: {
            $eq: date,
          },
          organizationid: organizationid,
          // endDate: {
          //   $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
          // },
        });

      let checkIfDeductionPaymentOverridesExist =
        await PayementOverridesModel.findOne({
          staffId: staffid,
          type: "Deduction",
          startDate: {
            $eq: date,
          },
          organizationid: organizationid,
        });

      if (checkIfDeductionPaymentOverridesExist) {
        deduction = checkIfDeductionPaymentOverridesExist.amount;
      }

      if (checkIfBonusPaymentOverridesExist) {
        bonus = checkIfBonusPaymentOverridesExist.amount;
      }
      //find payment overrides entry for given date
      let checkIfGamePayPaymentOverridesExist =
        await PayementOverridesModel.findOne({
          staffId: staffid,
          type: "Game Pay",
          startDate: {
            $lte: date,
          },
          endDate: {
            $gte: date,
          },
          organizationid: organizationid,
        });

      if (checkIfGamePayPaymentOverridesExist) {
        pay = checkIfGamePayPaymentOverridesExist.amount;
      } else {
        let getEventDetail = await EventModel.findById(eventid);
        // if (type == "referee") {
        let getStaffLevel = await StaffLevelModel.findOne({
          user: staffid,
        });
        if (!getStaffLevel) {
          //create entry
          getStaffLevel = await StaffLevelModel.create({
            user: staffid,
            type: type,
          });
        }

        // get payAmount for above staffLevel from eventData
        if (getEventDetail.basePay) {
          if (getEventDetail.basePay.length > 0) {
            pay = getEventDetail.basePay[0].cost
              ? getEventDetail.basePay[0].cost
              : 0;
          }
        }

        if (getEventDetail.eventStaffBasePay) {
          if (type != "referee") {
            pay = getEventDetail.eventStaffBasePay;
          }
        }
      }

      let allGamesOnGivenDate = await schedulegamesModel.find({
        eventid: eventid,
        status: "published",
        date: date,
        staffRequirementdetail: staffRequirementId,
      });

      for (let game of allGamesOnGivenDate) {
        await StaffPayModel.findOneAndUpdate(
          { staffId: staffid, eventId: eventid, gameId: game._id },
          {
            staffId: staffid,
            organizationid: organizationid,
            eventId: eventid,
            pay: pay,
            bonus: bonus ? bonus : 0,
            gameId: game._id,
            deduction: deduction,
            type: type,
            scheduleDate: game.date,
            timestampDate: game.timestampDate,
          },
          { upsert: true, new: true }
        );
      }
    }
    return true;
  } catch (error) {
    logger.error(error);
    next(error);
  }
}

exports.acceptMyShift = async (req, res, next) => {
  try {
    let checkShiftExist = await ScheduleGameRSVP.findById(
      req.query.shiftInviteId
    );
    if (!checkShiftExist) {
      return sendResponse(res, false, 404, "Shift not found.");
    }

    await ScheduleGameRSVP.findOneAndUpdate(
      { _id: req.query.shiftInviteId },
      { $set: { status: "Going" } },
      { new: true }
    );

    if (checkShiftExist) {
      await updateStaffPay(
        req.user.id,
        checkShiftExist.organizationid,
        checkShiftExist.eventid,
        checkShiftExist.type,
        checkShiftExist.scheduleDate,
        checkShiftExist.staffRequirementId,
        next,
        req
      );
    }

    return sendResponse(
      res,
      true,
      200,
      "Shift invitation accepted successfully."
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.acceptShift = async (req, res, next) => {
  try {
    if (!req.query.shiftId) {
      return sendResponse(res, false, 422, "Shift ID required.");
    }

    let checkShiftRSVPExist = await StaffShiftRsvpModel.findOne({
      staffShiftId: req.query.shiftId,
    });
    if (!checkShiftRSVPExist) {
      return sendResponse(res, false, 404, "Shift rsvp not found.");
    }

    if (req.body.proposedStartTime && req.body.proposedEndTime) {
      await StaffShiftRsvpModel.findOneAndUpdate(
        { staffShiftId: req.query.shiftId, isDeleted: false },
        {
          $set: {
            status: "customRSVPRequested",
            ...req.body,
          },
        },
        { new: true }
      );

      return sendResponse(
        res,
        true,
        200,
        "Shift invitation accepted successfully."
      );
    }

    await StaffShiftRsvpModel.findOneAndUpdate(
      {
        staffShiftId: req.query.shiftId,
        isDeleted: false,
      },
      { $set: { status: "Accepted" } },
      { new: true }
    );

    return sendResponse(
      res,
      true,
      200,
      "Shift invitation accepted successfully."
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.declinedMyShift = async (req, res, next) => {
  try {
    let checkShiftExist = await ScheduleGameRSVP.findById(
      req.query.shiftInviteId
    );
    if (!checkShiftExist) {
      return sendResponse(res, false, 404, "Shift not found.");
    }

    await ScheduleGameRSVP.findOneAndUpdate(
      { _id: req.query.shiftInviteId },
      { $set: { status: "Not Going" } },
      { new: true }
    );
    return sendResponse(
      res,
      true,
      200,
      "Shift invitation declined successfully."
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.declinedShift = async (req, res, next) => {
  try {
    if (!req.query.shiftId) {
      return sendResponse(res, false, 422, "Shift ID required.");
    }
    let checkShiftRSVPExist = await StaffShiftRsvpModel.findOne({
      staffShiftId: req.query.shiftId,
    });
    if (!checkShiftRSVPExist) {
      return sendResponse(res, false, 404, "Shift rsvp not found.");
    }

    await StaffShiftRsvpModel.findOneAndUpdate(
      { staffShiftId: req.query.shiftId, isDeleted: false },
      { $set: { status: "Declined" } },
      { new: true }
    );
    return sendResponse(
      res,
      true,
      200,
      "Shift invitation declined successfully."
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

exports.updateStafflevel = async (req, res, next) => {
  try {
    let checkValidUser = await ProfileModel.findById(req.body.staffId);
    if (!checkValidUser) {
      return sendResponse(res, false, 404, "Staff not found.");
    }

    let organizer = await UserModel.findById(req.user.id);
    //finone udapte upsert
    await StaffModel.findOneAndUpdate(
      { user: req.body.staffId, organizationid: organizer.organizationid },
      {
        user: req.body.staffId,
        type: req.body.type,
        level: req.body.level,
        organizationid: organizer.organizationid,
      },
      { upsert: true, new: true }
    );
    return sendResponse(res, true, 200, "Staff level updated successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

//update staff game pay web app
exports.updateStaffGamePay = async (req, res, next) => {
  try {
    let checkValidUser = await ProfileModel.findById(req.params.staffId);
    if (!checkValidUser) {
      return sendResponse(res, false, 404, "Staff not found.");
    }

    if (req.body.reqType == "updatePaymentMethod") {
      await StaffPay.findOneAndUpdate(
        { _id: req.body.payId },
        { $set: { paymentMethod: req.body.paymentMethod } }
      );

      return sendResponse(
        res,
        true,
        200,
        "Staff payment method updated successfully."
      );
    }
    let date = new Date();
    let updatedDate = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);

    let paidDate = new Date(updatedDate.toISOString().split("T")[0] + "z");

    if (req.body.isPaid == true) {
      await StaffPay.findOneAndUpdate(
        { _id: req.body.payId },
        { $set: { isPaid: true, paymentDate: paidDate } }
      );
    }

    if (req.body.paidDate) {
      await StaffPay.findOneAndUpdate(
        { _id: req.body.payId },
        { $set: { isPaid: true, paymentDate: new Date(req.body.paidDate) } }
      );
    }

    if (req.body.isPaid == false) {
      await StaffPay.findOneAndUpdate(
        { _id: req.body.payId },
        { $set: { isPaid: false } }
      );

      await StaffPay.findOneAndUpdate(
        { _id: req.body.payId },
        { $unset: { paymentDate: 1 } }
      );
    }

    return sendResponse(res, true, 200, "Staff payment updated successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

//update staff game pay web app
exports.hiredStatus = async (req, res, next) => {
  try {
    let checkValidUser = await ProfileModel.findById(req.body.staffId);
    if (!checkValidUser) {
      return sendResponse(res, false, 404, "Staff not found.");
    }

    let checkInvite = await EventInvite.findOne({
      staffId: req.body.staffId,
      eventId: req.body.eventid,
    });
    if (checkInvite) {
      await EventInvite.findOneAndUpdate(
        { _id: checkInvite._id },
        { $set: { ishired: req.body.ishired } }
      );
      return sendResponse(res, true, 200, "Hired status updated successfully.");
    } else {
      return sendResponse(res, true, 402, "Staff not invted to event yet");
    }
  } catch (err) {
    logger.error(err);
    next(err);
  }
};
// send organization and event invite form event staff listing screen
exports.inviteStaffToOrgAndEvent = async (req, res, next) => {
  try {
    if (!req.body.phone) {
      return sendResponse(res, false, 400, "Please provide phone number.");
    }
    if (!req.body.eventid) {
      return sendResponse(res, false, 400, "Please provide eventId");
    }
    let organizationName;

    let user = await UserModel.findById(req.user.id)
      .populate("organizationid")
      .lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }

    organizationName = "All Ball";
    if (user?.organizationid?.nameOfOrganization) {
      organizationName = user?.organizationid?.nameOfOrganization.replace(
        /(^\w{1})|(\s+\w{1})/g,
        (letter) => letter.toUpperCase()
      );
    }

    //find team of these organization
    let team = await TeamModel.findOne({ organizationid: user.organizationid });
    if (!team) {
      return sendResponse(
        res,
        false,
        404,
        "Organization virtual team not found."
      );
    }

    let orginvite = await orgInvite(req, user, organizationName, team);
    if (orginvite.status == true) {
      let eventInviteData = await eventInvite(
        orginvite.staffId,
        organizationName,
        req,
        team,
        res
      );
      if (eventInviteData) {
        return sendResponse(res, true, 200, "Staff invited successfully.");
      } else {
        return sendResponse(
          res,
          false,
          500,
          "Something went wrong while inviting to event."
        );
      }
    } else {
      return sendResponse(
        res,
        false,
        500,
        "Something went wrong while inviting to org."
      );
    }
  } catch (error) {
    logger.error("staff.controller.inviteStaffToOrgAndEvent: internal error", {
      error,
    });
    next(error);
  }
};

// bell reminder api for event invited staff but user has not accepted or decliend the invite
exports.bellReminder = async (req, res, next) => {
  try {
    if (
      // eslint-disable-next-line no-prototype-builtins
      req.body.hasOwnProperty("staffIds") === false ||
      req.body.staffIds.length == 0
    ) {
      return sendResponse(res, false, 404, "Please provide staffIds.");
    }

    let user = await UserModel.findById(req.user.id)
      .populate("organizationid")
      .lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let pendingStaffData = await ProfileModel.find({
      _id: { $in: req.body.staffIds },
    });
    for (let x = 0; x < pendingStaffData.length; x++) {
      let checkEventExist = await EventModel.findOne({ _id: req.body.eventid });
      let text = `${checkEventExist.name} is reminding you about the invitation to work at their event. Please accept or decline the invitation by visiting your pending invites in the All Ball Mobile App as soon as possible.`;
      let UserData = await UserModel.findById(pendingStaffData[x].accountId);
      await sendSms(
        UserData.phone,
        text,
        "Bell reminder from event staff screen",
        req.route.path
      );
    }
    return sendResponse(res, true, 200, "Reminder sent to staff successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method createStaffShift
 * @description Creates a staffshift record for a particular event, place, and time range
 * @returns {Object}
 */
exports.createStaffShift = async (req, res, next) => {
  try {
    // Validate incomming data
    const eventId = req.body?.eventId;
    if (!eventId) {
      return sendResponse(res, false, 400, "Request is missing 'eventId'");
    }

    const venueId = req.body?.venueId;
    if (!venueId) {
      return sendResponse(res, false, 400, "Request is missing 'venueId'");
    }

    const subvenueId = req.body?.subvenueId;
    if (!subvenueId) {
      return sendResponse(res, false, 400, "Request is missing 'subvenueId'");
    }

    const startDateTime = req.body?.startDateTime;
    if (!startDateTime) {
      return sendResponse(
        res,
        false,
        400,
        "Request is missing 'startDateTime'"
      );
    }

    const endDateTime = req.body?.endDateTime;
    if (!endDateTime) {
      return sendResponse(res, false, 400, "Request is missing 'endDateTime'");
    }

    const staffType = req.body?.staffType;
    if (!staffType) {
      return sendResponse(res, false, 400, "Request is missing 'staffType'");
    }

    if (new Date(startDateTime) >= new Date(endDateTime)) {
      return sendResponse(
        res,
        false,
        400,
        "'startDateTime' must be earlier than 'endDateTime'"
      );
    }

    const staffLevel = req.body?.staffLevel || "";

    const newShift = await StaffShiftModel.create({
      eventId: eventId,
      venueId: venueId,
      subvenueId: subvenueId,
      startDateTime: startDateTime,
      endDateTime: endDateTime,
      staffType: staffType,
      staffLevel: staffLevel,
    });

    return sendResponse(res, true, 200, "Created new shift.", newShift);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method createBulkStaffShifts
 * @description Creates multiple staffshift records for a particular event, place, and time range
 * @returns {Object}
 */
exports.createBulkStaffShifts = async (req, res, next) => {
  try {
    let shiftsToImport = [];
    let shiftsWithErrors = [];

    const incommingShifts = req.body?.shifts;
    if (!incommingShifts || !Array.isArray(incommingShifts)) {
      return sendResponse(res, false, 400, "Request is missing 'shifts' array");
    }

    incommingShifts.forEach((shift) => {
      let errors = [];

      // Validate incomming data
      const eventId = shift.eventId;
      if (!eventId) {
        errors.push("Shift is missing 'eventId'");
      }

      const venueId = shift.venueId;
      if (!venueId) {
        errors.push("Shift is missing 'venueId'");
      }

      const subvenueId = shift.subvenueId;
      if (!subvenueId) {
        errors.push("Shift is missing 'subvenueId'");
      }

      const startDateTime = shift.startDateTime;
      if (!startDateTime) {
        errors.push("Shift is missing 'startDateTime'");
      }

      const endDateTime = shift.endDateTime;
      if (!endDateTime) {
        errors.push("Shift is missing 'endDateTime'");
      }

      if (new Date(startDateTime) >= new Date(endDateTime)) {
        errors.push("'startDateTime' must be earlier than 'endDateTime'");
      }

      const staffType = shift.staffType;
      if (!staffType) {
        errors.push("Shift is missing 'staffType'");
      }

      const staffLevel = shift.staffLevel || "";

      // Don't try to insert a shift with missing data
      if (errors.length > 0) {
        shiftsWithErrors.push({ shift: shift, errors: errors });
        return;
      }

      shiftsToImport.push({
        eventId: eventId,
        venueId: venueId,
        subvenueId: subvenueId,
        startDateTime: startDateTime,
        endDateTime: endDateTime,
        staffType: staffType,
        staffLevel: staffLevel,
      });
    });

    let importResults = null;

    if (shiftsToImport.length > 0) {
      importResults = await StaffShiftModel.insertMany(shiftsToImport, {
        ordered: false,
      });
    }

    return sendResponse(res, true, 200, "Inserted shifts.", {
      importResults,
      shiftsWithErrors,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getStaffShiftsByEvent
 * @description Queries staffshift records by event.  Allows optional filter by staff member
 * @returns {Object}
 */
exports.getStaffShiftsByEvent = async (req, res, next) => {
  try {
    let filterCriteria = {
      eventId: null,
      isDeleted: false,
    };

    // Validate incomming data
    const eventId = req.body?.eventId;
    if (!eventId) {
      return sendResponse(res, false, 400, "Request is missing 'eventId'");
    }
    filterCriteria.eventId = eventId;

    const staffId = req.body?.staffId;
    if (staffId) {
      filterCriteria.assignedStaffId = staffId;
    }

    const staffShifts = await StaffShiftModel.find(filterCriteria).lean();

    sendResponse(
      res,
      true,
      200,
      "Returning shifts for event.",
      staffShifts,
      staffShifts.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method assignStaffShift
 * @description Assign a staff member to a staffshift
 * @returns {Object}
 */
exports.assignStaffShift = async (req, res, next) => {
  try {
    // Validate incomming data
    const shiftId = req.body?.shiftId;
    if (!shiftId) {
      return sendResponse(res, false, 400, "Request is missing 'shiftId'");
    }

    const staffId = req.body?.staffId;
    if (!staffId) {
      return sendResponse(res, false, 400, "Request is missing 'staffId'");
    }

    // Query existing shift
    const existingShift = await StaffShiftModel.findById(shiftId).lean();
    if (!existingShift) {
      return sendResponse(res, false, 400, "Shift was not found");
    }

    if (existingShift.assignedStaffId.toString() == staffId) {
      return sendResponse(
        res,
        false,
        400,
        "Shift is already assigned to this staff"
      );
    }

    if (existingShift.assignedStaffId) {
      // Delete the existing RSVP for original staff member
      await StaffShiftRsvpModel.findOneAndUpdate(
        {
          staffShiftId: shiftId,
          staffId: existingShift.assignedStaffId,
          isDeleted: false,
        },
        { isDeleted: true }
      );

      // Send notification to original shift owner
      // TODO
    }

    // Update existing Shift
    const updatedShift = await StaffShiftModel.findByIdAndUpdate(
      shiftId,
      { assignedStaffId: staffId },
      { new: true }
    );

    // Create a new RSVP for new staff member
    await StaffShiftRsvpModel.create({
      staffShiftId: shiftId,
      staffId: staffId,
    });

    // Send notification to new shift owner
    // TODO

    sendResponse(
      res,
      true,
      200,
      "Shift staff assignment updated",
      updatedShift,
      1
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method unassignStaffShift
 * @description Unassign a staff member from a staffshift
 * @returns {Object}
 */
exports.unassignStaffShift = async (req, res, next) => {
  try {
    // Validate incomming data
    const shiftId = req.body?.shiftId;
    if (!shiftId) {
      return sendResponse(res, false, 400, "Request is missing 'shiftId'");
    }

    // Query existing shift
    const existingShift = await StaffShiftModel.findById(shiftId).lean();
    if (!existingShift) {
      return sendResponse(res, false, 400, "Shift was not found");
    }

    if (existingShift.assignedStaffId) {
      // Delete the existing RSVP for original staff member
      await StaffShiftRsvpModel.findOneAndUpdate(
        {
          staffShiftId: shiftId,
          staffId: existingShift.assignedStaffId,
          isDeleted: false,
        },
        { isDeleted: true }
      );

      // Send notification to original shift owner
      // TODO
    }

    // Update existing Shift
    const updatedShift = await StaffShiftModel.findByIdAndUpdate(
      shiftId,
      { assignedStaffId: null },
      { new: true }
    );

    sendResponse(
      res,
      true,
      200,
      "Shift staff assignment removed",
      updatedShift,
      1
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method updateStaffShiftTimes
 * @description Update the start and end times of a staffshift
 * @returns {Object}
 */
exports.updateStaffShiftTimes = async (req, res, next) => {
  try {
    // Validate incomming data
    const shiftId = req.body?.shiftId;
    if (!shiftId) {
      return sendResponse(res, false, 400, "Request is missing 'shiftId'");
    }

    const startDateTime = req.body?.startDateTime;
    if (!startDateTime) {
      return sendResponse(
        res,
        false,
        400,
        "Request is missing 'startDateTime'"
      );
    }
    const endDateTime = req.body?.endDateTime;
    if (!endDateTime) {
      return sendResponse(res, false, 400, "Request is missing 'endDateTime'");
    }
    if (new Date(startDateTime) >= new Date(endDateTime)) {
      return sendResponse(
        res,
        false,
        400,
        "'startDateTime' must be earlier than 'endDateTime'"
      );
    }

    // Query existing shift
    const existingShift = await StaffShiftModel.findById(shiftId).lean();

    if (
      startDateTime === existingShift.startDateTime &&
      endDateTime === existingShift.endDateTime
    ) {
      return sendResponse(
        res,
        false,
        400,
        "Shift is already assigned to this start and end time"
      );
    }

    // Update existing shift
    const updatedShift = await StaffShiftModel.findByIdAndUpdate(
      shiftId,
      {
        startDateTime: startDateTime,
        endDateTime: endDateTime,
      },
      { new: true }
    );

    if (existingShift.assignedStaffId) {
      // The shift is already assigned to someone
      // Send notification to shift owner of change
      // TODO
    }

    sendResponse(res, true, 200, "Shift times updated", updatedShift, 1);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method deleteStaffShift
 * @description Delete a staffshift
 * @returns {Object}
 */
exports.deleteStaffShift = async (req, res, next) => {
  try {
    // Validate incomming data
    const shiftId = req.body?.shiftId;
    if (!shiftId) {
      return sendResponse(res, false, 400, "Request is missing 'shiftId'");
    }

    // Update existing shift
    const updatedShift = await StaffShiftModel.findByIdAndUpdate(
      shiftId,
      { isDeleted: true },
      { new: true }
    );

    if (updatedShift.assignedStaffId) {
      // Delete the existing RSVP for original staff member
      await StaffShiftRsvpModel.findOneAndUpdate(
        {
          staffShiftId: shiftId,
          staffId: updatedShift.assignedStaffId,
          isDeleted: false,
        },
        { isDeleted: true }
      );

      // Send notification to original shift owner
      // TODO
    }

    sendResponse(res, true, 200, "Shift deleted", updatedShift, 1);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getStaffShiftRsvps
 * @description Queries staffshiftrsvp records.  Allows filtering by staff member and/or event with further filtering by time
 * @returns {Object}
 */
exports.getStaffShiftRsvps = async (req, res, next) => {
  try {
    let shiftFilterCriteria = {
      isDeleted: false,
    };

    const eventId = req.body?.eventId;
    if (eventId) {
      shiftFilterCriteria.eventId = eventId;
    }

    const staffId = req.body?.staffId;
    if (staffId) {
      shiftFilterCriteria.assignedStaffId = staffId;
    }

    // Need at least one filter criteria
    if (!eventId && !staffId) {
      return sendResponse(
        res,
        false,
        400,
        "Request needs at least one filter criteria: 'eventId', 'staffId'"
      );
    }

    const startDateTime = req.body?.startDateTime;
    if (startDateTime) {
      shiftFilterCriteria.startDateTime = { $gte: new Date(startDateTime) };
    }

    const endDateTime = req.body?.endDateTime;
    if (endDateTime) {
      shiftFilterCriteria.endDateTime = { $lte: new Date(endDateTime) };
    }

    // Query for matching shifts
    const shifts = await StaffShiftModel.find(shiftFilterCriteria)
      .select(["_id"])
      .lean();

    // Query RSVPs for these shifts
    const rsvps = await StaffShiftRsvpModel.find({
      staffShiftId: { $in: shifts.map((shift) => shift._id) },
    }).lean();

    sendResponse(res, true, 200, "Returning shift RSVPs.", rsvps, rsvps.length);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method updateStaffShiftRsvp
 * @description Updates a staffshiftrsvp record
 * @returns {Object}
 */
exports.updateStaffShiftRsvp = async (req, res, next) => {
  try {
    // Validate incomming data
    const rsvpId = req.body?.rsvpId;
    if (!rsvpId) {
      return sendResponse(res, false, 400, "Request is missing 'rsvpId'");
    }

    let fieldsToUpdate = {};

    const response = req.body?.response;
    if (response) {
      fieldsToUpdate.response = response;
    }

    const notes = req.body?.notes;
    if (notes) {
      fieldsToUpdate.notes = notes;
    }

    const proposedStartTime = req.body?.proposedStartTime;
    if (proposedStartTime) {
      fieldsToUpdate.proposedStartTime = proposedStartTime;
    }
    const proposedEndTime = req.body?.proposedEndTime;
    if (proposedEndTime) {
      fieldsToUpdate.proposedEndTime = proposedEndTime;
    }

    if (
      proposedStartTime &&
      proposedEndTime &&
      new Date(proposedStartTime) >= new Date(proposedEndTime)
    ) {
      return sendResponse(
        res,
        false,
        400,
        "'proposedStartTime' must be earlier than 'proposedEndTime'"
      );
    }

    const updatedRsvp = await StaffShiftRsvpModel.findByIdAndUpdate(
      rsvpId,
      fieldsToUpdate,
      { new: true }
    );

    sendResponse(res, true, 200, "Updated RSVP.", updatedRsvp, 1);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getStaffShifts
 * @description list staff shifts
 * @returns {Object}
 */
exports.getStaffShifts = async (req, res, next) => {
  try {
    const { eventId, date, courtId, rsvpStatus } = req.query;
    if (!isValidObjectId(eventId)) {
      return sendResponse(res, false, 400, "Invalid event id");
    }
    const eventDetail = await EventModel.findById(eventId)
      .select(["organizationid"])
      .lean();

    const condition = {};
    const staffDetailPipeline = [];
    let status = rsvpStatus ? { status: rsvpStatus } : {};

    if (isValidObjectId(courtId)) {
      condition.subvenueId = new mongoose.Types.ObjectId(courtId);
    }

    if (date) {
      const staffDate = new Date(date);
      const nextDate = addOneDayToDate(new Date(date));
      condition.startDateTime = {
        $gte: staffDate,
      };

      condition.endDateTime = {
        $lt: nextDate,
      };

      staffDetailPipeline.push(
        {
          $lookup: {
            from: "availabilities",
            as: "calendar",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$userId", "$$staffId"],
                  },
                  date: staffDate,
                },
              },
            ],
          },
        },
        ...staffLevelPipeline(eventDetail.organizationid),
        ...getUserRatingLookup()
      );
    }

    const getData = await StaffShiftModel.aggregate([
      {
        $match: {
          eventId: new mongoose.Types.ObjectId(eventId),
          isDeleted: false,
          ...condition,
        },
      },
      {
        $lookup: {
          from: "staffshiftrsvps",
          localField: "_id",
          foreignField: "staffShiftId",
          as: "rsvpData",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                ...status,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$rsvpData",
          preserveNullAndEmptyArrays: !rsvpStatus,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "assignedStaffId",
          foreignField: "_id",
          as: "staffData",
          let: {
            staffId: "$assignedStaffId",
          },
          pipeline: [
            ...staffDetailPipeline,
            {
              $project: {
                accountId: 1,
                name: {
                  $concat: ["$firstName", " ", "$lastName"],
                },
                firstName: 1,
                lastName: 1,
                calendar: {
                  $ifNull: ["$calendar", []],
                },
                profileImage: 1,
                coordinates: "$location.coordinates",
                distance: "-",
                staffId: "$_id",
                level: "$staffLevelDetail.level",
                rating: {
                  $round: [
                    {
                      $divide: [
                        {
                          $sum: ["$callQuantity", "$professionalism"],
                        },
                        2,
                      ],
                    },
                    2,
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffData",
          preserveNullAndEmptyArrays: true,
        },
      },
      ...venuePipelineStage,
      {
        $addFields: {
          gameCounts: 3,
        },
      },
      {
        $sort: {
          "staffData.name": -1,
        },
      },
    ]);

    // calculating staff distance
    const result = getData.map((shift) => {
      if (!shift.staffData?.coordinates || !shift.venueData?.coordinates) {
        return shift;
      }
      shift.staffData.distance = calcGeodistanceLonLat(
        shift.staffData?.coordinates,
        shift.venueData?.coordinates
      );
      return shift;
    });

    return sendResponse(
      res,
      true,
      200,
      "StaffShifts fetched successfully.",
      result
    );
  } catch (error) {
    logger.error("staff.controller.getStaffShifts internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @method saveStaffShifts
 * @description Save staff shifts
 * @returns {Object}
 */
exports.saveStaffShifts = async (req, res, next) => {
  try {
    const shiftsToImport = [];
    const shiftsWithErrors = [];
    const staffShiftRsvpImports = [];
    const incommingShifts = req.body?.shifts;
    if (!incommingShifts || !Array.isArray(incommingShifts)) {
      return sendResponse(res, false, 400, "Request is missing 'shifts' array");
    }
    const staffShiftIds = incommingShifts
      .filter((x) => isValidObjectId(x._id))
      .map((x) => x._id);
    // fetch all staffids to compare update of assigned staff id
    const findShiftRsvps = await StaffShiftRsvpModel.find({
      staffShiftId: {
        $in: staffShiftIds,
      },
      isDeleted: false,
    }).lean();
    const findShifts = await StaffShiftModel.find({
      _id: {
        $in: staffShiftIds,
      },
      isDeleted: false,
    });

    const groupedById = indexById(JSON.parse(JSON.stringify(findShifts)));

    // groupBy staffShiftId
    const staffShiftRsvpsByShiftId = indexByProperty(
      findShiftRsvps,
      (x) => x.staffShiftId
    );

    const staffDeleteShifts = req.body?.deletedShifts;
    if (!Array.isArray(staffDeleteShifts)) {
      return sendResponse(res, false, 400, "Request is missing 'shifts' array");
    }

    staffDeleteShifts.forEach((shift) => {
      if (!isValidObjectId(shift._id)) {
        shiftsWithErrors.push({
          shift: shift,
          errors: ["Shift is missing '_id' in deleteShifts"],
        });
      }

      if (isValidObjectId(shift.rsvpData?._id)) {
        staffShiftRsvpImports.push({
          updateOne: {
            filter: {
              _id: shift.rsvpData?._id,
            },
            update: {
              $set: {
                isDeleted: true,
              },
            },
          },
        });
      }

      shiftsToImport.push({
        updateMany: {
          filter: {
            _id: shift._id,
          },
          update: {
            $set: {
              isDeleted: true,
            },
          },
        },
      });
    });

    incommingShifts.forEach((shift) => {
      let errors = [];

      // Validate incomming data
      const eventId = shift.eventId;
      if (!isValidObjectId(eventId)) {
        errors.push("Shift is missing 'eventId'");
      }

      const venueId = shift.venueId;
      if (!isValidObjectId(venueId)) {
        errors.push("Shift is missing 'venueId'");
      }

      const subvenueId = shift.subvenueId;
      if (!isValidObjectId(subvenueId)) {
        errors.push("Shift is missing 'subvenueId'");
      }

      const startDateTime = shift.startDateTime;
      if (!startDateTime) {
        errors.push("Shift is missing 'startDateTime'");
      }

      const endDateTime = shift.endDateTime;
      if (!endDateTime) {
        errors.push("Shift is missing 'endDateTime'");
      }

      if (new Date(startDateTime) >= new Date(endDateTime)) {
        errors.push("'startDateTime' must be earlier than 'endDateTime'");
      }

      const staffType = shift.staffType;
      if (!staffType) {
        errors.push("Shift is missing 'staffType'");
      }

      const staffLevel = shift.staffLevel || "";
      const updateObj = {
        eventId,
        venueId,
        subvenueId,
        startDateTime,
        endDateTime,
        staffType,
        staffLevel,
      };

      // Don't try to insert a shift with missing data
      if (errors.length > 0) {
        shiftsWithErrors.push({ shift: shift, errors: errors });
        return;
      }

      // create new shift id
      shift._id = isValidObjectId(shift._id)
        ? shift._id
        : new mongoose.Types.ObjectId();

      // check assignedStaffId and create its staffshiftrsvp
      if (isValidObjectId(shift.assignedStaffId)) {
        updateObj.assignedStaffId = shift.assignedStaffId;
        const updateRsvp = {
          staffShiftId: shift._id,
          staffId: shift.assignedStaffId,
        };
        const unsetObj = {};
        const compareShift = groupedById[shift._id.toString()];

        if (
          compareShift?.startDateTime !== shift.startDateTime ||
          compareShift?.endDateTime !== shift.endDateTime
        ) {
          updateRsvp.status = "Pending";
          updateRsvp.notes = "";
          unsetObj.proposedStartTime = "";
          unsetObj.proposedEndTime = "";
        }
        staffShiftRsvpImports.push({
          updateOne: {
            filter: {
              staffShiftId: shift._id,
              staffId: shift.assignedStaffId,
              isDeleted: false,
            },
            update: {
              $set: updateRsvp,
              $unset: unsetObj,
            },
            upsert: true,
          },
        });
      }

      // check assignedStaffId and staffId in rsvp if different then delete
      if (staffShiftRsvpsByShiftId[shift._id.toString()]) {
        staffShiftRsvpsByShiftId[shift._id.toString()].forEach((rsvp) => {
          // if staff removed or new staff assigned delete old one
          if (
            !shift.assignedStaffId ||
            shift.assignedStaffId !== rsvp.staffId?.toString()
          ) {
            staffShiftRsvpImports.push({
              updateOne: {
                filter: {
                  staffShiftId: shift._id,
                  staffId: rsvp.staffId,
                  isDeleted: false,
                },
                update: {
                  $set: {
                    isDeleted: true,
                  },
                },
              },
            });
          }
        });
      }

      // unset if assignedStaffId not in request
      let removeStaffId = !shift.assignedStaffId ? { assignedStaffId: "" } : {};
      shiftsToImport.push({
        updateOne: {
          filter: {
            _id: isValidObjectId(shift._id)
              ? shift._id
              : new mongoose.Types.ObjectId(),
          },
          update: {
            $set: updateObj,
            $unset: removeStaffId,
          },
          upsert: true,
        },
      });
    });
    if (shiftsToImport.length > 0) {
      await StaffShiftModel.bulkWrite(shiftsToImport);
    }

    if (staffShiftRsvpImports.length > 0) {
      await StaffShiftRsvpModel.bulkWrite(staffShiftRsvpImports);
    }
    let staffShifts = null;
    if (req.body.shiftDate) {
      const staffDate = new Date(req.body.shiftDate);
      const nextDate = addOneDayToDate(new Date(req.body.shiftDate));
      const condition = {};
      condition.startDateTime = {
        $gte: staffDate,
      };

      condition.endDateTime = {
        $lt: nextDate,
      };
      const findStaffShifts = await StaffShiftModel.find({
        isDeleted: false,
        subvenueId: req.body.courtId,
        eventId: req.body.eventId,
        ...condition,
      }).lean();
      staffShifts = staffShiftCounts(findStaffShifts);
    }

    return sendResponse(res, true, 200, "Saved shifts.", {
      shiftsWithErrors,
      staffShifts,
    });
  } catch (error) {
    logger.error("staff.controller.saveStaffShifts internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @method getEventStaff
 * @description Get staffs of event
 * @returns {Object}
 */
exports.getEventStaff = async (req, res, next) => {
  try {
    const { eventId, startDateTime, endDateTime, staffType } = req.body;
    if (!isValidObjectId(eventId)) {
      return sendResponse(res, false, 400, "Invalid eventId");
    }
    const eventDetail = await EventModel.findOne({ _id: eventId }).lean();
    if (!eventDetail) {
      return sendResponse(res, false, 400, "Event not found");
    }
    let type = staffType ? { type: staffType } : {};
    let dateCalendarMatch = {};
    let dateShiftMatch = {};
    if (startDateTime && endDateTime) {
      // fetches unavailable dates that match
      dateCalendarMatch = {
        pipeline: [
          {
            $match: {
              date: new Date(startDateTime.split("T")[0] + "Z"),
            },
          },
        ],
      };

      // to check whether time range is conflicting with existing time
      dateShiftMatch = {
        $or: [
          {
            startDateTime: {
              $gte: new Date(startDateTime), // input startDatetime is lower or equal to document startDateTime
            },
            endDateTime: {
              $lte: new Date(endDateTime), // and input endDateTime is greater or equal to document endDateTime
            },
          },
          {
            startDateTime: {
              $lte: new Date(startDateTime), // input startDatetime is greater or equal to document startDateTime
            },
            endDateTime: {
              $gt: new Date(startDateTime), // and input startDatetime is lower or equal to document endDateTime
            },
          },
          {
            startDateTime: {
              $lt: new Date(endDateTime), // input endDateTime is greater or equal to document startDateTime
            },
            endDateTime: {
              $gte: new Date(endDateTime), // input endDateTime is lower or equal to document endDateTime
            },
          },
        ],
      };
    }

    const eventStaffs = await EventInvite.aggregate([
      {
        $match: {
          eventId: mongoose.Types.ObjectId(eventId),
          ishired: true,
          ...type,
        },
      },
      {
        $lookup: {
          as: "userData",
          from: "profiles",
          foreignField: "_id",
          localField: "staffId",
          let: {
            staffId: "$staffId",
          },
          pipeline: [
            ...staffLevelPipeline(eventDetail.organizationid),
            ...getUserRatingLookup(),
            {
              $project: {
                accountId: 1,
                firstName: 1,
                lastName: 1,
                name: { $concat: ["$firstName", " ", "$lastName"] },
                profileImage: 1,
                coordinates: "$location.coordinates",
                level: "$staffLevelDetail.level",
                rating: {
                  $round: [
                    {
                      $divide: [
                        {
                          $sum: ["$callQuantity", "$professionalism"],
                        },
                        2,
                      ],
                    },
                    2,
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userData",
        },
      },
      {
        $lookup: {
          as: "calendar",
          from: "availabilities",
          foreignField: "userId",
          localField: "staffId",
          ...dateCalendarMatch,
        },
      },
      {
        $lookup: {
          as: "staffshifts",
          from: "staffshifts",
          foreignField: "assignedStaffId",
          localField: "staffId",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                eventId: mongoose.Types.ObjectId(eventId),
                ...dateShiftMatch,
              },
            },
            {
              $lookup: {
                from: "staffshiftrsvps",
                localField: "_id",
                foreignField: "staffShiftId",
                as: "rsvpData",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$rsvpData",
              },
            },
          ],
        },
      },
    ]);

    return sendResponse(res, true, 200, "Event staffs.", eventStaffs);
  } catch (error) {
    logger.error("staff.controller.getEventStaff internal:error", {
      error,
    });
    next(error);
  }
};

/**
 * @method updateStaffCustomRsvps
 * @description updateStaffCustomRsvps
 * @returns {Object}
 */
exports.updateStaffCustomRsvps = async (req, res, next) => {
  try {
    const updateShifts = [];
    const updateStaffShiftRsvp = [];
    const updateCustomRsvps = req.body?.updateCustomRsvps;
    if (!updateCustomRsvps || !Array.isArray(updateCustomRsvps)) {
      return sendResponse(
        res,
        false,
        400,
        "Request is missing 'updateCustomRsvps' array"
      );
    }
    updateCustomRsvps.forEach((rsvp) => {
      const {
        startDateTime,
        endDateTime,
        shiftId,
        rsvpId,
        status,
        assignedStaffId,
      } = rsvp;
      switch (status) {
        case "Accept": {
          updateShifts.push({
            updateOne: {
              filter: {
                _id: shiftId,
              },
              update: {
                $set: {
                  startDateTime,
                  endDateTime,
                },
              },
            },
          });
          updateStaffShiftRsvp.push({
            updateOne: {
              filter: {
                _id: rsvpId,
              },
              update: {
                $set: {
                  status: "Accepted",
                },
              },
            },
          });
          break;
        }
        case "Reject": {
          updateShifts.push({
            updateOne: {
              filter: {
                _id: shiftId,
              },
              update: {
                $unset: {
                  assignedStaffId: "",
                },
              },
            },
          });
          updateStaffShiftRsvp.push({
            updateOne: {
              filter: {
                _id: rsvpId,
              },
              update: {
                $set: {
                  status: "customRSVPDeclined",
                  isDeleted: true,
                },
              },
            },
          });
          break;
        }
        case "New": {
          updateShifts.push({
            updateOne: {
              filter: {
                _id: shiftId,
              },
              update: {
                $set: {
                  assignedStaffId,
                },
              },
            },
          });
          updateStaffShiftRsvp.push({
            updateOne: {
              filter: {
                _id: rsvpId,
              },
              update: {
                $set: {
                  status: "customRSVPDeclined",
                  isDeleted: true,
                },
              },
            },
          });

          updateStaffShiftRsvp.push({
            insertOne: {
              document: {
                staffShiftId: shiftId,
                staffId: assignedStaffId,
              },
            },
          });
          break;
        }
      }
    });

    if (updateShifts.length > 0) {
      await StaffShiftModel.bulkWrite(updateShifts);
    }

    if (updateStaffShiftRsvp.length > 0) {
      await StaffShiftRsvpModel.bulkWrite(updateStaffShiftRsvp);
    }

    return sendResponse(res, true, 200, "updated shifts.");
  } catch (error) {
    logger.error("staff.controller.updateStaffCustomRsvps internal:error", {
      error,
    });
    next(error);
  }
};

const getFilteredPNSetting = (notificationPreference) => {
  if (notificationPreference) {
    return notificationPreference.notificationPreferences.filter(
      (n) => n.pnType == "invitation"
    );
  }
};
// Internal Helper Functions
const orgInvite = async (req, user, organizationName, team) => {
  try {
    let fcmTokens = [];

    let text, notificationPreference;
    let invitingUser = await UserModel.findOne({
      phone: req.body.phone,
    }).lean();
    let user = await UserModel.findById(req.user.id).lean();
    //check if already invited but declined org team invite
    let checkDeleteInvite = await StaffInvite.findOne({
      phone: req.body.phone,
      invitedOrganizationId: user.organizationid,
      isDeleted: true,
    }).lean();

    if (checkDeleteInvite) {
      //update already created team invite to pending
      await TeamInviteModel.findOneAndUpdate(
        {
          mobileNumber: req.body.phone,
          teamId: team._id,
          status: "Declined",
        },
        {
          $set: {
            status: "Pending",
          },
        }
      );

      await StaffInvite.findOneAndUpdate(
        {
          phone: req.body.phone,
          invitedOrganizationId: user.organizationid,
          isDeleted: true,
        },
        { $set: { isDeleted: false } }
      );

      if (invitingUser) {
        notificationPreference = await NotificationPreference.findOne({
          accountId: invitingUser._id,
        }).lean();
        //sending PN on org invite
        if (invitingUser.fcmToken) {
          fcmTokens.push(invitingUser.fcmToken);
        }
        let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
        let profile = await ProfileModel.findById(
          invitingUser.defaultProfileId
        );
        let response = await firebaseDynamicLink(
          profile._id,
          profile.selectedTeam ? profile.selectedTeam : allBallTeam._id,
          "teamInvite"
        );
        text = `${organizationName} has invited you to work at their event! Visit your pending invites to accept. ${response.shortLink}`;
      }

      await sendSms(
        req.body.phone,
        text,
        "Invite game staff module",
        req.route.path
      );

      const invitationSetting = getFilteredPNSetting(notificationPreference);
      if (
        (fcmTokens.length > 0 && !notificationPreference) ||
        (fcmTokens.length > 0 &&
          invitationSetting?.length > 0 &&
          invitationSetting[0].isActive)
      ) {
        FcmNotification(
          `${organizationName} has invited you to register to work in their events!`,
          fcmTokens,
          {
            url: `allball://invitation/teamInvite`,
            pnType: "invitation",
          }
        );
      }

      return {
        status: true,
        staffId: invitingUser ? invitingUser.defaultProfileId : "",
        phone: req.body.phone,
      };
    }

    if (!invitingUser) {
      text = `${organizationName} has invited you to register to work in their events! Download the All Ball app and accept the invitation to participate! ${process.env.UNIVERSAL_LINK}`;
    } else {
      //sending PN on org invite
      if (invitingUser.fcmToken) {
        fcmTokens.push(invitingUser.fcmToken);
      }
      let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
      let profile = await ProfileModel.findById(invitingUser.defaultProfileId);
      let response = await firebaseDynamicLink(
        profile._id,
        profile.selectedTeam ? profile.selectedTeam : allBallTeam._id,
        "teamInvite"
      );
      text = `${organizationName} has invited you to work at their event! Visit your pending invites to accept. ${response.shortLink}`;
    }

    //check if already invite exist
    let teamInviteCheck = await TeamInviteModel.findOne({
      profileId: invitingUser ? invitingUser.defaultProfileId : "",
      mobileNumber: req.body.phone,
      isDeleted: false,
      teamId: team._id,
      $or: [
        {
          status: "Pending",
        },
        {
          status: "Accepted",
        },
      ],
    });

    if (teamInviteCheck) {
      return {
        status: true,
        staffId: invitingUser ? invitingUser.defaultProfileId : "",
        phone: req.body.phone,
      };
    }

    let obj = {
      profileId: invitingUser ? invitingUser.defaultProfileId : "",
      name: invitingUser ? invitingUser.name : "",
      role: "Referee",
      mobileNumber: req.body.phone,
      teamId: team._id,
      createdBy: user.defaultProfileId,
    };
    await TeamInviteModel.create(obj);

    await sendSms(
      req.body.phone,
      text,
      "Invite game staff module",
      req.route.path
    );

    notificationPreference = await NotificationPreference.findOne({
      accountId: invitingUser._id,
    }).lean();

    const invitationSetting = getFilteredPNSetting(notificationPreference);
    if (
      (fcmTokens.length > 0 && !notificationPreference) ||
      (fcmTokens.length > 0 &&
        invitationSetting?.length > 0 &&
        invitationSetting[0].isActive)
    ) {
      FcmNotification(
        `${organizationName} has invited you to register to work in their events!`,
        fcmTokens,
        {
          url: `allball://invitation/teamInvite`,
          pnType: "invitation",
          inviteType: "teamInvite",
        }
      );
    }

    req.body.invitedBy = req.user.id;
    req.body.invitedOrganizationId = user.organizationid._id; // saving invited organization id in staff invite model to fetch organization base staff's
    await StaffInvite.create(req.body);
    return {
      status: true,
      staffId: invitingUser ? invitingUser.defaultProfileId : "",
      phone: req.body.phone,
    };
  } catch (error) {
    logger.error("staff.controller.orgInvite: internal error", {
      error,
    });
    return false;
  }
};

const eventInvite = async (staffId, organizationName, req, team, res) => {
  try {
    let refereesId = [];

    if (staffId != "") {
      refereesId.push(staffId);
      let date = new Date();
      let updatedDate = moment(date).format("YYYY-MM-DD");
      updatedDate = new Date(updatedDate);
      let fcmTokens = [];
      // sending virtual team invitation to staff if program manager invited staff to event
      let checkEventExist = await EventModel.findById(req.body.eventid);
      if (!checkEventExist) {
        return sendResponse(res, false, 404, "Event not found.");
      }

      //check event end Date passed?
      if (
        checkEventExist.endDate <
        new Date(updatedDate.toISOString().split("T")[0] + "z")
      ) {
        return sendResponse(res, false, 422, "Event is past the end date.");
      }
      let checkIfVirtualTeamExist;
      if (checkEventExist.organizationid) {
        checkIfVirtualTeamExist = await TeamModel.findOne({
          organizationid: checkEventExist.organizationid,
        });
        if (!checkIfVirtualTeamExist) {
          return sendResponse(
            res,
            false,
            404,
            "Organization virtual team not found."
          );
        }
      }

      let user = await UserModel.findById(req.user.id)
        .populate("organizationid")
        .lean();

      let organizationName = "All Ball";
      if (user?.organizationid?.nameOfOrganization) {
        organizationName = user?.organizationid?.nameOfOrganization.replace(
          /(^\w{1})|(\s+\w{1})/g,
          (letter) => letter.toUpperCase()
        );
      }

      const newarra = [];

      let allBallTeam = await TeamModel.findOne({ name: "Team All Ball" });
      for (let i of refereesId) {
        let staff = await ProfileModel.findById(i);
        if (!staff) {
          return sendResponse(res, false, 404, "Staff not found.");
        }
        const obj = {
          invitedBy: user.defaultProfileId,
          eventId: req.body.eventid,
          staffId: i,
        };
        let checkEventInviteExist = await EventInvite.findOne({
          eventId: req.body.eventid,
          staffId: i,
          rsvp: { $ne: "rejected" },
        });
        if (!checkEventInviteExist) {
          //check for rejected event invite
          let checkRejectedInvite = await EventInvite.findOne({
            eventId: req.body.eventid,
            staffId: i,
            rsvp: "rejected",
          });
          if (checkRejectedInvite) {
            await EventInvite.findOneAndUpdate(
              {
                eventId: req.body.eventid,
                staffId: i,
                rsvp: "rejected",
              },
              {
                $set: {
                  rsvp: "invited",
                },
              }
            );
          } else {
            let staffAccount = await UserModel.findById(staff.accountId).select(
              ["fcmToken", "phone"]
            );
            const notificationPreference = await NotificationPreference.findOne(
              { accountId: staffAccount._id }
            ).lean();

            const invitationSetting = getFilteredPNSetting(
              notificationPreference
            );

            if (
              (staffAccount.fcmToken && !notificationPreference) ||
              (staffAccount.fcmToken &&
                invitationSetting?.length > 0 &&
                invitationSetting[0].isActive)
            ) {
              fcmTokens.push(staffAccount.fcmToken);
            }

            let response = await firebaseDynamicLink(
              i,
              staff.selectedTeam ? staff.selectedTeam : allBallTeam._id,
              "eventInvite"
            );
            const text = `${organizationName} has invited you to register to work in their Event ${checkEventExist.name}! Download the All Ball app and accept the invitation to participate! ${response.shortLink}`;
            newarra.push(obj);

            await sendSms(
              staffAccount.phone,
              text,
              "Invite game staff to event module",
              req.route.path
            );

            if (fcmTokens.length > 0) {
              FcmNotification(
                `${organizationName} has invited you to register to work in their Event ${checkEventExist.name}. Open All Ball now for more details!`,
                fcmTokens,
                {
                  url: `allball://invitation/eventInvite`,
                  pnType: "invitation",
                  inviteType: "eventInvite",
                }
              );
            }
            await EventInvite.create(newarra);
          }
        }
      }
    } else {
      await EventInvite.create({
        invitedBy: req.user.id,
        eventId: req.body.eventid,
        staffId: staffId,
        phone: req.body.phone,
      });

      await sendSms(
        req.body.phone,
        `${organizationName} has invited you to register to work in their events! Download the All Ball app and accept the invitation to participate! ${process.env.UNIVERSAL_LINK}`,
        "Invite game staff to event module",
        req.route.path
      );
    }
    return true;
  } catch (error) {
    logger.error(error);
    return false;
  }
};

exports.checkIfUnavailabilityExist = async (req, res, next) => {
  try {
    if (!req.body.startDateTime || !req.body.endDateTime) {
      return sendResponse(
        res,
        false,
        422,
        "Dates required to check unavailability."
      );
    }

    const checkUnavailableDates = await Availability.find({
      userId: req.user.id,
      date: new Date(req.body.startDateTime.split("T")[0] + "z"),
    });

    if (checkUnavailableDates.length) {
      const shiftStartTime = moment(req.body.startDateTime).format("hh:mm A");
      const shiftEndTime = moment(req.body.endDateTime).format("hh:mm A");

      let flag = false;
      for (let date of checkUnavailableDates) {
        if (
          checkAvailability(shiftStartTime, shiftEndTime, date.unavailableTime)
        ) {
          flag = true;
        }
      }

      if (flag) {
        return sendResponse(res, true, 200, "OK", {
          status: true,
          message:
            "You have unavailability scheduled during this shift, are you sure you would like to accept?",
        });
      }
      return sendResponse(res, true, 200, "OK", {
        status: false,
        message: "No unavailability found.",
      });
    }

    return sendResponse(res, true, 200, "OK", {
      status: false,
      message: "No unavailability found.",
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const venuePipelineStage = [
  {
    $lookup: {
      from: "venues",
      localField: "venueId",
      foreignField: "_id",
      pipeline: [
        {
          $project: {
            venueName: 1,
            coordinates: "$venueLocation.coordinates",
          },
        },
      ],
      as: "venueData",
    },
  },
  {
    $unwind: {
      path: "$venueData",
      preserveNullAndEmptyArrays: false,
    },
  },
  {
    $lookup: {
      from: "courts",
      localField: "subvenueId",
      foreignField: "_id",
      pipeline: [
        {
          $project: {
            courtName: 1,
          },
        },
      ],
      as: "courtData",
    },
  },
  {
    $unwind: {
      path: "$courtData",
      preserveNullAndEmptyArrays: false,
    },
  },
];
