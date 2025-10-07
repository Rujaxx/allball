const mongoose = require("mongoose");
const gameRulesSetting = new mongoose.Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
      index: true,
    },
    periods: {
      type: String,
    },
    periodLength: {
      type: Number,
      default: 18,
    },
    freeThrows: {
      type: String,
      default: "Standard",
    },
    variances: {
      type: String,
    },
    //overtime timeouts
    timeouts: {
      type: String,
    },
    fullTimeoutsPer: {
      type: Number,
      default: 2,
    },
    thirtySecTimeoutsPer: {
      type: Number,
      default: 4,
    },
    //normal timeouts
    timeoutsPerSpecific: {
      type: String,
      default: "game",
    },
    fullTimeoutsPerSpecific: {
      type: Number,
      default: 2,
    },
    thirtySecTimeoutsPerSpecific: {
      type: Number,
      default: 4,
    },
    clockStoppage: {
      type: String,
    },
    halftimeLength: {
      type: Number,
    },
    shotClock: {
      type: String,
      default: "35 seconds",
    },
    foulingOut: {
      type: Number,
    },
    variancesSec: {
      type: String,
    },
    coachRules: {
      type: String,
    },
    fullCourtPress: {
      type: String,
    },
    technicalFouls: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    gameRecordStatus: {
      type: String,
      default: "Live",
    },
    userStatsCount: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
  }
);

const gameRules =  mongoose.models.gamesettings ||   mongoose.model("gamesettings", gameRulesSetting);

module.exports = gameRules;
