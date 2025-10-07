const mongoose = require("mongoose");
const phoneUpdateSchema = new mongoose.Schema(
  {
    profileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    phone: {
      type: String,
      default: "",
    },
    updatePhone: {
      type: String,
      default: "",
    },
    updateCountryCode: {
      type: String,
      default: "",
    },
    updatePhoneProfileIds: {
      type: [String],
      default: [],
    },
    updatePhoneForAllProfiles: {
      type: Boolean,
      default: false,
    },
    isAuthorised: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const phoneUpdate =
  mongoose.models.phoneUpdate ||
  mongoose.model("phoneUpdate", phoneUpdateSchema);

module.exports = phoneUpdate;
