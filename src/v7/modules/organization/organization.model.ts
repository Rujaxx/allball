import mongoose, { Schema, InferSchemaType } from "mongoose";
const OrganizationSchema = new Schema(
  {
    nameOfOrganization: {
      type: String,
      default: "",
      trim: true,
      required: [true, "Please add a Organization name."],
    },
    name: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    organizationPhone: {
      type: String,
      default: "",
    },
    organizationUrl: {
      type: String,
      default: "",
    },
    organizationLogo: {
      type: String,
      default: "",
    },
    ownerName: {
      type: String,
      default: "",
    },
    ownerPhoneNumber: {
      type: String,
      default: "",
    },
    ownerEmail: {
      type: String,
      default: "",
    },
    contactName: {
      type: String,
      default: "",
    },
    contactPhoneNumber: {
      type: String,
      default: "",
    },
    contactEmail: {
      type: String,
      default: "",
    },
    gamesSuggestion: {
      type: Array,
      default: [],
    },
    typesOfEvents: {
      type: Array,
      default: [],
    },
    basketballEventsPerYear: {
      type: Number,
      default: 0,
    },
    basketballParticipantsPerYear: {
      type: Number,
      default: 0,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    location: {
      // GeoJSON Point
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        index: "2dsphere",
        default: [33.924, 38.7336],
      },
    },
    address: {
      street: {
        type: String,
        default: "",
      },
      city: {
        type: String,
        default: "",
      },
      state: {
        type: String,
        default: "",
      },
      zip: {
        type: String,
        default: "",
      },
    },
    inviteCode: {
      type: String,
      default: ""
    },
    exclusiveMarketingStatus: {
      type: String,
      default: "Non-exclusive"
    },
    
    /**
     * Flags to enable or disable features for users in this organization.
     *
     * These entries can be e.g. "+brackets" to enable brackets, or
     * "-brackets" to disable them. If such a flag is present then it is
     * honored. Otherwise, the default for a feature may be enabled or
     * disabled depending on the release status of that feature. The
     * defaults are controlled server-side
     * (see common/organization/feature-flags.js).
     */
    featureFlags: {
      type: [String],
    },
  },
  {
    timestamps: true,
  }
);

export type Organization = InferSchemaType<typeof OrganizationSchema>;

const OrganizationModel =
  mongoose.models.organization ||
  mongoose.model("organization", OrganizationSchema);

export default OrganizationModel;
