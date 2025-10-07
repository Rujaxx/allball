import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const FolderSectionSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
    },
    icon: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

export type FolderSectionT = HydratedDocument<InferSchemaType<typeof FolderSectionSchema>>;

const FolderSectionModel = mongoose.models.folderSection || mongoose.model("folderSection", FolderSectionSchema);
export default FolderSectionModel;