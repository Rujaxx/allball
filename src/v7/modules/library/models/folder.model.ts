import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const FolderSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
    },
    isPublic: {
      type: Boolean,
      required: true,
    },
    featuredFileId: {
      type: Schema.Types.ObjectId,
      ref: 'file',
    },
    sportSubcategoryId: {
      type: Schema.Types.ObjectId,
      ref: 'sportCategory',
      required: true,
    },
    folderCatalogId: {
      type: Schema.Types.ObjectId,
      ref: 'folderCatalog',
    },
    libraryPosition: Number,
    pinnedFile: [
      {
        file: {
          type: Schema.Types.ObjectId,
          ref: 'file',
        },
        section: {
          type: Schema.Types.ObjectId,
          ref: 'folderSection',
        },
      },
    ],
    skillId: {
      type: Schema.Types.ObjectId,
      ref: 'contentSkill',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'profile',
    },
  },
  {
    timestamps: true,
  }
);

export type FolderT = HydratedDocument<InferSchemaType<typeof FolderSchema>>;

const FolderModel = mongoose.models.folder || mongoose.model("folder", FolderSchema);
export default FolderModel;