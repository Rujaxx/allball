const { sendResponse } = require("../../helpers/requestHandler.helper");
const Availability = require("./availability.model");
const StaffRSVPModel = require("../staff/staffShiftRsvp.model").default;
const StaffShiftModel = require("../staff/staffShift.model").default;
const { utcToZonedTime } = require("date-fns-tz");
const validateMongoObjectId = require("../../validationSchema/rules/validateMongoObjectId.rule");
const mongoose = require("mongoose");
const moment = require("moment");
const logger = require("../../../../app-config/utills/winston.util");
const { checkAvailability } = require("../../helpers/dateTime.helper");
const generateDateRange = async (
  from,
  to,
  step = 1,
  modifier = "day",
  format = "YYYY-MM-DD"
) => {
  try {
    const dates = [];
    for (let single of from) {
      if (typeof single != "string") {
        single = single.toISOString().split("T")[0];
      } else {
        single = single.split("T")[0];
      }
      if (typeof to != "string") {
        to = to.toISOString().split("T")[0];
      } else {
        to = to.split("T")[0];
      }

      // always pass date as DD-MM-YYYY without z in moment
      let currentDate = moment(single);
      const lastDate = moment(to);
      while (currentDate <= lastDate) {
        dates.push(currentDate.format(format) + "z");
        currentDate = currentDate.add(step, modifier);
      }
    }
    return dates;
  } catch (error) {
    return error;
  }
};

const transformDate = async ({ date, day, step, modifier }) => {
  try {
    let startDate = date;
    let fromdate = moment(startDate);
    // fromdate.add(1, "days");
    while (fromdate.format("d") != day) {
      if (fromdate.format("dddd") == "Saturday") {
        //if last day of week then, added step for recurring
        fromdate = fromdate.add(step, modifier);
        //assign date to start of week
        fromdate = moment(fromdate).day("Sunday").week(moment(fromdate).week());
      } else {
        fromdate.add(1, "days");
      }
    }
    const nextDay = fromdate;
    return new Date(nextDay);
  } catch (error) {
    logger.error(error);
    return error;
  }
};

const calculateRecurringDates = async (req, res, next) => {
  try {
    const availableDays = req.body.recurring.weekdays;
    const startDate = new Date(req.body.date);
    const endDate = req.body.recurring.endDate;
    const weeks = req.body.recurring.weeks;
    if (weeks === 0) {
      return sendResponse(
        res,
        true,
        422,
        "Please enter a valid value, weeks should be greater than 0"
      );
    }
    let arry = [];
    for (let day of availableDays) {
      let collect = await transformDate({
        date: startDate,
        day,
        step: weeks,
        modifier: "week",
      });
      arry.push(collect);
    }
    return await generateDateRange(arry, endDate, weeks, "week", "YYYY-MM-DD");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

const updateOverlappingGameRSVP = async (req, next, allAvailability) => {
  try {
    let updatedDate = utcToZonedTime(new Date(), req.headers.timezone);

    const AvailabilityIds = allAvailability.map((id) =>
      mongoose.Types.ObjectId(id)
    );

    //get all upcoming shifts
    const allPendingRSVP = await StaffShiftModel.aggregate([
      {
        $match: {
          assignedStaffId: mongoose.Types.ObjectId(req.body.userId),
          $or: [
            {
              startDateTime: { $gte: new Date(updatedDate) },
            },
            {
              $and: [
                {
                  startDateTime: { $lte: new Date(updatedDate) },
                },
                {
                  endDateTime: { $gte: new Date(updatedDate) },
                },
              ],
            },
          ],
          isDeleted: false,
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
                staffId: mongoose.Types.ObjectId(req.body.userId),
                status: "Pending",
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
      {
        $project: {
          startDateTime: {
            $ifNull: ["$rsvpData.proposedStartTime", "$startDateTime"],
          },
          endDateTime: {
            $ifNull: ["$rsvpData.proposedEndTime", "$endDateTime"],
          },
          rsvpId: "$rsvpData._id",
          shiftCreatedAt: "$rsvpData.createdAt",
        },
      },
    ]);

    //check if any unavailable date selected?
    const allUnavailability = await Availability.find({
      _id: { $in: AvailabilityIds },
      userId: req.body.userId,
    }).lean();

    let allOverlapShifts = [];
    for (let rsvp of allPendingRSVP) {
      let checkIfUnavailable = allUnavailability.filter((record) => {
        if (
          moment(record.date).isSame(
            moment(new Date(rsvp.startDateTime.toISOString().split("T")[0])),
            "day"
          )
        ) {
          return record;
        }
      });
      if (checkIfUnavailable.length) {
        const shiftStartTime = moment(rsvp.startDateTime).format("hh:mm A");
        const shiftEndTime = moment(rsvp.endDateTime).format("hh:mm A");
        const isDateTimeMatched = checkAvailability(
          shiftStartTime,
          shiftEndTime,
          checkIfUnavailable[0].unavailableTime
        );

        if (isDateTimeMatched) {
          allOverlapShifts.push(rsvp.rsvpId);
        }
      }
    }
    await StaffRSVPModel.updateMany(
      {
        _id: { $in: allOverlapShifts },
      },
      {
        $set: {
          status: "Declined",
        },
      }
    );

    return;
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

const mergeOverlappingTime = (unavailableTime, next) => {
  try {
    if (unavailableTime.length < 2) {
      return unavailableTime;
    }
    let availability = unavailableTime[0];
    let newStartTime = unavailableTime[1].startTime;
    let newEndTime = unavailableTime[1].endTime;

    // Parse the times using Moment.js
    let availableStart = moment(availability.startTime, "hh:mm A");
    let availableEnd = moment(availability.endTime, "hh:mm A");
    let newStart = moment(newStartTime, "hh:mm A");
    let newEnd = moment(newEndTime, "hh:mm A");

    // Calculate the overlapping times
    let overlapStart = moment.max(availableStart, newStart);
    let overlapEnd = moment.min(availableEnd, newEnd);
    // Check for overlap
    if (overlapStart.isSameOrBefore(overlapEnd)) {
      // logger.info(
      //   `Overlapping Time: ${overlapStart.format(
      //     "hh:mm A"
      //   )} to ${overlapEnd.format("hh:mm A")}`
      // );

      return [
        {
          startTime: moment.min(availableStart, newStart).format("hh:mm A"),
          endTime: moment.max(availableEnd, newEnd).format("hh:mm A"),
        },
      ];
    } else {
      // console.log("No overlapping time");
      return unavailableTime;
    }
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

const checkIfAllDayUnavailability = (unavailableTime) => {
  return (
    unavailableTime[0].startTime.toUpperCase() == "12:00 AM" &&
    unavailableTime[0].endTime.toUpperCase() == "11:59 PM"
  );
};

const checkIfSameDay = (date, endDate) => {
  return moment(endDate).isSame(moment(date));
};

/**
 * Description: create schedule staff
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.createStaffAvailability = async (req, res, next) => {
  try {
    let scheduleData = [];
    let allNewAvailability = [];
    if (req.body.recurring?.repeat) {
      if (req.body.recurring.weeks === 0) {
        return sendResponse(
          res,
          true,
          422,
          "Please enter a valid value, weeks should be greater than 0"
        );
      }

      const dates = await calculateRecurringDates(req, res, next);
      if (dates.length > 0) {
        for (let date of dates) {
          let ifDateExist = await Availability.findOne({
            userId: req.body.userId,
            date: new Date(date),
          }).lean();
          if (ifDateExist) {
            //check if existing unavailable time is full day (12:00 AM - 11:59 PM), if yes don't override
            if (
              checkIfAllDayUnavailability(ifDateExist.unavailableTime) &&
              !checkIfSameDay(req.body.date, req.body.recurring.endDate)
            ) {
              continue;
            }

            if (
              ifDateExist.unavailableTime.length == 2 &&
              !checkIfAllDayUnavailability(req.body.unavailableTime)
            ) {
              continue;
            }

            let mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );
            if (
              ifDateExist.unavailableTime.length == 1 &&
              req.body.unavailableTime.length < 2 &&
              !checkIfAllDayUnavailability(ifDateExist.unavailableTime)
            ) {
              let concatExistingSavedRange = [];
              concatExistingSavedRange.push(
                ifDateExist.unavailableTime[0],
                req.body.unavailableTime[0]
              );
              mergedTime = mergeOverlappingTime(concatExistingSavedRange, next);
            }
            await Availability.findByIdAndUpdate(ifDateExist._id, {
              $set: {
                date: new Date(date),
                unavailableTime: mergedTime,
                recurring: req.body.recurring,
                userId: req.body.userId,
              },
            });
            allNewAvailability.push(ifDateExist._id);
          } else {
            const mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );
            scheduleData.push({
              date: new Date(date),
              unavailableTime: mergedTime,
              recurring: req.body.recurring,
              userId: req.body.userId,
            });
          }
        }
      }
    } else {
      if (
        (req.body.recurring.endDate &&
          new Date(req.body.recurring.endDate) != new Date(req.body.date)) ||
        new Date(req.body.recurring.endDate) == new Date(req.body.date)
      ) {
        let isNonRecurringContinuosEvent = true;
        if (checkIfSameDay(req.body.date, req.body.recurring.endDate)) {
          isNonRecurringContinuosEvent = false;
        }

        let currentDate = moment(req.body.date);
        const lastDate = moment(req.body.recurring.endDate);
        while (currentDate <= lastDate) {
          let ifDateExist = await Availability.findOne({
            userId: req.body.userId,
            date: new Date(currentDate),
          }).lean();
          if (ifDateExist) {
            //check if existing unavailable time is full day (12:00 AM - 11:59 PM), if yes don't override
            if (
              checkIfAllDayUnavailability(ifDateExist.unavailableTime) &&
              isNonRecurringContinuosEvent
            ) {
              currentDate = currentDate.add(1, "day");
              continue;
            }

            if (
              ifDateExist.unavailableTime.length == 2 &&
              isNonRecurringContinuosEvent &&
              !checkIfAllDayUnavailability(req.body.unavailableTime)
            ) {
              currentDate = currentDate.add(1, "day");
              continue;
            }
            let mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );
            if (
              ifDateExist.unavailableTime.length == 1 &&
              req.body.unavailableTime.length < 2 &&
              !checkIfAllDayUnavailability(ifDateExist.unavailableTime)
            ) {
              let concatExistingSavedRange = [];
              concatExistingSavedRange.push(
                ifDateExist.unavailableTime[0],
                req.body.unavailableTime[0]
              );
              mergedTime = mergeOverlappingTime(concatExistingSavedRange, next);
            }
            await Availability.findByIdAndUpdate(ifDateExist._id, {
              $set: {
                date: new Date(currentDate),
                unavailableTime: mergedTime,
                recurring: req.body.recurring,
                userId: req.body.userId,
              },
            });
            allNewAvailability.push(ifDateExist._id);
          } else {
            const mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );
            scheduleData.push({
              date: new Date(currentDate),
              unavailableTime: mergedTime,
              recurring: req.body.recurring,
              userId: req.body.userId,
            });
          }
          currentDate = currentDate.add(1, "day");
        }
      }
    }

    const schedule = await Availability.create(scheduleData);

    for (let data of schedule) {
      allNewAvailability.push(data._id);
    }
    await updateOverlappingGameRSVP(req, next, allNewAvailability);
    return sendResponse(
      res,
      true,
      200,
      "Unavailability Updated Successfully",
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
exports.getAvailabilityByStaffId = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let id = req.params.userId;
    if (req.route.path == "/bystaff") {
      await validateMongoObjectId(req.query.id);
      id = req.query.id;
    }
    const data = await Availability.find({ userId: id })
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
exports.getMobileAvailabilityByStaffId = async (req, res, next) => {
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
    let updatedDate = utcToZonedTime(date, req.headers.timezone);
    const unavailableStaffDates = await Availability.aggregate([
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
          unavailableTime: 1,
          userId: 1,
        },
      },
      {
        $sort: {
          date: 1,
        },
      },
      {
        $limit: limit,
      },
      {
        $skip: skipData,
      },
    ]);

    const availableStaffDates = await StaffShiftModel.aggregate([
      {
        $match: {
          assignedStaffId: mongoose.Types.ObjectId(id),
          $or: [
            {
              startDateTime: { $gte: new Date(updatedDate) },
            },
            {
              $and: [
                {
                  startDateTime: { $lte: new Date(updatedDate) },
                },
                {
                  endDateTime: { $gte: new Date(updatedDate) },
                },
              ],
            },
          ],
          isDeleted: false,
        },
      },
      {
        $sort: {
          startDateTime: 1,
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
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$staffId", mongoose.Types.ObjectId(id)],
                    },
                    {
                      $in: [
                        "$status",
                        ["customRSVPRequested", "Pending", "Accepted"],
                      ],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                status: 1,
                proposedStartTime: 1,
                proposedEndTime: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$rsvpData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          startDateTime: {
            $ifNull: ["$rsvpData.proposedStartTime", "$startDateTime"],
          },
          endDateTime: {
            $ifNull: ["$rsvpData.proposedEndTime", "$endDateTime"],
          },
          status: "$rsvpData.status",
        },
      },
    ]);

    if (!unavailableStaffDates?.length > 0 && !availableStaffDates?.length > 0)
      return sendResponse(res, true, 200, "No Records Found");

    if (unavailableStaffDates?.length > 0)
      unavailableStaffDatesCounts = unavailableStaffDates.length;

    let result = {
      unavailableStaffDates: unavailableStaffDates,
      availableStaffDates: availableStaffDates,
    };

    return sendResponse(
      res,
      true,
      200,
      "Staff Availability Fetch Successfully",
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
//TODO can be merged in to createStaffAvailability
exports.updateStaffAvailability = async (req, res, next) => {
  try {
    const data = await Availability.findById(req.body.id).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Availability Not Found");
    }
    let allAvailability = [];
    let ifDateExist = await Availability.findOne({
      userId: req.body.userId,
      _id: { $ne: req.body.id },
      date: new Date(req.body.date),
    }).lean();
    const sameDay = checkIfSameDay(req.body.date, req.body.recurring.endDate);

    //this case comes when user edit another date to same date on which unavailability exist
    if (ifDateExist && sameDay) {
      await Availability.findByIdAndDelete(req.body.id);
      req.body.id = ifDateExist._id;
    }

    // When user is updating only single date
    if (sameDay) {
      let updated = await Availability.findOneAndUpdate(
        {
          _id: req.body.id,
        },
        {
          $set: {
            date: new Date(req.body.date),
            unavailableTime: mergeOverlappingTime(req.body.unavailableTime),
            recurring: req.body.recurring,
            userId: req.body.userId,
          },
        },
        { new: true }
      );
      return sendResponse(
        res,
        true,
        200,
        "Unavailability Updated Successfully",
        [updated]
      );
    }

    let scheduleData = [];
    let newSchedule = [];
    if (req.body.recurring?.repeat) {
      if (req.body.recurring.weeks === 0) {
        return sendResponse(
          res,
          true,
          422,
          "Please enter a valid value, weeks should be greater than 0"
        );
      }

      const dates = await calculateRecurringDates(req, res, next);
      if (dates.length > 0) {
        for (let date of dates) {
          let ifDateExist = await Availability.findOne({
            userId: req.body.userId,
            date: new Date(date),
          }).lean();
          if (ifDateExist) {
            //check if existing unavailable time is full day (12:00 AM - 11:59 PM), if yes don't override
            if (
              checkIfAllDayUnavailability(ifDateExist.unavailableTime) &&
              !sameDay
            ) {
              continue;
            }
            if (
              ifDateExist.unavailableTime.length == 2 &&
              !checkIfAllDayUnavailability(req.body.unavailableTime)
            ) {
              continue;
            }
            let mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );

            if (
              ifDateExist.unavailableTime.length == 1 &&
              req.body.unavailableTime.length < 2 &&
              !checkIfAllDayUnavailability(ifDateExist.unavailableTime)
            ) {
              let concatExistingSavedRange = [];
              concatExistingSavedRange.push(
                ifDateExist.unavailableTime[0],
                req.body.unavailableTime[0]
              );
              mergedTime = mergeOverlappingTime(concatExistingSavedRange, next);
            }
            await Availability.findByIdAndUpdate(ifDateExist._id, {
              $set: {
                date: new Date(date),
                unavailableTime: mergedTime,
                recurring: req.body.recurring,
                userId: req.body.userId,
              },
            });
            allAvailability.push(ifDateExist._id);
          } else {
            const mergedTime = mergeOverlappingTime(
              req.body.unavailableTime,
              next
            );
            scheduleData.push({
              date: new Date(date),
              unavailableTime: mergedTime,
              recurring: req.body.recurring,
              userId: req.body.userId,
            });
          }
        }
      }
    }

    if (
      !req.body.recurring?.repeat &&
      moment(req.body.recurring.endDate).isAfter(moment(req.body.date))
    ) {
      let isNonRecurringContinuosEvent = !sameDay;
      let currentDate = moment(req.body.date);
      const lastDate = moment(req.body.recurring.endDate);
      const datesInRange = await Availability.find({
        userId: req.body.userId,
        date: {
          $gte: new Date(req.body.date),
          $lte: new Date(req.body.recurring.endDate),
        },
      }).lean();
      while (currentDate <= lastDate) {
        const ifDateExist = datesInRange.find((singleDoc) => {
          return moment(singleDoc.date).isSame(currentDate);
        });
        if (ifDateExist) {
          //check if existing unavailable time is full day (12:00 AM - 11:59 PM), if yes don't override
          if (
            checkIfAllDayUnavailability(ifDateExist.unavailableTime) &&
            isNonRecurringContinuosEvent
          ) {
            currentDate = currentDate.add(1, "day");
            continue;
          }

          if (
            ifDateExist.unavailableTime.length == 2 &&
            isNonRecurringContinuosEvent &&
            !checkIfAllDayUnavailability(req.body.unavailableTime)
          ) {
            currentDate = currentDate.add(1, "day");
            continue;
          }
          let mergedTime = mergeOverlappingTime(req.body.unavailableTime, next);
          if (
            ifDateExist.unavailableTime.length == 1 &&
            req.body.unavailableTime.length < 2 &&
            !checkIfAllDayUnavailability(ifDateExist.unavailableTime)
          ) {
            let concatExistingSavedRange = [];
            concatExistingSavedRange.push(
              ifDateExist.unavailableTime[0],
              req.body.unavailableTime[0]
            );
            mergedTime = mergeOverlappingTime(concatExistingSavedRange, next);
          }
          await Availability.findByIdAndUpdate(ifDateExist._id, {
            $set: {
              date: new Date(currentDate),
              unavailableTime: mergedTime,
              recurring: req.body.recurring,
              userId: req.body.userId,
            },
          });
          allAvailability.push(ifDateExist._id);
        } else {
          const mergedTime = mergeOverlappingTime(
            req.body.unavailableTime,
            next
          );
          scheduleData.push({
            date: new Date(currentDate),
            unavailableTime: mergedTime,
            recurring: req.body.recurring,
            userId: req.body.userId,
          });
        }
        currentDate = currentDate.add(1, "day");
      }
    }

    newSchedule = await Availability.create(scheduleData);
    for (let data of newSchedule) {
      allAvailability.push(data._id);
    }
    await updateOverlappingGameRSVP(req, next, allAvailability);

    return sendResponse(res, true, 200, "Unavailability Updated Successfully", [
      ...newSchedule,
    ]);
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
exports.getAvailabilityById = async (req, res, next) => {
  try {
    let data = await Availability.findById(req.query.id).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Schedule Not found");
    }
    return sendResponse(res, true, 200, "Schedule Found Successfully", data);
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
exports.getAllAvailability = async (req, res, next) => {
  try {
    let condition = {};
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let data = await Availability.find(condition)
      .lean()
      .limit(limit)
      .skip(skipData)
      .sort({ createdAt: -1 });
    if (!data) {
      return sendResponse(res, true, 404, "Unavailability Not Found");
    }
    return sendResponse(
      res,
      true,
      200,
      "Unavailability Found Successfully",
      data,
      data.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.deleteAvailabilityById = async (req, res, next) => {
  try {
    let data = await Availability.findById(req.query.id).lean();
    if (!data) {
      return sendResponse(res, true, 404, "Unavailability Not Found");
    }

    await Availability.findByIdAndDelete(req.query.id);
    return sendResponse(res, true, 200, "Unavailability Updated Successfully");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};
