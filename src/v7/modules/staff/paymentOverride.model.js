const mongoose = require("mongoose");
const paymentOverrideSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    type: {
      type: String,
    },
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
    },
    amount: {
      type: Number,
    },
    description: {
      type: String,
      default: "",
    },
    organizationid: {
      type: mongoose.Types.ObjectId,
      ref: "organization",
    },
  },
  {
    timestamps: true,
  }
);

const paymentOverride =
  mongoose.models.paymentOverrides ||
  mongoose.model("paymentOverrides", paymentOverrideSchema);

module.exports = paymentOverride;
