import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";
import { LibraryResourceLevelEnum } from "../enums";

const FileSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    level: {
      type: String,
      enum: [
        LibraryResourceLevelEnum.level1,
        LibraryResourceLevelEnum.level2,
        LibraryResourceLevelEnum.level3,
        LibraryResourceLevelEnum.level4,
        LibraryResourceLevelEnum.level5,
        LibraryResourceLevelEnum.levelMulti,
      ],
      required: true,
    },
    originFile: {
      type: Schema.Types.ObjectId,
      ref: 'file',
    },
    sectionId: {
      type: Schema.Types.ObjectId,
      ref: 'folderSection',
      required: true,
    },
    sectionPosition: Number,
    durationTime: {
      type: Number,
      required: true,
    },
    folderId: {
      type: Schema.Types.ObjectId,
      ref: 'folder',
      required: true,
    },
    tags: [
      {
        type: Schema.Types.ObjectId,
        ref: 'sportCategoryTag',
      },
    ],
    equipment: [String],
    description: {
      type: String,
    },
    creatorComments: {
      type: String,
    },
    setupContent: {
      type: String,
    },
    expectationsContent: {
      type: String,
    },
    makeItHarderContent: {
      type: String,
    },
    makeItEasierContent: {
      type: String,
    },
    coachComments: {
      type: String,
    },
    media: [
      {
        position: Number,
        id: {
          type: Schema.Types.ObjectId,
          ref: 'media',
        },
      },
    ],
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'profile',
    },
  },
  {
    timestamps: true,
  }
);

export type FileT = HydratedDocument<InferSchemaType<typeof FileSchema>>;

const FileModel = mongoose.models.file || mongoose.model("file", FileSchema);

export default FileModel;