import mongoose, { Schema, HydratedDocument, InferSchemaType } from "mongoose";
import { SportCategoryTypeEnum } from "../enums";

const SportCategorySchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: [SportCategoryTypeEnum.play, SportCategoryTypeEnum.skill],
    },
    icon: {
      type: String,
    },
    image: {
      type: String,
    },
    position: Number,
    parent: {
      type: Schema.Types.ObjectId,
      ref: 'sportCategory',
      required: false,
    },
    pinnedFolderId: {
      type: Schema.Types.ObjectId,
      ref: 'folder',
      required: false,
    },
    availableTags: [
      {
        type: Schema.Types.ObjectId,
        ref: 'sportCategoryTag',
      },
    ],
    sportId: {
      type: Schema.Types.ObjectId,
      ref: 'sport',
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: 'team',
    },
    profileId: {
      type: Schema.Types.ObjectId,
      ref: 'profile',
    },
    publicLibrary: Boolean,
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'organization',
    },
  },
  {
    timestamps: true,
  }
);

export type SportCategoryT = HydratedDocument<InferSchemaType<typeof SportCategorySchema>>;

const SportCategoryModel = mongoose.models.sportCategory || mongoose.model("sportCategory", SportCategorySchema);
export default SportCategoryModel;