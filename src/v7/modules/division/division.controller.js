const mongoose = require("mongoose");
const DivisionModel = require("../division/division.model");
const EventModel = require("../event/event.model").default;
const UserModel = require("../userAuth/user.model");
const ScheduleGames = require("../schedulegames/schedulegames.model").default;
const EventRegistration =
  require("../eventRegistration/eventRegistration.model").default;
const { sendResponse } = require("../../helpers/requestHandler.helper");
const DIVISION_DATA = require("../../seeder/division.seeder");
const { LIMIT } = require("../../config/pagination.config");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method seederSaveDivisionData
 * @description Save division into application
 * @returns {Object}
 */

exports.seederSaveDivisionData = async () => {
  try {
    const divisionData = await DivisionModel.countDocuments();
    if (divisionData == 0) {
      await DivisionModel.create(DIVISION_DATA);
    }
  } catch (error) {
    logger.error(error);
  }
};

/**
 * @method addDivision
 * @param {string} divisionName      Division Name
 * @param {string} gender            Gender
 * @param {string} basedOn           Based on
 * @param {string} minAge            Min age
 * @param {string} maxAge            Max age
 * @param {string} minGrade          Min Grade
 * @param {string} maxGrade          Max grade
 * @param {string} level             Level
 * @param {string} referees          Referees
 * @param {string} scoreKeepers      Score keepers
 * @description Add division into the application
 * @returns {Object}
 */

exports.addDivision = async (req, res) => {
  try {
    let insertDivisions = [],
      divisionObject;
    let divisions = req.body.divisions;

    for (let i = 0; i < divisions.length; i++) {
      let gender = divisions[i].gender;
      let level = divisions[i].level;
      let customName = divisions[i].customName ? divisions[i].customName : {};
      let customDivision = divisions[i].customDivision
        ? divisions[i].customDivision
        : false;

      for (let j = 0; j < gender.length; j++) {
        for (let k = 0; k < level.length; k++) {
          let levelKey = level[k];
          let addLevel = level[k];
          if (customDivision) {
            addLevel = customName[level[k]];
          }
          // Same division name not allowed to create
          const getDivison = await DivisionModel.findOne({
            eventId: req.body.divisions[0].eventId,
            gender: divisions[i].gender,
            $or: [
              {
                level: addLevel,
              },
              {
                selectedLevel: level[k],
              },
            ],
            minAge: divisions[i].minAge,
            maxAge: divisions[i].maxAge,
            isDelete: false,
          });
          if (getDivison)
            return sendResponse(
              res,
              true,
              422,
              "Division already exists. Please choose different combination"
            );
          divisionObject = {
            ...divisions[i],
            gender: gender[j],
            level: addLevel,
            selectedLevel: levelKey,
            customName: { [levelKey]: addLevel },
          };
          //find
          insertDivisions.push(divisionObject);
        }
      }
    }

    let saveDivisions = await DivisionModel.create(insertDivisions);
    let eventId = saveDivisions[0].eventId;
    const getEvents = await DivisionModel.find({
      eventId: eventId,
      isDelete: false,
    })
      .lean()
      .select(["_id"]);
    await EventModel.updateOne(
      { _id: eventId },
      {
        $set: {
          divisionsId: getEvents,
        },
      }
    );
    return sendResponse(
      res,
      true,
      200,
      "Divisions added successfully.",
      saveDivisions
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getDivisions
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Divisions from application
 * @returns {Object}
 */

exports.getDivisions = async (req, res) => {
  try {
    let searchGender = req.query.searchGender;
    let eventId = req.query.eventId;
    let limit = req.query.limit ? parseInt(req.query.limit) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let condition = {};
    if (eventId) {
      condition = {
        isDelete: false,
        eventId: mongoose.Types.ObjectId(eventId),
      };
    } else {
      let findUser = await UserModel.findOne({ _id: req.user.id }).select(
        "organizationid"
      );
      let eventIds = [];
      let eventCondition = {};
      if (req.query.eventState === "current") {
        const currentDate = new Date(new Date().toISOString().split("T")[0]);
        eventCondition.startDate = { $lte: currentDate };
        eventCondition.endDate = { $gte: currentDate };
        eventCondition.status = "active";
      }
      if (findUser && findUser.organizationid && !eventId) {
        let findEvents = await EventModel.find({
          organizationid: findUser.organizationid,
          isDeleted: false,
          ...eventCondition,
        }).select("_id");
        eventIds = findEvents.map((x) => x._id);
        condition = {
          isDelete: false,
          eventId: { $in: eventIds },
        };
      }
    }

    if (searchGender) condition.gender = searchGender;
    const getDivisions = await DivisionModel.aggregate([
      {
        $match: { ...condition },
      },
      // { $sort: { gender: 1, level: 1 } },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "paid",
          pipeline: [
            {
              $match: {
                paid: true,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "registered",
          pipeline: [
            {
              $match: {
                // status: "registered",
                paymentStatus: { $ne: "paid" },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "teams",
        },
      },
      {
        $project: {
          _id: 1,
          divisionName: 1,
          gender: 1,
          level: 1,
          referees: 1,
          baseCost: 1,
          statMgrs: 1,
          clockMgrs: 1,
          customDivision: { $ifNull: ["$customDivision", false] },
          customName: {
            $ifNull: ["$customName", {}],
          },
          selectedLevel: {
            $ifNull: ["$selectedLevel", "$level"],
          },
          teams: {
            $size: {
              $ifNull: ["$teams", []],
            },
          },
          teamsData: "$teams.team",
          teamsRegistered: {
            $size: {
              $ifNull: ["$registered", []],
            },
          },
          teamsPaid: {
            $size: {
              $ifNull: ["$paid", []],
            },
          },
          createdAt: 1,
          basedOn: 1,
          minAge: 1,
          maxAge: 1,
          cost: { $ifNull: ["$cost", "0"] },
          eventId: 1,
          divisionGameDuration: 1,
        },
      },
      {
        $addFields: {
          minAgeInt: { $toInt: "$minAge" },
        },
      },
      { $sort: { gender: 1, minAgeInt: 1 } },
      // {
      //   $project: {
      //     minAgeInt: 0,
      //   },
      // },
      { $limit: limit },
      { $skip: skipData },
    ]);
    let levelOrder = ["elite", "competitive", "developmental", "learning"];
    getDivisions.sort((a, b) => {
      if (a.gender < b.gender) return -1;
      if (a.gender > b.gender) return 1;
      // If genders are the same, compare age
      if (a.minAgeInt < b.minAgeInt) return -1;
      if (a.minAgeInt > b.minAgeInt) return 1;
      // If ages are also the same, compare selectedLevel using levelOrder
      const levelA = a.selectedLevel ? levelOrder.indexOf(a.selectedLevel) : -1;
      const levelB = b.selectedLevel ? levelOrder.indexOf(b.selectedLevel) : -1;
      if (levelA !== -1 && levelB !== -1) {
        if (levelA < levelB) return -1;
        if (levelA > levelB) return 1;
      }

      if (!a.selectedLevel && !b.selectedLevel && a.level !== b.level) {
        if (a.level < b.level) return -1;
        if (a.level > b.level) return 1;
      }

      return 0;
    });
    let totalRecords = await DivisionModel.countDocuments(condition);
    if (getDivisions.length < 1) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "No records found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 200, "No records found.");
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Divisions fetched successfully.",
        totalRecords,
        data: getDivisions,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Divisions fetched successfully.",
      getDivisions,
      totalRecords
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method exportsDivisions
 * @description             Get Divisions from application and exports
 * @returns {Object}
 */

exports.exportsDivisions = async (req, res) => {
  try {
    let searchGender = req.query.searchGender;
    let eventId = req.params.eventId;
    if (!eventId) return sendResponse(res, false, 422, "EventId is required.");

    let condition = {
      isDelete: false,
      eventId: mongoose.Types.ObjectId(eventId),
    };

    if (searchGender) condition.gender = searchGender;
    const getDivisions = await DivisionModel.aggregate([
      {
        $match: { ...condition },
      },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "eventData",
          pipeline: [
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
          path: "$eventData",
        },
      },
      {
        $project: {
          divisionId: "$_id",
          divisionName: 1,
          gender: 1,
          level: 1,
          eventId: 1,
          eventName: "$eventData.name",
        },
      },
    ]);

    let totalRecords = await DivisionModel.countDocuments(condition);
    if (getDivisions.length > 0)
      return sendResponse(
        res,
        true,
        200,
        "Divisions fetched successfully.",
        getDivisions,
        totalRecords
      );
    else return sendResponse(res, true, 200, "No records found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getDivisionById
 * @param {objectId} id     Division Id  to get Division data
 * @description             Get Division By Id from the application
 * @returns {Object}
 */

exports.getDivisionById = async (req, res) => {
  try {
    const id = req.params.id;
    const getDivision = await DivisionModel.findById(id).lean();
    if (getDivision) {
      return sendResponse(
        res,
        true,
        200,
        "Division fetch successfully.",
        getDivision
      );
    } else return sendResponse(res, false, 404, "Division id not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method deleteDivision
 * @param {objectId} id     Division Id  to delete Division
 * @description             Delete Division into the application
 * @returns {Object}
 */

exports.deleteDivision = async (req, res) => {
  try {
    const id = req.params.id;
    const getDivision = await DivisionModel.findById(id).lean();
    const teamsRegistered = await EventRegistration.countDocuments({
      division: req.params.id,
      isDeleted: false,
    });
    if (teamsRegistered > 0) {
      return sendResponse(
        res,
        false,
        204,
        "Please move associated teams to a different division before deleting."
      );
    }
    if (getDivision) {
      const deleteDivision = await DivisionModel.updateOne(
        { _id: id },
        {
          $set: {
            isDelete: true,
          },
        }
      );
      if (
        deleteDivision.modifiedCount == 1 &&
        deleteDivision.matchedCount == 1
      ) {
        await EventModel.updateOne(
          { _id: getDivision.eventId },
          {
            $pull: {
              divisionsId: { $in: [id] },
            },
          }
        );
        return sendResponse(res, true, 200, "Division deleted successfully.");
      } else return sendResponse(res, false, 204, "Division not deleted.");
    } else return sendResponse(res, false, 404, "Division id not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method updateDivision
 * @param {objectId} id     Division Id  to update Division
 * @param {string} divisionName      Division Name
 * @param {string} gender            Gender
 * @param {string} basedOn           Based on
 * @param {string} minAge            Min age
 * @param {string} maxAge            Max age
 * @param {string} minGrade          Min Grade
 * @param {string} maxGrade          Max grade
 * @param {string} level             Level
 * @param {string} referees          Referees
 * @param {string} scoreKeepers      Score keepers
 * @description             Update Division into the application
 * @returns {Object}
 */

exports.updateDivision = async (req, res) => {
  try {
    const id = req.params.id;
    const getDivision = await DivisionModel.findById(id).lean();
    if (getDivision) {
      let checkScheduledGames = await ScheduleGames.find({
        divisionid: id,
      });
      let blockEdit = true;
      if (
        (getDivision.basedOn == req.body?.basedOn &&
          getDivision.gender == req.body?.gender &&
          getDivision.cost) ||
        (0 == req.body?.cost &&
          getDivision.minAge == req.body?.minAge &&
          getDivision.maxAge == req.body?.maxAge &&
          getDivision.referees == req.body?.referees &&
          getDivision.statMgrs == req.body?.statMgrs &&
          getDivision.clockMgrs == req.body?.clockMgrs)
      ) {
        blockEdit = false;
      }

      if (checkScheduledGames.length > 0 && blockEdit) {
        return sendResponse(
          res,
          false,
          400,
          `Games are scheduled for ${getDivision.divisionName}.Division cannot be updated.`
        );
      }
      req.body.customName = req.body.customName ? req.body.customName : {};
      req.body.customDivision = req.body.customDivision ? true : false;
      req.body.selectedLevel = req.body.level;
      if (req.body.customDivision) {
        req.body.level = req.body.customName[req.body.level];
      }
      const updateDivision = await DivisionModel.updateOne(
        { _id: id },
        {
          $set: {
            ...req.body,
            updatedBy: req.user.id,
          },
        }
      );

      let updatedName = "";
      if (req.body.basedOn === "grade") {
        if (req.body.minAge === req.body.maxAge) {
          updatedName =
            req.body.gender +
            " " +
            "Grade" +
            " " +
            req.body.minAge +
            " " +
            req.body.level;
        } else {
          updatedName =
            req.body.gender +
            " " +
            "Grade" +
            " " +
            req.body.minAge +
            "-" +
            req.body.maxAge +
            " " +
            req.body.level;
        }
      } else {
        if (req.body.minAge == req.body.maxAge) {
          updatedName =
            req.body.gender + " " + req.body.minAge + " " + req.body.level;
        } else {
          updatedName =
            req.body.gender +
            " " +
            req.body.minAge +
            "-" +
            req.body.maxAge +
            " " +
            req.body.level;
        }
      }

      await DivisionModel.updateOne(
        { _id: id },
        {
          $set: {
            divisionName: req.body?.updateDivisionName
              ? req.body?.updateDivisionName
              : updatedName,
            updatedBy: req.user.id,
          },
        }
      );

      if (
        updateDivision.modifiedCount == 1 &&
        updateDivision.matchedCount == 1
      ) {
        const getUpdatedData = await DivisionModel.findById(id).lean();

        return sendResponse(
          res,
          true,
          200,
          "Division updated successfully.",
          getUpdatedData
        );
      } else return sendResponse(res, false, 204, "Division not updated.");
    } else return sendResponse(res, false, 404, "Division id not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method deleteEmptyDivisions
 * @description             Delete Divisions from application
 * @returns {Object}
 */
exports.deleteEmptyDivisions = async (req, res) => {
  try {
    if (!req.params.eventid)
      return sendResponse(res, false, 422, "EventId is required.");
    const findEvent = await EventModel.findById(req.params.eventid).select(
      "_id"
    );
    if (!findEvent) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    let condition = {
      isDelete: false,
      eventId: mongoose.Types.ObjectId(req.params.eventid),
    };

    const getDivisions = await DivisionModel.aggregate([
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "teams",
        },
      },
      {
        $project: {
          _id: 1,
          teams: {
            $size: {
              $ifNull: ["$teams", []],
            },
          },
        },
      },
      {
        $match: {
          teams: 0,
        },
      },
    ]);
    if (getDivisions.length < 1) {
      return sendResponse(res, false, 404, "No empty divisions found.");
    }
    if (getDivisions.length > 0) {
      let arr = [];
      for (let x of getDivisions) {
        arr.push({
          updateOne: {
            filter: { _id: x._id },
            update: {
              $set: {
                isDelete: true,
              },
            },
          },
        });
      }
      await DivisionModel.bulkWrite(arr);
    }
    return sendResponse(res, true, 200, "Deleted Successfully.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getDivisionPoolsTeams
 * @description  Get divisions and their corresponding pools and teams by event ids
 * @returns {Object}
 */
exports.getDivisionPoolsTeams = async (req, res, next) => {
  try {
    if (!req.query.eventIds) {
      return sendResponse(res, false, 422, "EventId is required.");
    }
    const eventIds = req.query.eventIds
      .split(",")
      .map((id) => mongoose.Types.ObjectId(id));
    const getDivisions = await DivisionModel.aggregate([
      {
        $match: { eventId: { $in: eventIds }, isDelete: false },
      },
      {
        $lookup: {
          from: "pools",
          localField: "_id",
          foreignField: "divisionId",
          as: "pools",
          pipeline: [{ $match: { isDeleted: false } }],
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "teams",
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "Divisions fetched successfully.",
      getDivisions
    );
  } catch (error) {
    next(error);
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};
