import { utcToZonedTime } from "date-fns-tz";
import coachEvent from "../modules/coachEvent/coachEvent.model";
import { ValidatedRequest } from "../routes";
import { Response, NextFunction } from "express";
import moment from "moment";
import mongoose, { PipelineStage } from "mongoose";
import { getUpcomingMatchCond } from "../../common/invites/invite-helpers";
import ScheduleGames from "../modules/schedulegames/schedulegames.model";
import logger from "../../../app-config/utills/winston.util";



export const allUpcommingRecurringEvents = async (
  parentEventId: string,
  type: string,
  req: ValidatedRequest,
  date: string,
  next: NextFunction
) => {
  try {
    // let date = new Date();
    let updatedDate: any = utcToZonedTime(date, req.headers.timezone as string);
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();

    let allUpcommingEventIds = [];
    let AllEvents = [];
    if (type == "practice") {
      AllEvents = await coachEvent.aggregate([
        {
          $match: {
            $and: [
              {
                date: {
                  $gte: new Date(updatedDate.split("T")[0] + "z"),
                },
              },
              {
                isDeleted: false,
              },
              {
                $or: [
                  {
                    parentEvent: {
                      $eq: new mongoose.Types.ObjectId(parentEventId),
                    },
                  },
                  {
                    _id: { $eq: new mongoose.Types.ObjectId(parentEventId) },
                  },
                ],
              },
            ],
          },
        },
        getUpcomingMatchCond(updatedDate),
        {
          $project: {
            _id: 1,
          },
        },
      ]);
    } else {
      AllEvents = await ScheduleGames.aggregate([
        {
          $match: {
            $expr: {
              $and: [
                {
                  $eq: ["$isPracticeGame", true],
                },
                {
                  $eq: ["$status", "published"],
                },
                {
                  $or: [
                    {
                      $eq: [
                        "$parentEvent",
                        new mongoose.Types.ObjectId(parentEventId as string),
                      ],
                    },
                    {
                      $eq: [
                        "$_id",
                        new mongoose.Types.ObjectId(parentEventId as string),
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
        {
          $match: {
            timestampDate: {
              $gte: new Date(updatedDate.split("T")[0] + "z"),
            },
          },
        },
        getUpcomingMatchCond(updatedDate),
        {
          $project: {
            _id: 1,
          },
        },
      ]);
    }

    if (AllEvents.length > 0) {
      for (let event of AllEvents) {
        allUpcommingEventIds.push(event._id);
      }
    }

    return allUpcommingEventIds;
  } catch (err: any) {
    logger.error(err);
  }
};
