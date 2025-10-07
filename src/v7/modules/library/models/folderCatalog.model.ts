import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const FolderCatalogSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    sportSubcategoryId: {
      type: Schema.Types.ObjectId,
      ref: 'sportCategory',
      required: true,
    },
    position: Number,
  },
  {
    timestamps: true,
  }
);

export type FolderCatalogT = HydratedDocument<InferSchemaType<typeof FolderCatalogSchema>>;

const FolderCatalogModel = mongoose.models.folderCatalog || mongoose.model("folderCatalog", FolderCatalogSchema);
export default FolderCatalogModel;