const mongoose = require("mongoose");
const statTypeSchema = new mongoose.Schema(
  {
    statTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "statType",
      required: true,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    divisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    defaultClipId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "clip",
    },
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamrole",
    },
    recordedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    secondaryPlayerIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "teamrole",
    },
    gameTimestamp: {
      type: Date,
      default: Date.now,
    },
    quarter: {
      type: String,
    },
    userStatEntrySession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "statsessions",
      required: false,
      set: (v) => (v === "" ? null : v),
    },
    gameSeconds: {
      type: Date,
    },
    isOnlyTeamStat: {
      type: Boolean,
      default: false,
    },
    recordingSeconds: {
      type: Number,
      default: 0,
    },
    playerCumulativeScore: {
      type: Number,
    },
    teamCumulativeScore: {
      type: Number,
    },
    cordinates: {
      xAxis: {
        type: String,
      },
      yAxis: {
        type: String,
      },
    },
    statTimestampConfirmed: {
      type: Date,
    },
    statTimestampConfirmedById: {
      type: Array,
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

statTypeSchema.index({ calendarEventId: -1 });
statTypeSchema.index({ calendarEventId: -1, statTypeId: -1 });
statTypeSchema.index({ calendarEventId: -1, teamId: -1, playerId: -1 });
statTypeSchema.index({
  teamId: -1,
  calendarEventId: -1,
  userStatEntrySession: -1,
  eventId: -1,
});
statTypeSchema.index({
  teamId: -1,
  calendarEventId: -1,
  userStatEntrySession: -1,
  recordedById: -1,
  isOnlyTeamStat: -1,
  quarter: -1,
});
statTypeSchema.index({ recordedById: -1 });
statTypeSchema.index({ statTypeId: -1 });

const stat = mongoose.models.stat || mongoose.model("stat", statTypeSchema);

module.exports = stat;
