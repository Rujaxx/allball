import mongoose from "mongoose";

const userCalendarEventSchema = new mongoose.Schema({
  userProfileId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "profile",
  },
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
  },
  eventType: {
    type: String,
    enum: ["coachevent", "schedulegame"],
  },
});

const userCalendarEvent =
  mongoose.models.userCalendarEvent ||
  mongoose.model("userCalendarEvent", userCalendarEventSchema);

export default userCalendarEvent;
