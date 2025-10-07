const mongoose = require("mongoose");
const staffPaySchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    type: {
      type: String,
      // enum: ["referee", "statManager", "clockManager"],
      default: "referee",
    },
    paymentMethod: {
      type: String,
      default: "cash",
    },
    pay: {
      type: Number,
      default: 0,
    },
    bonus: {
      type: Number,
      default: 0,
    },
    deduction: {
      type: Number,
      default: 0,
    },
    isPaid: {
      type: Boolean,
      default: false,
    },
    paymentDate: {
      type: Date,
    },
    scheduleDate: {
      type: Date,
    },
    timestampDate: {
      type: Date,
    },
    gameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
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

staffPaySchema.index({ staffId: -1 });
staffPaySchema.index({ eventId: -1 });
staffPaySchema.index({ scheduleDate: -1 });

const staffPay =
  mongoose.models.staffPay || mongoose.model("staffPay", staffPaySchema);

module.exports = staffPay;
