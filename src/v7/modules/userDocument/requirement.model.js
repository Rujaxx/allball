const mongoose = require("mongoose");
const moment = require("moment");
const RequirementSetupModel = require("../userDocument/requirementType.model");

const requirementSchema = new mongoose.Schema(
  {
    profileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
      // default: null,
    },
    requirementTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "requirementSetup",
    },
    teamRoleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "teamRole",
      // default: null,
    },
    requirementBody: {
      type: String,
      default: "",
    },
    neededByDate: {
      type: Date,
    },
    attachment: {
      type: [String],
    },
    expirationDate: {
      //pre hook after 1 year from needed by
      type: Date,
    },
    uploadDate: {
      type: Date,
    },
    status: {
      type: String,
      enum: ["required", "optional", "submitted", "approved", "rejected"], // Enum values representing allowed roles
      default: "required", // Default value for the 'input type' field if not provided
    },
    signDate: {
      type: Date,
    },
    signBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "profile",
    },
    submittedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// indexes
requirementSchema.index({ profileId: -1 });
requirementSchema.index({ teamRoleId: -1 });
requirementSchema.index({ requirementTypeId: -1 });

// commented unique indexes
// requirementSchema.index(
//   {
//     profileId :1,requirementBody:1,requirementTypeId:1,createdAt:1,teamRoleId:1
//   },
//   { unique: true }
// );
// requirementSchema.index(
//   { profileId:1,teamRoleId:1,requirementBody:1,requirementTypeId:1 },
//   { unique: true }
// );

// pre-hooks
requirementSchema.pre("save", async function (next) {
  try {
    this.expirationDate = this.expirationDate
      ? this.expirationDate
      : moment().add(1, "y");

    let notificationTemplates = [
      "Requirement third reminder",
      "Requirement second reminder",
      "Requirement first reminder",
    ];
    let allNotificationTemplates = await NotificationTemplateModel.find({
      notificationTitle: { $in: notificationTemplates },
    });

    let defaultAAUType = await RequirementSetupModel.findOne({
      name: "AAU Number",
    }).select("_id");

    if (
      this?.requirementTypeId == defaultAAUType?._id?.toString() &&
      this?.requirementBody != ""
    ) {
      this.status = "submitted";
    }
    if (allNotificationTemplates.length > 0 && this.status == "required") {
      await NotificationModel.create({
        requirementId: this._id,
        profileId: this.profileId,
        teamRoleId: this.teamRoleId,
        notificationTemplate: allNotificationTemplates[0]._id,
        notificationTimestamp: new Date(),
      });

      await NotificationModel.create({
        requirementId: this._id,
        profileId: this.profileId,
        teamRoleId: this.teamRoleId,
        notificationTemplate: allNotificationTemplates[1]._id,
        notificationTimestamp: new Date(),
      });

      await NotificationModel.create({
        requirementId: this._id,
        profileId: this.profileId,
        teamRoleId: this.teamRoleId,
        notificationTemplate: allNotificationTemplates[2]._id,
        notificationTimestamp: new Date(),
      });
    }

    await onCreateRequirementReminder(this.profileId);
    return next();
  } catch (err) {
    return next(err);
  }
});

const requirement =
  mongoose.models.requirement ||
  mongoose.model("requirement", requirementSchema);

module.exports = requirement;

const NotificationModel = require("../notification/notification.model");
const NotificationTemplateModel = require("../notification/notificationTemplate");
const {
  onCreateRequirementReminder,
} = require("../../helpers/requirementReminder");
