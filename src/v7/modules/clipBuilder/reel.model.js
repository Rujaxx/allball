const mongoose = require("mongoose");

const reelSchema = new mongoose.Schema(
  {
    createdById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    calendarEventIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "schedulegames",
      },
    ],
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    musicLibraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "music",
    },
    status: {
      type: String,
      default: "In Process",
      enum: [
        "In Process",
        "Completed",
        "Generating",
        "Generated",
        "Failed",
        "Editing",
      ],
    },
    teamVisibility: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "team",
      },
    ],
    minDate: {
      type: Date,
    },
    maxDate: {
      type: Date,
    },
    views: {
      type: Number,
      default: 0,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profile",
      },
    ],
    reelUrl: {
      type: String,
    },
    duration: {
      type: Number,
      default: 0,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "video",
    },
    thumbnailURL: {
      type: String,
      default: "eventImage/1687867926650-vlcsnap-2023-06-27-17h41m35s161.png",
    },
    uploadedManually: {
      type: Boolean,
      default: false,
    },
  },

  {
    timestamps: true,
  }
);

const reel = mongoose.models.reel || mongoose.model("reel", reelSchema);

module.exports = reel;
