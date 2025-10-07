const mongoose = require("mongoose");
const teamDocumentSchema = new mongoose.Schema(
  {
    requirementTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "documentType",
    },
    teamRoleId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    type: {
      type: String,
    },
    neededByDate: {
      type: Date,
    },
    applicableTeamRoles: {
      type: [String],
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
  },
  {
    timestamps: true,
  }
);

const teamDocument =
  mongoose.models.teamDocument ||
  mongoose.model("teamDocument", teamDocumentSchema, "teamRequirement");

module.exports = teamDocument;
