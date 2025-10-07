const mongoose = require("mongoose");
const supportContentSchema = new mongoose.Schema(
  {
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    contentName: {
      type: String,
      default: "",
    },
    htmlContent: {
        type: String,
        default: "",
    },
    slug: {
        type: String,
        default: "",
    },
    count:{
        type: Number,
        default: 0,
    },
    isDelete:{
        type: Boolean,
        default: false,
    }
  },
  {
    timestamps: true,
  }
);

const supportContent =
  mongoose.models.supportContentSchema || mongoose.model("supportcontent", supportContentSchema);

module.exports = supportContent;