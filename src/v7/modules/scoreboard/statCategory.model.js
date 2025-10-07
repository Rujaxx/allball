const mongoose = require("mongoose");
const categorySchema = new mongoose.Schema(
  {
    sportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sport",
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    abbreviation: {
      type: String,
      required: true,
    },
    uniqueKey: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

const statCategory =
  mongoose.models.statCategory ||
  mongoose.model("statCategory", categorySchema);

module.exports = statCategory;
