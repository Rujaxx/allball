const mongoose = require("mongoose");
const documentTypeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      // unique: true,
    },
    description: {
      type: String,
      default: "",
    },
    inputType: {
      type: String,
      default: "", // Default value for the 'input type' field if not provided
    },
    body: {
      type: String,
      default: "",
    },
    application: {
      type: [String],
      default: ["global"],
    },
    applicableRoles: {
      type: ["String"],
    },
    waiverDocument: {
      type: String,
      optional: true, // This allows the field to be present or absent
    },
    waiverInstruction: {
      type: String,
      optional: true, // This allows the field to be present or absent
    },
    requirementSetupType: {
      type: String,
      optional: true,
    },
    customWaiver: {
      type: Boolean,
      optional: true,
    },

    nameInput: {
      type: String,
      default: "",
    },
    subLabel: {
      type: String,
      default: "",
    },
    subLabelInput: {
      type: String,
      default: "",
    },
    uploadType: {
      type: String,
      default: "",
    },
    expires: {
      type: String,
      default: "",
    },
    customButtonLabel: {
      type: String,
      default: "",
    },
    customButtonURL: {
      type: String,
      default: "",
    },
    requiredWhen: {
      type: String,
      default: "At Registration",
    },
  },
  {
    timestamps: true,
  }
);

const requirementSetup =
  mongoose.models.requirementSetup ||
  mongoose.model("requirementSetup", documentTypeSchema);

module.exports = requirementSetup;
