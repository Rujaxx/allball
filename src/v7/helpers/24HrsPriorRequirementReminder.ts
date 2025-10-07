import EventModel from "../modules/event/event.model.js";
import moment from "moment";
import {
  commonPipelineForReminder,
  sendNotifications,
} from "../../common/helpers/requirement-notification-helper";
import logger from "../../../app-config/utills/winston.util";
import { PipelineStage } from "mongoose";

const oneDayPriorRequirementReminder = async () => {
  try {
    let presentDate = new Date();
    let dayAfterTomorrow = new Date(moment().add(2, "days").toString());

    // profiles having event next day and pending requirements
    let profilesHavingEventNextDay = await EventModel.aggregate([
      {
        $project: {
          startDate: 1,
        },
      },
      {
        $match: {
          $and: [
            {
              startDate: {
                $lt: dayAfterTomorrow,
              },
            },
            {
              startDate: {
                $gt: presentDate,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "event",
          as: "registeredEvents",
          pipeline: [
            {
              $match: {
                isDeleted: false,
              },
            },
            {
              $project: {
                team: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "registeredEvents.team",
          foreignField: "teamId",
          as: "teamRoles",
          pipeline: [
            {
              $match: {
                profileId: {
                  $exists: true,
                },
                isDeleted: false,
                status: { $ne: "Declined" },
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
        $unwind: "$teamRoles",
      },
      {
        $lookup: {
          from: "requirements",
          localField: "teamRoles.profileId",
          foreignField: "profileId",
          as: "profilesWithPendingRequirements",
          pipeline: [
            {
              $match: {
                $and: [
                  { profileId: { $exists: true } },
                  { profileId: { $ne: null } },
                ],
                status: "required",
              },
            },
          ],
        },
      },
      {
        $match: {
          profilesWithPendingRequirements: { $ne: [] },
        },
      },
      {
        $group: {
          _id: "$teamRoles.profileId",
        },
      },
      ...commonPipelineForReminder() as PipelineStage[],
    ]);

    sendNotifications(profilesHavingEventNextDay);
  } catch (err) {
    logger.error(`oneDayPriorRequirementReminder: failed: ${err}`);
  }
};

module.exports = {
  oneDayPriorRequirementReminder,
};
