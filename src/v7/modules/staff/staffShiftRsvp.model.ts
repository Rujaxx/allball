import mongoose from "mongoose";
const Schema = mongoose.Schema;

const staffShiftRsvpSchema = new mongoose.Schema(
  {
    staffShiftId: {
      type: Schema.Types.ObjectId,
      ref: "staffshift",
      required:true
    },
    staffId: {
      type: Schema.Types.ObjectId,
      ref: "profile",
      required:true
    },
    status: {
      type: String,
      enum: ["Pending", "Accepted", "Declined","customRSVPRequested","customRSVPDeclined"],
      default: "Pending"
    },
    notes: {
      type: String
    },
    proposedStartTime: {
      type: Date
    },
    proposedEndTime: {
      type: Date
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

staffShiftRsvpSchema.index({ isDeleted: 1 });
staffShiftRsvpSchema.index({ proposedEndTime: -1 });
staffShiftRsvpSchema.index({ proposedStartTime: -1 });
staffShiftRsvpSchema.index({ status: 1 });
staffShiftRsvpSchema.index({ staffShiftId: -1 });
staffShiftRsvpSchema.index({ staffId: -1 });

const staffShiftRsvp = mongoose.models.staffShiftRsvp || mongoose.model("staffShiftRsvp", staffShiftRsvpSchema);

export default staffShiftRsvp;
