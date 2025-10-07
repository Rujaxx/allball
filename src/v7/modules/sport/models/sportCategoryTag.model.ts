import mongoose, { Schema, HydratedDocument, InferSchemaType } from "mongoose";


const SportCategoryTagSchema: Schema = new Schema(
  {
    title: {
      type: String,
      required: true,
    },
    synonyms: [String],
  },
  {
    timestamps: true,
  }
);

export type SportCategoryTagT = HydratedDocument<InferSchemaType<typeof SportCategoryTagSchema>>;

const SportCategoryTagModel = mongoose.models.sportCategoryTag || mongoose.model("sportCategoryTag", SportCategoryTagSchema);
export default SportCategoryTagModel;