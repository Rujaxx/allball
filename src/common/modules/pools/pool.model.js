const mongoose = require("mongoose");

const poolSchema = new mongoose.Schema(
  {
    poolName: {
      type: String,
    },
    divisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "division",
      index: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      index: true,
    },
    teams: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
        index: true,
      },
    ],
    isDeleted: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);

const pool = mongoose.models.pool || mongoose.model("pool", poolSchema);

module.exports = pool;
