import mongoose, { Schema, InferSchemaType } from "mongoose";

const UserOrganizationSchema = new Schema(
  {
    userid: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    organizationid: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
    accessPermissions: {
      type: [String],
      enum: ["events", "staffing", "venues", "teams"],
    },
    status: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

export type UserOrganization = InferSchemaType<typeof UserOrganizationSchema>;

const UserOrganizationModel =
  mongoose.models.userOrganization ||
  mongoose.model("userOrganization", UserOrganizationSchema);

export default UserOrganizationModel;
