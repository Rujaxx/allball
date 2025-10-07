const mongoose = require("mongoose");
const playerscoreboard = new mongoose.Schema(
  {
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    divisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    date: {
      type: Date,
    },
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    asst: {
      type: Number,
      default: 0,
    },
    blk: {
      type: Number,
      default: 0,
    },
    rbnd: {
      type: Number,
      default: 0,
    },
    offReb: {
      type: Number,
      default: 0,
    },
    defReb: {
      type: Number,
      default: 0,
    },
    to: {
      type: Number,
      default: 0,
    },
    stl: {
      type: Number,
      default: 0,
    },
    threePoint: {
      type: Number,
      default: 0,
    },
    fouls: {
      type: Number,
      default: 0,
    },
    personalFoul: {
      type: Number,
      default: 0,
    },
    flagrantFoul: {
      type: Number,
      default: 0,
    },
    technicalFoul: {
      type: Number,
      default: 0,
    },
    ft: {
      type: Number,
      default: 0,
    },
    fg: {
      type: Number,
      default: 0,
    },
    thirdPoints: {
      type: Number,
      default: 0,
    },
    twoPoints: {
      type: Number,
      default: 0,
    },
    //for miss
    misstwoPoints: {
      type: Number,
      default: 0,
    },
    missFg: {
      type: Number,
      default: 0,
    },
    missThirdPoints: {
      type: Number,
      default: 0,
    },
    missFt: {
      type: Number,
      default: 0,
    },

    points: {
      type: Number,
      default: 0,
    },
    //advanced points
    jumpBall: {
      type: Number,
      default: 0,
    },
    // touchedPass: {
    //   type: Number,
    //   default: 0,
    // },
    tippedPass: {
      type: Number,
      default: 0,
    },
    tippedBall: {
      type: Number,
      default: 0,
    },
    tieUp: {
      type: Number,
      default: 0,
    },
    deflection: {
      type: Number,
      default: 0,
    },
    missedOff: {
      type: Number,
      default: 0,
    },
    missedDef: {
      type: Number,
      default: 0,
    },
    poorShotDecision: {
      type: Number,
      default: 0,
    },
    chargeTaken: {
      type: Number,
      default: 0,
    },
    ballWon: {
      type: Number,
      default: 0,
    },
    ballLost: {
      type: Number,
      default: 0,
    },
    missedPass: {
      type: Number,
      default: 0,
    },
    strongBoxout: {
      type: Number,
      default: 0,
    },
    missedBoxout: {
      type: Number,
      default: 0,
    },
    failedCrash: {
      type: Number,
      default: 0,
    },
    ballStoppage: {
      type: Number,
      default: 0,
    },
    quarter: {
      type: String,
    },
    gameRecordStatus: {
      type: String,
      default: "Live",
    },
    userConfirmedStatus: {
      type: Boolean,
      default: false,
    },
    submitStats: {
      type: Boolean,
      default: false,
    },
    userStatsCount: {
      type: Number,
      default: 1,
    },
    isOnlyTeam: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const playerscoreboards =
  mongoose.models.playerscoreboards ||
  mongoose.model("playerscoreboards", playerscoreboard);

module.exports = playerscoreboards;
