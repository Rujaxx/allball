const mongoose = require("mongoose");
const availabilitySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    date: {
      type: Date,
    },
    unavailableTime: [
      {
        startTime: {
          type: String,
          trim: true,
          uppercase: true,
        },
        endTime: {
          type: String,
          trim: true,
          uppercase: true,
        },
      },
    ],
    recurring: {
      type: Object,
    },
  },
  {
    timestamps: true,
  }
);

const availability =
  mongoose.models.availability ||
  mongoose.model("availability", availabilitySchema);

module.exports = availability;