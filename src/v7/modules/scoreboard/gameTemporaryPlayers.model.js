const mongoose = require("mongoose");
const gameTemporaryPlayers = new mongoose.Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    name: {
      type: String,
      default: "",
    },
    jersey: {
      type: String,
      default: "",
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

const gameTempPlayersDetails =  mongoose.models.gametemporaryplayers ||   mongoose.model(
  "gametemporaryplayers",
  gameTemporaryPlayers
);

module.exports = gameTempPlayersDetails;
