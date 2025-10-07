import mongoose from "mongoose";
const gameEventInvitationSchema = new mongoose.Schema(
  {
    calendarEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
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
      default: "",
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

gameEventInvitationSchema.index({ recipient: -1 });
gameEventInvitationSchema.index({ calendarEventId: -1 });
gameEventInvitationSchema.index({ teamId: -1 });
gameEventInvitationSchema.index({ teamInvite: -1 });

const gameEventInvite =
  mongoose.models.gameinvites ||
  mongoose.model("gameinvites", gameEventInvitationSchema);

export default gameEventInvite;
