const mongoose = require("mongoose");
const manualSchedulerSettingsSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true,
    },
    gamesPerDayOn: {
      type: Boolean,
      default: true,
    },
    gamesPerWeekOn: {
      type: Boolean,
      default: true,
    },
    allowBackToBackOn: {
      type: Boolean,
      default: true,
    },
    datesAvailabilityOn: {
      type: Boolean,
      default: true,
    },
    travelOn: {
      type: Boolean,
      default: true,
    },
    venueOn: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);

const ManualSchedulerSettings =
  mongoose.models.manualSchedulerSettings ||
  mongoose.model("manualSchedulerSettings", manualSchedulerSettingsSchema);

module.exports = ManualSchedulerSettings;
