import mongoose from "mongoose";
const gameSchema = new mongoose.Schema(
  {
    // gender: {
    //   type: String,
    // },
    paid: {
      type: Boolean,
      default: true,
    },
    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "venue",
    },
    courtId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "court",
    },
    staffId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
    ],
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },

    divisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "divsion",
    },

    // teamId: {
    //   type: mongoose.Schema.Types.ObjectId,
    //   ref: "team",
    // },

    homeTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    opponentTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },

    gameschedule: [
      {
        date: {
          type: String,
        },
        time: {
          type: String,
        },
      },
    ],

    /**
     * Which push notifications have been sent already.
     *
     * This is `{[teamId: string]: object[]}`, where the key is the
     * teamId for the recipient and the value is a list of details representing
     * each sent push.  The object contains `code`, `opponentTeamId`.
     */
    sentNotifications: {
      type: Map,
      of: [Object],
    },

    // Brackets-manager
    bracketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "bracket",
    },
    groupId: { type: String }, // ref to bracket.groups
    roundId: { type: String }, // ref to bracket.rounds
    number: { type: Number }, // number in round
    status: Number,
    opponent1: {
      type: Object,
      default: null, // BYE

      // home
      id: String,
      position: Number,
      score: Number,
      result: { type: String, enum: ["win", "loss"] },
    },
    opponent2: {
      type: Object,
      default: null, // BYE

      // opponent
      id: String,
      position: Number,
      score: Number,
      result: { type: String, enum: ["win", "loss"] },
    },

    // Custom
    consolationGame: {
      type: Boolean,
      default: false,
    },

    meta: {
      type: Object,
      default: {},
    },

    /**
     * See comment on scheduleGame.isPlaceholder.
     */
    isPlaceholder: Boolean,
  },
  {
    timestamps: true,
  }
);

const game = mongoose.models.game || mongoose.model("game", gameSchema);

export default game;
