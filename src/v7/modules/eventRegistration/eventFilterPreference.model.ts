import mongoose from "mongoose";

const eventFilterPreferenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    filterPreferences: {
      type: [Object],
    },
    isGameStaffFilter: {
      type: Boolean,
      default: false,
    },
    otwFilter: {
      //for oppurtunity to work filter
      type: Boolean,
      default: false,
    },
    otpFilter: {
      //for oppurtunity to play filter
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const eventFilterPreference =
  mongoose.models.eventFilterPreference ||
  mongoose.model("eventFilterPreference", eventFilterPreferenceSchema);
export default eventFilterPreference;
