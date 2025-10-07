const mongoose = require("mongoose");

const coachEvent = require("../modules/coachEvent/coachEvent.model").default;
const ScheduleGames =
  require("../modules/schedulegames/schedulegames.model").default;

const { makeSimpleProject } = require("../../common/helpers/mongo-utils");
const {
  lookupCoachEventInviteStage,
  lookupEventInviteAndRoleStage,
  lookupPlayerRsvpStages,
  projectCoachRsvpCounts,
  projectPlayerRsvpCounts,
} = require("../../common/invites/invite-helpers");
const { lookupVenueStages } = require("../../common/venues/venue-helpers");
const { RSVP_REASONS } = require("../config/constants");
const {
  lookupMyTeamDetailStages,
  lookupTeamsWithCoachDetailsStage,
  lookupEventRegistrationStages,
} = require("./getAllEvent.helper");

const getUpdatedCoachEvent = async (req) => {
  try {
    let result;
    let invitationStatus,
      reason = "";
    invitationStatus = req.body.requestType;
    if (req.body.gameType === "practice" || req.body.gameType === "activity") {
      result = await coachEvent.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(req.body.eventId),
          },
        },
        ...lookupMyTeamDetailStages(),
        //rsvp
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "notGoingRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Not Going",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "goingRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Going",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "mayBeRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Maybe",
                },
              },
            ],
          },
        },
        lookupCoachEventInviteStage(),
        {
          $project: {
            ...makeSimpleProject([
              "arrivalTime",
              "startTime",
              "endTime",
              "myTeamDetail",
              "jerseyColor",
              "prePractice",
              "postPractice",
              "landmarkLocation",
              "coachId",
              "eventName",
              "eventType",
              "myTeam",
              "opponentTeam",
              "going",
              "mayBe",
              "location",
              "address",
              "startTimestamp",
              "endTimestamp",
              "pushNotification",
              "createdBy",
              "isDeleted",
              "notGoing",
              "createdAt",
              "updatedAt",
              "eventInviteData",
            ]),
            timezone: {
              $ifNull: ["$timezone", {}],
            },
            invitationStatus: invitationStatus,
            reason: reason,
            date: "$timestampDate",
            ...projectCoachRsvpCounts,
          },
        },
        {
          $addFields: {
            rsvpReasons: RSVP_REASONS,
          },
        },
        {
          $sort: { created: -1 },
        },
        {
          $sort: { date: 1 },
        },
      ]);
    } else {
      result = await ScheduleGames.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(req.body.eventId),
          },
        },
        {
          $lookup: {
            from: "stats",
            localField: "_id",
            foreignField: "calendarEventId",
            as: "stats",
            pipeline: [
              {
                $project: {
                  _id: 1,
                },
              },
            ],
          },
        },
        lookupTeamsWithCoachDetailsStage(),
        {
          $lookup: {
            from: "events",
            localField: "eventid",
            foreignField: "_id",
            as: "gameData",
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
          $lookup: {
            from: "divisions",
            localField: "divisionid",
            foreignField: "_id",
            as: "division",
            pipeline: [
              {
                $project: {
                  divisionName: { $ifNull: ["$divisionName", ""] },
                },
              },
            ],
          },
        },
        {
          $unwind: {
            preserveNullAndEmptyArrays: true,
            path: "$division",
          },
        },
        ...lookupVenueStages(),
        {
          $unwind: {
            path: "$gameData",
          },
        },
        ...lookupPlayerRsvpStages(req.body.teamId),
        lookupEventInviteAndRoleStage(req.body.teamId),
        {
          $lookup: {
            from: "videos",
            localField: "_id",
            foreignField: "calendarEventId",
            as: "gameVideos",
          },
        },
        {
          $addFields: {
            videos: {
              $size: "$gameVideos",
            },
          },
        },
        ...lookupEventRegistrationStages(),
        {
          $project: {
            ...makeSimpleProject([
              "pairname",
              "teams",
              "gameData",
              "endTimestamp",
              "startTimestamp",
              "publishedOn",
              "timeslot",
              "venue",
              "eventInviteData",
            ]),
            timezone: {
              $ifNull: ["$timezone", {}],
            },
            division: { $ifNull: ["$division", {}] },
            date: "$timestampDate",
            startTime: {
              $ifNull: ["$startTime", ""],
            },
            arrivalTime: {
              $ifNull: ["$arrivalTime", ""],
            },
            endTime: {
              $ifNull: ["$endTime", ""],
            },
            isPracticeGame: { $ifNull: ["$isPracticeGame", false] },
            ...projectPlayerRsvpCounts,
            invitationStatus: invitationStatus,
            reason: reason,
            eventType: { $literal: "game" },
            videoUrlStatus: {
              $cond: {
                if: {
                  $gt: ["$videos", 0],
                },
                then: true,
                else: false,
              },
            },
            statRecordStatus: {
              $cond: {
                if: {
                  $eq: ["$stats", []],
                },
                then: false,
                else: true,
              },
            },
          },
        },
        {
          $addFields: {
            rsvpReasons: RSVP_REASONS,
          },
        },
      ]);
    }
    return result;
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

const getUpdatedRSVPDetail = async (req, allEvents) => {
  try {
    let result;
    let invitationStatus,
      reason = "";
    invitationStatus = req.body.requestType;
    if (req.body.gameType === "practice" || req.body.gameType === "activity") {
      result = await coachEvent.aggregate([
        {
          $match: {
            _id: {
              $in: allEvents.map((id) => mongoose.Types.ObjectId(id)),
            },
          },
        },
        //rsvp
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "notGoingRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Not Going",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "goingRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Going",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "coacheventinvites",
            localField: "_id",
            foreignField: "coachEvent",
            as: "mayBeRsvp",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "teamInvite",
                  foreignField: "_id",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        role: "player",
                        isDeleted: false,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$teamRole",
                },
              },
              {
                $match: {
                  isDeleted: false,
                  status: "Maybe",
                },
              },
            ],
          },
        },
        lookupCoachEventInviteStage({
          withTeamRoleFilter: true,
          role: null,
        }),
        {
          $project: {
            ...makeSimpleProject(["eventInviteData"]),
            invitationStatus: invitationStatus,
            reason: reason,
            ...projectCoachRsvpCounts,
          },
        },
        {
          $sort: { created: -1 },
        },
        {
          $sort: { date: 1 },
        },
      ]);
    } else {
      result = await ScheduleGames.aggregate([
        {
          $match: {
            _id: {
              $in: allEvents.map((id) => mongoose.Types.ObjectId(id)),
            },
          },
        },
        ...lookupPlayerRsvpStages(req.body.teamId),
        lookupEventInviteAndRoleStage(req.body.teamId),
        {
          $project: {
            ...makeSimpleProject(["eventInviteData"]),
            invitationStatus: invitationStatus,
            reason: reason,
            ...projectPlayerRsvpCounts,
          },
        },
      ]);
    }

    return result;
  } catch (err) {
    throw new Error(err.message || "Something went wrong");
  }
};
module.exports = {
  getUpdatedCoachEvent,
  getUpdatedRSVPDetail,
};
