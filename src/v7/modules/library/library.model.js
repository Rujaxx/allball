const mongoose = require("mongoose");
const librarySchema = new mongoose.Schema(
  {
    name: {
      type: String,
    },
    type: {
      type: String,
    },
    libraryType: {
      type: String,
    },
    libraryCategory: {
      type: String,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "video",
    },
    coachComments: {
      type: String,
    },
    publicDescription: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
      //ref: "users"
    },
    complexity: {
      type: String,
    },
    destination: {
      type: String,
      enum: ["my library", "public library", "my team"],
    },
    isPublicLibrary: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const library =
  mongoose.models.library || mongoose.model("library", librarySchema);

module.exports = library;
