const mongoose = require("mongoose");
const gamesummarystat = new mongoose.Schema(
  {
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    quarter: {
      type: String,
    },
    time: {
      type: String,
    },
    points: {
      type: String,
      default:"0"
    },
    increment: {
      type: Boolean,
    default:false
    },
    fullName: {
      type: String,
    },
    type: {
      type: String,
      default: "points",
    },
    teamsScores: [
      {
        teamId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "team",
        },
        score: {
          type: Number,
          default: 0,
        },
      },
    ],
    possessionType: {
      type: Boolean,
      default: true,
    },
    possessionCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    userStatsCount: {
      type: Number,
      default: 1,
    },
    gameRecordStatus: {
      type: String,
      default: "Live",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
    playerCounts: {
      type: Number,
      default: 0,
    },
    teamCounts: {
      type: Number,
      default: 0,
    },
    substituteUserIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    userConfirmedStatus: {
      type: Boolean,
      default: false,
    },
    submitStats: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: false,
  }
);

const gamesummarystats =  mongoose.models.gamesummarystats ||   mongoose.model("gamesummarystats", gamesummarystat);

module.exports = gamesummarystats;
