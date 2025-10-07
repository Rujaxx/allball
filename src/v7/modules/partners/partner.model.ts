import mongoose from "mongoose";
const Schema = mongoose.Schema;

const partnerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
    },
    contactName: {
      type: String,
    },
    contactPhone: {
      type: String,
    },
    contactEmail: {
      type: String,
    },
    contactAddress: {
      type: String,
    },
    parentOrgId: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
    relatedOrgId: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
  },
  {
    timestamps: true,
  }
);

const partner = mongoose.models.partner || mongoose.model("partner", partnerSchema);

export default partner;
