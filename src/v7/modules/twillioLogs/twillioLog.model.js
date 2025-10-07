const mongoose = require("mongoose");

const twillioLogSchema = new mongoose.Schema(
  {
    phoneNumber: {
      type: String,
    },
    sid: {
      type: String,
    },
    serviceSid: {
      type: String,
    },
    accountSid: {
      type: String,
    },
    disc: {
      type: String,
    },
    endPoint: {
      type: String,
    },
    body: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

const twilliologs =
  mongoose.models.twilliologs ||
  mongoose.model("twilliologs", twillioLogSchema);

module.exports = twilliologs;
