const mongoose = require("mongoose");
const restrictionstatus = new mongoose.Schema(
  {
    eventid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    teamid: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    scheduleid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    restrictionid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "specificrestrictions",
    },
    description: {
      type: String,
    },
    status: {
      type: String,
      enum: ["pass", "failed"],
    },
    gscCode: {
      type: String,
    },
    overrideStatus: {
      type: Boolean,
      default: false,
    },
    gridView: {
      type: String,
      default: "all",
    },
  },
  {
    timestamps: true,
  }
);

restrictionstatus.index({
  scheduleid: -1,
  restrictionid: -1,
  eventid: -1,
  gscCode: -1,
  gridView: -1,
});
restrictionstatus.index({ status: 1 });

const restrictionStatus =
  mongoose.models.restrictionstatus ||
  mongoose.model("restrictionstatus", restrictionstatus);

module.exports = restrictionStatus;
