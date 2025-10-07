const mongoose = require("mongoose");

const clipSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    reelId: {
      type: mongoose.Types.ObjectId,
      ref: "reel",
    },
    statId: {
      type: mongoose.Types.ObjectId,
      ref: "stats",
    },
    clipOrder: {
      type: Number,
    },
    clipStart: {
      type: Number,
    },
    clipEnd: {
      type: Number,
    },
    clipUrl: {
      type: String,
      default: "",
    },
    isConfirmed: {
      type: Boolean,
      default: false,
    },
    isEnabled: {
      type: Boolean,
      default: true,
    },
    isReelGenerated: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

clipSchema.index({ statId: -1 });
clipSchema.index({ reelId: -1 });

const clip = mongoose.models.clip || mongoose.model("clip", clipSchema);

module.exports = clip;
