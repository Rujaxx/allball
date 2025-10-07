const mongoose = require("mongoose");
const ActionLogs = require("../actionLogs/actionlogs.model");
const calendarEventHistory = new mongoose.Schema(
  {
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    recordedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    date: {
      type: Date,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
    },
    role: {
      type: String,
    },
    requestType: {
      type: String,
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
        awayScore: {
          type: Number,
          default: 0,
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

calendarEventHistory.pre("save", async function (next, data) {
  try {
    if (data && this.requestType == "statScores") {
      // eslint-disable-next-line no-console

      await ActionLogs.create({
        method: "createAndUpdateSelectedScores",
        targetTable: "calendarEventHistory",
        reqBody: data,
      });
      // eslint-disable-next-line no-console
      console.log(
        data,
        "************************************calendarEventHistory*******************************8"
      );
    }

    if (this?.calendarEventId && this.requestType == "statScores") {
      const scoreHistoryAlreadyExists = await calendarScoresHistory
        .findOne({
          calendarEventId: this?.calendarEventId,
          requestType: "statScores",
        })
        .lean();
      if (scoreHistoryAlreadyExists) {
        throw new Error("Game scores history already exists for game id");
      }
    }
    return next();
  } catch (error) {
    next(error);
  }
});

calendarEventHistory.index({ calendarEventId: -1 });
calendarEventHistory.index({ recordedById: -1 });
calendarEventHistory.index({ date: -1 });
calendarEventHistory.index({ organizationId: -1 });
calendarEventHistory.index({ "teamsScores.teamId": -1 });
calendarEventHistory.index({ role: -1 });

const calendarScoresHistory =
  mongoose.models.calendarEventHistory ||
  mongoose.model("calendarEventHistory", calendarEventHistory);

module.exports = calendarScoresHistory;
