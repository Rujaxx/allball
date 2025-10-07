const mongoose = require("mongoose");
const staffInviteSchema = new mongoose.Schema(
  {
    email: {
      type: String,
    },
    phone: {
      type: String,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    invitedOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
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

const staffInvite =
  mongoose.models.staffInvite ||
  mongoose.model("staffInvite", staffInviteSchema);

module.exports = staffInvite;
