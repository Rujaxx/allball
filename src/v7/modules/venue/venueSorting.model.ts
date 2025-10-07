import mongoose from "mongoose";
const VenueSortingSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true,
    },
    venueids: [{
      type: mongoose.Schema.Types.ObjectId,
    }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);

const VenueSorting =
  mongoose.models.VenueSorting ||
  mongoose.model("VenueSorting", VenueSortingSchema);

export default VenueSorting;
