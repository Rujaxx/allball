const mongoose = require("mongoose");
const crypto = require("crypto");
const { CODES } = require("../../config/constants");

const userSchema = new mongoose.Schema(
  {
    profiles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "profile",
      },
    ],
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      trim: true,
      select: false,
    },
    loginType: {
      type: String,
      enum: ["email", "google", "twitter", "facebook", "apple", "phone"],
      default: "phone",
    },
    refreshToken: {
      type: String,
      default: null,
    },
    refreshTokenExpireAt: {
      type: String,
      default: null,
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    countryCode: {
      type: String,
      trim: true,
      default: "",
    },
    otp: {
      type: String,
      default: "",
    },
    phoneVerified: {
      type: Boolean,
      default: false,
    },
    googleId: {
      type: String,
    },
    isDelete: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      required: true,
      enum: ["active", "inactive"],
      default: "active",
    },
    isAuthorised: {
      type: Boolean,
      default: true,
    },
    resetPasswordToken: String,
    resetPasswordExpire: Date,
    accessPermissions: {
      type: [String],
      enum: ["events", "staffing", "venues", "teams", "users"],
    },
    fcmToken: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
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
    organizationid: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "organization",
    },
    organizationAdded: {
      type: Boolean,
      default: false,
    },
    timezone: {
      type: Object,
    },
    defaultProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    resetpass: {
      type: String,
      default: false,
    },
    //for kelly account to show all teams to avoid static check at FE
    isAdmin: {
      type: Boolean,
      default: false,
    },
    apiVersion: {
      type: Number,
    },
    pushNotificationSetting: {
      scheduledGameUpdates: {
        type: Boolean,
        default: true,
      },
    },
    deviceInfo: {
      type: Object,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
    timestamps: true,
  }
);

userSchema.index({ fcmToken: 1 });
userSchema.index({ profiles: -1 });
userSchema.index({ phone: 1 });

// Join name from the firstName lastName
userSchema.pre("save", async function (next) {
  if (this?.phone) {
    const userAlreadyExists = await user.findOne({ phone: this?.phone }).lean();
    if (userAlreadyExists) {
      throw new Error("User already exists with this phone number.");
    }
  }
  if (this.loginType === "google") {
    return next();
  }
  if (!this.phone) {
    this.loginType = "email";
  }

  if (this.phone) {
    this.email = "";
  }

  if (this.phone) {
    let mobile = this.phone.toString();

    for (let x of CODES) {
      if (mobile.startsWith(x)) {
        this.countryCode = x;
      }
    }
  }
  return next();
});

userSchema.pre(["findOneAndUpdate", "updateOne"], async function (next) {
  try {
    if (this?._update?.$set.phone) {
      const userAlreadyExists = await user
        .findOne({
          phone: this?._update?.$set?.phone,
          _id: { $ne: this?._conditions?._id },
          isDelete: false,
        })
        .lean();
      if (userAlreadyExists) {
        throw new Error("User already exists with this phone number.");
      }
      let mobile = this?._update?.$set?.phone?.toString();
      for (let x of CODES) {
        if (mobile.startsWith(x)) {
          this.countryCode = x;
        }
      }
    }
    next();
  } catch (error) {
    next(error);
  }
});

// Generate and hash password token
userSchema.methods.getResetPasswordToken = function (invitation = false) {
  // Generate token
  const resetToken = crypto.randomBytes(20).toString("hex");

  // Hash token and set to resetPasswordToken field
  this.resetPasswordToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");

  // Set expire
  if (!invitation) {
    this.resetPasswordExpire = Date.now() + 10 * 60 * 1000;
  }

  return resetToken;
};

// get age of person
userSchema.virtual("age").get(function () {
  if (this.birthdate)
    return Math.floor(
      (Date.now() - this.birthdate.getTime()) / (1000 * 3600 * 24 * 365)
    );
});

const user = mongoose.models.user || mongoose.model("user", userSchema);

module.exports = user;
