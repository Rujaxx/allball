import VenueModel from "../venue/venue.model";
import { LIMIT } from "../../config/pagination.config";
import { sendResponse } from "../../helpers/requestHandler.helper";
import VENUE_DATA from "../../seeder/venue.seeder";
import mongoose, { PipelineStage } from "mongoose";
import validateMongoObjectId from "../../validationSchema/rules/validateMongoObjectId.rule";
import EventModel from "../event/event.model";

import UserModel from "../userAuth/user.model";
import favoritevenue from "./favoriteVenue.model";
import favoriteVenue from "./favoriteVenue.model";
import { getCurrentDateOfTimezone } from "../../helpers/currentDateHelper";
import logger from "../../../../app-config/utills/winston.util";

import { ValidatedRequest } from "../../routes";
import { Response, NextFunction } from "express";
/**
 * @method seederSaveVenueData
 * @description Save venue into application
 * @returns {Object}
 */

export const seederSaveVenueData = async (req: ValidatedRequest, res: Response) => {
  try {
    const venueData = await VenueModel.countDocuments();
    if (venueData == 0) {
      await VenueModel.create(VENUE_DATA);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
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
 * @returns {Object}
 */

export const addVenue = async (req: ValidatedRequest, res: Response) => {
  try {
    if (!req.body.venueAddress.longitude || !req.body.venueAddress.latitude)
      return sendResponse(res, true, 422, "Please enter valid address.");

    let venueLocation = {
      type: "Point",
      coordinates: [
        req.body.venueAddress.longitude,
        req.body.venueAddress.latitude,
      ],
    };
    let newVenue = await new VenueModel({
      ...req.body,
      venueLocation: venueLocation,
      createdBy: req.user.id,
    });
    const saveVenue = await newVenue.save();
    return sendResponse(res, true, 200, "Venue added successfully.", saveVenue);
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method getVenues
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @description             Get Venues from application
 * @returns {Object}
 */

let filterdata = async (type: string, organizationid: string) => {
  if (type == "favorite") {
    let getFavoriteIds = await favoriteVenue.aggregate([
      {
        $match: {
          organizationid: new mongoose.Types.ObjectId(organizationid),
        },
      },
      {
        $group: {
          _id: {
            organizationid: "$organizationid",
          },
          venueids: {
            $push: "$venueid",
          },
        },
      },
    ]);
    return getFavoriteIds[0] ? getFavoriteIds[0].venueids : [];
  } else if (type == "venueUsed") {
    let venueUsedIds = await EventModel.aggregate([
      {
        $match: {
          organizationid: new mongoose.Types.ObjectId(organizationid),
        },
      },
      {
        $group: {
          _id: "$organizationid",
          venueIds: {
            $push: "$venuesId",
          },
        },
      },
    ]);

    return venueUsedIds[0] ? venueUsedIds[0].venueIds.flat(Infinity) : [];
  }
};

export const getVenues = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    const user = await UserModel.findById(req.user.id)
      .lean()
      .select("organizationid");
    let filter: mongoose.FilterQuery<any> = {};
    if (req.query.venueName) {
      filter.venueName = {
        $regex: req.query.venueName,
        $options: "i",
      };
    }

    if (req.query.filter && req.query.filter != "distance") {
      let filterIds = await filterdata(req.query.filter as string, user.organizationid);
      filter._id = {
        $in: filterIds,
      };
    }

    if (req.query.eventid) {
      const getEventLocation = await EventModel.findById(
        req.query.eventid
      ).lean();
      if (!getEventLocation) {
        return sendResponse(res, false, 404, "Event not found.");
      }
      let eventCoordinates = getEventLocation.location.coordinates;
      const getVenues = await VenueModel.aggregate([
        {
          $geoNear: {
            near: { type: "Point", coordinates: eventCoordinates },
            distanceField: "distance",
            includeLocs: "venueLocation",
            distanceMultiplier: 0.00062137,
            spherical: true,
          },
        },
        {
          $match: {
            ...filter,
            isDelete: false,
          },
        },
        {
          $lookup: {
            from: "courts",
            localField: "courtId",
            foreignField: "_id",
            as: "courtInfo",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "courtavailabilities",
                  localField: "_id",
                  foreignField: "courtId",
                  as: "courtAvailabilities",
                  pipeline: [
                    {
                      $match: {
                        organizationid: user.organizationid,
                        // costPerHour: { $ne: null }, // updated query as requested in ticket https://trello.com/c/3wOcCGeD/381-court-cost-should-not-be-a-required-component-for-the-court-to-show-up-inside-my-eventvenues
                        availability: { $ne: [] }, //added this to check if court availabilities and cost added or not
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$courtAvailabilities",
                  // preserveNullAndEmptyArrays: true, commentd becouse https://trello.com/c/olTRnHQY/160-i-should-only-see-the-venue-info-for-the-venues-that-have-cost-and-availability-info-added-to-them
                },
              },
              {
                $project: {
                  courtName: 1,
                  type: 1,
                  courtRating: { $ifNull: ["$courtRating", ""] },
                  numberOfGyms: 1,
                  seatingRows: 1,
                  floorRating: 1,
                  floorMaterial: 1,
                  baselineDistance: 1,
                  sidelineDistance: 1,
                  exteriorPhotos: 1,
                  courtFloorPhotos: 1,
                  gymPhotos: 1,
                  locationAndParkingInstructions: 1,
                  dates: {
                    $filter: {
                      input: "$courtAvailabilities.availability",
                      as: "reply",
                      cond: {
                        $gte: ["$$reply.date", updatedDate],
                      },
                    },
                  },
                  isAvailableForEvent: {
                    $filter: {
                      input: "$courtAvailabilities.availability",
                      as: "reply",
                      cond: {
                        $and: [
                          {
                            $gte: ["$$reply.date", getEventLocation.startDate],
                          },
                          { $lte: ["$$reply.date", getEventLocation.endDate] },
                        ],
                      },
                    },
                  },
                  isDelete: 1,
                  courtCost: {
                    $cond: [
                      {
                        $not: ["$courtAvailabilities.costPerHour"],
                      },
                      "red",
                      "green",
                    ],
                  },
                  costPerHour: {
                    $ifNull: ["$courtAvailabilities.costPerHour", ""],
                  },
                },
              },
              {
                $project: {
                  courtName: 1,
                  type: 1,
                  courtRating: 1,
                  numberOfGyms: 1,
                  seatingRows: 1,
                  floorRating: 1,
                  floorMaterial: 1,
                  baselineDistance: 1,
                  sidelineDistance: 1,
                  exteriorPhotos: 1,
                  courtFloorPhotos: 1,
                  gymPhotos: 1,
                  locationAndParkingInstructions: 1,
                  isAvailableForEvent: {
                    $size: {
                      $ifNull: ["$isAvailableForEvent", []],
                    },
                  },
                  availabilityDays: {
                    $size: {
                      $ifNull: ["$dates", []],
                    },
                  },
                  availableDates: {
                    $ifNull: ["$dates", []],
                  },
                  isDelete: 1,
                  courtCost: 1,
                  costPerHour: 1,
                },
              },
            ],
          },
        },
        { $match: { courtInfo: { $ne: [] } } }, //added this to not give venue which has no court or availabilities
        {
          $lookup: {
            from: "courtavailabilities",
            let: {
              venueId: "$_id",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $eq: ["$venueId", "$$venueId"],
                      },
                      {
                        $eq: ["$organizationid", user.organizationid],
                      },
                    ],
                  },
                },
              },
              {
                $unwind: "$availability",
              },
              {
                $group: {
                  _id: "$availability.date",
                },
              },
              {
                $match: {
                  _id: {
                    $gte: updatedDate,
                  },
                },
              },
            ],
            as: "courtData",
          },
        },
        { $match: { courtData: { $ne: [] } } }, //added this to not give venue which has no court or availabilities
        {
          $group: {
            _id: "$_id",
            venueName: {
              $first: "$venueName",
            },
            courtId: {
              $first: "$courtId",
            },
            createdAt: {
              $first: "$createdAt",
            },
            venueAddress: {
              $first: "$venueAddress",
            },
            venueLocation: {
              $first: "$venueLocation",
            },
            courtInfo: {
              $first: "$courtInfo",
            },
            courtData: {
              $first: "$courtData",
            },
            ratings: {
              $push: "$courtInfo.courtRating",
            },
            venueCourtCost: {
              $push: "$courtInfo.courtCost",
            },
            distance: {
              $first: "$distance",
            },
          },
        },
        {
          $project: {
            _id: 1,
            venueName: 1,
            createdAt: 1,
            courtInfo: 1,
            totalCourts: {
              $size: "$courtInfo",
            },
            location: {
              $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
            },
            distance: { $round: ["$distance", 2] },
            ratings: {
              $arrayElemAt: ["$ratings", 0],
            },
            courtCost: {
              $cond: {
                if: {
                  $in: ["green", { $arrayElemAt: ["$venueCourtCost", 0] }],
                },
                then: "green",
                else: "red",
              },
            },
            venueAvailabilty: {
              $size: "$courtData",
            },
          },
        },
        { $sort: { distance: 1 } },
      ]);

      let totalRecords = getVenues.length;

      return sendResponse(
        res,
        true,
        200,
        "Venues fetched successfully.",
        getVenues,
        totalRecords
      );
    }

    let pipeline: PipelineStage[] = [
      {
        $match: {
          ...filter,
          isDelete: false,
          //  $or:[{createdBy:mongoose.Types.ObjectId(user._id)},{createdBy:mongoose.Types.ObjectId(user.createdBy)}]
        },
      },
      {
        $lookup: {
          from: "favoritevenues",
          localField: "_id",
          foreignField: "venueid",
          as: "favoritevenue",
          pipeline: [
            {
              $match: {
                organizationid: user.organizationid,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "courtInfo",
          pipeline: [
            {
              $match: {
                // ...filter,
                isDelete: false,
              },
            },
            {
              $lookup: {
                from: "courtavailabilities",
                localField: "_id",
                foreignField: "courtId",
                as: "courtAvailabilities",
                pipeline: [
                  {
                    $match: {
                      organizationid: user.organizationid,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$courtAvailabilities",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                courtName: 1,
                type: 1,
                courtRating: { $ifNull: ["$courtRating", ""] },
                numberOfGyms: 1,
                seatingRows: 1,
                floorRating: 1,
                floorMaterial: 1,
                baselineDistance: 1,
                sidelineDistance: 1,
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
                locationAndParkingInstructions: 1,
                dates: {
                  $filter: {
                    input: "$courtAvailabilities.availability",
                    as: "reply",
                    cond: {
                      $gte: ["$$reply.date", updatedDate],
                    },
                  },
                },
                isDelete: 1,
                courtCost: {
                  $cond: [
                    {
                      $not: ["$courtAvailabilities.costPerHour"],
                    },
                    "red",
                    "green",
                  ],
                },
                costPerHour: {
                  $ifNull: ["$courtAvailabilities.costPerHour", ""],
                },
              },
            },
            {
              $project: {
                courtName: 1,
                type: 1,
                courtRating: 1,
                numberOfGyms: 1,
                seatingRows: 1,
                floorRating: 1,
                floorMaterial: 1,
                baselineDistance: 1,
                sidelineDistance: 1,
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
                locationAndParkingInstructions: 1,
                availabilityDays: {
                  $size: {
                    $ifNull: ["$dates", []],
                  },
                },
                isDelete: 1,
                courtCost: 1,
                costPerHour: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "courtavailabilities",
          let: {
            venueId: "$_id",
            courts: "$courtId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$courtId", "$$courts"],
                    },
                    {
                      $eq: ["$organizationid", user.organizationid],
                    },
                  ],
                },
              },
            },
            {
              $unwind: "$availability",
            },
            {
              $group: {
                _id: "$availability.date",
              },
            },
            {
              $match: {
                _id: {
                  $gte: updatedDate,
                },
              },
            },
          ],
          as: "courtData",
        },
      },
      {
        $group: {
          _id: "$_id",
          venueName: {
            $first: "$venueName",
          },
          courtId: {
            $first: "$courtId",
          },
          createdAt: {
            $first: "$createdAt",
          },
          venueAddress: {
            $first: "$venueAddress",
          },
          venueLocation: {
            $first: "$venueLocation",
          },
          courtInfo: {
            $first: "$courtInfo",
          },
          courtData: {
            $first: "$courtData",
          },
          ratings: {
            $push: "$courtInfo.courtRating",
          },
          venueCourtCost: {
            $push: "$courtInfo.courtCost",
          },
          venueAvailablity: {
            $first: "$courtData",
          },
          favoritevenue: {
            $first: "$favoritevenue",
          },
        },
      },
      {
        $project: {
          venueName: 1,
          isFavoriteVenue: {
            $cond: {
              if: { $eq: ["$favoritevenue", []] },
              then: false,
              else: true,
            },
          },
          venueAddress: 1,
          venueLocation: {
            $ifNull: ["$venueLocation", {}],
          },
          createdAt: 1,
          courtInfo: 1,
          totalCourts: {
            $size: "$courtInfo",
          },
          location: {
            $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
          },
          distance: {
            $ifNull: ["$distance", "3"],
          },
          ratings: {
            $arrayElemAt: ["$ratings", 0],
          },
          venueCourtCost: {
            $arrayElemAt: ["$venueCourtCost", 0],
          },
          courtCost: {
            $cond: {
              if: {
                $in: [
                  "green",
                  {
                    $arrayElemAt: ["$venueCourtCost", 0],
                  },
                ],
              },
              then: "green",
              else: "red",
            },
          },
          greenCount: {
            $map: {
              input: {
                $filter: {
                  input: {
                    $arrayElemAt: ["$venueCourtCost", 0],
                  },
                  as: "item",
                  cond: { $eq: ["$$item", "green"] },
                },
              },
              as: "g",
              in: "$$g",
            },
          },
          venueAvailabilty: {
            $size: "$courtData",
          },
        },
      },
      {
        $project: {
          venueName: 1,
          venueAddress: 1,
          venueLocation: 1,
          createdAt: 1,
          courtInfo: 1,
          totalCourts: 1,
          location: 1,
          distance: 1,
          ratings: 1,
          venueCourtCost: 1,
          greenCount: {
            $size: "$greenCount",
          },
          venueAvailabilty: 1,
          isFavoriteVenue: 1,
        },
      },
      { $sort: { venueName: 1 } },
      { $limit: limit },
      { $skip: skipData },
    ];

    if (req.query.filter == "distance") {
      if (req.query.long && req.query.lat && req.query.max) {
        let max = Math.round(parseInt(req.query.max as string) * 1609.34);
        let geonearFilter: PipelineStage = {
          $geoNear: {
            near: {
              type: "Point",
              coordinates: [Number(req.query.long), Number(req.query.lat)],
            },
            distanceField: "distance",
            includeLocs: "venueLocation",
            maxDistance: max,
            spherical: true,
          },
        };
        pipeline.unshift(geonearFilter);
      } else {
        return sendResponse(
          res,
          true,
          422,
          "Please enter valid coordinates with miles."
        );
      }
    }

    const getVenues = await VenueModel.aggregate(pipeline);

    let totalRecords = getVenues.length;
    if (getVenues.length > 0)
      return sendResponse(
        res,
        true,
        200,
        "Venues fetched successfully.",
        getVenues,
        totalRecords
      );
    else return sendResponse(res, true, 200, "No records found.", []);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getVenueById
 * @param {objectId} id     Venue Id to get Venue data
 * @description             Get Venue By Id from the application
 * @returns {Object}
 */

export const getVenueById = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let id;
    id = req.params.id;
    let organizationid;
    if (req.route.path == "/getMyLeague/venueById" || req.route.path == "/getOfflineData/bucket2") {
      await validateMongoObjectId(req.query.id);
      await validateMongoObjectId(req.query.eventId);
      id = req.query.id;
      let getEvent = await EventModel.findById(req.query.eventId).select(
        "organizationid"
      );
      organizationid = getEvent.organizationid;
    }
    const user = await UserModel.findById(req.user?.id)
      .lean()
      .select("organizationid");
    if (user) {
      organizationid = user.organizationid;
    }

    let updatedDate;
    if (req.query.availabilityStartDate && typeof req.query.availabilityStartDate === "string") {
      // Is the availability start date in the correct format? (YYYY-MM-DD)
      let [year, month, day] = req.query.availabilityStartDate.split("-").map((part : string) => parseInt(part));
      if (isNaN(year) || isNaN(month) || isNaN(day)) {
        return sendResponse(
          res,
          false,
          400,
          "availabilityStartDate parameter must be in the form YYYY-MM-DD"
        );
      }
      
      // Set start date to be the day before the requested date to make sure we don't miss any availabilities
      updatedDate = new Date(year, month - 1, day - 1);
    } else {
      updatedDate = new Date(
        getCurrentDateOfTimezone(
        req.headers.timeZone as string || req.headers.timezone as string
      ));
    }

    const getVenue = await VenueModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(id as string),
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            {
              $lookup: {
                from: "courtavailabilities",
                localField: "_id",
                foreignField: "courtId",
                as: "courtAvailabilities",
                pipeline: [
                  {
                    $match: {
                      organizationid: new mongoose.Types.ObjectId(organizationid),
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$courtAvailabilities",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                courtName: 1,
                type: 1,
                courtRating: 1,
                numberOfGyms: 1,
                seatingRows: 1,
                floorRating: 1,
                floorMaterial: 1,
                baselineDistance: 1,
                sidelineDistance: 1,
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
                locationAndParkingInstructions: 1,
                courtAvailabilities: {
                  $filter: {
                    input: "$courtAvailabilities.availability",
                    as: "reply",
                    cond: {
                      $gte: ["$$reply.date", updatedDate],
                    },
                  },
                },
                costPerHour: "$courtAvailabilities.costPerHour",
              },
            },
          ],
          as: "courtId",
        },
      },
      {
        $project: {
          venueName: 1,
          venueLogo: 1,
          courtId: 1,
          venueAddress: 1,
          manager: 1,
          scheduleManager: 1,
          paymentManager: 1,
          facilityManager: 1,
          venueLocation: { $ifNull: ["$venueLocation", []] },
          venueNotes: 1,
          location: {
            $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
          },
        },
      },
    ]);
    if (getVenue.length < 1) {
      return sendResponse(res, false, 404, "Venue not found.");
    }
    let getVenueData = getVenue[0];
    // For default venue logo is empty then set first court image ticket 405
    // if(!getVenueData.venueLogo){
    //   if(getVenueData.courtId.length>0){
    //     if(getVenueData.courtId[0].exteriorPhotos.length>0)
    //     getVenueData.venueLogo=getVenueData.courtId[0].exteriorPhotos[0]

    //    else if(getVenueData.courtId[0].courtFloorPhotos.length>0)
    //    getVenueData.venueLogo=getVenueData.courtId[0].courtFloorPhotos[0]
    //    else if(getVenueData.courtId[0].gymPhotos.length>0)
    //    getVenueData.venueLogo=getVenueData.courtId[0].gymPhotos[0]
    //    else
    //    getVenueData.venueLogo=""
    //   }
    // }
    if (req.route.path == "/getMyLeague/venueById" || req.route.path == "/getOfflineData/bucket2") {
      let assignCourtsToEvent = await EventModel.findById(
        req.query.eventId
      ).select(["courtId"]); //giving only selected courts for event
      getVenueData.courtId = getVenueData.courtId.filter((court: any) => {
        if (assignCourtsToEvent.courtId.includes(court._id)) {
          return court;
        }
      });
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Venue fetch successfully.",
        totalRecords: 0,
        data: getVenueData, 
        from: "getVenueById"
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Venue fetch successfully.",
      getVenueData
    );
  } catch (error) {
    logger.error("errormessage",{error});
    next(error);
  }
};

/**
 * @method exportsVenues
 * @description             Get Venues from the application to exports
 * @returns {Object}
 */

export const exportsVenues = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const getVenue = await VenueModel.aggregate([
      {
        $match: {
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "court",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            {
              $project: {
                _id: 1,
                courtName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$court",
        },
      },
      {
        $project: {
          venueName: 1,
          venueId: "$_id",
          courtName: "$court.courtName",
          courtId: "$court._id",
          location: {
            $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
          },
        },
      },
    ]);
    return sendResponse(res, true, 200, "Venue fetch successfully.", getVenue);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method deleteVenue
 * @param {objectId} id     Venue Id  to delete Venue
 * @description             Delete Venue into the application
 * @returns {Object}
 */

export const deleteVenue = async (req: ValidatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const getVenue = await VenueModel.findById(id).lean();
    if (getVenue) {
      const deleteVenue = await VenueModel.updateOne(
        { _id: id },
        {
          $set: {
            isDelete: true,
          },
        }
      );
      if (deleteVenue.modifiedCount == 1 && deleteVenue.matchedCount == 1)
        return sendResponse(res, true, 200, "Venue deleted successfully.");
      else return sendResponse(res, false, 204, "Venue not deleted.");
    } else return sendResponse(res, false, 404, "Venue not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method updateVenue
 * @param {objectId} id                     Venue Id to update Venue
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
 * @description                             Update Venue into the application
 * @returns {Object}
 */

export const updateVenue = async (req: ValidatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const getVenue = await VenueModel.findById(id).lean();
    if (getVenue) {
      let venueLocation = {
        type: "Point",
        coordinates: [
          req.body.venueAddress.longitude,
          req.body.venueAddress.latitude,
        ],
      };
      const updateVenue = await VenueModel.updateOne(
        { _id: id },
        {
          $set: {
            ...req.body,
            venueLocation: venueLocation,
            updatedBy: req.user.id,
          },
        }
      );
      if (updateVenue.modifiedCount == 1 && updateVenue.matchedCount == 1) {
        const getUpdatedData = await VenueModel.findById(id);
        return sendResponse(
          res,
          true,
          200,
          "Venue updated successfully.",
          getUpdatedData
        );
      } else return sendResponse(res, false, 204, "Venue not updated.");
    } else return sendResponse(res, false, 404, "Venue not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/**
 * @method searchVenue
 * @description             get all venues by search on venue name
 * @returns {Object}
 */
export const searchVenue = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : LIMIT;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let condition: mongoose.FilterQuery<any> = {};
    req.query.search
      ? (condition.venueName = { $regex: req.query.search, $options: "i" })
      : {};
    let venueData = await VenueModel.find(condition)
      .select(["venueName", "venueAddress"])
      .skip(skipData)
      .limit(limit)
      .lean();
    let venueDataCount = await VenueModel.find(condition).countDocuments();

    if (venueData.length < 1) {
      return sendResponse(res, false, 404, "Venue's detail not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Venue's fetched successfully.",
      venueData,
      venueDataCount
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @method addFavoriteVenue
 * @param {string} venueId                  Venue id
 * @description                             This function will add favorite venue to organization by org id
 * @returns {Object}
 */

export const addFavoriteVenue = async (req: ValidatedRequest, res: Response) => {
  try {
    if (!req.body.venueid)
      return sendResponse(res, true, 422, "Please enter valid venue id.");

    let userId = req.user.id;
    let userData = await UserModel.findById(userId);
    if (userData && userData.organizationid) {
      const getVenue = await VenueModel.findById(req.body.venueid).lean();
      if (getVenue) {
        let organizationid = userData.organizationid;
        // check if we have same organization with venue is already added
        let checkvenue = await favoritevenue.find({
          organizationid: organizationid,
          venueid: req.body.venueid,
          isDelete: false,
        });
        if (checkvenue.length > 0) {
          return sendResponse(
            res,
            false,
            402,
            "Venue is already added in the organozation."
          );
        }
        let saveFavoritevenue = await favoritevenue.create({
          organizationid: organizationid,
          venueid: req.body.venueid,
        });
        return sendResponse(
          res,
          true,
          200,
          "Venue added successfully.",
          saveFavoritevenue
        );
      } else {
        return sendResponse(res, false, 404, "Venue not found.");
      }
    } else {
      return sendResponse(res, true, 402, "User is not added to organization");
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

/*
 * @method removeFavoriteVenueFromOrg
 * @param {objectId} id      Id  to delete Venue
 * @description             Delete Venue from the favorite list
 * @returns {Object}
 */

export const removeFavoriteVenueFromOrg = async (req: ValidatedRequest, res: Response) => {
  try {
    if (!req.params.id)
      return sendResponse(res, true, 422, "Please enter valid id.");

    const id = req.params.id;
    let userId = req.user.id;
    let userData = await UserModel.findById(userId);
    if (userData && userData.organizationid) {
      const getVenue = await VenueModel.findById(id).lean();
      if (getVenue) {
        let checkFavVenue = await favoritevenue.findOne({
          organizationid: userData.organizationid,
          venueid: id,
          isDelete: false,
        });
        if (checkFavVenue) {
          await favoritevenue.deleteOne({ _id: checkFavVenue._id });
          return sendResponse(res, true, 200, "Venue deleted successfully.");
        } else {
          return sendResponse(
            res,
            false,
            402,
            "Venue not added with this org, please add one."
          );
        }
      } else {
        return sendResponse(res, false, 404, "Venue not found");
      }
    } else {
      return sendResponse(res, true, 402, "User is not added to organization");
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

export const getVenuesByPostMethood = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let limit = req.body.limit ? parseInt(req.body.limit) : LIMIT;
    let page = req.body.page ? parseInt(req.body.page) : 1;
    let skipData = limit * (page - 1);
    let updatedDate = getCurrentDateOfTimezone(
      req.headers.timeZone as string || req.headers.timezone as string
    );
    updatedDate = new Date(updatedDate);
    const user = await UserModel.findById(req.user.id)
      .lean()
      .select("organizationid");
    let filter: mongoose.FilterQuery<any> = {};

    if (req.body.venueName) {
      filter.venueName = {
        $regex: req.body.venueName.replace(/[-[\]{}()*+?.,\\/^$|#\s]/g, "\\$&"),
        $options: "i",
      };
    }

    if (req.body.filter && req.body.filter != "distance") {
      let filterIds = await filterdata(req.body.filter, user.organizationid);
      filter._id = {
        $in: filterIds,
      };
    }

    let pipeline: PipelineStage[] = [
      {
        $match: {
          ...filter,
          isDelete: false,
          //  $or:[{createdBy:mongoose.Types.ObjectId(user._id)},{createdBy:mongoose.Types.ObjectId(user.createdBy)}]
        },
      },
      {
        $lookup: {
          from: "favoritevenues",
          localField: "_id",
          foreignField: "venueid",
          as: "favoritevenue",
          pipeline: [
            {
              $match: {
                organizationid: user.organizationid,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "courtInfo",
          pipeline: [
            {
              $match: {
                // ...filter,
                isDelete: false,
              },
            },
            {
              $lookup: {
                from: "courtavailabilities",
                localField: "_id",
                foreignField: "courtId",
                as: "courtAvailabilities",
                pipeline: [
                  {
                    $match: {
                      organizationid: user.organizationid,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$courtAvailabilities",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                courtName: 1,
                type: 1,
                courtRating: { $ifNull: ["$courtRating", ""] },
                numberOfGyms: 1,
                seatingRows: 1,
                floorRating: 1,
                floorMaterial: 1,
                baselineDistance: 1,
                sidelineDistance: 1,
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
                locationAndParkingInstructions: 1,
                dates: {
                  $filter: {
                    input: "$courtAvailabilities.availability",
                    as: "reply",
                    cond: {
                      $gte: ["$$reply.date", updatedDate],
                    },
                  },
                },
                isDelete: 1,
                courtCost: {
                  $cond: [
                    {
                      $not: ["$courtAvailabilities.costPerHour"],
                    },
                    "red",
                    "green",
                  ],
                },
                costPerHour: {
                  $ifNull: ["$courtAvailabilities.costPerHour", ""],
                },
              },
            },
            {'$addFields': {'dates': {'$setUnion': ['$dates.date', []]}}},
            {
              $project: {
                courtName: 1,
                type: 1,
                courtRating: 1,
                numberOfGyms: 1,
                seatingRows: 1,
                floorRating: 1,
                floorMaterial: 1,
                baselineDistance: 1,
                sidelineDistance: 1,
                exteriorPhotos: 1,
                courtFloorPhotos: 1,
                gymPhotos: 1,
                locationAndParkingInstructions: 1,
                availabilityDays: {
                  $size: {
                    $ifNull: ["$dates", []],
                  },
                },
                isDelete: 1,
                courtCost: 1,
                costPerHour: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "courtavailabilities",
          let: {
            venueId: "$_id",
            courts: "$courtId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$courtId", "$$courts"],
                    },
                    {
                      $eq: ["$organizationid", user.organizationid],
                    },
                  ],
                },
              },
            },
            {
              $unwind: "$availability",
            },
            {
              $group: {
                _id: "$availability.date",
              },
            },
            {
              $match: {
                _id: {
                  $gte: updatedDate,
                },
              },
            },
          ],
          as: "courtData",
        },
      },
      {
        $group: {
          _id: "$_id",
          venueName: {
            $first: "$venueName",
          },
          courtId: {
            $first: "$courtId",
          },
          createdAt: {
            $first: "$createdAt",
          },
          venueAddress: {
            $first: "$venueAddress",
          },
          venueLocation: {
            $first: "$venueLocation",
          },
          courtInfo: {
            $first: "$courtInfo",
          },
          courtData: {
            $first: "$courtData",
          },
          ratings: {
            $push: "$courtInfo.courtRating",
          },
          venueCourtCost: {
            $push: "$courtInfo.courtCost",
          },
          venueAvailablity: {
            $first: "$courtData",
          },
          favoritevenue: {
            $first: "$favoritevenue",
          },
        },
      },
      {
        $project: {
          venueName: 1,
          isFavoriteVenue: {
            $cond: {
              if: { $eq: ["$favoritevenue", []] },
              then: false,
              else: true,
            },
          },
          venueAddress: 1,
          venueLocation: {
            $ifNull: ["$venueLocation", {}],
          },
          createdAt: 1,
          courtInfo: 1,
          totalCourts: {
            $size: "$courtInfo",
          },
          location: {
            $concat: ["$venueAddress.city", ",", "$venueAddress.state"],
          },
          distance: {
            $ifNull: ["$distance", "3"],
          },
          ratings: {
            $arrayElemAt: ["$ratings", 0],
          },
          venueCourtCost: {
            $arrayElemAt: ["$venueCourtCost", 0],
          },
          courtCost: {
            $cond: {
              if: {
                $in: [
                  "green",
                  {
                    $arrayElemAt: ["$venueCourtCost", 0],
                  },
                ],
              },
              then: "green",
              else: "red",
            },
          },
          greenCount: {
            $map: {
              input: {
                $filter: {
                  input: {
                    $arrayElemAt: ["$venueCourtCost", 0],
                  },
                  as: "item",
                  cond: { $eq: ["$$item", "green"] },
                },
              },
              as: "g",
              in: "$$g",
            },
          },
          venueAvailabilty: {
            $size: "$courtData",
          },
        },
      },
      {
        $project: {
          venueName: 1,
          venueAddress: 1,
          venueLocation: 1,
          createdAt: 1,
          courtInfo: 1,
          totalCourts: 1,
          location: 1,
          distance: 1,
          ratings: 1,
          venueCourtCost: 1,
          greenCount: {
            $size: "$greenCount",
          },
          venueAvailabilty: 1,
          isFavoriteVenue: 1,
        },
      },
      { $sort: { venueName: 1 } },
      { $limit: limit },
      { $skip: skipData },
    ];

    if (req.body.filter == "distance") {
      if (req.body.long && req.body.lat && req.body.max) {
        let max = Math.round(req.body.max * 1609.34);
        let geonearFilter: PipelineStage = {
          $geoNear: {
            near: {
              type: "Point",
              coordinates: [Number(req.body.long), Number(req.body.lat)],
            },
            distanceField: "distance",
            includeLocs: "venueLocation",
            maxDistance: max,
            spherical: true,
          },
        };
        pipeline.unshift(geonearFilter);
      } else {
        return sendResponse(
          res,
          true,
          422,
          "Please enter valid coordinates with miles."
        );
      }
    }

    const getVenues = await VenueModel.aggregate(pipeline);

    let totalRecords = getVenues.length;
    if (getVenues.length > 0)
      return sendResponse(
        res,
        true,
        200,
        "Venues fetched successfully.",
        getVenues,
        totalRecords
      );
    else return sendResponse(res, true, 200, "No records found.", []);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

// Returns a light version of all currently active venues in the system
//  - Can be filtered to only selected venues (by Id or name) or a subset of all records if requested
export const getAllVenues = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    let filter: {
      isDelete: boolean,
      _id?: { $in: string[] },
      venueName?: { $in: string[] },
      "venueAddress.state"?: { $in: string[] }
    } = {
      isDelete: false
    };

    if (req.body.ids && Array.isArray(req.body.ids)) {
      filter._id = { $in: req.body.ids };
    }

    if (req.body.names && Array.isArray(req.body.names)) {
      filter.venueName = { $in: req.body.names };
    }

    if (req.body.usOnly) {
      filter["venueAddress.state"] = { $in: [
          "Alabama",
          "Alaska",
          "Arizona",
          "Arkansas",
          "California",
          "Colorado",
          "Connecticut",
          "Delaware",
          "Florida",
          "Georgia",
          "Hawaii",
          "Idaho",
          "Illinois",
          "Indiana",
          "Iowa",
          "Kansas",
          "Kentucky",
          "Louisiana",
          "Maine",
          "Maryland",
          "Massachusetts",
          "Michigan",
          "Minnesota",
          "Mississippi",
          "Missouri",
          "Montana",
          "Nebraska",
          "Nevada",
          "New Hampshire",
          "New Jersey",
          "New Mexico",
          "New York",
          "North Carolina",
          "North Dakota",
          "Ohio",
          "Oklahoma",
          "Oregon",
          "Pennsylvania",
          "Rhode Island",
          "South Carolina",
          "South Dakota",
          "Tennessee",
          "Texas",
          "Utah",
          "Vermont",
          "Virginia",
          "Washington",
          "West Virginia",
          "Wisconsin",
          "Wyoming",
          "District of Columbia"
      ]};
  }

    const limit = req.body.limit ? parseInt(req.body.limit) : LIMIT;
    const offset = req.body.offset ? parseInt(req.body.offset) : 0;
    const fields = req.body.fields || [
      "_id",
      "venueName",
      "venueAddress"
    ];
    const venues = await VenueModel.find(filter)
      .select(fields)
      .skip(offset)
      .limit(limit)
      .lean();

    return sendResponse(
      res,
      true,
      200,
      "Venues returned",
      {
        venues: venues,
        queryLimit: limit,
        queryOffset: offset
      },
      venues.length
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const getCourtsByvenueId = async (req: ValidatedRequest, res: Response) => {
  try {
    if (!req.query.venueId)
      return sendResponse(res, true, 422, "Venue id required.");

    let allCourts = await VenueModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(req.query.venueId as string),
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtId",
          foreignField: "_id",
          as: "court",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$court",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          courtName: "$court.courtName",
          _id: "$court._id",
        },
      },
    ]);

    if (allCourts.length < 1) {
      if (req.route.path == "/getOfflineData/bucket2") {
        return {
          status: false,
          statusCode: 404,
          statusMessage: "Courts not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, false, 404, "Courts not found.");
    }

    if (req.route.path == "/getOfflineData/bucket2") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Courts fetched successfully.",
        totalRecords: 0,
        data: allCourts,
        from: "getCourtsByvenueId",
        venueId: req.query.venueId,
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Courts fetched successfully.",
      allCourts
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

export const getVenuesByEventId = async (req: ValidatedRequest, res: Response) => {
  try {
    if (!req.query.eventIds) {
      return sendResponse(res, true, 422, "Venue id required.");
    }
    const user = await UserModel.findOne({ _id: req.user.id })
      .select("organizationid")
      .lean();
    const eventIds = (req.query.eventIds as string)
      .split(",")
      .map((e) => new mongoose.Types.ObjectId(e));
    let result = await EventModel.aggregate([
      {
        $match: {
          _id: { $in: eventIds },
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venuesId",
          foreignField: "_id",
          as: "venues",
          pipeline: [
            { $project: { venueName: 1, courtId: 1, venueLocation: 1 } },
            {
              $lookup: {
                from: "courts",
                localField: "courtId",
                foreignField: "_id",
                as: "courts",
                pipeline: [
                  {
                    $lookup: {
                      from: "courtavailabilities",
                      localField: "_id",
                      foreignField: "courtId",
                      as: "courtavailabilities",
                      pipeline: [
                        {
                          $match: {
                            organizationid: user.organizationid,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ]);

    return sendResponse(res, true, 200, "Courts fetched successfully.", result);
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};
