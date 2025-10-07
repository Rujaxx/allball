const mongoose = require("mongoose");
const moment = require("moment");

const DivisionModel = require("../modules/division/division.model");
const TeamModel = require("../modules/teams/team.model").default;
const ChatGroupsModel = require("../modules/chatGroups/chatGroups.model");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const RestrictionStatusModel = require("../modules/schedulegames/restrictionmodule/restrictionStatus.model");
const StaffRequirementModel = require("../modules/schedulegames/staffRequirements.model");
const EventModel = require("../modules/event/event.model").default;
const StaffPayModel = require("../modules/staff/staffPay.model");
const ScheduleGameStaffRsvpModel = require("../modules/staff/scheduleGameStaffRSVP");
const GeneralRestrictionModel = require("../modules/eventSchedule/generalRestriction.model");
const ManualSchedulerSettingsModel = require("../modules/eventSchedule/manualSchedulerSettings.model");
const GameInviteModel =
  require("../modules/coachEvent/gameEventInvitation.model").default;

const {
  clearTournamentGameScore,
} = require("../../common/modules/brackets/bracketGames");
const {
  updateTournamentRestrictionsForUnscheduledGame,
} = require("../../common/modules/game/gameScheduling");
const { getTeamRegisteredName } = require("./team.helper.js");
const { notificationTeamName } = require("../../common/helpers/string-utils");
const { calculateStandingsFields } = require("./teamPointsCalculation.helper");
const {
  perWeekAssistantHepler,
  getPerWeekGames,
} = require("./autofillPerWeekPerTeam.helper");
const { updateStaffCount } = require("./scheduleMatch.helper");
const {
  createUserCalendarEventsForGameInvites,
} = require("../modules/userCalendarEvent/userCalendarEvent.controller.js");

const FcmNotification = require("./fcmNotification");
const { sendAnnouncement } = require("./cometChat.helper");
const logger = require("../../../app-config/utills/winston.util");

const deleteScheduleMatchHelper = async (deleteGames, isDrag) => {
  try {
    if (deleteGames.length < 1) {
      return true;
    }
    const eventid = deleteGames[0].eventid;
    const getEvent = await EventModel.findById(eventid)
      .select("gameDuration")
      .lean();
    let manualSettings = await ManualSchedulerSettingsModel.findOne({
      event: eventid,
    }).lean();
    const getGeneralRestricition = await GeneralRestrictionModel.findOne({
      event: eventid,
    }).lean();

    if (!manualSettings) {
      manualSettings = await ManualSchedulerSettingsModel.create({
        event: eventid,
      });
    }
    const copyGames = JSON.parse(JSON.stringify(deleteGames));
    const gameIds = copyGames.map((singleGame) => singleGame._id);
    let isGameDeleted = false;
    if (isDrag != "published") {
      isGameDeleted = true;
      // delete all games
      let deleteAllGames = ScheduleGamesModel.deleteMany({
        _id: { $in: gameIds },
      });
      // delete all restrictions
      const deleteAllRestrictionStatus = RestrictionStatusModel.deleteMany({
        scheduleid: { $in: gameIds },
      });
      //delete staff pay for, unscheduled game
      const deleteAllStaffPays = StaffPayModel.deleteMany({
        gameId: { $in: gameIds },
      });
      await createUserCalendarEventsForGameInvites(gameIds);
      const deleteAllTeamGameRsvps = GameInviteModel.deleteMany({
        calendarEventId: { $in: gameIds },
      });
      await deleteAllGames;
      Promise.all([
        deleteAllRestrictionStatus,
        deleteAllStaffPays,
        deleteAllTeamGameRsvps,
      ]).then();
    }

    let gameFetchCondition = {};
    // condition to remove games that are actually deleted while calculating the staff requirement count if not deleted it will include those game as well.
    if (isGameDeleted) {
      gameFetchCondition = {
        _id: { $nin: gameIds },
      };
      const teamIds = copyGames
        .flatMap((item) => item.teams)
        .filter((team) => mongoose.isValidObjectId(team.teamid))
        .map((team) => mongoose.Types.ObjectId(team.teamid));
      calculateStandingsFields(teamIds, eventid, "delete");
    }
    let allGameEvents = await ScheduleGamesModel.find({
      ...gameFetchCondition,
      eventid: eventid,
    })
      .populate("divisionid")
      .select(
        "teams date eventid gridTimeSlot staffRequirementdetail status divisionid isMoved isPlaceholder startTime endTime gameDuration"
      )
      .lean();
    allGameEvents = JSON.parse(JSON.stringify(allGameEvents));
    let updateRestrictionsArray = [];
    let updateStaffRequirementsArray = [];
    let deleteStaffRequirements = [];
    let updateStaffRsvp = [];
    let deleteStaffRsvp = [];
    let affectedGameIds = [];

    for (let getPair of deleteGames) {
      //sending PN on unschedule published game
      if (getPair.status == "published" && !isDrag) {
        sendPNOnUnscheduleGame(getPair);
      }
      const team0Id = getPair.teams[0]?.teamid?.toString();
      const team1Id = getPair.teams[1]?.teamid?.toString();
      const teamsArray = team0Id && team1Id ? [team0Id, team1Id] : null;
      const totalScheduleGames = await getPerWeekGames({
        givenDate: new Date(getPair.date),
        totalScheduleGames: allGameEvents,
      });
      // Count number of games with specific staffrequirement id if zero then delete it and remove staff pays associated to it.
      const getNumberOfSchedulePairOnCourt = totalScheduleGames.some((item) => {
        if (
          !item.isPlaceholder &&
          item.staffRequirementdetail &&
          item.staffRequirementdetail.toString() ===
            getPair.staffRequirementdetail?.toString()
        ) {
          return item;
        }
      });
      if (!getNumberOfSchedulePairOnCourt) {
        deleteStaffRequirements.push(getPair.staffRequirementdetail);
        deleteStaffRsvp.push(getPair.staffRequirementdetail);
      } else {
        //added to delete staff rsvp on unschedule pair if last pair on schedule date
        let publishedSchedulePairsExistOnSameDate = totalScheduleGames.some(
          (item) => {
            if (
              item.status == "published" &&
              item.staffRequirementdetail &&
              item.staffRequirementdetail.toString() ===
                getPair.staffRequirementdetail?.toString()
            ) {
              return item;
            }
          }
        );
        let draftPairsExistOnSameDate = totalScheduleGames.some((item) => {
          if (
            item.status != "published" && // changed to include publishedDraft
            item.staffRequirementdetail &&
            item.staffRequirementdetail.toString() ===
              getPair.staffRequirementdetail?.toString()
          ) {
            return item;
          }
        });
        // Count both published and draft games associated with staffrequirement id , if all published are removed then update the staff rsvp to draft
        if (
          !publishedSchedulePairsExistOnSameDate &&
          draftPairsExistOnSameDate
        ) {
          //check if on same date is draft pairs exist
          updateStaffRsvp.push({
            updateOne: {
              filter: {
                staffRequirementId: getPair.staffRequirementdetail,
              },
              update: { $set: { gameStatus: "drafft", status: "Maybe" } },
            },
          });
        }
        // Count both published and draft games associated with staffrequirement id , if both exists then staffrequirement counts accordingly
        if (
          publishedSchedulePairsExistOnSameDate ||
          draftPairsExistOnSameDate
        ) {
          const allSchedulDivision = totalScheduleGames.filter((game) => {
            if (
              game.staffRequirementdetail &&
              game.staffRequirementdetail.toString() ===
                getPair.staffRequirementdetail?.toString()
            ) {
              return game;
            }
          });
          if (allSchedulDivision.length > 0) {
            const maxCounts = await updateStaffCount(allSchedulDivision);
            updateStaffRequirementsArray.push({
              updateOne: {
                filter: {
                  _id: getPair.staffRequirementdetail,
                },
                update: {
                  $set: maxCounts,
                },
              },
            });
          }
        }
      }

      let { gameDuration } = getEvent;
      // game deleted has two cases that is it can be published as well as draft game
      // so if its published game them we should update in both gridView if not in only one view.
      // (published isGameDeleted) then both
      // not include isMoved games first
      // then include only published games only
      // (!published isGameDeleted) then draft view only
      // if not deleted has only one case where we need to update draft view only
      // (!isGameDeleted) draft view only gamescollection condition not include isMoved true games
      let gridView = "draft";
      // for draft view
      let forDraftView = totalScheduleGames.filter((game) => {
        if (
          !gameIds.includes(game._id) &&
          game.isMoved == false &&
          game.teams[0]?.teamid?.toString() &&
          game.teams[1]?.teamid?.toString()
        ) {
          return game;
        }
      });
      let calculateRestrictions = await countBasedRestrictionsForDelete({
        totalScheduleGames: forDraftView,
        getGeneralRestricition,
        getPair,
        teamsArray,
        affectedGameIds,
        manualSettings,
        updateRestrictionsArray,
        gridView,
        gameDuration,
      });
      affectedGameIds = calculateRestrictions.affectedGameIds;

      updateRestrictionsArray = calculateRestrictions.updateRestrictionsArray;
      if (isGameDeleted && getPair.status == "published") {
        gridView = "published";
        let forPublishedView = totalScheduleGames.filter((game) => {
          if (
            !gameIds.includes(game._id) &&
            game.status == "published" &&
            game.teams[0]?.teamid?.toString() &&
            game.teams[1]?.teamid?.toString()
          ) {
            return game;
          }
        });
        let calculatePublishedRestrictions =
          await countBasedRestrictionsForDelete({
            totalScheduleGames: forPublishedView,
            getGeneralRestricition,
            getPair,
            teamsArray,
            affectedGameIds,
            manualSettings,
            updateRestrictionsArray,
            gridView,
            gameDuration,
          });
        affectedGameIds = calculatePublishedRestrictions.affectedGameIds;

        updateRestrictionsArray =
          calculatePublishedRestrictions.updateRestrictionsArray;
      }

      const { bracketId, gameId, isPlaceholder } = getPair;
      if (bracketId && gameId && !isPlaceholder) {
        const gs = await updateTournamentRestrictionsForUnscheduledGame(
          getPair
        );
        affectedGameIds.push(...gs);
        if (isGameDeleted && getPair.status !== "publishedDraft") {
          try {
            await clearTournamentGameScore({
              bracketId,
              gameId,
              clearScheduleGame: false,
            });
          } catch (error) {
            logger.warn(
              "deleteScheduleMatch.helper: Ignoring failure in clearTournamentGameScore; muddling on",
              { bracketId, gameId, error }
            );
          }
        }
      }

      if (deleteGames.length === 1) {
        await deleteGameRelatedData({
          deleteStaffRsvp,
          deleteStaffRequirements,
          updateRestrictionsArray,
          updateStaffRsvp,
          updateStaffRequirementsArray,
        });
        let staffRequirementdetail = await StaffRequirementModel.findOne({
          _id: getPair.staffRequirementdetail,
        }).lean();

        return {
          affectedGameIds,
          staffRequirementdetail,
          deleteStaffRequirements,
        };
      }
    }

    await deleteGameRelatedData({
      deleteStaffRsvp,
      deleteStaffRequirements,
      updateRestrictionsArray,
      updateStaffRsvp,
      updateStaffRequirementsArray,
    });

    return {
      deleteStaffRequirements,
      affectedGameIds,
    };
  } catch (error) {
    logger.error("deleteScheduleMatchHelper: failed", { error });
  }
};

const sendPNOnUnscheduleGame = async (game) => {
  try {
    let allTeamMembers = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: {
            $in: [
              mongoose.Types.ObjectId(game.teams[1].teamid),
              mongoose.Types.ObjectId(game.teams[0].teamid),
            ],
          },
          isDeleted: false,
          status: "Accepted",
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "userData",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
                  {
                    $match: {
                      isDelete: false,
                      fcmToken: {
                        $ne: "",
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "notificationpreferences",
                      localField: "_id",
                      foreignField: "accountId",
                      as: "setting",
                      pipeline: [
                        {
                          $addFields: {
                            preferenceSetting: {
                              $filter: {
                                input: "$notificationPreferences",
                                as: "setting",
                                cond: {
                                  $eq: ["$$setting.pnType", "events_game"],
                                },
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$setting",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      fcmToken: 1,
                      preferenceSetting: {
                        $ifNull: [
                          "$setting.preferenceSetting",
                          [{ isActive: true }],
                        ],
                      },
                    },
                  },
                  {
                    $addFields: {
                      isActiveStatus: {
                        $first: "$preferenceSetting.isActive",
                      },
                    },
                  },
                  {
                    $match: {
                      isActiveStatus: true,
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
                fcmToken: {
                  $ifNull: ["$accountData.fcmToken", ""],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);
    let fcmTokens = [];
    let teamOneFcmTokens = [];
    let teamTwoFcmTokens = [];
    if (allTeamMembers.length > 0) {
      for (let member of allTeamMembers) {
        if (member.userData.fcmToken && member.userData.fcmToken != "") {
          if (game.teams[0].teamid.toString() == member.teamId.toString()) {
            if (!teamOneFcmTokens.includes(member.userData.fcmToken)) {
              teamOneFcmTokens.push(member.userData.fcmToken);
            }
          } else {
            if (!teamTwoFcmTokens.includes(member.userData.fcmToken)) {
              teamTwoFcmTokens.push(member.userData.fcmToken);
            }
          }
        }
      }
    }

    //get all staff assign on that game
    let allStaff = await ScheduleGameStaffRsvpModel.aggregate([
      {
        $match: {
          staffRequirementId: mongoose.Types.ObjectId(
            game.staffRequirementdetail
          ),
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "staffId",
          foreignField: "_id",
          as: "userData",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
                  {
                    $match: {
                      isDelete: false,
                      fcmToken: {
                        $ne: "",
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "notificationpreferences",
                      localField: "_id",
                      foreignField: "accountId",
                      as: "setting",
                      pipeline: [
                        {
                          $addFields: {
                            preferenceSetting: {
                              $filter: {
                                input: "$notificationPreferences",
                                as: "setting",
                                cond: {
                                  $eq: ["$$setting.pnType", "events_game"],
                                },
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$setting",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                  {
                    $project: {
                      fcmToken: 1,
                      preferenceSetting: {
                        $ifNull: [
                          "$setting.preferenceSetting",
                          [{ isActive: true }],
                        ],
                      },
                    },
                  },
                  {
                    $addFields: {
                      isActiveStatus: {
                        $first: "$preferenceSetting.isActive",
                      },
                    },
                  },
                  {
                    $match: {
                      isActiveStatus: true,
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
                fcmToken: {
                  $ifNull: ["$accountData.fcmToken", ""],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);

    if (allStaff.length > 0) {
      for (let staff of allStaff) {
        if (
          staff.userData.fcmToken &&
          !fcmTokens.includes(staff.userData.fcmToken)
        ) {
          fcmTokens.push(staff.userData.fcmToken);
        }
      }
    }

    //sending default PN for staff
    let messageSubstring = `The game that was scheduled for ${moment(
      game.date
    ).format("MMMM")} ${moment(game.date).format("DD")} @ ${
      game.startTime
    } has been canceled.`;
    if (fcmTokens.length > 0) {
      FcmNotification(messageSubstring, fcmTokens, {
        url: `allball://event/`,
        eventType: "game",
        pnType: "events",
      });
    }

    let teamOneName = "";
    let teamTwoName = "";
    let division = await DivisionModel.findById(game.divisionid)
      .select("divisionName")
      .lean();
    let teamOne = await TeamModel.findById(game.teams[0].teamid)
      .select("name")
      .lean();
    let teamTwo = await TeamModel.findById(game.teams[1].teamid)
      .select("name")
      .lean();
    if (game.eventid) {
      teamOneName = await getTeamRegisteredName(
        game.teams[0].teamid,
        game.eventid
      );
      teamTwoName = await getTeamRegisteredName(
        game.teams[1].teamid,
        game.eventid
      );
    }
    teamOneName = notificationTeamName(teamOne.name, teamOneName);
    teamTwoName = notificationTeamName(teamTwo.name, teamTwoName);
    let teamOneMessage = `${teamOneName}- ${division.divisionName}: ${messageSubstring}`;

    let teamTwoMessage = `${teamTwoName}- ${division.divisionName}: ${messageSubstring}`;

    //sending PN with team name to each team member
    if (teamOneFcmTokens.length > 0) {
      FcmNotification(teamOneMessage, teamOneFcmTokens, {
        url: `allball://event/`,
        eventType: "game",
        pnType: "events",
      });
    }

    if (teamTwoFcmTokens.length > 0) {
      FcmNotification(teamTwoMessage, teamTwoFcmTokens, {
        url: `allball://event/`,
        eventType: "game",
        pnType: "events",
      });
    }

    //get all groups of both team and send announcement of game canceled

    let temOneGroups = await ChatGroupsModel.find({
      groupId: `psa${game.teams[0].teamid.toString()}`,
      teamId: game.teams[0].teamid,
    })
      .select("groupId")
      .lean();

    let temTwoGroups = await ChatGroupsModel.find({
      groupId: `psa${game.teams[1].teamid.toString()}`,
      teamId: game.teams[1].teamid,
    })
      .select("groupId")
      .lean();

    if (temOneGroups.length > 0) {
      let teamOneGroups = [];
      for (let group of temOneGroups) {
        teamOneGroups.push(group.groupId);
      }
      sendAnnouncement(teamOneGroups, teamOneMessage);
    }

    if (temTwoGroups.length > 0) {
      let teamTwoGroups = [];
      for (let group of temTwoGroups) {
        teamTwoGroups.push(group.groupId);
      }
      sendAnnouncement(teamTwoGroups, teamTwoMessage);
    }

    return;
  } catch (error) {
    logger.error("deleteScheduleMatch.helper.sendPNOnUnscheduleGame: failed", {
      game,
      error,
    });
  }
};

const deleteGameRelatedData = async ({
  deleteStaffRsvp = [],
  deleteStaffRequirements = [],
  updateRestrictionsArray = [],
  updateStaffRsvp = [],
  updateStaffRequirementsArray = [],
}) => {
  try {
    const deleteStaffRsvpQuery = ScheduleGameStaffRsvpModel.deleteMany({
      staffRequirementId: { $in: deleteStaffRsvp },
    });
    const deleteStaffRequirementsQuery = StaffRequirementModel.deleteMany({
      _id: { $in: deleteStaffRequirements },
    });
    const updateRestrictions = RestrictionStatusModel.bulkWrite(
      updateRestrictionsArray
    );
    const updateStaffRequirements = StaffRequirementModel.bulkWrite(
      updateStaffRequirementsArray
    );
    const updateStaffRsvpQuery =
      ScheduleGameStaffRsvpModel.bulkWrite(updateStaffRsvp);
    Promise.all([
      deleteStaffRsvpQuery,
      await deleteStaffRequirementsQuery,
      await updateRestrictions,
      await updateStaffRequirements,
      updateStaffRsvpQuery,
    ]).then();
  } catch (error) {
    logger.error("deleteScheduleMatch.helper.deleteGameRelatedData: failed", {
      error,
    });
  }
};

const countBasedRestrictionsForDelete = async ({
  totalScheduleGames,
  getGeneralRestricition,
  getPair,
  teamsArray,
  affectedGameIds,
  manualSettings,
  updateRestrictionsArray,
  gridView,
}) => {
  try {
    // no teams no countrestrictions
    if (getPair.isPlaceholder || !teamsArray) {
      return {
        affectedGameIds,
        updateRestrictionsArray,
      };
    }
    // Targeted numbers of games each team should play per week.
    if (
      getGeneralRestricition.gamesPerWeek &&
      getGeneralRestricition.gamesPerWeek != 0
    ) {
      const weekStatus = perWeekAssistantHepler({
        givenDate: new Date(getPair.date),
        teamsData: teamsArray,
        perWeekPerTeamRestrictionCount: getGeneralRestricition.gamesPerWeek,
        totalScheduleGames,
        schedule: false,
        gridCheck: false,
      });
      if (weekStatus.pass) {
        let schedIds = [];
        for (let game of weekStatus.games) {
          schedIds.push(game._id);
          affectedGameIds.push(mongoose.Types.ObjectId(game._id));
        }
        if (manualSettings.gamesPerWeekOn) {
          updateRestrictionsArray.push({
            updateMany: {
              filter: {
                eventid: getPair.eventid,
                scheduleid: { $in: schedIds },
                restrictionid: getGeneralRestricition._id,
                gscCode: "perWeek",
                gridView,
                overrideStatus: false,
              },
              update: {
                $set: {
                  description:
                    "Targeted numbers of games each team should play per week.",
                  status: "pass",
                },
              },
            },
          });
        }
      }
    }
    if (
      getGeneralRestricition.gamesPerDay &&
      getGeneralRestricition.gamesPerDay != 0
    ) {
      const team1Ids = new Set();
      const team2Ids = new Set();
      const schedIds = new Set();
      const teamACounts = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
            JSON.stringify(new Date(getPair.date)) &&
          (item.teams[0].teamid == teamsArray[0] ||
            item.teams[1].teamid == teamsArray[0])
        ) {
          team1Ids.add(item._id);
          return item;
        }
      });
      const teamBCounts = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
            JSON.stringify(new Date(getPair.date)) &&
          (item.teams[0].teamid == teamsArray[1] ||
            item.teams[1].teamid == teamsArray[1])
        ) {
          team2Ids.add(item._id);
          return item;
        }
      });
      const teamAPassing =
        teamACounts.length <= getGeneralRestricition.gamesPerDay;
      const teamBPassing =
        teamBCounts.length <= getGeneralRestricition.gamesPerDay;

      if (teamAPassing && manualSettings.gamesPerDayOn) {
        for (let game of teamACounts) {
          if (!schedIds.has(game._id)) {
            affectedGameIds.push(mongoose.Types.ObjectId(game._id));
            schedIds.add(game._id);
          }
        }
        updateRestrictionsArray.push({
          updateMany: {
            filter: {
              eventid: getPair.eventid,
              scheduleid: { $in: [...team1Ids] },
              restrictionid: getGeneralRestricition._id,
              gscCode: "perDay",
              gridView,
              overrideStatus: false,
            },
            update: {
              $pullAll: {
                teamid: [teamsArray[0]],
              },
            },
          },
        });
      }
      if (teamBPassing && manualSettings.gamesPerDayOn) {
        for (let game of teamBCounts) {
          if (!schedIds.has(game._id)) {
            affectedGameIds.push(mongoose.Types.ObjectId(game._id));
            schedIds.add(game._id);
          }
        }
        updateRestrictionsArray.push({
          updateMany: {
            filter: {
              eventid: getPair.eventid,
              scheduleid: { $in: [...team2Ids] },
              restrictionid: getGeneralRestricition._id,
              gscCode: "perDay",
              gridView,
              overrideStatus: false,
            },
            update: {
              $pullAll: {
                teamid: [teamsArray[1]],
              },
            },
          },
        });
      }
      updateRestrictionsArray.push({
        updateMany: {
          filter: {
            eventid: getPair.eventid,
            scheduleid: { $in: [...schedIds] },
            restrictionid: getGeneralRestricition._id,
            gscCode: "perDay",
            gridView,
            overrideStatus: false,
            teamid: [],
          },
          update: {
            $set: {
              description:
                "Targeted numbers of games each team should play per day.",
              status: "pass",
            },
          },
        },
      });
    }
    if (!getGeneralRestricition.allowBackToBackOn) {
      const dayGames = totalScheduleGames.filter((item) => {
        if (
          JSON.stringify(new Date(item.date)) ==
          JSON.stringify(new Date(getPair.date))
        ) {
          return item;
        }
      });
      for (let result of dayGames) {
        const checkPrevious = dayGames.filter((item) => {
          if (
            (item.teams[0].teamid == result.teams[0].teamid.toString() ||
              item.teams[1].teamid == result.teams[0].teamid.toString()) &&
            (result.startTime.toLowerCase() == item.endTime.toLowerCase() ||
              result.endTime.toLowerCase() == item.startTime.toLowerCase())
          ) {
            return item;
          }
        });
        const b2bTeam2 = dayGames.filter((item) => {
          if (
            (item.teams[0].teamid == result.teams[1].teamid.toString() ||
              item.teams[1].teamid == result.teams[1].teamid.toString()) &&
            (result.startTime.toLowerCase() == item.endTime.toLowerCase() ||
              result.endTime.toLowerCase() == item.startTime.toLowerCase())
          ) {
            return item;
          }
        });
        const restrictionStatusFilter = {
          scheduleid: result._id,
          restrictionid: getGeneralRestricition._id,
          gscCode: "b2bGsc",
          gridView,
          overrideStatus: false,
        };
        const passedStatus = {
          description: `Allow teams to play back-to-back games.`,
          status: "pass",
        };

        if (checkPrevious.length < 1 && manualSettings.allowBackToBackOn) {
          affectedGameIds.push(mongoose.Types.ObjectId(result._id));
          updateRestrictionsArray.push({
            updateMany: {
              filter: restrictionStatusFilter,
              update: {
                $pullAll: {
                  teamid: [result.teams[0].teamid],
                },
              },
            },
          });
        }
        if (b2bTeam2.length < 1 && manualSettings.allowBackToBackOn) {
          affectedGameIds.push(mongoose.Types.ObjectId(result._id));
          updateRestrictionsArray.push({
            updateMany: {
              filter: restrictionStatusFilter,
              update: {
                $pullAll: {
                  teamid: [result.teams[1].teamid],
                },
              },
            },
          });
        }
        updateRestrictionsArray.push({
          updateMany: {
            filter: { ...restrictionStatusFilter, teamid: [] },
            update: {
              $set: passedStatus,
            },
          },
        });
      }
    }
    return {
      affectedGameIds,
      updateRestrictionsArray,
    };
  } catch (error) {
    logger.error(
      "deleteScheduleMatch.helper.countBasedRestrictionsForDelete: failed",
      {
        error,
      }
    );
    return {
      affectedGameIds,
      updateRestrictionsArray,
    };
  }
};

module.exports = {
  sendPNOnUnscheduleGame,
  deleteScheduleMatchHelper,
};
