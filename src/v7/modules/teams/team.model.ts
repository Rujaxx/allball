import mongoose, { Schema, InferSchemaType, Document, HydratedDocument } from "mongoose";
import {
  createFiveGroupsForTeam,
  createChatGroups,
} from "../../helpers/cometChat.helper";
import sportsData from "../../seeder/sport.seeder";

const teamSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    sportId: {
      type: Schema.Types.ObjectId,
      ref: "sport",
      default: sportsData[0]._id,
    },
    cloneFromTeamId: {
      type: Schema.Types.ObjectId,
      ref: "team",
      required: false,
      set: (v: string | Schema.Types.ObjectId) => (v === "" ? null : v),
    },
    teamJoinCode: {
      type: String,
    },
    teamMembers: [
      {
        type: Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    coaches: [
      {
        type: Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    players: [
      {
        type: Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    supportingCast: [
      {
        type: Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    teamNameOnJersey: {
      type: String,
      default: "",
    },
    teamNameOnTournaments: {
      type: String,
      default: "",
    },
    logo: {
      type: String,
      default: "",
    },
    primaryTeamColor: {
      type: String,
      default: "#FF923D",
    },
    secondaryTeamColor: {
      type: String,
      default: "#FF923D",
    },
    tertiaryTeamColor: {
      type: String,
      default: "#FF923D",
    },
    colorCode: {
      type: String,
      default: "#FF923D",
    },
    nameOfVenue: {
      type: String,
      default: "",
    },
    localSchoolName: {
      type: String,
      default: "",
    },
    clubName: {
      type: String,
      default: "",
    },
    minGrade: {
      type: String,
      default: "",
    },
    maxGrade: {
      type: String,
      default: "",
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
    location: {
      type: {
        type: String, // Don't do `{ location: { type: String } }`
        enum: ["Point"], // 'location.type' must be 'Point'
        default: "Point",
        required: false,
      },
      coordinates: {
        type: [Number],
        required: false,
        index: "2dsphere",
        default: [33.924, 38.7336],
      },
    },
    status: {
      type: String,
      required: true,
      enum: ["active", "inactive", "registered", "paid"],
      default: "active",
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
    gender: {
      type: String,
      enum: ["Male", "Female", "", "Boys", "Girls", "Co-ed"],
      default: "",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "profile",
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "profile",
    },
    organizationAdded: {
      type: Boolean,
      default: false,
    },
    organizationid: {
      type: Schema.Types.ObjectId,
      ref: "organization",
    },
    galleryImages: {
      type: [String],
    },
    teamType: {
      type: String,
      default: "",
    },
    teamTypeLocationName: {
      type: String,
      default: "",
    },
    //  For identifying whether team is made for practice game
    forPracticeGame: {
      type: Boolean,
      default: false,
    },
    deactivatedAt: {
      type: Date,
    },
    isPlaceholder: {
      type: Boolean,
      default: false,
    },
    teamRoles: {
      coach:[mongoose.Schema.Types.ObjectId],
      assistantCoach:[mongoose.Schema.Types.ObjectId],
      programManager:[mongoose.Schema.Types.ObjectId],
      player:[mongoose.Schema.Types.ObjectId],
      guardian:[mongoose.Schema.Types.ObjectId]
    },
    // team activation/deactivation tracking
    activationDeactivationHistory: [
      {
        activityDate: Date,
        status: {
          type: String,
          enum: ["Deactivated", "Activated"]
        },
        profileId: {
          type: Schema.Types.ObjectId,
          ref: "profile"
        }
      }
    ]
  },
  {
    timestamps: true,
  }
);

teamSchema.index({ isDelete: 1 });

export type Team = HydratedDocument<InferSchemaType<typeof teamSchema>>;

teamSchema.pre("save", async function (next) {
  if (!this.isModified("primaryTeamColor colorCode")) {
    return next();
  }
  this.colorCode = this.primaryTeamColor;
  next();
});

teamSchema.pre("save", async function (next) {
  try {
    if (!this.forPracticeGame) {
      // adding forPracticeGame check to avoid chat groups getting created.
      const id = this._id.toString();
      //create groups
      await createFiveGroupsForTeam(id);
      //create chatGroups
      await createChatGroups(id);
    }
    next();
  } catch (error: any) {
    next(error);
  }
});

const TeamModel = mongoose.models.team || mongoose.model("team", teamSchema);

export default TeamModel;
