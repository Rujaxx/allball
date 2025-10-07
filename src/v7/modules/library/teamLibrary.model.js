const mongoose = require("mongoose");
const teamlibrarySchema = new mongoose.Schema(
  {
    name: {
      type: String,
    },
    teamIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "teams",
    }],
    libraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref:"library"
    },
    coachComments: {
        type: String,
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profiles",
        // ref: "users"     
    },
  },
  {
    timestamps: true,
  }
);

const teamlibrary = mongoose.models.teamlibrary || mongoose.model("teamlibrary", teamlibrarySchema);

module.exports = teamlibrary;
