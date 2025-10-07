const mongoose = require("mongoose");
const moment = require("moment");
const EventModel = require("../event/event.model").default;
const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");
const gameRsvpSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    type: {
      type: String,
      default: "referee",
    },
    eventid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "events",
    },
    status: {
      type: String,
      default: "Maybe",
      enum: ["Maybe", "Going", "Not Going"],
    },
    scheduleDate: {
      type: Date,
    },
    timestampDate: {
      type: Date,
    },
    startTimestamp: {
      type: Date,
    },
    endTimestamp: {
      type: Date,
    },
    startTime: {
      type: String,
      uppercase: true,
      trim: true,
    },
    endTime: {
      type: String,
      uppercase: true,
      trim: true,
    },
    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "venue",
    },
    courtId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "court",
    },
    staffRequirementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "staffRequirements",
    },
    gameStatus: {
      type: String,
      enum: ["drafft", "published"],
      default: "drafft",
    },
    organizationid: {
      type: mongoose.Types.ObjectId,
      ref: "organization",
    },
  },
  {
    timestamps: true,
  }
);

gameRsvpSchema.index({ staffId: -1 });
gameRsvpSchema.index({ eventid: -1 });
gameRsvpSchema.index({ venueId: -1 });
gameRsvpSchema.index({ gameStatus: -1 });
gameRsvpSchema.index({ staffRequirementId: -1 });
gameRsvpSchema.index({ scheduleDate: -1 });

gameRsvpSchema.pre("save", async function (next) {
  try {
    let event = await EventModel.findById(this.eventid);
    let selectedZone = event.timezone
      ? event.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let step = moment(this.endTime, ["hh:mm a"]).format("HH:mm");
    let startTime = moment(this.startTime, ["hh:mm a"]).format("HH:mm");
    const endTimeConvert =
      moment(this.scheduleDate).format("YYYY-MM-DD") +
      " " +
      step +
      ":00 " +
      selectedZone.label.substring(1, selectedZone.label.indexOf(")"));

    const startTimeConvert =
      moment(this.scheduleDate).format("YYYY-MM-DD") +
      " " +
      startTime +
      ":00 " +
      selectedZone.label.substring(1, selectedZone.label.indexOf(")"));
    this.startTimestamp = new Date(startTimeConvert).toISOString();
    this.endTimestamp = new Date(endTimeConvert).toISOString();
    next();
  } catch (error) {
    next(error);
  }
});
const gameRsvp =
  mongoose.models.gameRsvp || mongoose.model("gameRsvp", gameRsvpSchema);

module.exports = gameRsvp;
