const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
const axios = require("axios");
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model").default;
const SportModel = require("../scoreboard/sport.model");
const StatTypeModel = require("../scoreboard/statType.model");
const CategoryModel = require("../scoreboard/statCategory.model");
const GroupModel = require("../scoreboard/statGroup.model");
const TeamRoleModel = require("../teams/teamRole.model").default;
const StatsModule = require("./stat.model");
const EventModel = require("../event/event.model").default;
const MobileAdmin = require("../userAuth/mobileAdmin.model");
const StatSessionModule = require("./statSession.model");
const moment = require("moment");
const {
  updateGameScore,
} = require("../../../common/standings/gameScoreUpdates");
const sports_Data = require("../../seeder/sport.seeder");
const statType_Data = require("../../seeder/statType.seeder");
const category_Data = require("../../seeder/category.seeder");
const group_Data = require("../../seeder/group.seeder");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const { createScoresHistory } = require("../../helpers/scoreboard.helper");
const { S3_BUCKET } = require("../../config/s3.config");
const { save } = require("../upload/upload");
const {
  STATS_ROLE_PICKER,
  EVENT_DELETE_PERMISSION_ROLES,
} = require("../../config/constants");
const {
  createSessionForOfflineStat,
  updateGameRulesSetting,
  updateTeamRosterPlayers,
  updateJerseyNumber,
  updateEventTimeouts,
  submitGameStats,
  addNewPlayer,
  addOverTime,
  playerSubstitute,
  updateGameStats,
  deleteGameStats,
  deleteAllDataByGameId,
  deleteStatsByUser,
  sendPNOnUpdateScore,
} = require("../../helpers/scoreboard.helper");
const { uploadBuffer } = require("../upload/upload");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method seederSavestatTypeData
 * @description Create stats type into application
 * @returns {Object}
 */
exports.seederSavestatTypeData = async (req, res) => {
  try {
    const statTypeData = await StatTypeModel.countDocuments();
    if (statTypeData == 0) {
      await StatTypeModel.create(statType_Data);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};

/**
 * @method seederSaveGroupData
 * @description Save group into application
 * @returns {Object}
 */

exports.seederSaveGroupData = async (req, res) => {
  try {
    const groupData = await GroupModel.countDocuments();
    if (groupData == 0) {
      await GroupModel.create(group_Data);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};

/**
 * @method seederSaveSportData
 * @description Save sport into application
 * @returns {Object}
 */

exports.seederSaveSportData = async (req, res) => {
  try {
    const sportsData = await SportModel.countDocuments();
    if (sportsData == 0) {
      await SportModel.create(sports_Data);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};
/**
 * @method seederSavecategoryData
 * @description Create categories into application
 * @returns {Object}
 */
exports.seederSavecategoryData = async (req, res) => {
  try {
    const categoryData = await CategoryModel.countDocuments();
    if (categoryData == 0) {
      await CategoryModel.create(category_Data);
    }
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};
/**
 * @method seederSportSettings
 * @description Update sport setting into application
 * @returns {Object}
 */

exports.seederSportSettings = async () => {
  try {
    let sports = await SportModel.find({ fileURL: null });
    if (sports.length == 0) return;
    const gamAttributes = await StatTypeModel.aggregate([
      {
        $lookup: {
          from: "statgroups",
          localField: "groupId",
          foreignField: "_id",
          as: "groupData",
        },
      },
      {
        $unwind: {
          path: "$groupData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            groupId: "$groupId",
            groupName: "$groupData.name",
            displayPosition: "$groupData.displayPosition",
            abbreviation: "$groupData.abbreviation",
          },
          stats: {
            $push: {
              name: "$name",
              statAbb: "$statAbbreviation",
              value: "$value",
              statTypeId: "$_id",
              pointValue: "$pointValue",
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id.groupName",
          key: "$_id.abbreviation",
          fullName: "$_id.abbreviation",
          displayPosition: "$_id.displayPosition",
          values: {
            $cond: {
              if: {
                $eq: ["$_id.groupName", "Points"],
              },
              then: {
                $map: {
                  input: "$stats",
                  as: "value",
                  in: {
                    name: "$$value.pointValue",
                    value: "$$value.value",
                    statTypeId: "$$value.statTypeId",
                    statAbbreviation: "$$value.statAbb",
                  },
                },
              },
              else: {
                $map: {
                  input: "$stats",
                  as: "value",
                  in: {
                    name: "$$value.name",
                    key: "$$value.statAbb",
                    fullName: "$$value.name",
                    shortName: "$$value.statAbb",
                    value: "$$value.value",
                    statTypeId: "$$value.statTypeId",
                  },
                },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: "$displayPosition",
          attributes: {
            $push: {
              name: "$name",
              key: "$key",
              fullName: "$fullName",
              values: "$values",
            },
          },
        },
      },
      {
        $addFields: {
          displayPosition: "$_id",
        },
      },
      {
        $project: {
          _id: 0,
        },
      },
    ]);

    for (let i = 0; i < gamAttributes.length; i++) {
      const attributes = gamAttributes[i].attributes;

      for (let j = 0; j < attributes.length; j++) {
        const attribute = attributes[j];

        if (attribute.name === "Advanced") {
          attribute.values.forEach((gamevalue) => {
            gamevalue.color =
              gamevalue.value === "positive" ? "#2ECC71" : "#E3584A";
            delete gamevalue.value;
          });
        } else if (attribute.name === "Points") {
          attribute.values.forEach((point) => {
            point.status = point.value === "positive" ? true : false;
            delete point.value;
          });
        } else if (attribute.name === "Others") {
          attribute.values.forEach((gamevalue) => {
            delete gamevalue.value;
          });
          attribute.values.push(
            {
              name: "Sub",
              key: "sub",
              fullName: "Substitute",
              shortName: "Sub",
            },
            {
              name: "Undo",
              key: "undo",
              fullName: "Undo",
              shortName: "Undo",
            }
          );
        } else {
          attribute.values.forEach((gamevalue) => {
            delete gamevalue.value;
          });
        }
      }
    }

    let jsonData = JSON.stringify(gamAttributes, null, 2);

    const tempPath = path.join(__dirname, "../../public/temp.json");
    fs.writeFileSync(`${tempPath}`, jsonData);

    const file = fs.readFileSync(tempPath);

    for (let i = 0; i < sports.length; i++) {
      let Bucket = `${S3_BUCKET}/settings`;
      let Key = `${sports[i].name}-V5-${getCurrentDate()}.json`;
      let data = await uploadBuffer(Bucket, Key, file);
      await SportModel.findByIdAndUpdate(sports[i]._id, {
        fileURL: data.Location,
      });
    }
    fs.unlink(tempPath, (err) => {
      if (err) {
        logger.error(err);
      }
    });
  } catch (error) {
    logger.error(error);
  }
};
/**
 * @method getGamePointsAttributes
 * @description Get game points attributes into application
 * @returns {Object}
 */
exports.getGamePointsAttributes = async (req, res) => {
  try {
    const gamAttributes = await StatTypeModel.aggregate([
      {
        $lookup: {
          from: "statgroups",
          localField: "groupId",
          foreignField: "_id",
          as: "groupData",
        },
      },
      {
        $unwind: {
          path: "$groupData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            groupId: "$groupId",
            groupName: "$groupData.name",
            displayPosition: "$groupData.displayPosition",
            uniqueKey: "$groupData.uniqueKey",
          },
          stats: {
            $push: {
              name: "$name",
              statKey: "$uniqueKey",
              value: "$value",
              statTypeId: "$_id",
              pointValue: "$pointValue",
              statAbb: "$statAbbreviation",
              gameAttributesOrderNo: "$gameAttributesOrderNo",
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id.groupName",
          key: "$_id.uniqueKey",
          fullName: "$_id.uniqueKey",
          displayPosition: "$_id.displayPosition",
          values: {
            $cond: {
              if: {
                $eq: ["$_id.uniqueKey", "points"],
              },
              then: {
                $map: {
                  input: "$stats",
                  as: "value",
                  in: {
                    name: "$$value.pointValue",
                    value: "$$value.value",
                    key: "$$value.statKey",
                    fullName: "$$value.name",
                    shortName: "$$value.statAbb",
                    statTypeId: "$$value.statTypeId",
                    gameAttributesOrderNo: "$$value.gameAttributesOrderNo",
                  },
                },
              },
              else: {
                $map: {
                  input: "$stats",
                  as: "value",
                  in: {
                    name: "$$value.name",
                    key: "$$value.statKey",
                    fullName: "$$value.name",
                    shortName: "$$value.statAbb",
                    value: "$$value.value",
                    statTypeId: "$$value.statTypeId",
                    gameAttributesOrderNo: "$$value.gameAttributesOrderNo",
                  },
                },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: "$displayPosition",
          attributes: {
            $push: {
              name: "$name",
              key: "$key",
              fullName: "$fullName",
              values: "$values",
            },
          },
        },
      },
      {
        $addFields: {
          displayPosition: "$_id",
        },
      },
      {
        $project: {
          _id: 0,
        },
      },
    ]);

    for (let i = 0; i < gamAttributes.length; i++) {
      const attributes = gamAttributes[i].attributes;

      for (let j = 0; j < attributes.length; j++) {
        const attribute = attributes[j];

        if (attribute.name === "Advanced") {
          attribute.gameAttributesOrderNo = 10;
          attribute.values.forEach((gamevalue) => {
            gamevalue.color =
              gamevalue.value === "positive" ? "#2ECC71" : "#E3584A";
            delete gamevalue.value;
          });
        } else if (attribute.name === "Points") {
          attribute.values.forEach((point) => {
            point.status = point.value === "positive" ? true : false;
            point.name = point.name.toString();
            delete point.value;
          });
        } else if (attribute.name === "Others") {
          attribute.values.forEach((gamevalue) => {
            delete gamevalue.value;
          });
          // attribute.values.push({
          //   "name": "Sub",
          //   "key": "sub",
          //   "fullName": "Substitute",
          //   "shortName": "Sub"
          // },
          //   {
          //     "name": "Undo",
          //     "key": "undo",
          //     "fullName": "Undo",
          //     "shortName": "Undo"
          //   })
        } else if (attribute.name === "Foul") {
          attribute.gameAttributesOrderNo = 7;
        } else if (attribute.name === "Sub") {
          attribute.gameAttributesOrderNo = 8;
        } else {
          attribute.values.forEach((gamevalue) => {
            delete gamevalue.value;
          });
        }
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Game points attributes Fetched Successfully.",
      gamAttributes
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};

/**
 * @method getStatsRolePickDetails
 * @description Get stats into application
 * @returns {Object}
 */
exports.getStatsRolePickDetails = async (req, res) => {
  try {
    let result = {
      rolePicker: STATS_ROLE_PICKER,
    };
    return sendResponse(
      res,
      true,
      200,
      "Game stats fetched successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
};

/**
 * @param {objectId} id     Team Id
 * @param {*} res
 * @param {*} next
 * @description              Coach games to update scores into the application
 */
exports.getCoachGames = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.query.teamId))
      return sendResponse(res, false, 400, "Team Id is required");
    const profileId = mongoose.Types.ObjectId(req.user.id);
    const teamRoles = await TeamRoleModel.find({
      teamId: req.query.teamId,
      isDeleted: false,
      status: "Accepted",
      // leadership roles
      role: { $in: EVENT_DELETE_PERMISSION_ROLES },
    }).lean();

    const profileIds = teamRoles.map((x) => x.profileId);
    // just in case
    profileIds.push(profileId);
    const getCoachGames = await ScheduleGamesModel.aggregate([
      {
        $match: {
          "teams.teamid": mongoose.Types.ObjectId(req.query.teamId),
          status: "published",
          date: { $gt: new Date(moment().subtract(2, "weeks")) },
          $or: [
            { "coachUpdateScoreReminders.coachId": { $ne: profileId } },
            {
              coachUpdateScoreReminders: {
                $elemMatch: {
                  coachId: profileId,
                  count: {
                    $lt: 3,
                  },
                },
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
          as: "calendareventhistories",
          pipeline: [
            {
              $match: {
                recordedById: { $in: profileIds },
                // statScores are not treated as confirmed score
                requestType: { $ne: "statScores" },
              },
            },
          ],
        },
      },
      {
        $match: {
          calendareventhistories: [],
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teams.teamid",
          foreignField: "_id",
          as: "teamsData",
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
        $project: {
          pairname: 1,
          teams: 1,
          teamsData: 1,
          timeslot: "$endTime",
          dateTimeStamp: "$timestampDate",
          endTimeStamp: "$endTimestamp",
          date: 1,
        },
      },
      {
        $sort: {
          date: 1,
          timeslot: 1,
        },
      },
    ]);

    if (!getCoachGames.length > 0)
      return sendResponse(res, false, 400, "No records found");
    return sendResponse(
      res,
      true,
      200,
      "Game feteched successfully",
      getCoachGames
    );
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

/**
 * @param {objectId} scheduleId
 * @param {*} res
 * @param {*} next
 * @description              Update game scores in mobile into the application
 */
exports.updateGameScoresForMobile = async (req, res, next) => {
  try {
    const { calendarEventId, isEventAdminForMobile } = req.body;

    const scheduleGame = await ScheduleGamesModel.findById(
      calendarEventId
    ).exec();

    if (!scheduleGame) {
      return sendResponse(res, false, 404, "Game not found.");
    }

    //added to check if user has permission to update score. if added as a mobile admin from web
    if (isEventAdminForMobile) {
      // check league organization, if logged in user mobile number added as a mobile admin in league organization
      const league = await EventModel.findById(scheduleGame.eventid).select([
        "organizationid",
      ]);

      if (league && league.organizationid) {
        const mobileAdminEntryExist = await MobileAdmin.findOne({
          organizationId: league.organizationid,
          phone: req.user.phone,
          isDeleted: false,
        });

        if (!mobileAdminEntryExist) {
          return sendResponse(
            res,
            false,
            422,
            "User don't have access to update game score."
          );
        }
      }
    }

    req.body.recordedById = req.user.id;
    await uploadCalendarHistoryScores(scheduleGame, req.body);
    sendPNOnUpdateScore(req.user.id, scheduleGame);

    return sendResponse(res, true, 200, "Game score updated successfully.");
  } catch (err) {
    logger.error(err);
    next(err);
  }
};

async function uploadCalendarHistoryScores(scheduleGame, data) {
  try {
    const {
      calendarEventId,
      team1,
      team2,
      team1Score,
      team2Score,
      recordedById,
      isEventAdminForMobile,
    } = data;

    await updateGameScore(
      scheduleGame,
      team1,
      team2,
      team1Score,
      team2Score,
      {
        isMobileCoachUpdatedScore: true,
      },
      false,
      true
    );

    const teamsScores = [
      {
        teamId: mongoose.Types.ObjectId(team1),
        score: team1Score,
      },
      {
        teamId: mongoose.Types.ObjectId(team2),
        score: team2Score,
      },
    ];
    const scoreHistory = {
      calendarEventId,
      recordedById,
      teamsScores,
      isEventAdminForMobile,
    };
    await createScoresHistory(scoreHistory);
  } catch (err) {
    logger.error(err);
  }
}

/**
 * @param {file} JsonFile
 * @param {*} res
 * @param {*} next
 * @description     Upload offline bulk entries into the application
 */

exports.uploadBulkOfflineStatEntries = async (req, res, next) => {
  try {
    let statBulkEntries = [];
    if (!req.files) {
      return sendResponse(res, false, 400, "File not selected.");
    }
    const file = req.files.file;
    const fileName = await save(file, "bulkstat");
    const filePath = "https://ballerapp.s3.us-east-2.amazonaws.com/" + fileName;

    const bulkStatsData = await readJSONFile(filePath);
    if (bulkStatsData) {
      //create session & contributors
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("createSession")
      ) {
        if (bulkStatsData.createSession.isDemoStats)
          await deleteAllDataByGameId(bulkStatsData.createSession);
        await createSessionForOfflineStat(bulkStatsData.createSession);
      }

      //roaster confirmed
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateTeamPlayers") &&
        bulkStatsData.updateTeamPlayers.length > 0
      ) {
        //if roster false then loop start
        for (let x in bulkStatsData.updateTeamPlayers) {
          bulkStatsData.updateTeamPlayers[x].sessionId =
            bulkStatsData.updateTeamPlayers[x].userStatEntrySession;
          await updateTeamRosterPlayers(bulkStatsData.updateTeamPlayers[x]);
        }
      }
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("startPossession") &&
        bulkStatsData.startPossession.length > 0
      ) {
        let allStartPossessionIds = bulkStatsData.startPossession.map(
          (rec) => rec._id
        );
        await StatsModule.deleteMany({ _id: { $in: allStartPossessionIds } }); //To avoid duplicate _id error.
        statBulkEntries.push(bulkStatsData.startPossession);
        await StatsModule.create(bulkStatsData.startPossession);
      }
      //save quarters (also quarter) //check statTypeId key
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateEventQuarter") &&
        bulkStatsData.updateEventQuarter.length > 0
      ) {
        let lastIndex = bulkStatsData.updateEventQuarter.length - 1;
        await StatSessionModule.updateOne(
          {
            _id: bulkStatsData.updateEventQuarter[lastIndex]
              .userStatEntrySession,
          },
          {
            $set: {
              "gameRulesSnapShot.periods.selectedQuarter":
                bulkStatsData.updateEventQuarter[lastIndex].quarter,
            },
          }
        );
        let updateEventQuarterIds = bulkStatsData.updateEventQuarter.map(
          (rec) => rec._id
        );
        await StatsModule.deleteMany({ _id: { $in: updateEventQuarterIds } }); //To avoid duplicate _id error.
        await StatsModule.create(bulkStatsData.updateEventQuarter);
      }
      //updateGameSetting
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateGameRulesSetting") &&
        bulkStatsData.updateGameRulesSetting.length > 0
      ) {
        bulkStatsData.updateGameRulesSetting[0].sessionId =
          bulkStatsData.updateGameRulesSetting[0].userStatEntrySession;
        await updateGameRulesSetting(bulkStatsData.updateGameRulesSetting[0]);
      }
      //Add guest players
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("addNewPlayer") &&
        bulkStatsData.addNewPlayer.length > 0
      ) {
        for (let x of bulkStatsData.addNewPlayer) {
          //changed to for of because for in loop traverse 1 time extra
          await addNewPlayer(x);
        }
      }
      //Add scores
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("addGameScores") &&
        bulkStatsData.addGameScores.length > 0
      ) {
        let addGameScoresIds = bulkStatsData.addGameScores.map(
          (rec) => rec._id
        );
        await StatsModule.deleteMany({ _id: { $in: addGameScoresIds } }); //To avoid duplicate _id error.
        await StatsModule.create(bulkStatsData.addGameScores);
      }
      //Edit stats
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateGameScores") &&
        bulkStatsData.updateGameScores.length > 0
      ) {
        for (let x in bulkStatsData.updateGameScores) {
          bulkStatsData.updateGameScores[x].sessionId =
            bulkStatsData.updateGameScores[x].userStatEntrySession;
          delete bulkStatsData.updateGameScores[x]._id;
          await updateGameStats(bulkStatsData.updateGameScores[x]);
        }
      }
      //Delete Stats
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("deleteGameScores") &&
        bulkStatsData.deleteGameScores.length > 0
      ) {
        for (let x in bulkStatsData.deleteGameScores) {
          bulkStatsData.deleteGameScores[x].sessionId =
            bulkStatsData.deleteGameScores[x].userStatEntrySession;
          delete bulkStatsData.deleteGameScores[x]._id;
          await deleteGameStats(bulkStatsData.deleteGameScores[x]);
        }
      }
      //Timeouts check statTypeId key
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateEventTimeouts") &&
        bulkStatsData.updateEventTimeouts.length > 0
      ) {
        let statsIds = bulkStatsData.updateEventTimeouts.map((rec) => rec._id);
        await StatsModule.deleteMany({ _id: { $in: statsIds } }); //To avoid duplicate _id error.
        for (let x in bulkStatsData.updateEventTimeouts) {
          bulkStatsData.updateEventTimeouts[x].sessionId =
            bulkStatsData.updateEventTimeouts[x].userStatEntrySession;
          await updateEventTimeouts(bulkStatsData.updateEventTimeouts[x]);
        }
      }
      // updateJerseyNo
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("updateJerseyNumber") &&
        bulkStatsData.updateJerseyNumber.length > 0
      ) {
        for (let x in bulkStatsData.updateJerseyNumber) {
          await updateJerseyNumber(bulkStatsData.updateJerseyNumber[x]);
        }
      }
      //Add overtime
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("addOverTime") &&
        bulkStatsData.addOverTime.length > 0
      ) {
        for (let x in bulkStatsData.addOverTime) {
          bulkStatsData.addOverTime[x].sessionId =
            bulkStatsData.addOverTime[x].userStatEntrySession;
          await addOverTime(bulkStatsData.addOverTime[x]);
        }
      }
      //player substitute
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("playerSubstitute") &&
        bulkStatsData.playerSubstitute.length > 0
      ) {
        for (let x in bulkStatsData.playerSubstitute) {
          bulkStatsData.playerSubstitute[x].sessionId =
            bulkStatsData.playerSubstitute[x].userStatEntrySession;
          await playerSubstitute(bulkStatsData.playerSubstitute[x]);
        }
      }
      // submit stats
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("submitGameStats") &&
        bulkStatsData.submitGameStats.length > 0
      ) {
        //need to run in background
        submitGameStats(bulkStatsData.submitGameStats[0]);
      }
      //Upload Calendar history scores
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("uploadCalendarHistoryScores") &&
        bulkStatsData.uploadCalendarHistoryScores.length > 0
      ) {
        for (let scoreHistory of bulkStatsData.uploadCalendarHistoryScores) {
          const scheduleGame = await ScheduleGamesModel.findById(
            scoreHistory.calendarEventId
          ).exec();
          if (scheduleGame) {
            await uploadCalendarHistoryScores(scheduleGame, scoreHistory);
          } else {
            logger.warn(
              `uploadBulkOfflineStatEntries: got stats for game ${scoreHistory.calendarEventId} that does not exist; skipping them`
            );
          }
        }
      }
      //Delete stats by user
      if (
        // eslint-disable-next-line no-prototype-builtins
        bulkStatsData.hasOwnProperty("deleteStatsByUser") &&
        bulkStatsData.deleteStatsByUser.length > 0
      ) {
        for (let stats of bulkStatsData.deleteStatsByUser) {
          await deleteStatsByUser(stats);
        }
      }
      return sendResponse(
        res,
        true,
        200,
        "Bulk stats entries uploaded successfully"
      );
    }
    return sendResponse(res, false, 400, "Something went wrong");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

async function readJSONFile(filePath) {
  try {
    let response = await axios.get(filePath);
    let jsonData = response?.data;
    jsonData = jsonData[0];
    return jsonData;
  } catch (error) {
    logger.error(error);
    throw new Error(`Error reading or parsing JSON file: ${error}`);
  }
}

/**
 * @method getCurrentDate
 * @description Date formate generator
 * @returns {String}
 */

function getCurrentDate() {
  const now = new Date();

  const day = String(now.getDate()).padStart(2, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const year = now.getFullYear();

  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");

  const formattedDate = `${day}-${month}-${year}-${hours}-${minutes}-${seconds}`;

  return formattedDate;
}

/**
 * @param {objectId} id     gameId
 * @param {*} res
 * @param {*} next
 * @description              Coach games to update reminder count
 */
exports.remindLaterCoachUpdateScore = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.body.gameId)) {
      return sendResponse(res, false, 400, "gameId is incorrect.");
    }
    const id = req.body.gameId;
    let updateReminderCount = await ScheduleGamesModel.findOneAndUpdate(
      {
        _id: id,
        "coachUpdateScoreReminders.coachId": req.user.id,
      },
      {
        $inc: {
          "coachUpdateScoreReminders.$.count": 1,
        },
      },
      {
        new: true,
      }
    );
    if (!updateReminderCount) {
      updateReminderCount = await ScheduleGamesModel.findOneAndUpdate(
        {
          _id: id,
        },
        {
          $push: {
            coachUpdateScoreReminders: {
              coachId: req.user.id,
              count: 1,
            },
          },
        },
        {
          new: true,
        }
      );
    }

    if (!updateReminderCount) {
      return sendResponse(res, false, 400, "No Game found");
    }

    const reminder = updateReminderCount.coachUpdateScoreReminders.find(
      (x) => x.coachId.toString() == req.user.id
    );
    return sendResponse(
      res,
      true,
      200,
      "Game remider updated successfully",
      reminder?.count > 2
    );
  } catch (error) {
    logger.error("scoreboard.controller.remindLaterCount: internal error", {
      error,
    });
    next(error);
  }
};
