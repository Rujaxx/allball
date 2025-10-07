const mongoose = require("mongoose");
const generalRestrictionSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true,
    },
    sameCityOn: {
      type: Boolean,
      default: null,
    },
    sameOrganizationOn: {
      type: Boolean,
      default: null,
    },
    gamesPerDay: {
      type: Number,
    },
    gamesPerDayWeightage: {
      type: Number,
      default: 8,
    },
    gamesPerWeek: {
      type: Number,
    },
    gamesPerWeekWeightage: {
      type: Number,
      default: 9,
    },
    allowBackToBackOn: {
      type: Boolean,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    sameCityW: {
      type: Number,
      default: 2,
    },
    sameOrgW: {
      type: Number,
      default: 3,
    },
    teamclosestW: {
      type: Number,
      default: 1,
    },
    shortestOrFurthest: {
      type: String,
      enum: ["select","none", "shortest", "furthest"],
      default: "select",
    },
    minimumTimeB2BWeightage: {
      type: Number,
      default: 0,
    },
    travel: {
      type: Number,
      default: 45,
    },
    travelWeightage: {
      type: Number,
      default: 7,
    },
    showHide: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const generalRestriction =
  mongoose.models.generalRestriction ||
  mongoose.model("generalRestriction", generalRestrictionSchema);

module.exports = generalRestriction;
