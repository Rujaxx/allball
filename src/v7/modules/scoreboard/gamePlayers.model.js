const mongoose = require("mongoose");
const gamePlayers = new mongoose.Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    players: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "user",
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

const gameplayersDetails =
  mongoose.models.gameplayers || mongoose.model("gameplayers", gamePlayers);

module.exports = gameplayersDetails;
