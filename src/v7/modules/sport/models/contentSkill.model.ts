import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const ContentSkillSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    icon: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

export type ContentSkillT = HydratedDocument<InferSchemaType<typeof ContentSkillSchema>>;

const ContentSkillModel = mongoose.models.contentSkill || mongoose.model("contentSkill", ContentSkillSchema);
export default ContentSkillModel;