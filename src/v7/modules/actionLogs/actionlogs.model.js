const mongoose = require("mongoose");

const actionlogsSchema = new mongoose.Schema(
  {
    method: { type: String },
    apiEndpoint: {
      type: String,
    },
    targetTable: {
      type: String,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
      set: (value) => (value === "" ? null : value),
    },
    token: {
      type: String,
    },
    createdby: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    reqBody: {
      type: Object,
    },
    response: {
      type: Object,
    },
  },
  { timestamps: true }
);

const actionlogs =
  mongoose.models.actionlogs || mongoose.model("actionlogs", actionlogsSchema);

module.exports = actionlogs;
