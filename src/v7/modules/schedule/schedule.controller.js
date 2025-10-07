const { sendResponse } = require("../../helpers/requestHandler.helper");
const ScheduleModel = require("./schedule.model");
const StaffModel = require("../userAuth/user.model");
const validateMongoObjectId = require("../../validationSchema/rules/validateMongoObjectId.rule");
const schedulegamesModel = require("../schedulegames/schedulegames.model").default;
const mongoose = require("mongoose");
const moment = require("moment");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * Description: create schedule staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.createStaffSchedule = async (req, res, next) => {
  try {
    const checkStaff = await StaffModel.findOne({
      _id: req.user.id,
      role: "gameStaff",
    });
    if (!checkStaff) {
      return sendResponse(res, false, 400, "User should be gameStaff.");
    }
    const schedule = await ScheduleModel.create(req.body);
    return sendResponse(
      res,
      true,
      200,
      "Staff schedule saved successfully.",
      schedule
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get schedule of staffId
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getScheduleByStaffId = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let id = req.params.userId;
    if (req.route.path == "/bystaff") {
      await validateMongoObjectId(req.query.id);
      id = req.query.id;
    }
    const data = await ScheduleModel.find({ userId: id })
      .lean()
      .limit(limit)
      .skip(skipData)
      .sort({ createdAt: -1 });

    if (!data.length > 0)
      return sendResponse(res, true, 200, "No records found.", data);

    return sendResponse(
      res,
      true,
      200,
      "Staff schedule fetch successfully.",
      data,
      data.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get mobile schedule of staffId
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getMobileScheduleByStaffId = async (req, res, next) => {
  try {
    let unavailableStaffDatesCounts = 0;
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let id = req.params.userId;
    if (req.route.path == "/bystaff") {
      await validateMongoObjectId(req.query.id);
      id = req.query.id;
    }
    let date = new Date();
    let updatedDate = moment(date).format("YYYY-MM-DD");
    updatedDate = new Date(updatedDate);
    const unavailableStaffDates = await ScheduleModel.aggregate([
      {
        $match: {
          userId: mongoose.Types.ObjectId(id),
          date: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
          },
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $project: {
          createdAt: 1,
          date: 1,
          startTime: 1,
          description: 1,
          endTime: 1,
          startTimeStamp: 1,
          endTimeStamp: 1,
          dateTimeStamp: { $ifNull: ["$startTimeStamp", "$dateTimeStamp"] },
          userId: 1,
        },
      },
      {
        $sort:{
          "startTimeStamp" :1
        }
      },
      {
        $limit: limit,
      },
      {
        $skip: skipData,
      },
    ]);

    const availableStaffDates = await schedulegamesModel.aggregate([
      {
        $match: {
          date: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
          },
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffAvailablity",
          pipeline: [
            {
              $match: {
                $expr: {
                  $or: [
                    {
                      $in: [mongoose.Types.ObjectId(id), "$referee"],
                    },
                    {
                      $in: [mongoose.Types.ObjectId(id), "$scorekeeper"],
                    },
                    {
                      $in: [mongoose.Types.ObjectId(id), "$clockmanager"],
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      { $match: { staffAvailablity: { $ne: [] } } },
      {
        $project: {
          date: 1,
          startTime: "$timeslot",
          endTime: 1,
          // startTimestamp: 1,
          startTimeStamp: "$startTimestamp",
          // endTimestamp: 1,
          endTimeStamp: "$endTimestamp",
          // timestampDate: { $ifNull: ["$startTimestamp", "$timestampDate"] },
          dateTimeStamp: { $ifNull: ["$startTimestamp", "$timestampDate"] },
        },
      },
      {
        $sort:{
          "startTimeStamp":1
        }
      }
    ],);

    if (!unavailableStaffDates?.length > 0 && !availableStaffDates?.length > 0)
      return sendResponse(res, true, 200, "No records found.");

    if (unavailableStaffDates?.length > 0)
      unavailableStaffDatesCounts = unavailableStaffDates.length;

    let result = {
      unavailableStaffDates: unavailableStaffDates,
      availableStaffDates: availableStaffDates,
    };
    //let newArray=unavailableStaffDates.concat(availableStaffDates)

    return sendResponse(
      res,
      true,
      200,
      "Staff schedule fetch successfully.",
      result,
      unavailableStaffDatesCounts
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get schedule of staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.updateStaffSchedule = async (req, res, next) => {
  try {
    let data = await ScheduleModel.find({ userId: req.body.userId }).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Schedule not found.");
    }
    await ScheduleModel.deleteMany({
      userId: req.body.userId,
    });
    const schedule = await ScheduleModel.create(req.body.schedule);
    return sendResponse(
      res,
      true,
      200,
      "Schedule updated successfully.",
      schedule
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get single schedule
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getSingleScheduleId = async (req, res, next) => {
  try {
    let data = await ScheduleModel.findById(req.query.id).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Schedule not found.");
    }
    return sendResponse(res, true, 200, "Schedule found successfully.", data);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Description: get all staff's schedule
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getAllSchedules = async (req, res, next) => {
  try {
    let condition = {};
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let data = await ScheduleModel.find(condition)
      .lean()
      .limit(limit)
      .skip(skipData)
      .sort({ createdAt: -1 });
    if (!data) {
      return sendResponse(res, true, 404, "Schedule not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Schedules found successfully.",
      data,
      data.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
