const mongoose = require("mongoose");

const profilesSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
    teamRoles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "teamRole",
      },
    ],
    relatedProfile: [
      {
        id: { type: mongoose.Schema.Types.ObjectId, ref: "profile" },
        relationship: { type: String, default: "" },
      },
    ],
    relatedTeamRole: [
      {
        id: { type: mongoose.Schema.Types.ObjectId, ref: "teamRole" },
        relationship: { type: String, default: "" },
      },
    ],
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
    name: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    firstName: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    lastName: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    profileImage: {
      type: String,
      default: "",
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    birthdate: {
      type: Date,
    },
    address: {
      type: String,
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
    gender: {
      type: String,
      default: "",
    },
    organizationAdded: {
      type: Boolean,
      default: false,
    },
    height: {
      type: String,
      default: "",
    },
    //******* */
    positionPlayed: {
      type: [String],
      default: [],
    },
    classOf: {
      type: String,
      default: "",
    },
    grade: {
      type: String,
      default: "",
    },
    auuCardNumber: {
      type: String,
      default: "",
    },
    teamAgePreference: {
      type: String,
      default: "",
    },
    refereeingExperience: {
      type: String,
      default: "",
    },
    aboutExperience: {
      type: String,
      default: "",
    },
    refereeWithPartner: {
      type: Boolean,
      default: false,
    },
    preferredPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
      required: false,
      set: (v) => (v === "" ? null : v),
    },
    jerseyPreferences: {
      type: String,
      default: "",
    },
    updatePhone: {
      type: String,
      default: "",
    },
    updateCountryCode: {
      type: String,
      default: "",
    },
    updatePhoneProfileIds: {
      type: [String],
      default: [],
    },
    updatePhoneForAllProfiles: {
      type: Boolean,
      default: false,
    },
    funFacts: [
      {
        favCollegeTeam: {
          type: String,
          default: "",
        },
        favProfessionalTeam: {
          type: String,
          default: "",
        },
        favActivePlayer: {
          type: String,
          default: "",
        },
        favAllTimePlayer: {
          type: String,
          default: "",
        },
      },
    ],
    mailingAddress: {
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
    selectedTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "team",
    },
    jerseyPerferences: [
      {
        jerseyNumberPerferences: {
          type: [String],
          default: "",
        },
        shirtSize: {
          type: String,
          default: "",
        },
        waistSize: {
          type: String,
          default: "",
        },
      },
    ],
    calendarSyncUrl: {
      type: String,
      default: "",
    },
    latencyData: {
      type: Object,
    },
    registeredOrganizations: [
      {
        id: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "organizations",
        },
        dateAdded: {
          type: Date,
        },
        reasonAdded: {
          type: String,
          default: "",
        },
        relatedRecords: [
          {
            id: {
              type: mongoose.Schema.Types.ObjectId,
            },
            objectType: {
              type: String,
            },
          },
        ],
      },
    ],
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
    timestamps: true,
  }
);

profilesSchema.index({ accountId: -1 });
// Join name from the firstName lastName
profilesSchema.pre("save", async function (next) {
  this.name = this.firstName + " " + this.lastName;
  //check if same name profile exist
  if (this.firstName != "" && this.lastName != "") {
    let sameProfile = await profile.findOne({
      firstName: this.firstName,
      lastName: this.lastName,
      isDelete: false,
      accountId: this.accountId,
      _id: { $ne: this._id },
    });

    if (sameProfile) {
      throw new Error("Profile already exist with same name.");
    }
  }

  //updating selectedTeam key to default All Ball team on new profile creation.
  if (!this.selectedTeam) {
    this.selectedTeam = STATIC_TEAM_HOOP_DATA.teamId._id;
  }

  // ---- TEMPORARY ----
  // Register all new profiles to the Bantam organization so that they will see Bantam events by default
  if (
    !this.registeredOrganizations ||
    !Array.isArray(this.registeredOrganizations)
  ) {
    this.registeredOrganizations = [];
  }

  // const bantamOrgId = "64c0a97cd184968b6e40ea03"; // QA
  const bantamOrgId = "64f234d2850e6025a9be8808"; // Production

  if (!this.registeredOrganizations.some(org => org.id.toString() == bantamOrgId)) {
    this.registeredOrganizations.push({
      id: bantamOrgId,
      dateAdded: new Date(),
      reasonAdded: "Manually added",
    });
  }

  return next();
});

profilesSchema.pre(["findOneAndUpdate", "updateOne"], async function (next) {
  try {
    let existing = await this.model.findOne(this.getQuery());
    let firstName = "";
    let lastName = "";
    if (existing) {
      (firstName = existing.firstName), (lastName = existing.lastName);
    }
    if (this._update?.$set.firstName || this._update?.$set.lastName) {
      this._update.$set.name =
        (this._update.$set.firstName
          ? this._update.$set.firstName
          : firstName) +
        " " +
        (this._update.$set.lastName ? this._update.$set.lastName : lastName);
    }

    //check if same name profile exist
    if (this.firstName != "" && this.lastName != "") {
      let sameProfile = await this.model.findOne({
        firstName: this._update?.$set?.firstName,
        lastName: this._update?.$set?.lastName,
        isDelete: false,
        accountId: existing?.accountId,
        _id: { $ne: existing?._id },
      });

      if (sameProfile) {
        throw new Error("Profile already exist with same name.");
      }
    }
    next();
  } catch (error) {
    next(error);
  }
});


const profile =
  mongoose.models.profile || mongoose.model("profile", profilesSchema);

module.exports = profile;

const { STATIC_TEAM_HOOP_DATA } = require("../../config/constants");
