const mongoose = require("mongoose");
const staffSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    type: {
      type: String,
      // enum: ["referee", "statManager", "Scorekeeper", "clockManager"],
      default: "referee",
    },
    level: {
      type: Number,
      default: 1,
    },
    rating: {
      type: Number,
      default: 0,
    },
    coachRating: {
      type: Number,
      default: 0,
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

const staff = mongoose.models.staff || mongoose.model("staff", staffSchema);

module.exports = staff;
