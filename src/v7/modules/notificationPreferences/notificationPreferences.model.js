const mongoose = require("mongoose");

const notificationPreferencesSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    notificationPreferences: [
      {
        pnType: {
          type: String,
        },
        title: {
          type: String,
        },
        helpText: {
          type: String,
        },
        isActive: {
          type: Boolean,
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);
notificationPreferencesSchema.index({ accountId: -1 });

const notificationPreference =
  mongoose.models.notificationPreference ||
  mongoose.model("notificationPreference", notificationPreferencesSchema);

module.exports = notificationPreference;