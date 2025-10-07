const mongoose = require("mongoose");
const notificationTemplateSchema = new mongoose.Schema(
  {
    notificationTitle: {
      type: String,
      default: "",
    },
    notificationMessage: {
      type: String,
      default: "",
    },
    deliveryType: {
      type: String,
      enum: ["SMS", "inApp"],
      default: "SMS",
    },
  },
  {
    timestamps: true,
  }
);

const notificationTemplate =  mongoose.models.notificationTemplate ||  mongoose.model("notificationTemplate", notificationTemplateSchema);

module.exports = notificationTemplate;