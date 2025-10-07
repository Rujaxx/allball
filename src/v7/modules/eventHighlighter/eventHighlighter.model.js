const mongoose = require("mongoose");
const eventHighlighterSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },

    highlightColorHex: {
      type: String,
    },
    fontColorHex: {
      type: String,
      default: "",
    },
    label: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const eventHighlighter =
  mongoose.models.eventHighlighter ||
  mongoose.model("eventHighlighter", eventHighlighterSchema);

module.exports = eventHighlighter;
