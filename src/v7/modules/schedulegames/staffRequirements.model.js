const mongoose = require("mongoose");
const staffRequirements = new mongoose.Schema(
  {
    eventid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    staffrequiredcount: {
      type: Number,
      default: 0,
    },
    allotedstaff: {
      type: Number,
      default: 0,
    },
    refereecount: {
      type: Number,
      default: 0,
    },
    scorekeepercount: {
      type: Number,
      default: 0,
    },
    clockmanagercount: {
      type: Number,
      default: 0,
    },
    publishedRefereecount: {
      type: Number,
      default: 0,
    },
    publishedScorekeepercount: {
      type: Number,
      default: 0,
    },
    publishedClockmanagercount: {
      type: Number,
      default: 0,
    },
    publishedStaffrequiredcount: {
      type: Number,
      default: 0,
    },
    referee: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    scorekeeper: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    clockmanager: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    courtid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "court",
    },
    venueid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "venue",
    },
    date: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

staffRequirements.pre("save", async function (next) {
  this.publishedRefereecount = this.publishedRefereecount ?? this.refereecount;
  this.publishedClockmanagercount =
    this.publishedClockmanagercount ?? this.clockmanagercount;
  this.publishedScorekeepercount =
    this.publishedScorekeepercount ?? this.scorekeepercount;
  this.publishedStaffrequiredcount =
    this.publishedStaffrequiredcount ?? this.staffrequiredcount;
  next();
});

const staffRequirement =
  mongoose.models.staffRequirements ||
  mongoose.model("staffRequirements", staffRequirements);

module.exports = staffRequirement;
