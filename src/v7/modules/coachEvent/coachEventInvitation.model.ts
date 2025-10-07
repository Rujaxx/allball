import mongoose from "mongoose";
const coachEventInvitationSchema = new mongoose.Schema(
  {
    coachEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "coachEvent",
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
      required: false,
      set: (v: string | mongoose.Types.ObjectId) => (v === "" ? null : v),
    },
    role: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profiles",
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      default: "Maybe",
      enum: ["Maybe", "Going", "Not Going"],
    },
    reason: {
      type: String,
    },
    //for RSVP
    teamInvite: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamrole",
    },
  },
  {
    timestamps: true,
  }
);

coachEventInvitationSchema.index({ coachEvent: -1 });
coachEventInvitationSchema.index({ recipient: -1 });
coachEventInvitationSchema.index({ teamInvite: -1 });
const coachEventInvite =
  mongoose.models.coachEventInvite ||
  mongoose.model("coachEventInvite", coachEventInvitationSchema);

export default coachEventInvite;
