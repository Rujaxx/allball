import mongoose from "mongoose";
const Schema = mongoose.Schema;
const courtAvailabilitySchema = new mongoose.Schema(
  {
    availability: [
      {
        date: {
          type: Date,
        },
        time: {
          type: String,
        },
      },
    ],
    venueId: {
      type: Schema.Types.ObjectId,
      ref: "venue",
    },
    courtId: {
      type: Schema.Types.ObjectId,
      ref: "court",
    },
    costPerHour: {
      type: Number,
    },
    organizationid: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
  },
  {
    timestamps: true,
  }
);

const courtAvailability =
  mongoose.models.courtavailability ||
  mongoose.model("courtavailability", courtAvailabilitySchema);

export default courtAvailability;
