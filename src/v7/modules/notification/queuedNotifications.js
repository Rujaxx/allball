const mongoose = require("mongoose");
const queuedNotificationSchema = new mongoose.Schema(
  {
    payload: {
      type: Object,
    },
    device_token: {
      type: Array,
    },
    data: {
      type: String,
    },
    isDelevered: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const queuedNotification =
  mongoose.models.queuedNotification ||
  mongoose.model("queuedNotification", queuedNotificationSchema);

module.exports = queuedNotification;
