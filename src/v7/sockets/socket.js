const {
  getSessionIterationId,
  sendAndReceiveTeamScore,
  updateEventQuarter,
  startPossession,
  getGameRulesSetting,
  updateGameRulesSetting,
  addGamePoints,
  deleteGameStats,
  updateGameStats,
  getSingleGameSummary,
  getGameTeamMembers,
  updateTeamRosterPlayers,
  getCalendarEventStats,
  playerSubstitute,
  getEventTimeouts,
  updateEventTimeouts,
  addOverTime,
  deleteAllDataByGameId,
  addNewPlayer,
  getStatsDetails,
  updateStatsEntrance,
  sendEntranceRequestToReceiver,
  createContributorForAcceptRequest,
  updateGameDetails,
  getGameStatsUsers,
  getTeamsScores,
  confirmStats,
  deleteStatsByUser,
  submitGameStats,
  uploadVideoUrl,
  getFullGameSummary,
  updateJerseyNumber,
  getAboveBelowStatDate,
  getGameScoresHistory,
  getHeadingBoxLabels,
  updateVideoPauseTrack,
  getRecordedVideos,
  updateContributorStatus,
  getUpdateCalendarStats,
  getGameBoxScorePoints,
  updateLiveStreamVideoMetaData,
  getUpdatedGameStatsUsers,
} = require("../helpers/scoreboard.helper");
const mongoose = require("mongoose");
const logger = require("../../../app-config/utills/winston.util");
const ProfileModel = require("../modules/profile/profile.modal");
const StatSessionModule = require("../modules/scoreboard/statSession.model");
const { validateMongoIds } = require("../validationSchema/rules");
const { isValidObjectId } = require("mongoose");
module.exports = function (socket, io) {
  socket.on("join", async (data, callback) => {
    data.recordedById = socket.decoded.id;
    socket.join(data.room);
    io.to(data.room).emit("rejoinedSession", {
      user: socket.decoded.id,
      room: data.room,
      message: "User has joined in game room .",
    });
    if (typeof callback === "function") {
      callback(data);
    }
    // Handled broadcase edge case
    if (data.updateContributorStatus) {
      await updateContributorStatus(data);
      data.statSessionType = "live";
      data.userSessionIteration = 1;
      let getStatsData = await getStatsDetails(data);
      io.to(data.calendarEventId).emit("getStatsDetails", {
        result: getStatsData,
      });
    }
  });

  /**
   * @socket leave
   * @param {ObjectId} room   calendarEventId id is used to leave room
   * @description             Leave room
   * @returns {teamScores}
   */
  socket.on("leave", function (data, callback) {
    socket.leave(data.room);
    if (typeof callback === "function") {
      callback(data);
    }
  });

  /**
   * @socket checkRoom
   * @param {ObjectId} roomName
   * @description             check room
   * @returns {teamScores}
   */
  socket.on("checkRoom", async (data) => {
    const room = io.sockets.adapter.rooms.get(data.roomName);
    if (room && room.has(socket.id)) {
      logger.info(`User ${socket.id} is in room ${data.roomName}`);
    } else {
      logger.info(`User ${socket.id} is not in room ${data.roomName}`);
    }
  });

  /**
   * @socket sendAndReceiveTeamScore
   * @param {ObjectId} calendarEventId   calendarEventId id is used to get team scores
   * @description             Send & receive team scores
   * @returns {teamScores}
   */
  socket.on("sendAndReceiveTeamScore", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    const currentSessionId = data.sessionId;

    let socketEmitUser;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    } else if (data.scoreStatIn) {
      socketEmitUser = data.sessionId;
    } else {
      socketEmitUser = data.calendarEventId;
    }

    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    if (isValidObjectId(data.sessionId)) {
      let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
        .lean()
        .select(["_id", "statConfirmedTeamId"]);
      if (confirmedSessionId?.statConfirmedTeamId.length > 0) {
        io.to(data.calendarEventId).emit("sendAndReceiveTeamScore", {
          result: { ...teamScores, currentSessionId },
        });
      }
    }
  });

  socket.on("updateVideoMetaData", async (data, callback) => {
    callback(data);
    let user = socket.decoded.id;
    await validateMongoIds(data);
    if (!data.videoId) {
      io.to(user).emit("updateVideoMetaData", {
        message: "Video Id is required.",
      });
    }

    const { isUpdated, errorMessage } = await updateLiveStreamVideoMetaData(
      data
    );
    if (errorMessage) {
      io.to(user).emit("updateVideoMetaData", {
        status: false,
        message: errorMessage,
      });
    }
    if (isUpdated) {
      io.to(user).emit("updateVideoMetaData", {
        status: true,
        message: "Meta data updated successfully.",
      });
    } else {
      io.to(user).emit("updateVideoMetaData", {
        status: true,
        message: "Meta data not updated.",
      });
    }
  });
  /**
   * @socket addGameScores
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {ObjectId} teamId        Team id
   * @param {ObjectId} playerId      Player id
   * @param {ObjectId} type          Type like points/asst
   * @param {ObjectId} points        Points value
   * @param {ObjectId} increment     Increment boolean value
   * @param {ObjectId} quarter       Quarter value like 1q
   * @description                   This will same game points
   */
  socket.on("addGameScores", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    const result = await addGamePoints(data);
    if (result.data?.fanPointAward?.fanPoints) {
      io.to(socket.decoded.id).emit("fanPointAward", {
        result: result.data?.fanPointAward,
      });
    }
    //get game summary
    data.recordingSeconds = result.data?.statData.recordingSeconds;
    let getGameSummaryData = await getSingleGameSummary(data);
    getGameSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    io.to(socketEmitUser).emit("getGameSummary", {
      result: getGameSummaryData,
    });

    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });

    let gameStatsData = await getCalendarEventStats(data);
    io.to(socketEmitUser).emit("getGamePlayerstats", {
      result: gameStatsData,
    });

    let getStatsData = await getStatsDetails(data);
    io.to(socketEmitUser).emit("getStatsDetails", { result: getStatsData });

    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);

    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: getGameSummaryData,
      });
      io.to(data.calendarEventId).emit("sendAndReceiveTeamScore", {
        result: { ...teamScores, currentSessionId },
      });
    }
    let getStatsUsers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatsUsers,
    });
  });

  /**
   * @socket updateEventQuarter
   * @param {ObjectId} calendarEventId   calendarEventId id is used to update quarters
   * @description             Update event quarters
   * @returns {teamScores}
   */
  socket.on("updateEventQuarter", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let quarterSummaryData = await updateEventQuarter(data);
    quarterSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
    io.to(socketEmitUser).emit("getGameSummary", {
      result: quarterSummaryData,
    });

    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);

    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: quarterSummaryData,
      });
    }
  });

  /**
   * @socket startPossession
   * @param {ObjectId} calendarEventId   calendarEventId id saves
   * @param {ObjectId} teamId       team id saves
   * @param {string} quarter        quarter
   * @description                   This will create possession w.r.t team
   */
  socket.on("startPossession", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let socketEmitUser = data.sessionId;
    let startPossesion = await startPossession(data);

    data.recordingSeconds = startPossesion.data.recordingSeconds;
    let getGameSummaryData = await getSingleGameSummary(data);
    getGameSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    //Emit to all users in live & single user in post
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }

    io.to(socketEmitUser).emit("getGameSummary", {
      result: getGameSummaryData,
    });
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });

    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);
    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: getGameSummaryData,
      });
    }
  });

  /**
   * @socket getGameRulesSetting
   * @param {ObjectId} calendarEventId   calendarEventId id saves
   * @description                   This will give game rules
   */
  socket.on("getGameRulesSetting", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    } else if (data.sessionId) {
      socketEmitUser = data.sessionId;
    } else {
      socketEmitUser = data.calendarEventId;
    }
    let getGameRules = await getGameRulesSetting(data);
    io.to(socketEmitUser).emit("getGameRulesSetting", { result: getGameRules });
  });

  /**
   * @socket updateGameRulesSetting
   * @param {ObjectId} calendarEventId   calendarEventId  saves
   * @description                         This will give game rules
   */
  socket.on("updateGameRulesSetting", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    } else if (data.sessionId) {
      socketEmitUser = data.sessionId;
    } else {
      socketEmitUser = data.calendarEventId;
    }
    let getGameRules = await updateGameRulesSetting(data);
    io.to(socketEmitUser).emit("getGameRulesSetting", { result: getGameRules });
  });

  /**
   * @socket deleteGameScores  //undo
   * @param {ObjectId} calendarEventId   calendarEventId id
   * @param {ObjectId} gameSummaryId   game summary id
   * @param {ObjectId} teamId   teamId id saves
   * @description                   This will delete game summmary with scores
   */
  socket.on("deleteGameScores", async (data, callback) => {
    let getGameTeamMembersData;
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let deletedId = await deleteGameStats(data);
    deletedId.data.socketEventName = data.socketEventName ?? "";
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }

    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
    let gameStatsData = await getCalendarEventStats(data);
    io.to(socketEmitUser).emit("getGamePlayerstats", {
      result: gameStatsData,
    });

    io.to(socketEmitUser).emit("deleteGameScores", {
      result: deletedId,
    });

    let getStatsData = await getStatsDetails(data);
    io.to(socketEmitUser).emit("getStatsDetails", { result: getStatsData });
    // for substitute
    if (data.type == "substitute") {
      getGameTeamMembersData = await getGameTeamMembers(data);
      io.to(socketEmitUser).emit("getGameTeamMembers", {
        result: { ...getGameTeamMembersData, currentSessionId },
      });
    }

    let getStatsUsers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatsUsers,
    });
    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);

    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("deleteGameScores", {
        result: deletedId,
      });
      io.to(data.calendarEventId).emit("sendAndReceiveTeamScore", {
        result: { ...teamScores, currentSessionId },
      });

      if (data.type == "substitute") {
        io.to(data.calendarEventId).emit("getGameTeamMembers", {
          result: { ...getGameTeamMembersData, currentSessionId },
        });
      }
    }
  });

  /**
   * @socket updateGameScores
   * @param {ObjectId} calendarEventId   calendarEventId id saves
   * @description                   This will update game summmary with scores
   */
  socket.on("updateGameScores", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    const currentSessionId = data.sesssionId;
    await updateGameStats(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    data._id = data.statsId;
    let getGameSummaryData = await getSingleGameSummary(data);
    getGameSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    io.to(socketEmitUser).emit("getGameSummary", {
      result: getGameSummaryData,
    });
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
    let gameStatsData = await getCalendarEventStats(data);
    io.to(socketEmitUser).emit("getGamePlayerstats", {
      result: gameStatsData,
    });

    let getStatsData = await getStatsDetails(data);
    io.to(socketEmitUser).emit("getStatsDetails", { result: getStatsData });

    let getStatsUsers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatsUsers,
    });

    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);

    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: getGameSummaryData,
      });
      io.to(data.calendarEventId).emit("sendAndReceiveTeamScore", {
        result: { ...teamScores, currentSessionId },
      });
    }
  });

  /**
   * @socket getGameSummary
   * @param {ObjectId} calendarEventId   calendarEventId id is used to get team scores
   * @description                   Get game summary
   * @returns {getGameTeamMembersData}
   */
  socket.on("getGameSummary", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    let getGameSummaryData = await getSingleGameSummary(data);
    io.to(socketEmitUser).emit("getGameSummary", {
      result: getGameSummaryData,
    });
  });

  /**
   * @socket getFullGameSummary
   * @param {ObjectId} calendarEventId   calendarEventId id is used to get team scores
   * @description                   Get game summary
   * @returns {getFullGameSummary}
   */
  socket.on("getFullGameSummary", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let getGameSummaryData = await getFullGameSummary(data);
    let socketEmitUser = socket.id;

    if (data.type == "selectedSession") {
      socketEmitUser = data.listenerId;
    }

    io.to(socketEmitUser).emit("getFullGameSummary", {
      result: getGameSummaryData,
    });

    if (socket.handshake.query.webTokenByPass == "true") {
      io.to(data.calendarEventId).emit("getFullGameSummary", {
        result: getGameSummaryData,
      });
    }
  });

  /**
   * @socket getGameTeamMembers
   * @param {ObjectId} calendarEventId   calendarEventId id is used to get team scores
   * @description                   Details of team members like players/coaches
   * @returns {getGameTeamMembersData}
   */
  socket.on("getGameTeamMembers", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.calendarEventId;
    if (data.sessionId) {
      socketEmitUser = data.sessionId;
    }
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    let getGameTeamMembersData = await getGameTeamMembers(data);
    io.to(socketEmitUser).emit("getGameTeamMembers", {
      result: { ...getGameTeamMembersData, currentSessionId },
    });
  });

  /**
   * @socket updateTeamPlayers
   * @param {ObjectId} calendarEventId   calendarEventId id is used update game team players
   * @param {ObjectId} teamId       Team id is used to update team players
   * @description                   Update of team members according to game
   */
  socket.on("updateTeamPlayers", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    await updateTeamRosterPlayers(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }

    let getGameTeamMembersData = await getGameTeamMembers(data);
    io.to(socketEmitUser).emit("getGameTeamMembers", {
      result: { ...getGameTeamMembersData, currentSessionId },
    });
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
  });

  /**
   * @socket getGamePlayerstats
   * @param {ObjectId} calendarEventId   calendarEventId id is used get game team players
   * @param {ObjectId} teamOneId    Team id is used to get team one players
   * @param {ObjectId} teamTwoId     Team id is used to get team two players
   * @description                   Get game player stats data for both teams
   */
  socket.on("getGamePlayerstats", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.type == "stats") {
      socketEmitUser = socket.id; //data.calendarEventId;
    }
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }

    if (data.type == "selectedSession") {
      socketEmitUser = data.listenerId;
    }
    let gameStatsData = await getCalendarEventStats(data);
    io.to(socketEmitUser).emit("getGamePlayerstats", {
      result: gameStatsData,
    });
  });

  /**
   * @socket getUpdatedPlayerStats
   * @param {ObjectId} calendarEventId   calendarEventId id is used get game team players
   * @param {ObjectId} teamOneId    Team id is used to get team one players
   * @param {ObjectId} teamTwoId     Team id is used to get team two players
   * @description                   Get game player stats data for both teams
   */
  socket.on("getUpdatedPlayerStats", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.type == "stats") {
      socketEmitUser = data.calendarEventId;
    }
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    let gameStatsData = await getUpdateCalendarStats(data);
    io.to(socketEmitUser).emit("getUpdatedPlayerStats", {
      result: gameStatsData,
    });
  });

  /**
   * @socket playerSubstitute
   * @param {ObjectId} calendarEventId   calendarEventId id is used update game team players
   * @param {ObjectId} teamId       Team id is used to update team one players
   * @param {ObjectId} oldPlayerId  Player id is used to replace with new player id
   * @param {ObjectId} newPlayerId  Player id is used to add in game
   * @description                   Get new team players
   */
  socket.on("playerSubstitute", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let summaryData = await playerSubstitute(data);
    let getGameTeamMembersData = await getGameTeamMembers(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    io.to(socketEmitUser).emit("getGameTeamMembers", {
      result: { ...getGameTeamMembersData, currentSessionId },
    });

    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);
    if (summaryData.getSubOutSummary) {
      let subOut = {
        summary: summaryData.getSubOutSummary.data,
        statsId: data.statsId,
      };
      // eslint-disable-next-line no-prototype-builtins
      if (data.hasOwnProperty("addStatBelow")) {
        subOut.addStatBelow = data.addStatBelow;
      }

      summaryData.getSubOutSummary.data = subOut;
      io.to(socketEmitUser).emit("playerSubstitute", {
        result: summaryData.getSubOutSummary,
      });
      if (confirmedSessionId.statConfirmedTeamId.length > 0) {
        io.to(data.calendarEventId).emit("playerSubstitute", {
          result: summaryData.getSubOutSummary,
        });
      }
    }
    if (summaryData.getSubInSummary) {
      let subIn = {
        summary: summaryData.getSubInSummary.data,
        statsId: data.statsId,
      };
      // eslint-disable-next-line no-prototype-builtins
      if (data.hasOwnProperty("addStatBelow")) {
        subIn.addStatBelow = data.addStatBelow;
      }
      summaryData.getSubInSummary.data = subIn;
      io.to(socketEmitUser).emit("playerSubstitute", {
        result: summaryData.getSubInSummary,
      });
      if (confirmedSessionId.statConfirmedTeamId.length > 0) {
        io.to(data.calendarEventId).emit("playerSubstitute", {
          result: summaryData.getSubInSummary,
        });
      }
    }
  });

  /**
   * @socket getEventTimeouts
   * @param {ObjectId} calendarEventId   calendarEventId id is used to get event timeouts
   * @description                   Get only event timeouts
   */
  socket.on("getEventTimeouts", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    let gameTimeouts = await getEventTimeouts(data);
    io.to(socketEmitUser).emit("getEventTimeouts", { result: gameTimeouts });
  });

  /**
   * @socket updateEventTimeouts
   * @param {ObjectId} calendarEventId   calendarEventId id is used to update event timeouts
   * @param {ObjectId} teamId       Team id save for timeout
   * @param {String} timeoutType    Timeout type like full or 30s
   * @param {String} quarter        Timeout type like full or 30s
   * @description                   Update game event timeouts
   */
  socket.on("updateEventTimeouts", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let summaryResult = await updateEventTimeouts(data);
    let gameTimeouts = await getEventTimeouts(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    io.to(socketEmitUser).emit("getEventTimeouts", { result: gameTimeouts });
    data.quarter = "";

    if (data.addOverTime) {
      if (summaryResult.result.overTimeSummary.data?.length) {
        summaryResult.result.overTimeSummary.data[0].socketEventName =
          data.socketEventName ?? "";
      }
      io.to(socketEmitUser).emit("getGameSummary", {
        result: summaryResult.result.overTimeSummary,
      });
    } else {
      if (summaryResult.result.quarterSummary.data?.length) {
        summaryResult.result.quarterSummary.data[0].socketEventName =
          data.socketEventName ?? "";
      }
      io.to(socketEmitUser).emit("getGameSummary", {
        result: summaryResult.result.quarterSummary,
      });
    }
    if (summaryResult.result.timeoutSummary.data?.length)
      summaryResult.result.timeoutSummary.data[0].socketEventName =
        data.socketEventName ?? "";
    io.to(socketEmitUser).emit("getGameSummary", {
      result: summaryResult.result.timeoutSummary,
    });

    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });

    //broadcasting
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);
    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      if (summaryResult.result.quarterSummary.data?.length)
        summaryResult.result.quarterSummary.data[0].socketEventName =
          data.socketEventName ?? "";
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: summaryResult.result.quarterSummary,
      });

      if (summaryResult.result.timeoutSummary.data?.length)
        summaryResult.result.timeoutSummary.data[0].socketEventName =
          data.socketEventName ?? "";
      io.to(data.calendarEventId).emit("getGameSummary", {
        result: summaryResult.result.timeoutSummary,
      });
    }
  });

  /**
   * @socket addNewScore
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {ObjectId} gameSummaryId Game Summary Id
   * @param {ObjectId} teamId        Team id
   * @param {ObjectId} playerId      Player id
   * @param {ObjectId} type          Type like points/asst
   * @param {ObjectId} points        Points value
   * @param {ObjectId} increment     Increment boolean value
   * @param {ObjectId} quarter       Quarter value like 1q
   * @description                   This will same game points
   */
  socket.on("addNewScore", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    const currentSessionId = data.sessionId;

    //get date for above & below summary date
    let { recordingSeconds, date, gameSeconds } = await getAboveBelowStatDate(
      data
    );

    data.createdAt = data.createdAt || date;
    data.recordingSeconds = recordingSeconds;
    data.gameSeconds = gameSeconds;
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await addGamePoints(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });

    let getGameSummaryData = await getSingleGameSummary(data);
    getGameSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    let gameStatsData = await getCalendarEventStats(data);
    io.to(socketEmitUser).emit("getGamePlayerstats", {
      result: gameStatsData,
    });
    let addNewResult = {
      statsId: data.statsId,
      newSummaryData: getGameSummaryData,
      addStatBelow: data.addStatBelow,
      sessionId: data.sessionId,
    };
    io.to(socketEmitUser).emit("addNewScore", {
      result: addNewResult,
    });

    // Broadcast data to calenderEvent Room if default session users has recorded the stats
    let confirmedSessionId = await StatSessionModule.findById(data.sessionId)
      .lean()
      .select(["_id", "statConfirmedTeamId"]);
    if (confirmedSessionId.statConfirmedTeamId.length > 0) {
      io.to(data.calendarEventId).emit("addNewScore", { result: addNewResult });
      io.to(data.calendarEventId).emit("sendAndReceiveTeamScore", {
        result: { ...teamScores, currentSessionId },
      });
    }

    let getStatsData = await getStatsDetails(data);
    io.to(socketEmitUser).emit("getStatsDetails", { result: getStatsData });

    let getStatStatsUsers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatStatsUsers,
    });
  });

  /**
   * @socket addOverTime
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {String}   quarter       Quarter
   * @param {String}   countQuarter  countQuarter
   * @description                    This will same game points
   */
  socket.on("addOverTime", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    await addOverTime(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    // inside stats false only outside stats
    data.scoreStatIn = true;
    let teamScores = await sendAndReceiveTeamScore(data);
    io.to(socketEmitUser).emit("sendAndReceiveTeamScore", {
      result: { ...teamScores, currentSessionId },
    });
    let gameTimeouts = await getEventTimeouts(data);
    io.to(socketEmitUser).emit("getEventTimeouts", { result: gameTimeouts });
    let getGameSummaryData = await getSingleGameSummary(data);
    getGameSummaryData.data[0].socketEventName = data.socketEventName ?? "";
    io.to(socketEmitUser).emit("getGameSummary", {
      result: getGameSummaryData,
    });
  });

  /**
   * @socket addNewPlayer
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {ObjectId} teamId        Team id
   * @param {String}   name          Player Name
   * @param {String}   jersey        Jersey
   * @description                    This will add new player
   */
  socket.on("addNewPlayer", async (data, callback) => {
    callback(data);
    data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    await addNewPlayer(data);
    let getGameTeamMembersData = await getGameTeamMembers(data);

    //Emit to all users in live & single user in recorded
    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    io.to(socketEmitUser).emit("getGameTeamMembers", {
      result: { ...getGameTeamMembersData, currentSessionId },
    });
  });

  /**
   * @socket updateJerseyNumber
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {ObjectId} teamId        Team id
   * @param {String}   PlayerId       Player Id
   * @param {String}   jersey        Jersey
   * @description                    This will add new player
   */
  socket.on("updateJerseyNumber", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    const currentSessionId = data.sessionId;
    let result = await updateJerseyNumber(data);

    let socketEmitUser = data.sessionId;
    if (data.statSessionType == "recorded") {
      socketEmitUser = socket.id;
    }
    io.to(socketEmitUser).emit("updateJerseyNumber", {
      result,
    });
    let getGameTeamMembersData = await getGameTeamMembers(data);
    io.to(socketEmitUser).emit("getGameTeamMembers", {
      result: { ...getGameTeamMembersData, currentSessionId },
    });
  });

  /**
   * @socket getStatsDetails
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @description                    This will update stats record player
   */
  socket.on("getStatsDetails", async (data, callback) => {
    callback(data);
    let socketEmiter;
    await validateMongoIds(data);
    if (data.sessionId) {
      socketEmiter = data.sessionId;
    } else {
      socketEmiter = data.calendarEventId;
    }
    socket.join(socketEmiter);

    io.to(socketEmiter).emit("newUserJoined", {
      user: socket.decoded.id,
      message: "User has joined the event.",
      room: socketEmiter,
    });
    //create default player Stats
    data.quarter = "";
    if (data.userId) {
      data.recordedById = data.userId;
    } else {
      data.recordedById = socket.decoded.id;
    }
    data.io = io;
    let getStatsData = await getStatsDetails(data);
    io.to(socketEmiter).emit("getStatsDetails", {
      result: getStatsData,
    });
  });

  /**
   * @socket updateStatsEntrance
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {String}   type          type of tracking
   * @description                    This will update stats record player
   */
  socket.on("updateStatsEntrance", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    //Pass socket instance in updateStatsEntrance function if Default live session change
    data.socket = io;
    let getUpdatedStatsData = await updateStatsEntrance(data);
    let sessionId = getUpdatedStatsData.data.sessionId.toString();

    socket.join(sessionId);
    io.to(sessionId).emit("newUserJoined", {
      user: data.recordedById,
      message: "User has joined the event.",
      room: sessionId,
    });

    io.to(data.recordedById).emit("updateStatsEntrance", {
      result: getUpdatedStatsData,
    });

    let getStatsData = await getStatsDetails(data);
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });

    if (data.statCategoryId) {
      let senderResult = {
        status: true,
        statusCode: 200,
        totalRecords: 0,
        statusMessage: "Stats invitation sent successfully",
      };
      io.to(data.recordedById).emit("acceptOrDeclineStatsRequest", {
        result: senderResult,
      }); //send
      let receiverResult = await sendEntranceRequestToReceiver(data);
      io.to(data.sessionId).emit("acceptOrDeclineStatsRequest", {
        result: receiverResult,
      });
    }
  });

  /**
   * @socket acceptOrDeclineStatsRequest
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {String}   type          type of tracking
   * @description                    This will update stats record player
   */

  socket.on("acceptOrDeclineStatsRequest", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;

    await validateMongoIds(data);
    //create contributor for accept
    let receiverResult = await createContributorForAcceptRequest(data);
    io.to(data.senderId).emit("acceptOrDeclineStatsRequest", {
      result: receiverResult,
    });

    let getStatsData = await getStatsDetails(data);

    // broadcast to main user to set prim/sec
    io.to(data.sessionId).emit("getStatsDetails", {
      result: getStatsData,
    });
    // broadcast to other users
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });
  });

  /**
   * @socket updateGameStatsDetails           Update stats details
   * @param {ObjectId}  calendarEventId            calendarEventId Id
   * @param {ObjectId}  teamId                Team Id
   * @param {String}    recordedGameNotes         recorded Game Notes
   * @param {ObjectId}  coachId               Coach Id
   * @param {ObjectId}  offensive             Offensive
   * @param {ObjectId}  defensive             Defensive
   * @param {String}    offensiveBonusPoints  Offensive Bonus Points
   * @param {String}    defensiveBonusPoints  Defensive Bonus Points
   * @param {ObjectId}  recordedCoachId
   * @description                    This will update stats record player
   */
  socket.on("updateGameStatsDetails", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    await updateGameDetails(data);
    data.recordedById = socket.decoded.id;
    let getStatsData = await getStatsDetails(data);
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });
  });

  /**
   * @socket getGameStatsUsers                Get stats users
   * @param {ObjectId}  calendarEventId            calendarEventId Id
   * @description                    This will update stats record player
   */
  socket.on("getGameStatsUsers", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let getStatsusers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatsusers,
    });
  });

  /**
   * @socket getUpdatedGameStatsUsers                Get stats users
   * @param {ObjectId}  calendarEventId            calendarEventId Id
   * @description                    This will update stats record player
   */
  socket.on("getUpdatedGameStatsUsers", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let getStatsusers = await getUpdatedGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getUpdatedGameStatsUsers", {
      result: getStatsusers,
    });
  });

  /**
   * @socket getRecordedVideos                Get stats users
   * @param {ObjectId}  calendarEventId            calendarEventId Id
   * @description                    This will update stats record player
   */
  socket.on("getRecordedVideos", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let gameVideos = await getRecordedVideos(data);
    io.to(data.calendarEventId).emit("getRecordedVideos", {
      result: gameVideos,
    });
  });
  /**
   * @socket getBoxScoresByUser              Get stats users
   * @param {ObjectId}  calendarEventId           calendarEventId Id
   * @param {ObjectId}  userId               User Id
   * @description                    This will update stats record player
   */
  socket.on("getBoxScoresByUser", async (data, callback) => {
    callback(data);
    data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let userStatSession = await getSessionIterationId(data);
    let statsFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      userStatEntrySession: [mongoose.Types.ObjectId(userStatSession._id)],
    };

    let getBoxScores = await getGameBoxScorePoints(statsFilter);
    const headingBoxScoreKeys = await getHeadingBoxLabels();
    let teamScores = await getTeamsScores(data);
    let result = {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Box scores fetched successfully",
      data: {
        getBoxScores: getBoxScores,
        teamScores: teamScores[0],
        headingBoxLabels: headingBoxScoreKeys,
      },
    };
    io.to(data.calendarEventId).emit("getBoxScoresByUser", {
      result: result,
    });
  });

  /**
   * @socket getUpdatedBoxScoresByUser              Get stats users
   * @param {ObjectId}  calendarEventId           calendarEventId Id
   * @param {ObjectId}  userId               User Id
   * @description                    This will update stats record player
   */
  socket.on("getUpdatedBoxScoresByUser", async (data, callback) => {
    callback(data);
    data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let userStatSession = await getSessionIterationId(data);
    let statsFilter = {
      calendarEventId: mongoose.Types.ObjectId(data.calendarEventId),
      userStatEntrySession: [mongoose.Types.ObjectId(userStatSession._id)],
    };

    let getBoxScores = await getGameBoxScorePoints(statsFilter);
    const headingBoxScoreKeys = await getHeadingBoxLabels();
    let teamScores = await getTeamsScores(data);
    let result = {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Box scores fetched successfully",
      data: {
        getBoxScores: getBoxScores,
        teamScores: teamScores[0],
        headingBoxLabels: headingBoxScoreKeys,
      },
    };
    io.to(data.calendarEventId).emit("getUpdatedBoxScoresByUser", {
      result: result,
    });
  });

  /**
   * @socket deleteAllDataByGameId
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @description                    This will delete all data with game id
   */
  socket.on("deleteAllDataByGameId", async (data, callback) => {
    callback(data);
    socket.join(data.userId);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let deleteData = await deleteAllDataByGameId(data);
    io.to(data.userId).emit("deleteAllDataByGameId", { result: deleteData });
    socket.leave(data.userId);
  });

  /**
   * @socket uploadVideoUrl
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @description                    This will upload video url with  game id
   */
  socket.on("uploadVideoUrl", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let result = await uploadVideoUrl(data);
    if (result.fanPointAward?.fanPoints) {
      io.to(socket.decoded.id).emit("fanPointAward", {
        result: result.fanPointAward,
      });
    }
    io.to(data.calendarEventId).emit("uploadVideoUrl", { result: result });
  });

  socket.on("updateVideoPauseTrack", async (data, callback) => {
    callback(data);
    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    await updateVideoPauseTrack(data);
  });

  /**
   * @socket submitGameStats //relace exitGame
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @param {String}   type          type of tracking
   * @description                    This will submit stats record player
   */
  // eslint-disable-next-line no-unused-vars
  socket.on("submitGameStats", async (data, callback) => {
    let sessionId = data.sessionId;

    if (data.userId) data.recordedById = data.userId;
    else data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    await submitGameStats(data);
    socket.leave(sessionId);
    const getProfileData = await ProfileModel.findById(data.recordedById)
      .lean()
      .select(["firstName", "lastName"]);
    let result = {
      sessionId: sessionId,
      recordedById: data.recordedById,
      status: data.status,
      firstName: getProfileData ? getProfileData.firstName : "",
      lastName: getProfileData ? getProfileData.lastName : "",
      calendarEventId: data.calendarEventId,
    };

    io.to(sessionId).emit("submitGameStats", {
      result: result,
    });

    io.to(data.calendarEventId).emit("submitGameStats", {
      result: result,
    });

    let getStatsData = await getStatsDetails(data);
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });
    io.to(data.sessionId).emit("getStatsDetails", {
      result: getStatsData,
    });
  });

  /**
   * @socket confirmStats
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @description                    This will comfirm stats
   */
  socket.on("confirmStats", async (data, callback) => {
    callback(data);
    data.recordedById = socket.decoded.id;
    await validateMongoIds(data);
    let updatedStatus = await confirmStats(data);
    io.to(data.calendarEventId).emit("confirmStats", { result: updatedStatus });
    let getStatsData = await getStatsDetails(data);
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });
    io.to(data.calendarEventId).emit("newSessionUpdated", {
      result: {
        message: "New Session Updated",
      },
    });
  });

  /**
   * @socket deleteStatsByUser
   * @param {ObjectId} calendarEventId    calendarEventId id
   * @description                    This will delete stats
   */
  socket.on("deleteStatsByUser", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    let deletedSessionId = data.sessionId;
    let result = await deleteStatsByUser(data);
    result.data = data;
    result.data.deletedSessionId = deletedSessionId;
    io.to(data.calendarEventId).emit("deleteStatsByUser", {
      result: result,
    });
    io.to(data.sessionId).emit("sessionDeleted", {
      status: true,
      statusCode: 200,
      totalRecords: 0,
      statusMessage: "Session deleted successfully.",
      data: data,
    });

    let getStatsusers = await getGameStatsUsers(data);
    io.to(data.calendarEventId).emit("getGameStatsUsers", {
      result: getStatsusers,
    });
    let getStatsData = await getStatsDetails(data);
    io.to(data.calendarEventId).emit("getStatsDetails", {
      result: getStatsData,
    });
  });

  /**
   * @socket getGameScoresHistory
   * @param {ObjectId} GameId   Game id is used to get scores history
   * @description                   Get game summary
   * @returns {getGameScoresHistory}
   */
  socket.on("getGameScoresHistory", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    let getScoresHistory = await getGameScoresHistory(data);
    io.to(data.calendarEventId).emit("getGameScoresHistory", {
      result: getScoresHistory,
    });
  });

  /**
   * @socket liveStreamStarted
   * @param {ObjectId} gameId    calendarEventId id
   * @description                    This will send msg to all audience for joining
   */
  socket.on("liveStreamStarted", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    //send to all except host (only host hit that)
    socket.broadcast.to(data.gameId).emit("liveStreamStarted", {
      result: data,
    });
  });

  /**
   * @socket liveStreamJoinedOrLeft
   * @param {ObjectId} gameId    calendarEventId id
   * @description                    This will send msg to all audience for join or leave
   */
  socket.on("liveStreamJoinedOrLeft", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    socket.broadcast.to(data.gameId).emit("liveStreamJoinedOrLeft", {
      result: data,
    });
  });
  socket.on("pauseLiveStream", async (data, callback) => {
    callback(data);
    await validateMongoIds(data);
    socket.broadcast.to(data.calendarEventId).emit("pauseLiveStream", {
      result: data,
    });
  });
};
