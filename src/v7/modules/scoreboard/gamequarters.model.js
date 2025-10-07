const mongoose = require("mongoose");
const gamequarters = new mongoose.Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    periods: {
      type: Array,
    },
    selectedQuarter: {
      type: String,
      default: "",
    },
    countQuarter: {
      type: Number,
      default: 1,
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
    userConfirmedStatus: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const gamequartersDetails =  mongoose.models.gamequarters ||   mongoose.model("gamequarters", gamequarters);

module.exports = gamequartersDetails;
