const mongoose = require("mongoose");
const specificRestrictionSchema = new mongoose.Schema(
  {
    restriction: {
      type: String,
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
    },
    teams: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    venue: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "venue",
    },
    court: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "court",
    },
    date: {
      type: Date,
    },
    time: {
      type: String,
    },
    gamesCount: {
      type: Number,
    },
    refereeLevel: {
      type: String,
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
    startTime: {
      type: String,
    },
    endTime: {
      type: String,
    },
    teamRestrictionAcrossDiv: [
      {
        division: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "division",
        },
        teams: [
          {
            type: mongoose.Schema.Types.ObjectId,
            ref: "team",
          },
        ],
      },
    ],
    dateTime: [
      {
        date: {
          type: Date,
        },
        startTime: {
          type: String,
        },
        endTime: {
          type: String,
        },
        gameCountPerDay: {
          type: Number,
          default: 1,
        },
      },
    ],
    gamesCountMin: {
      type: Number,
    },
    gamesCountMax: {
      // if max given by FE then value will be zero 0
      type: Number,
    },
    divisionHighestRatedCourt: [
      {
        division: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "division",
        },
      },
    ],
    courtLevel: {
      type: Number,
    },
    courtIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "court",
      }
    ],
    venueIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "venue",
      }
    ],
    divisionIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "division",
      }
    ],
    gamesPerDay:{
      type: Number,
    },
    gamesPerWeek:{
      type: Number,
    },
    backToBackGames:{
      type: Boolean,
      default: true,
    },
    specificDay: [
      {
        date: {
          type: Date,
        },
        startTime: {
          type: String,
        },
        endTime: {
          type: String,
        },
        available : {
          type: Boolean,
          default: true, // even though its true but its not available on that date 
        }
      },
    ],
    standardAvailability :[
      {
        day: {
          type: String,
          enum: ["mon","tue","wed","thu","fri","sat","sun"],
          trim: true,
          lowerCase: true
        },
        startTime: {
          type: String,
        },
        endTime: {
          type: String,
        },
        gameCountPerDay: {
          type: Number,
          default: 1,
        },
      },
    ],
    matchupAboveTeamIds : [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      }
    ],
    matchupBelowTeamIds : [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      }
    ],
    matchupAboveTeamDivIds : [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "division",
      }
    ],
    matchupBelowTeamDivIds : [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "division",
      }
    ],
  },
  {
    timestamps: true,
  }
);

const specificRestriction =
  mongoose.models.specificRestriction ||
  mongoose.model("specificRestriction", specificRestrictionSchema);

module.exports = specificRestriction;
