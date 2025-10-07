const mongoose = require("mongoose");
const userApiVersionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    apiVersion: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const apiversions =
  mongoose.models.apiversions ||
  mongoose.model("apiversions", userApiVersionSchema);

module.exports = apiversions;
