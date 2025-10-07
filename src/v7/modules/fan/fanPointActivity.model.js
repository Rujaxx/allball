const mongoose = require("mongoose");

const fanPointActivitySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: "",
    },
    description: {
      type: String,
      default: "",
    },
    pointValue: {
      type: Number,
      default: 5,
    },
  },
  {
    timestamps: true,
  }
);

const fanPointActivity =
  mongoose.models.fanPointActivity ||
  mongoose.model("fanPointActivity", fanPointActivitySchema);

module.exports = fanPointActivity;
