const mongoose = require("mongoose");
const playerStatsSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "userDetails",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    awardPoints: {
      type: String,
      default: 0,
    },
    totalGamePoints: {
      type: String,
      default: 0,
    },
    total3s: {
      type: String,
      default: 0,
    },
    totalFtS: {
      type: String,
      default: 0,
    },

    fieldGoal: {
      type: String,
      default: 0,
    },
    thirdPoint: {
      type: String,
      default: 0,
    },
    reounding: {
      type: String,
      default: 0,
    },
    steals: {
      type: String,
      default: 0,
    },
    assists: {
      type: String,
      default: 0,
    },
    practice3s: {
      type: String,
      default: 0,
    },
    totalGameRebounds: {
      type: String,
      default: 0,
    },
    fgPerc: {
      type: String,
      default: 0,
    },
    threePtPerc: {
      type: String,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

const userstats =
  mongoose.models.userstats || mongoose.model("userstats", playerStatsSchema);

module.exports = userstats;
