const mongoose = require("mongoose");
const scheduleSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    startTime: {
      type: String,
      trim: true,
      uppercase: true,
    },
    endTime: {
      type: String,
      trim: true,
      uppercase: true,
    },
    date: {
      type: Date,
    },
    startTimeStamp: {
      type: Date,
    },
    endTimeStamp: {
      type: Date,
    },
    dateTimeStamp: {
      type: Date,
    },
    description: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const schedule =
  mongoose.models.schedule || mongoose.model("schedule", scheduleSchema);

module.exports = schedule;