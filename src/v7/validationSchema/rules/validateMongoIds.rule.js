const  validateMongoObjectId  = require("./validateMongoObjectId.rule");

module.exports = async (data) => {
  if (data.calendarEventId) {
    await validateMongoObjectId(data.calendarEventId);
  }
  if (data.sessionId != "" && data.sessionId) {
    await validateMongoObjectId(data.sessionId);
  }
  if (data.senderId) {
    await validateMongoObjectId(data.senderId);
  }
  if (data.sendRequestedUserId) {
    await validateMongoObjectId(data.sendRequestedUserId);
  }
  if (data.statCategoryId) {
    await validateMongoObjectId(data.statCategoryId);
  }
  if (data.teamId) {
    await validateMongoObjectId(data.teamId);
  }
  if (data.statsId) {
    await validateMongoObjectId(data.statsId);
  }
  if (data.statTypeId) {
    await validateMongoObjectId(data.statTypeId);
  }
  if (data.playerId) {
    await validateMongoObjectId(data.playerId);
  }
  if (data.teamTwoId) {
    await validateMongoObjectId(data.teamTwoId);
  }
  if (data.teamOneId) {
    await validateMongoObjectId(data.teamOneId);
  }
  if (data.subOutStatTypeId) {
    await validateMongoObjectId(data.subOutStatTypeId);
  }
  if (data.subInStatTypeId) {
    await validateMongoObjectId(data.subInStatTypeId);
  }
  if (data.fullStatTypeId) {
    await validateMongoObjectId(data.fullStatTypeId);
  }
  if (data.thirtySecondStatTypeId) {
    await validateMongoObjectId(data.thirtySecondStatTypeId);
  }
  if (data.videoId) {
    await validateMongoObjectId(data.videoId);
  }
  if (data.selectedTeamIds && data.selectedTeamIds.length > 0) {
    await validateMongoObjectId(data.selectedTeamIds[0]);
    if (data.selectedTeamIds.length > 1) {
      await validateMongoObjectId(data.selectedTeamIds[1]);
    }
  }
  if (data.substituteStatsIds && data.substituteStatsIds.length > 0) {
    await validateMongoObjectId(data.substituteStatsIds[0]);
    if (data.substituteStatsIds.length > 1) {
      await validateMongoObjectId(data.substituteStatsIds[1]);
    }
  }
  if (data.gameId) {
    await validateMongoObjectId(data.gameId);
  }
};