const mongoose = require("mongoose");

const statTypeSchema = new mongoose.Schema(
  {
    sportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sport",
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    statAbbreviation: {
      type: String,
      required: true,
    },
    uniqueKey: {
      type: String,
      required: true,
    },
    pointValue: {
      type: Number,
      required: true,
    },
    value: {
      type: String,
      required: true,
    },
    weight: {
      type: Number,
      required: true,
    },
    statCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "statsCategory",
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    defaultSecondsBefore: {
      type: String,
      default: "",
    },
    defaultSecondsAfter: {
      type: String,
      default: "",
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "group",
      required: true,
    },
    orderNo: {
      type: Number,
      default: 0,
    },
    gameAttributesOrderNo: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

statTypeSchema.index({ uniqueKey: -1 });

const statType =
  mongoose.models.statType || mongoose.model("statType", statTypeSchema);

module.exports = statType;
