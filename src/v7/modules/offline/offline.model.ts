import mongoose, { Schema, InferSchemaType } from "mongoose";

const offlineSchema = new mongoose.Schema(
  {
    profileId: {
      type: Schema.Types.ObjectId,
      ref: "profile",
    },
    bucketUrl1: { type: String, default: "" },
    bucketUrl2: { type: String, default: "" },
    bucketUrl3: { type: String, default: "" },
    urlVersion: { type: Number },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
    timestamps: true,
  }
);
offlineSchema.index({ profileId: -1 });
offlineSchema.index({ bucketName: 1 });

const offline =
  mongoose.models.offline || mongoose.model("offline", offlineSchema);

export default offline;