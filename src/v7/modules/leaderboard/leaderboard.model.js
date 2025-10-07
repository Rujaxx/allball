const mongoose = require("mongoose");
const leaderboardSchema = new mongoose.Schema(
  {
    leaderboardPoints: {
      type: [Object],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
  },
  {
    timestamps: true,
  }
);

const leaderboard =
  mongoose.models.leaderboard ||
  mongoose.model("leaderboard", leaderboardSchema);

module.exports = leaderboard;
