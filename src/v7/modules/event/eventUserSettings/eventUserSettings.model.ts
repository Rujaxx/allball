import mongoose, { InferSchemaType } from "mongoose";

const EventUserSettingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "event",
      required: true
    },
    horizontalZoom: {
      type: String,
      required: true
    },
    verticalZoom:{
      type: String,
      required: true
    },
  },
  {
    timestamps: true,
  }
);

const eventUserSetting = mongoose.model("eventusersetting", EventUserSettingSchema);
export default eventUserSetting;

export type EventUserSetting = InferSchemaType<typeof eventUserSetting>;

