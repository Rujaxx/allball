const mongoose = require("mongoose");
const gameTimeouts = new mongoose.Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    timeouts: {
      type: Array,
    },
    full: {
      type: Number,
    },
    thirtySecond: {
      type: Number,
    },
    fullOverTime: {
      type: Number,
    },
    thirtySecondOverTime: {
      type: Number,
    },
    gameType: {
      type: String,
      default:""
    },
    userStatsCount: {
      type: Number,
      default: 1,
    },
    gameRecordStatus: {
      type: String,
      default: "Live",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);

const gameTimeoutsDetails =  mongoose.models.gametimeouts ||   mongoose.model("gametimeouts", gameTimeouts);

module.exports = gameTimeoutsDetails;
