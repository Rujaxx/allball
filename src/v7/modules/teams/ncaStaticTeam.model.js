const mongoose = require("mongoose");

const ncaTeamSchema = new mongoose.Schema(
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

const ncaTeam =
  mongoose.models.ncaTeam || mongoose.model("ncaTeam", ncaTeamSchema);

module.exports = ncaTeam;
