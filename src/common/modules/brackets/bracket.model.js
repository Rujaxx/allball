const mongoose = require("mongoose");

const BracketPlacement = require("./BracketPlacement");
const PopulateFrom = require("./PopulateFrom");

const bracketSchema = new mongoose.Schema(
  {
    name: { type: String, required: true }, // Name of the bracket
    divisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division", // The participants of this bracket are the teams of that division
      index: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      index: true,
    },
    type: {
      type: String,
      enum: ["single_elimination", "double_elimination", "round_robin"],
      required: true,
    },
    bracketPlacement: {
      type: String,
      enum: Object.values(BracketPlacement),
      required: true,
    },
    seedType: {
      type: String,
      enum: Object.values(PopulateFrom),
      required: true,
    },
    seedCount: {
      type: Number,
      required: true,
    },
    number: Number,
    publishedOn: {
      type: Date,
    },
    isFilled: {
      type: Boolean,
    },
    settings: {
      consolationFinal: Boolean,
      seedOrdering: [String],
      matchesChildCount: Number,
      size: Number,
      grandFinal: String,
      balanceByes: Boolean,

      // Custom
      gameGuarantee: Number,
    },
    notes: {
      type: String,
    },
    groups: [
      {
        number: { type: Number, required: true },
      },
    ],
    rounds: [
      {
        number: { type: Number, required: true },
        groupId: { type: mongoose.Schema.Types.ObjectId, required: true },
        /**
         * True if this is an entry point to the tournament. The first round
         * in the first group is always an entry point, but this lets us
         * mark other rounds as entry points, for the purpose of showing
         * as potential games on the user's schedule.
         *
         * We use this when the 3rd/4th place game is actually round 1 for
         * some teams (known as "Scenario 5" in current discussions).
         */
        isEntry: Boolean,
      },
    ],
    matchOverride: [
      {
        matchId: { type: mongoose.Schema.Types.ObjectId },
        opponent1Name: {
          type: String,
        },
        opponent2Name: {
          type: String,
        },
      },
    ],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  { timestamps: true }
);

const bracket =
  mongoose.models.bracket || mongoose.model("bracket", bracketSchema);

module.exports = bracket;
