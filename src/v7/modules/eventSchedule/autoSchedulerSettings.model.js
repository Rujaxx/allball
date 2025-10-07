const mongoose = require("mongoose");
const autoSchedulerSettingsSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true,
    },
    breakGsc: {
      type: Boolean,
      default:true,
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

const AutoSchedulerSettings =
  mongoose.models.autoSchedulerSettings ||
  mongoose.model("autoSchedulerSettings", autoSchedulerSettingsSchema);

module.exports = AutoSchedulerSettings;
