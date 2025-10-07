const mongoose = require("mongoose");

const nbaTeamSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

const nbaTeam =
  mongoose.models.nbaTeam || mongoose.model("nbaTeam", nbaTeamSchema);

module.exports = nbaTeam;
