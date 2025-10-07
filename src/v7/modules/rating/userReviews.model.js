const mongoose = require("mongoose");
const userReviewsSchema = new mongoose.Schema(
  {
    ratedTeamRoleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamRole",
    },
    ratedProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    ratedByProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    rating: {
      type: Number,
      min: 0,
      max: 5,
    },
    ratingType: {
      type: String,
    },
    role: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const userReview =
  mongoose.models.review || mongoose.model("review", userReviewsSchema);

module.exports = userReview;