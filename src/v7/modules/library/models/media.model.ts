import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const MediaSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
    },
    path: {
      type: String,
    },
    bucket: {
      type: String,
    },
    thumbnail: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

export type MediaT = HydratedDocument<InferSchemaType<typeof MediaSchema>>;

const MediaModel = mongoose.models.media || mongoose.model("media", MediaSchema);

export default MediaModel;