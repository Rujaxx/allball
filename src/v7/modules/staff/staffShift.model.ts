import mongoose from "mongoose";
const Schema = mongoose.Schema;

const staffShiftSchema = new mongoose.Schema(
  {
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "event"
    },
    venueId: {
      type: Schema.Types.ObjectId,
      ref: "venue"
    },
    subvenueId: {
      type: Schema.Types.ObjectId,
      ref: "court"
    },
    startDateTime: {
      type: Date
    },
    endDateTime: {
      type: Date
    },
    staffType: {
      type: String,
      enum: ["referee","scorekeeper","clockManager"]
    },
    staffLevel: {
      type: String,
      default: ""
    },
    assignedStaffId: {
      type: Schema.Types.ObjectId,
      ref: "profile",
      default: null
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true
  }
);
staffShiftSchema.index({ assignedStaffId: -1 });
staffShiftSchema.index({ startDateTime: -1 });
staffShiftSchema.index({ endDateTime: -1 });
staffShiftSchema.index({ subvenueId: -1 });
staffShiftSchema.index({ venueId: -1 });
staffShiftSchema.index({ eventId: -1 });

const staffShift = mongoose.models.staffShift || mongoose.model("staffShift", staffShiftSchema);

export default staffShift;
