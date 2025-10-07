const mongoose = require("mongoose");
const notificationSchema = new mongoose.Schema(
  {
    teamRoleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamRole",
    },
    profileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    requirementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "requirement",
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "account",
    },
    notificationTemplate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "notificationTemplate",
    },
    notificationTimestamp: {
      type: Date,
    },
    notificationStatus: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const notification =
  mongoose.models.notification ||
  mongoose.model("notification", notificationSchema);

module.exports = notification;
