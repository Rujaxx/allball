const mongoose = require("mongoose");

const musicLibrarySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    artist: {
      type: String,
      // required:true
    },
    musicURL: {
      type: String,
      required: true,
    },
    thumbnail: {
      type: String,
      default:
        "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
    },
    duration: {
      type: String,
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: "profile",
    },
  },
  {
    timestamps: true,
  }
);

const musicLibrary =
  mongoose.models.music || mongoose.model("music", musicLibrarySchema);

module.exports = musicLibrary;
