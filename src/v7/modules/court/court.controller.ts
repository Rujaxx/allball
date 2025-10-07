import mongoose from "mongoose";
import moment from "moment";
import { isValidObjectId } from "mongoose";
import _ from "lodash";

import CourtModel from "../court/court.model";
import CourtAvailabiltyModel from "../court/courtAvailability.model";
import VenueModel from "../venue/venue.model";
import ScheduleGamesModel from "../schedulegames/schedulegames.model";
import SpecificRestriction from "../eventSchedule/specificRestrictions.model";
import AccountModel from "../userAuth/user.model";
import EventModel from "../event/event.model";
import { getCurrentDateOfTimezone } from "../../helpers/currentDateHelper";
import {
  deleteScheduleMatchHelper,
} from "../../helpers/deleteScheduleMatch.helper";
import { sendResponse } from "../../helpers/requestHandler.helper";
import { indexByProperty } from "../../../common/helpers/dict-utils";
import logger from "../../../../app-config/utills/winston.util";

import { STATIC_COURTS } from "../../config/constants";
import { LIMIT } from "../../config/pagination.config";
import COURT_DATA from "../../seeder/court.seeder";

import { Response, NextFunction } from "express"
import { ValidatedRequest } from "../../routes";

/**
 * @method seederSaveCourtData
 * @description Save court into application
 * @returns
 */
export const seederSaveCourtData = async () => {
  try {
    const courtData = await CourtModel.countDocuments();
    if (courtData == 0) {
      await CourtModel.create(COURT_DATA);
    }
  } catch (error) {
    logger.error("court.controller.seederSaveCourtData internal error:", {
      error,
    });
  }
};

/**
 * @method addCourt
 * @param {string} CourtName               Court Name
 * @param {number} numberOfGyms            Number of gyms
 * @param {number} costPerHour             Cost per hour
 * @param {string} seatingRows             Seating rows
 * @param {string} floorRating             Floor rating
 * @param {string} floorMaterial           Floor material
 * @param {string} baselineDistance        Baseline distance
 * @param {string} sidelineDistance        Sideline distance
 * @param {string} sidelineDistance        Sideline distance
 * @param {date} availability              Availability date & time
 * @description                            Add Court into the application
 * @returns {Object}
 */

export const addCourt = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let venueLogo;
    req.body.floorMaterial =
      req.body.floorMaterial.charAt(0).toUpperCase() +
      req.body.floorMaterial.slice(1);
    let newCourt = await new CourtModel({
      ...req.body,
      venueId: req.query.venueId,
      createdBy: req.user.id,
    });
    const saveCourt = await newCourt.save();

    let venueId = req.query.venueId;
    if (venueId) {
      const checkVenueLogo = await VenueModel.findById(venueId)
        .lean()
        .select(["venueLogo"]);
      venueLogo = checkVenueLogo.venueLogo;

      if (!checkVenueLogo.venueLogo) {
        if (saveCourt.exteriorPhotos.length > 0)
          venueLogo = saveCourt.exteriorPhotos[0];
        else if (saveCourt.courtFloorPhotos.length > 0)
          venueLogo = saveCourt.courtFloorPhotos[0];
        else if (saveCourt.gymPhotos.length > 0)
          venueLogo = saveCourt.gymPhotos[0];
      }
    }

    await VenueModel.updateOne(
      { _id: venueId },
      {
        $push: {
          courtId: saveCourt._id,
        },
        $set: {
          venueLogo: venueLogo,
        },
      }
    );
    return sendResponse(res, true, 200, "Court added successfully.", saveCourt);
  } catch (error) {
    logger.error("court.controller.addCourt internal error:", { error });
    next(error);
  }
};

/**
 * @method getCourts
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Courts from application
 * @returns {Object}
 */

export const getCourts = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    const getCourts = await CourtModel.find({ isDelete: false })
      .lean()
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skipData);

    let totalRecords = await CourtModel.countDocuments({ isDelete: false });
    if (getCourts.length > 0)
      return sendResponse(
        res,
        true,
        200,
        "Courts fetched successfully.",
        getCourts,
        totalRecords
      );
    else return sendResponse(res, true, 200, "No records found.");
  } catch (error) {
    logger.error("court.controller.getCourts internal error:", { error });
    next(error);
  }
};

/**
 * @method searchCourts
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Courts from application
 * @returns {Object}
 */

export const searchCourts = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let getCourts, totalRecords;
    let condition: mongoose.FilterQuery<any> = {
      isDelete: false,
    };
    if (req.query.courtName) {
      req.query.courtName
        ? (condition.courtName = { $regex: req.query.courtName, $options: "i" })
        : {};

      getCourts = await CourtModel.find(condition)
        .select(["_id", "courtName"])
        .lean()
        .sort({ createdAt: -1 })
        .limit(limit)
        .skip(skipData);

      totalRecords = await CourtModel.countDocuments(condition);
    } else {
      getCourts = STATIC_COURTS;
      totalRecords = STATIC_COURTS.length;
    }
    if (getCourts.length > 0)
      return sendResponse(
        res,
        true,
        200,
        "Courts fetched successfully.",
        getCourts,
        totalRecords
      );
    else return sendResponse(res, true, 200, "No records found.");
  } catch (error) {
    logger.error("court.controller.searchCourts internal error:", { error });
    next(error);
  }
};
/**
 * @method getCourtById
 * @param {objectId} id     Court Id  to get Court data
 * @description             Get Court By Id from the application
 * @returns {Object}
 */

export const getCourtById = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone  as string || req.headers.timezone  as string
    );
    updatedDate = new Date(updatedDate);

    const id = req.params.id;

    const getCourt = await CourtModel.findById(id).lean();
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    if (getCourt) {
      let getCourtAvailabilities = await CourtAvailabiltyModel.aggregate([
        {
          $match: {
            courtId: new mongoose.Types.ObjectId(id),
            organizationid: new mongoose.Types.ObjectId(user.organizationid),
          },
        },
        {
          $project: {
            availability: {
              $filter: {
                input: "$availability",
                as: "reply",
                cond: {
                  $gte: ["$$reply.date", updatedDate],
                },
              },
            },
            costPerHour: {
              $ifNull: ["$costPerHour", 0],
            },
          },
        },
      ]);
      let getCourtAvailability = getCourtAvailabilities[0];
      getCourt.availability = getCourtAvailability
        ? getCourtAvailability.availability
        : [];

      getCourt.costPerHour = getCourtAvailability
        ? getCourtAvailability.costPerHour
        : 0;
      return sendResponse(
        res,
        true,
        200,
        "Court fetch successfully.",
        getCourt
      );
    } else return sendResponse(res, false, 404, "Court id not found.");
  } catch (error) {
    logger.error("court.controller.getCourtById internal error:", { error });
    next(error);
  }
};

/**
 * @method getCourtsByVenue
 * @param {Array[objectId]} venueIds  Court Id  to get Court data
 * @param {Array[string]} fields      Optional list of court fields to return
 * @description             Get Courts by parent venue ID
 * @returns {Object}
 */

export const getCourtsByVenue = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let filter: {
      isDelete: boolean,
      venueId?: { $in: string[] },
    } = {
      isDelete: false
    };

    if (req.body.venueIds && Array.isArray(req.body.venueIds)) {
      filter.venueId = { $in: req.body.venueIds };
    } else {
      return sendResponse(res, false, 400, "'venueIds' is either missing from request body or is not an array");
    }

    const fields = req.body.fields || [
      "_id",
      "courtName",
      "venueId"
    ];
    
    const courts = await CourtModel.find(filter)
      .select(fields)
      .lean();

    return sendResponse(
      res,
      true,
      200,
      "Courts returned",
      {
        courts: courts
      },
      courts.length
    );
  } catch (error) {
    logger.error("court.controller.getCourtsByVenue internal error:", { error });
    next(error);
  }
};

/**
 * @method deleteCourt
 * @param {objectId} id     Court Id  to delete Court
 * @description             Delete Court into the application
 * @returns {Object}
 */

export const deleteCourt = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    const getCourt = await CourtModel.findById(id).lean();
    if (getCourt) {
      let checkScheduledGames = await ScheduleGamesModel.find({
        courtid: { $in: [req.params.id] },
      }).lean();
      if (checkScheduledGames.length > 0) {
        return sendResponse(
          res,
          false,
          400,
          `Game is scheduled for the selected court.It cannot be deleted.`
        );
      }
      let checkSpecificRestrictions = await SpecificRestriction.find({
        court: { $in: [req.params.id] },
      }).lean();
      if (checkSpecificRestrictions.length > 0) {
        return sendResponse(
          res,
          false,
          400,
          `Schedule restrictions are applied for given.It cannot be deleted.`
        );
      }
      const deleteCourt = await CourtModel.updateOne(
        { _id: id },
        {
          $set: {
            isDelete: true,
          },
        }
      );
      if (deleteCourt.modifiedCount == 1 && deleteCourt.matchedCount == 1) {
        return sendResponse(res, true, 200, "Court deleted successfully.");
      } else return sendResponse(res, false, 204, "Court not deleted.");
    } else return sendResponse(res, false, 404, "Court id not found.");
  } catch (error) {
    logger.error("court.controller.deleteCourt internal error:", { error });
    next(error);
  }
};

/**
 * @method updateCourt
 * @param {objectId} id                    Court Id  to update Court
 * @param {string} CourtName               Court Name
 * @param {number} numberOfGyms            Number of gyms
 * @param {number} costPerHour             Cost per hour
 * @param {string} seatingRows             Seating rows
 * @param {string} floorRating             Floor rating
 * @param {string} floorMaterial           Floor material
 * @param {string} baselineDistance        Baseline distance
 * @param {string} sidelineDistance        Sideline distance
 * @param {date} availability              Availability date & time
 * @description                           Update Court into the application
 * @returns {Object}
 */

export const updateCourt = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    let getCourt = await CourtModel.findById(id).lean();
    if (!getCourt.venueId) {
      let venue = await VenueModel.findOne({
        courtId: { $in: [getCourt._id] },
      }).lean();
      getCourt = await CourtModel.findByIdAndUpdate(
        id,
        { $set: { venueId: venue._id } },
        { new: true }
      );
    }
    if (getCourt) {
      if (req.body.costPerHour) {
        await CourtAvailabiltyModel.updateOne(
          {
            // added venueId here to avoid courtAvailabity duplicates
            venueId: getCourt.venueId,
            courtId: id,
            organizationid: user.organizationid,
          },
          {
            $set: {
              costPerHour: req.body.costPerHour,
              venueId: getCourt.venueId,
            },
          },
          { upsert: true }
        );
      } else {
        req.body.floorMaterial =
          req.body.floorMaterial.charAt(0).toUpperCase() +
          req.body.floorMaterial.slice(1);
        await CourtModel.updateOne(
          { _id: id },
          {
            $set: {
              ...req.body,
              updatedBy: req.user.id,
            },
          }
        );
      }
      return sendResponse(res, true, 200, "Court updated successfully.");
    } else return sendResponse(res, false, 404, "Court id not found.");
  } catch (error) {
    logger.error("court.controller.updateCourt internal error:", { error });
    next(error);
  }
};

/**
 * @method updateSingleCourtAvailability
 * @description  API to update the availability of a particular court
 * @returns { Promise<any> }
 */
export const updateSingleCourtAvailability = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    if (!user || !user.organizationid) {
      return sendResponse(res, false, 400, "User not found");
    }
    const id = isValidObjectId(req.params.id)
      ? new mongoose.Types.ObjectId(req.params.id)
      : undefined;
    if (!id) {
      return sendResponse(res, false, 404, "Incorrect id.");
    }
    const getCourt = await CourtModel.findById(id).lean();
    if (!getCourt) {
      return sendResponse(res, false, 404, "Court id not found.");
    }
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    await updateCourtsAvailability(
      getCourt._id,
      getCourt.venueId,
      user.organizationid,
      req.body.availability,
      updatedDate
    );
    return sendResponse(
      res,
      true,
      200,
      "Court availability updated successfully."
    );
  } catch (error) {
    logger.error(
      "court.controller.updateSingleCourtAvailability internal error:",
      { error }
    );
    next(error);
  }
};

/**
 * @method getCourtAvailabilityByVenueId
 * @description             Get Courts Availability from application
 * @returns {Object}
 */

export const getCourtAvailabilityByVenueId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    const getVenue = await VenueModel.findById(req.query.venueId).populate(
      "createdBy"
    );
    if (!getVenue) return sendResponse(res, true, 404, "Venue not found.");
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    const getAvailability = await CourtAvailabiltyModel.find({
      venueId: req.query.venueId,
      organizationid: user.organizationid,
    }).populate({ path: "courtId", select: ["courtName"] });

    const getCourtAvailability = await CourtAvailabiltyModel.aggregate([
      {
        $match: {
          venueId: new mongoose.Types.ObjectId(req.query.venueId as string),
          organizationid: new mongoose.Types.ObjectId(user.organizationid),
        },
      },
      {
        $unwind: { path: "$availability" },
      },
      //   {$sort:{"availability.date":1}},
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "courtData",
          pipeline: [{ $project: { courtName: 1 } }],
        },
      },
      {
        $unwind: { path: "$courtData" },
      },

      {
        $group: {
          _id: {
            date: "$availability.date",
            time: "$availability.time",
          },
          courtNames: {
            $push: "$courtData",
          },
        },
      },
      {
        $match: {
          "_id.date": {
            $gte: updatedDate,
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    let result = {
      courtAvailabilityData: getCourtAvailability,
      unModifiedCourtAvailabilityData: getAvailability,
    };
    if (getCourtAvailability)
      return sendResponse(
        res,
        true,
        200,
        "Courts availability by venue fetched successfully.",
        result
      );
    else return sendResponse(res, true, 200, "No Records Found");
  } catch (error) {
    logger.error(
      "court.controller.getCourtAvailabilityByVenueId internal error:",
      { error }
    );
    next(error);
  }
};

/**
 * @method updateCourtAvailabilityByVenueId
 * @description             Update Courts Availability  by venue id from application
 * @returns {Object}
 */

export const updateCourtAvailabilityByVenueId = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const getVenue = await VenueModel.findById(req.params.id).lean();
    if (!getVenue) return sendResponse(res, true, 422, "Venue Id not found");
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    if (!req.body.updatedCourtAvailability) {
      return sendResponse(
        res,
        false,
        422,
        "updatedCourtAvailability array is required."
      );
    }
    for (let court of req.body.updatedCourtAvailability) {
      if (!isValidObjectId(court.courtId)) {
        continue;
      }
      await updateCourtsAvailability(
        new mongoose.Types.ObjectId(court.courtId),
        getVenue._id,
        user.organizationid,
        court.availability,
        updatedDate
      );
    }
    return sendResponse(
      res,
      true,
      200,
      "Court availability updated successfully."
    );
  } catch (error) {
    logger.error(
      "court.controller.updateCourtAvailabilityByVenueId internal error:",
      { error }
    );
    next(error);
  }
};

const removeDuplicatesFromArray = (array: any[]) => {
  try {
    let result = [];
    const checkMap = new Map();
    for (const item of array) {
      if (!checkMap.has(item.date + item.time)) {
        checkMap.set(item.date + item.time, true); // set any value to Map
        result.push(item);
      }
    }
    return result;
  } catch (error) {
    logger.error(error);
    return error;
  }
};

/**
 * Description: get team counts
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getCourtsByEvent = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select("createdBy organizationid");

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    if (!req.query.venueIds) {
      return sendResponse(res, false, 422, "Please select at least one venue.");
    }
    let splitVenueIds = (req.query.venueIds as string).split(",");
    let venueIds = splitVenueIds.map((x: string) => new mongoose.Types.ObjectId(x));

    const courts = await VenueModel.aggregate([
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $match: {
          _id: {
            $in: venueIds,
          },
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "courts",
          pipeline: [
            {
              $project: {
                courtName: 1,
                courtRating: 1,
                floorRating: 1,
              },
            },
          ],
        },
      },
      {
        $project: {
          venueName: 1,
          courts: 1,
        },
      },
    ]);

    const total = courts.length;
    return sendResponse(
      res,
      true,
      200,
      "Courts found successfully.",
      courts,
      total
    );
  } catch (error) {
    logger.error("court.controller.getCourtsByEvent internal error:", {
      error,
    });
    next(error);
  }
};

/**
 * @param {date,courtIds,time,deleteCourtIds} req
 * @param {*} res
 * @param {*} next
 * */
export const courtGamesCheck = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }
    let {startTime , lastTime, prevStartTime, prevEndTime, courtIds , deleteCourtIds, date} = req.body
    const gameScheduleCount = await deleteGamesOutOfAvailability(
      user.organizationid,
      deleteCourtIds,
      courtIds,
      date,
      startTime,
      lastTime,
      prevStartTime,
      prevEndTime
    );
    return sendResponse(
      res,
      true,
      200,
      "Count of games scheduled on given date.",
      gameScheduleCount.length,
      gameScheduleCount.length
    );
  } catch (error) {
    logger.error("court.controller.courtGamesCheck internal error:", { error });
    next(error);
  }
};

/**
 * @param {*} req
 * @param {*} res
 * @param {*} next
 * */
export const deleteGamesOnCourt = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const user = await AccountModel.findById(req.user.id)
      .select("organizationid")
      .lean();
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }
    let {startTime , lastTime, prevStartTime, prevEndTime, courtIds , deleteCourtIds, date} = req.body
    const gameScheduleCount = await deleteGamesOutOfAvailability(
      user.organizationid,
      deleteCourtIds,
      courtIds,
      date,
      startTime,
      lastTime,
      prevStartTime,
      prevEndTime
    );
    if (gameScheduleCount.length > 0) {
      const groupedByEventId = indexByProperty(
        gameScheduleCount,
        (x) => x.eventid
      );
      for (const eventgames of Object.values(groupedByEventId)) {
        deleteScheduleMatchHelper(eventgames);
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Count of games deleted successfully on given date."
    );
  } catch (error) {
    logger.error("court.controller.courtGamesCheck internal error:", { error });
    next(error);
  }
};

/**
 * @function filteredGames
 * @param {Array} data  - The array of games to filter through.
 * @param {String} from - Start time
 * @param {String} to - Last time or end time
 * @description This function is used to get the list of all available games in a particular time range
 * @returns {Array}
 **/
const filteredGameSchedule = (data: any[], from: string, to: string) => {
  return data.filter(
    (game) =>
    moment(game.startTime, "hh:mm a").isBetween(moment(from, "hh:mm a"),moment(to, "hh:mm a"),undefined,"[)") ||
    moment(game.endTime, "hh:mm a").isBetween(moment(from, "hh:mm a"),moment(to, "hh:mm a"),undefined,"(]")
  );
};

/**
 * @async
 * @function deleteGamesOutOfAvailability
 * @param {string} organizationid
 * @param {array} deleteCourtIds
 * @param {array} editedCourtIds
 * @param {Date} courtDate
 * @param {string} startTime
 * @param {string} lastTime
 * @returns {Promise<Array>}
 */
const deleteGamesOutOfAvailability = async (
  organizationid: string,
  deleteCourtIds: Array<any>,
  editedCourtIds: Array<any>,
  courtDate: Date,
  startTime: string,
  lastTime: string,
  prevStartTime: string,
  prevEndTime: string,
): Promise<Array<any>> => {
  let gameScheduleCount: any[] = [];
  try {
    const events = await EventModel.find({
      organizationid: organizationid,
      isDeleted: false,
    })
      .select("_id")
      .lean();

    const eventids = events.map((singleEvent) => singleEvent._id);

    if (deleteCourtIds && deleteCourtIds.length > 0) {
      gameScheduleCount = await getScheduledGamesOfCourtsOnThatDay(
        eventids,
        deleteCourtIds,
        courtDate
      );
      gameScheduleCount = filteredGameSchedule(
        gameScheduleCount,
        prevStartTime,
        prevEndTime
      );
    }

    let gameScheduleCountForEdited = await getScheduledGamesOfCourtsOnThatDay(
      eventids,
      editedCourtIds,
      courtDate
    );
    let deleteGamesOnGivenRange = []
    if (prevStartTime && prevEndTime && !startTime && !lastTime) {
      deleteGamesOnGivenRange = filteredGameSchedule(
        gameScheduleCountForEdited,
        prevStartTime,
        prevEndTime
      );
    }
    let deleteGamesOnEditedAvailability = []
    if(![prevStartTime,prevEndTime,startTime,lastTime].every(arg => !arg)){
      if(moment(prevStartTime,"hh:mm a") > moment(startTime,"hh:mm a")){
        deleteGamesOnEditedAvailability.push(...filteredGameSchedule(
          gameScheduleCountForEdited,
          startTime,
          prevStartTime
        ));
      }
      if(moment(prevStartTime,"hh:mm a") < moment(startTime,"hh:mm a")){
        deleteGamesOnEditedAvailability.push(...filteredGameSchedule(
          gameScheduleCountForEdited,
          prevStartTime,
          startTime,
        ));
      }
      if(moment(prevEndTime,"hh:mm a") > moment(lastTime,"hh:mm a")){
        deleteGamesOnEditedAvailability.push(...filteredGameSchedule(
          gameScheduleCountForEdited,
          lastTime,
          prevEndTime
        ));
      }
      if(moment(prevEndTime,"hh:mm a") < moment(lastTime,"hh:mm a")){
        deleteGamesOnEditedAvailability.push(...filteredGameSchedule(
          gameScheduleCountForEdited,
          prevEndTime,
          lastTime,
        ));
      }
    }
    return _.uniqBy([...gameScheduleCount,...deleteGamesOnGivenRange,...deleteGamesOnEditedAvailability], '_id');
  } catch (error) {
    logger.error(
      "court.controller.deleteGamesOutOfAvailability internal:error",
      { error }
    );
    return gameScheduleCount;
  }
};

/**
 * @function getScheduledGamesOfCourtsOnThatDay
 * @param {Array} eventids Array of eventids
 * @param {Array} courtids Array of courtids
 * @param {Date} courtDate Court date
 * @returns {Promise} A promise that resolves to an array of Game objects from the database which are scheduled on the given date on courts
 * @description  Get the scheduled games for a list of courts on a specific day
 */
const getScheduledGamesOfCourtsOnThatDay = async (
  eventids: Array<any>,
  courtids: Array<any>,
  courtDate: Date
): Promise<any> => {
  try {
    return await ScheduleGamesModel.find({
      eventid: { $in: eventids },
      date: new Date(courtDate),
      courtid: { $in: courtids },
    })
      .sort("-eventid")
      .lean();
  } catch (error) {
    logger.error("court.controller.getScheduledGamesOfCourts internal:error", {
      error,
    });
    return [];
  }
};

/**
 *
 * @param {String} courtId - The id of the selected court
 * @param {String} venueId - The id of the selected Venue
 * @param {String} organizationid - The id of the Organization owning this court availability
 * @param {Array} inputAvailability - The array of objects containing start and end time of the date of selected court
 * @param {Date} currentDate - The current date
 * @returns {Promise<Object>}  A promise that resolves to an object containing the modified and matched count of update action
 * @description  This function updates the court availability
 */
const updateCourtsAvailability = async (
  courtId: mongoose.Types.ObjectId,
  venueId: string,
  organizationid: string,
  inputAvailability: Array<any>,
  currentDate: Date
): Promise<object> => {
  try {
    let oldArray = [];
    const filter = {
      courtId,
      organizationid,
      venueId,
    };

    const courtAvailability = await CourtAvailabiltyModel.aggregate([
      {
        $match: filter,
      },
      {
        $project: {
          availability: {
            $filter: {
              input: "$availability",
              as: "reply",
              cond: {
                $lt: ["$$reply.date", new Date(currentDate)],
              },
            },
          },
        },
      },
    ]);
    if (courtAvailability.length > 0) {
      oldArray = courtAvailability[0].availability;
    }
    let newData = inputAvailability.concat(oldArray);
    newData = JSON.parse(JSON.stringify(newData));
    const result_withoutDuplicates = removeDuplicatesFromArray(newData);
    return await CourtAvailabiltyModel.updateOne(
      filter,
      {
        $set: {
          ...filter,
          availability: result_withoutDuplicates,
        },
      },
      { upsert: true }
    );
  } catch (error: any) {
    logger.error("court.controller.updateCourtsAvailability internal error :", {
      error,
    });
    throw new Error(
      error.message || "court.controller.updateCourtsAvailability failed."
    );
  }
};
