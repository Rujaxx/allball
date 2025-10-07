const mongoose = require("mongoose");
const sportSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    sportIcon: {
      type: String,
      required: true,
    },
    gameRules: [
      {
        type: String,
        default: "",
      },
    ],
    fileURL: {
      // File s3 URL for offline mode to spawn Game Stat Tracking UI
      type: String,
      default: null,
    },
    uniqueKey: {
      type: String,
    },
    defaultSessionAlgorithmTimer: {
      // In Minutes
      type: Number,
      default: 5,
    },
    liveStreamDefaultTimeout: {
      // In minutes
      type: Number,
      default: 90,
    },
    excludedClipbuilderStatTypes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "statType",
      },

    ],
    maxPointDifferential: {
      type: Number,
    },
    availableEquipment: [String],
    availableFolderSections: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "folderSection",
      },
    ],
    availableContentSkills: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "contentSkill",
      },
    ]
  },
  {
    timestamps: true,
  }
);

const sport = mongoose.models.sport || mongoose.model("sport", sportSchema);

module.exports = sport;
