const mongoose = require("mongoose");
const mobileAdminSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    firstName: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    lastName: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);
const mobileAdmin = mongoose.model("mobileAdmin", mobileAdminSchema);
module.exports = mobileAdmin;
