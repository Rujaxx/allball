const mongoose = require("mongoose");

// if practice events then add new key coachEvent (otherwise lookup won't work for calendarEventId)
const fanPointAwardSchema = new mongoose.Schema(
  {
    fanId: {
      type: mongoose.Types.ObjectId,
      ref: "teamroles",
    },
    fanPointActivityId: {
      type: mongoose.Types.ObjectId,
      ref: "fanPointActivity",
    },
    statSessionContributorId: {
      type: mongoose.Types.ObjectId,
      ref: "gamesummarystats",
    },
    videoId: {
      type: mongoose.Types.ObjectId,
      ref: "videos",
    },
    calendarEventId: {
      type: mongoose.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Types.ObjectId,
      ref: "teams",
    },
    coachEventId: {
      type: mongoose.Types.ObjectId,
      ref: "coachevents",
    },
    // saving team names for calendarEventId and eventName in coachEventId , edge case for deleted games(new enhancement)
    eventName: {
      type: "string",
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const fanPointAward =
  mongoose.models.fanPointAward ||
  mongoose.model("fanPointAward", fanPointAwardSchema);

module.exports = fanPointAward;
