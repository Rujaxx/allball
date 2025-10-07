const mongoose = require("mongoose");
const UnscheduleSchema = new mongoose.Schema(
  {
    eventid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    type: {
      type: String,
    },
    name: {
      type: String,
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "divison",
    },
    teams: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    is_scheduled: {
      type: Boolean,
    },
  },
  {
    timestamps: true,
  }
);

const unschedule =
  mongoose.models.unschedule || mongoose.model("unschedule", UnscheduleSchema);
module.exports = unschedule;
