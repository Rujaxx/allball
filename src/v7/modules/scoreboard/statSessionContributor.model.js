const mongoose = require("mongoose");
const statSessionContributorSchema = new mongoose.Schema(
  {
    statSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "statsessions",
    },
    // Adding calendarEventId to fetch all the session contributors for a particular game and a perticular session id
    // And to fetch a specific session id of a contributor
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    statCategoryId: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "statcategories",
    },
    recordedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    //no need
    statConfirmedTeamId: {
      type: Array,
      ref: "teams",
    },
    status: {
      type: String,
      default: "open",
    },
  },
  {
    timestamps: true,
  }
);

const statSessionContributor =
  mongoose.models.statsessioncontributor ||
  mongoose.model("statsessioncontributor", statSessionContributorSchema);

module.exports = statSessionContributor;
