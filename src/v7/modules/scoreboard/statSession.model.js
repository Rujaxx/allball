const mongoose = require("mongoose");
const timeoutsDetailsSchema = new mongoose.Schema({
  _id: false,
  quarter: String,
  full: Number,
  thirtySecond: Number,
});

const gameTimeoutsSchema = new mongoose.Schema({
  teamId: mongoose.Schema.Types.ObjectId,
  timeoutsDetails: [timeoutsDetailsSchema],
});
const gameRulesSnapShotSchema = new mongoose.Schema({
  _id: false,
  periods: {
    quarters: [Object], // Array of quarters
    selectedQuarter: String, // Currently selected quarter
    countQuarter: Number, // Number of quarters played
  },
  timeouts: {
    gameTimeouts: [gameTimeoutsSchema],
    gameType: String, // Game type
  },
  periodType: {
    type: String,
  },
  periodLength: {
    type: Number,
    default: 18,
  },
  freeThrows: {
    type: String,
    default: "Standard",
  },
  variances: {
    type: String,
  },
  overtimeTimeouts: {
    type: Number,
    default: 2,
  },
  fullOverTimeouts: {
    type: Number,
    default: 2,
  },
  thirtySecondOverTimeouts: {
    type: Number,
    default: 4,
  },
  timeoutType: {
    type: String,
    default: "game",
  },
  fullTimeouts: {
    type: Number,
    default: 2,
  },
  thirtySecondTimeouts: {
    type: Number,
    default: 4,
  },
  clockStoppage: {
    type: String,
  },
  halftimeLength: {
    type: Number,
  },
  shotClock: {
    type: String,
    default: "35 seconds",
  },
  foulingOut: {
    type: Number,
  },
  variancesSec: {
    type: String,
  },
  coachRules: {
    type: String,
  },
  forfeitRules: {
    type: String,
    default: "",
  },
  otherRules: {
    type: String,
    default: "",
  },
  participationRules: {
    type: String,
    default: "",
  },
  spectatorRules: {
    type: String,
    default: "",
  },
  fullCourtPress: {
    type: String,
  },
  technicalFouls: {
    type: String,
  },
  freeThrowsDetails: {
    type: String,
    default: "",
  },
});

const statSessionSchema = new mongoose.Schema(
  {
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    recordedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    currentTimestamp: {
      type: Date,
      default: Date.now,
    },
    recordingStartTimestamp: {
      type: Date,
      default: Date.now,
    },
    // live or recorded
    statSessionType: {
      type: String,
    },
    userSessionIteration: {
      type: Number,
    },
    statConfirmedTeamId: {
      type: Array,
      ref: "teams",
    },
    selectedPlayerIds: [
      {
        teamId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "team",
        },
        players: {
          type: [mongoose.Schema.Types.ObjectId],
          ref: "teamroles",
        },
        isRosterConfirmed: {
          type: Boolean,
          default: false,
        },
      },
    ],
    gameRulesSnapShot: {
      type: gameRulesSnapShotSchema,
    },
    isGameSettingUpdated: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      default: "open",
    },
    pauseDuration: {
      type: String,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "video",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teams",
    },
  },
  {
    timestamps: true,
  }
);

statSessionSchema.index({ teamId: -1 });
statSessionSchema.index({ calendarEventId: -1 });
statSessionSchema.index({ status: -1 });
statSessionSchema.index({ isDefault: -1 });

const statSession =
  mongoose.models.statsession ||
  mongoose.model("statsession", statSessionSchema);

module.exports = statSession;
