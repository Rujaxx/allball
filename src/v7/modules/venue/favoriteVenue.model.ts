import mongoose from "mongoose";
const Schema = mongoose.Schema;

const favoritevenue = new mongoose.Schema(
  {
    organizationid: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
    venueid: {
      type: Schema.Types.ObjectId,
      ref: "venue",
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const favoriteVenue =
  mongoose.models.favoritevenues ||
  mongoose.model("favoritevenues", favoritevenue);

export default favoriteVenue;
