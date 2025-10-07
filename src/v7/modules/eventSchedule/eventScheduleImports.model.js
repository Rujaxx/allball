const mongoose = require("mongoose");
const eventScheduleImportsSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true,
    },
    fileName: {
      type: String,
      default: false,
    },
    importBody: [
      {
        venue: {
          type: String,
        },
        court: {
          type: String,
        },
        date: {
          type: String,
        },
        timeslot: {
          type: String,
        },
        homeTeam: {
          type: String,
        },
        awayTeam: {
          type: String,
        },
      },
    ],
    resultBody: {
       type: String,
       default: false,
    },
    recordCount: {
        type: Number,
        default: false,
    },
    successCount: {
        type: Number,
        default: false,
    },
    failedCount: {
        type: Number,
        default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);
const eventScheduleImports = mongoose.models.eventScheduleImport || mongoose.model("eventScheduleImport", eventScheduleImportsSchema);

module.exports = eventScheduleImports;
