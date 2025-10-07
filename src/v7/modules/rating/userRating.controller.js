const mongoose = require("mongoose");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const RatingModel = require("./userReviews.model");
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model").default;
const TeamModel = require("../teams/team.model").default;
const {
  updateGameScore,
} = require("../../../common/standings/gameScoreUpdates");
const {
  createScoresHistory,
  sendPNOnUpdateScore,
} = require("../../helpers/scoreboard.helper");

const logger = require("../../../../app-config/utills/winston.util");

exports.addRating = async (req, res) => {
  try {
    const { calendarEventId, wonTeamId, teamScores } = req.body;

    let ratingUsers = [];
    req.body.ratingGivenUser = req.user.id;
    if (!req.body.ratingUsers) {
      return sendResponse(res, false, 422, "Please select user.");
    }

    const scheduleGame = await ScheduleGamesModel.findById(
      calendarEventId
    ).exec();
    if (!scheduleGame) {
      return sendResponse(res, false, 404, "Game not found.");
    }

    for (const user of req.body.ratingUsers) {
      if (user.teamId) {
        let checkTeamExist = await TeamModel.findById(user.teamId);
        if (!checkTeamExist) {
          return sendResponse(res, false, 404, "Team not found.");
        }
      }
      let checkIfAlreadyRatingGiven = await RatingModel.findOne({
        calendarEventId: req.body.calendarEventId,
        ratedTeamRoleId: req.body.ratedTeamRoleId,
        ratedByProfileId: req.user.id,
      });
      if (!checkIfAlreadyRatingGiven) {
        let obj = {
          calendarEventId: req.body.calendarEventId,
          ratedTeamRoleId: user.ratedTeamRoleId,
          ratedProfileId: user.ratedProfileId,
          ratedByProfileId: req.user.id,
          role: user.role,
          rating: user.professionalism,
          ratingType: "professionalism",
        };
        if (user.teamId) obj.teamId = user.teamId;

        ratingUsers.push(obj);

        // eslint-disable-next-line no-prototype-builtins
        if (user.hasOwnProperty("callQuantity")) {
          const callQuantityObj = {
            calendarEventId: req.body.calendarEventId,
            ratedTeamRoleId: user.ratedTeamRoleId,
            ratedProfileId: user.ratedProfileId,
            ratedByProfileId: req.user.id,
            role: user.role,
            rating: user.callQuantity,
            ratingType: "callQuantity",
          };
          ratingUsers.push(callQuantityObj);
        }
      }
    }
    await RatingModel.create(ratingUsers);

    // When scores equal won with teamId & update score no tie case
    if (teamScores[0].score === teamScores[1].score && wonTeamId) {
      const otherTeamId =
        teamScores[0].teamId.toString() === wonTeamId.toString()
          ? teamScores[1].teamId
          : teamScores[0].teamId;
      const tieScore = teamScores[0].score;

      await updateGameScore(
        scheduleGame,
        wonTeamId,
        otherTeamId,
        tieScore,
        tieScore,
        { isCoachUpdatedScore: true, isMobileCoachUpdatedScore: true },
        true
      );
    }
    //  when diff scores update the score
    else {
      await updateGameScore(
        scheduleGame,
        teamScores[0].teamId,
        teamScores[1].teamId,
        teamScores[0].score,
        teamScores[1].score,
        {
          isCoachUpdatedScore: true,
          isMobileCoachUpdatedScore: true,
        }
      );
    }
    sendPNOnUpdateScore(req.user.id, scheduleGame);

    const data = {
      calendarEventId,
      recordedById: req.user.id,
      teamsScores: teamScores,
    };
    await createScoresHistory(data);

    return sendResponse(res, true, 200, "Rating saved successfully.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

exports.getGameDetail = async (req, res) => {
  try {
    if (!req.query.calendarEventId) {
      return sendResponse(res, false, 404, "Game id required.");
    }

    let gameData = await ScheduleGamesModel.aggregate([
      {
        $match: {
          $expr: {
            $eq: ["$_id", mongoose.Types.ObjectId(req.query.calendarEventId)],
          },
        },
      },
      {
        $unwind: {
          path: "$teams",
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
          foreignField: "_id",
          as: "newTeams",
          let: {
            score: "$teams.score",
            teamid: "$teams.teamid",
            home: "$teams.home",
            eventid: "$eventid",
          },
          pipeline: [
            {
              $lookup: {
                from: "eventregistrations",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$team", "$$teamid"],
                          },
                          {
                            $eq: ["$event", "$$eventid"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      _id: 0,
                      registeredName: 1,
                    },
                  },
                ],
                as: "eventRegisterName",
              },
            },
            {
              $unwind: {
                path: "$eventRegisterName",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                eventRegisterName: "$eventRegisterName.registeredName",
                name: {
                  $ifNull: ["$eventRegisterName.registeredName", "$name"],
                },
                logo: 1,
                coaches: 1,
                score: "$$score",
                home: "$$home",
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "_id",
                foreignField: "teamId",
                as: "coaches",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$role", "coach"],
                          },
                          {
                            $eq: ["$isDeleted", false],
                          },
                          {
                            $eq: ["$status", "Accepted"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      profileId: 1,
                      role: 1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                coaches: {
                  $first: "$coaches",
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "coaches.profileId",
                foreignField: "_id",
                as: "coaches",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$newTeams",
        },
      },
      {
        $group: {
          _id: "$_id",
          teams: {
            $push: "$newTeams",
          },
          staffRequirementdetail: {
            $first: "$staffRequirementdetail",
          },
          pairname: {
            $first: "$pairname",
          },
          date: {
            $first: "$date",
          },
          venueid: {
            $first: "$venueid",
          },
          courtid: {
            $first: "$courtid",
          },
        },
      },
      {
        $lookup: {
          from: "staffrequirements",
          localField: "staffRequirementdetail",
          foreignField: "_id",
          as: "staffDetails",
          pipeline: [
            // We no more assigning staffs to staffrequirementdetail so removing these lookups
            // These was taking due to multiple teams has the organizationid attached to them, Not sure whether AllBall dev team
            // had implemented feature where organizationid is linked with the team. Initially these organizationid key was implemented to make
            // organization team on mobile so that staffs that are invited can join these organization team and manage there schedule.
            // project
            {
              $project: {
                referee: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$staffDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "venues",
          localField: "venueid",
          foreignField: "_id",
          as: "venueid",
          pipeline: [
            {
              $project: {
                venueName: {
                  $ifNull: ["$venueName", ""],
                },
                venueAddress: {
                  $ifNull: ["$venueAddress", ""],
                },
                venueLocation: {
                  $ifNull: ["$venueAddress", ""],
                },
                _id: 0,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$venueid",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "courts",
          localField: "courtid",
          foreignField: "_id",
          as: "courtid",
          pipeline: [
            {
              $project: {
                courtName: {
                  $ifNull: ["$courtName", ""],
                },
                _id: 0,
                exteriorPhotos: {
                  $ifNull: ["$exteriorPhotos", ""],
                },
                courtFloorPhotos: {
                  $ifNull: ["$courtFloorPhotos", ""],
                },
                gymPhotos: {
                  $ifNull: ["$gymPhotos", ""],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$courtid",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "statsessions",
          let: {
            teams: "$teams",
          },
          localField: "_id",
          foreignField: "calendarEventId",
          as: "gameSessions",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $in: ["$teamId", "$$teams._id"],
                    },
                    {
                      $eq: ["$status", "closed"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 1,
                recordedById: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "stats",
          let: {
            sessions: "$gameSessions",
            teams: "$teams",
          },
          localField: "_id",
          foreignField: "calendarEventId",
          as: "statsData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $in: ["$userStatEntrySession", "$$sessions._id"],
                },
              },
            },
            {
              $lookup: {
                from: "statsessioncontributors",
                localField: "userStatEntrySession",
                foreignField: "statSessionId",
                as: "sessionContributorsData",
                pipeline: [
                  {
                    $project: {
                      recordedById: 1,
                      statSessionId: 1,
                    },
                  },
                  {
                    $lookup: {
                      from: "profiles",
                      localField: "recordedById",
                      foreignField: "_id",
                      as: "profileData",
                    },
                  },
                  {
                    $unwind: "$profileData",
                  },
                  {
                    $lookup: {
                      from: "statsessions",
                      localField: "statSessionId",
                      foreignField: "_id",
                      as: "sessionData",
                      pipeline: [
                        {
                          $project: {
                            createdAt: 1,
                            teamId: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: "$sessionData",
                  },
                  {
                    $lookup: {
                      from: "teamroles",
                      let: {
                        recordedById: "$recordedById",
                      },
                      localField: "sessionData.teamId",
                      foreignField: "teamId",
                      as: "teamRole",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $eq: ["$profileId", "$$recordedById"],
                                },
                                {
                                  $eq: ["$status", "Accepted"],
                                },
                                // {
                                //   $eq: ["$isDeleted", false],
                                // },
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
                    },
                  },
                  {
                    $unwind: "$teamRole",
                  },
                  {
                    $project: {
                      firstName: "$profileData.firstName",
                      lastName: "$profileData.lastName",
                      profileImage: "$profileData.profileImage",
                      sessionData: 1,
                      teamRole: 1,
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "stattypes",
                localField: "statTypeId",
                foreignField: "_id",
                as: "statType",
                pipeline: [
                  {
                    $match: {
                      uniqueKey: {
                        $in: ["onePoints", "twoPoints", "thirdPoints"],
                      },
                    },
                  },
                  {
                    $project: {
                      uniqueKey: 1,
                      pointValue: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$statType",
              },
            },
            {
              $group: {
                _id: {
                  teamId: "$teamId",
                  userStatEntrySession: "$userStatEntrySession",
                },
                totalPoints: {
                  $sum: "$statType.pointValue",
                },
                sessionContributorsData: {
                  $first: "$sessionContributorsData",
                },
              },
            },
            {
              $group: {
                _id: "$_id.userStatEntrySession",
                gameScores: {
                  $push: {
                    teamId: "$_id.teamId",
                    totalPoints: "$totalPoints",
                  },
                },
                sessionContributorsData: {
                  $first: "$sessionContributorsData",
                },
              },
            },
            {
              $project: {
                sessionContributorsData: 1,
                teams: {
                  $map: {
                    input: "$$teams",
                    as: "team",
                    in: {
                      $mergeObjects: [
                        "$$team",
                        {
                          totalPoints: {
                            $arrayElemAt: [
                              {
                                $filter: {
                                  input: "$gameScores",
                                  as: "score",
                                  cond: {
                                    $eq: ["$$score.teamId", "$$team._id"],
                                  }, // Match team ID
                                },
                              },
                              0, // Get the first matching score
                            ],
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
            {
              $addFields: {
                teams: {
                  $map: {
                    input: "$teams",
                    as: "team",
                    in: {
                      $mergeObjects: [
                        "$$team",
                        {
                          totalPoints: {
                            $ifNull: ["$$team.totalPoints.totalPoints", 0], // Default to 0 if not present
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
            {
              $project: {
                teams: "$teams",
                sessionContributorsData: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "calendareventhistories",
          localField: "_id",
          foreignField: "calendarEventId",
          as: "scoreHistories",
          pipeline: [
            {
              $match: {
                requestType: {
                  $ne: "statScores",
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "recordedById",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: "$profileData",
            },
          ],
        },
      },
    ]);

    if (!gameData.length > 0) {
      return sendResponse(res, false, 404, "Game detail not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Game detail fetched successfully.",
      gameData[0]
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};
