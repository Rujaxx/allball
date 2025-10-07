const mongoose = require("mongoose");
const EventInviteSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
      required: false,
      set: (v) => (v === "" ? null : v),
    },
    phone: {
      type: String,
      default: "",
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    type: {
      type: String,
      default: "",
    },
    rsvp: {
      type: String,
      default: "invited",
    },
    location: {
      type: {
        type: String, // Don't do `{ location: { type: String } }`
        enum: ["Point"], // 'location.type' must be 'Point'
        default: "Point",
        required: false,
      },
      coordinates: {
        type: [Number],
        required: false,
        index: "2dsphere",
        default: [33.924, 38.7336],
      },
    },
    blockoutDates: [
      {
        type: Date,
      },
    ],
    ishired: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

EventInviteSchema.index({ staffId: -1 });
EventInviteSchema.index({ eventId: -1 });
EventInviteSchema.index({ rsvp: -1 });


const EventInvite =
  mongoose.models.EventInvite ||
  mongoose.model("EventInvite", EventInviteSchema);

module.exports = EventInvite;
