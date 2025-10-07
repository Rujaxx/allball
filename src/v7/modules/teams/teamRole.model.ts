import mongoose, { Schema, InferSchemaType, HydratedDocument } from "mongoose";
import { CODES } from "../../config/constants";
const teamRolesSchema = new Schema(
  {
    profileId: {
      type: Schema.Types.ObjectId,
      ref: "profile",
      required: false,
      set: (v: string | Schema.Types.ObjectId) => (v === "" ? null : v),
    },
    name: {
      type: String,
      default: "",
    },
    mobileNumber: {
      type: String,
      trim: true,
    },
    countryCode: {
      type: String,
      trim: true,
      default: "",
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: "team",
    },
    role: {
      type: String,
      required: true,
      enum: [
        "programManager",
        "coach",
        "assistantCoach",
        "player",
        "guardian",
        "Referee",
        "StatManager",
        "ClockManager",
        "Scorekeeper",
        "ClockMgrs",
        "guestPlayer",
        "manager"
      ],
    },
    status: {
      type: String,
      // enum: ['Accepted', 'Declined', 'Pending'],
      default: "Pending",
    },
    AAUnumber: {
      type: String,
      default: "",
    },
    position: {
      type: String,
      default: "NA",
    },
    jersey: {
      type: String,
      default: "",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    calendarEventId: {
      type: Schema.Types.ObjectId,
      ref: "schedulegames",
    },
    orgInviteId: {
      type: Schema.Types.ObjectId,
      ref: "organizations",
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    mergedIntoId: {
      type: Schema.Types.ObjectId,
      ref: "teamRole",
      required: false,
      set: (v: string | Schema.Types.ObjectId) => (v === "" ? null : v),
    },
    mergeApprovedDate: {
      type: Date,
    },
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
    },
    inviteToAllBall: {
      type: Boolean,
      default: true,
    },
    isMemberAddedFromWeb: {
      type: Boolean,
      default: false,
    },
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
    dripCampaign: {
      dayEventIsCreated: {
        type: Boolean,
        default: false
      },
      dayPriorToEvent: {
        type: Boolean,
        default: false,
      },
      dayAfterFirstGame: {
        type: Boolean,
        default: false
      }
    },
    invitedByOrganization: {
      type: Schema.Types.ObjectId,
      ref: "organization",
      required: false,
    }
  },
  {
    timestamps: true,
  }
);

teamRolesSchema.pre("save", async function (next) {
  try {
    if(!this.role || this.role == null){
      throw new Error(
        "Team role required."
      );
    }
    if (this.role == "coach") {
      const coachExists = await TeamRoleModel
        .findOne({
          role: "coach",
          status: "Accepted",
          isDeleted: false,
          teamId: this.teamId,
        })
        .lean();
      if (coachExists) {
        throw new Error(
          "Team already has a coach,please select a different role."
        );
      }
    }
    if (this.status == "Accepted") {
      const checkIfDuplicate = await TeamRoleModel.findOne({
        name: this.name,
        role: this.role,
        mobileNumber: this.mobileNumber,
        teamId: this.teamId,
        isDeleted: false,
      });
      if (checkIfDuplicate) {
        throw new Error("Team role already exists with same name and role.");
      }
      await addMemberToGroupAccordingToRole({
        userId: this.profileId?.toString() as string,
        role: this.role as string,
        teamId: this.teamId?.toString() as string,
      });
    }

    //create notification reminder entry
    if (this.status == "Pending") {
      let firstReminderTemplate = await NotificationTemplateModel.findOne({
        notificationTitle: "24 hrs team pending invite reminder",
      });
      await NotificationModel.create({
        teamRoleId: this._id,
        notificationTemplate: firstReminderTemplate._id,
      });

      let secondReminderTemplate = await NotificationTemplateModel.findOne({
        notificationTitle: "48 hrs team pending invite reminder",
      });
      await NotificationModel.create({
        teamRoleId: this._id,
        notificationTemplate: secondReminderTemplate._id,
      });

      let thirdReminderTemplate = await NotificationTemplateModel.findOne({
        notificationTitle: "144 hrs team pending invite reminder",
      });
      await NotificationModel.create({
        teamRoleId: this._id,
        notificationTemplate: thirdReminderTemplate._id,
      });
    }

    if (this.mobileNumber) {
      let mobile = this.mobileNumber.toString();

      for (let x of CODES) {
        if (mobile.startsWith(x)) {
          this.countryCode = x;
        }
      }
    }
    if (this.role == "guestPlayer") {
      this.inviteToAllBall = false;
    }
    next();
  } catch (error: any) {
    next(error);
  }
});

export type TeamRole = HydratedDocument<InferSchemaType<typeof teamRolesSchema>>;

teamRolesSchema.pre<mongoose.UpdateQuery<TeamRole>>("updateOne", async function (next) {
  try {
    const originalInvite = await this.model.findOne(this._conditions).lean();
    // note : Role change will happen only after profile is created in most scenario (except assistant coach creation)
    // eslint-disable-next-line no-inner-declarations

    // delete requirements if status is declined and role is coach or player
    if (
      (this._update.$set.status == "Declined" &&
        originalInvite.role == "player") ||
      originalInvite.role == "coach"
    ) {
      if (originalInvite.teamRoleId && !originalInvite.profileId) {
        // for guest players
        await RequirementModel.deleteMany({
          teamRoleId: originalInvite.teamRoleId,
        });
      }
    }

    if (
      this._update.$set.role == "coach" &&
      this._update.$set.status == "Accepted"
    ) {
      const coachExists = await this.model
        .findOne({
          role: "coach",
          status: "Accepted",
          isDeleted: false,
          teamId: originalInvite.teamId,
        })
        .lean();
      if (coachExists) {
        throw new Error(
          "Team already has a coach,please select a different role."
        );
      } else {
        await this.model.updateMany(
          {
            role: "coach",
            status: "Pending",
            isDeleted: false,
            teamId: originalInvite.teamId,
          },
          { $set: { role: "assistantCoach" } }
        );
      }
    }

    // this is for role update
    if (
      this._update.$set.role &&
      this._update.$set.role != originalInvite.role &&
      originalInvite?.profileId
    )
      await groupChangeDueToRoleUpdate({
        teamId: originalInvite.teamId.toString(),
        memberId: originalInvite.profileId.toString(),
        oldRole: originalInvite.role,
        newRole: this._update.$set.role,
      });

    if (this._update?.$set?.mobileNumber) {
      let mobile = this._update?.$set?.mobileNumber.toString();

      for (let x of CODES) {
        if (mobile.startsWith(x)) {
          this.countryCode = x;
        }
      }
    }

    if (this._update.$set.status == "Accepted") {
      //move relations on profile if accepted team role has any relation, which not exists on profile
      if (
        originalInvite.relatedProfile &&
        originalInvite.relatedProfile.length > 0 &&
        this._update?.$set?.profileId
      ) {
        for (let relation of originalInvite.relatedProfile) {
          let relationObj = {
            _id: relation._id,
            relationship: relation.relationship,
          };

          // check if already relation exist
          let profileCheck = await ProfileModel.findOne({
            _id: this._update.$set.profileId,
            relatedProfile: { $elemMatch: { _id: relation._id } },
          });

          if(this._update.$set.profileId.toString() == relation._id.toString()){
            await this.model.findOneAndUpdate(
              {
                _id: originalInvite._id,
                "relatedProfile._id": this._update.$set.profileId,
              },
              {
                $pull: {
                  relatedProfile: { _id: this._update.$set.profileId }
                }
              }
            );
          }
                                //added to avoid relation with self profile
          if (!profileCheck && this._update.$set.profileId.toString() != relation._id.toString()) {
            await ProfileModel.findOneAndUpdate(
              {
                _id: this._update.$set.profileId,
              },
              {
                $push: {
                  relatedProfile: relationObj,
                },
              }
            );
          }
        }
      }

      if (
        originalInvite.relatedTeamRole.length > 0 &&
        this._update?.$set?.profileId
      ) {
        for (let relation of originalInvite.relatedTeamRole) {
          let relationObj = {
            _id: relation._id,
            relationship: relation.relationship,
          };
          // check if already relation exist
          let profileCheck = await ProfileModel.findOne({
            _id: this._update.$set.profileId,
            relatedTeamRole: { $elemMatch: { _id: relation._id } },
          });

          if (!profileCheck) {
            await ProfileModel.findOneAndUpdate(
              {
                _id: this._update.$set.profileId,
              },
              {
                $push: {
                  relatedTeamRole: relationObj,
                },
              }
            );
          }
        }
      }
    }

    next();
  } catch (error: any) {
    next(error);
  }
});

//this will work only if team exists and team has created 5 groups
teamRolesSchema.pre<mongoose.UpdateQuery<TeamRole>>("findOneAndUpdate", async function (next) {
  try {
    const originalInvite = await this.model.findOne(this._conditions).lean();
    if (
      (this._update.$set.status == "Declined" &&
        originalInvite?.role == "player") ||
      originalInvite?.role == "coach"
    ) {
      if (originalInvite.teamRoleId && !originalInvite.profileId) {
        // for guest players
        await RequirementModel.deleteMany({
          teamRoleId: originalInvite.teamRoleId,
        });
      }
    }

    if (this._conditions && this._conditions._id) {
      const originalInvite = await this.model.findById(this._conditions._id);
      if (
        this._update.$set.role == "coach" &&
        this._update.$set.status == "Accepted"
      ) {
        const coachExists = await this.model
          .findOne({
            role: "coach",
            status: "Accepted",
            isDeleted: false,
            teamId: originalInvite.teamId,
          })
          .lean();
        if (coachExists) {
          throw new Error(
            "Team already has a coach,please select a different role."
          );
        } else {
          await this.model.updateMany(
            {
              role: "coach",
              status: "Pending",
              isDeleted: false,
              teamId: originalInvite.teamId,
            },
            { $set: { role: "assistantCoach" } }
          );
        }
      }

      if (this._update.$set.status == "Accepted") {
        //check if related team role exist in profiles
        let allProfiles = await ProfileModel.find({
          _id: { $ne: this._update.$set?.profileId },
          "relatedTeamRole._id": {
            $in: this._conditions._id,
          },
        });

        if (allProfiles.length > 0) {
          for (let profile of allProfiles) {
            let relationObj = {
              _id: this._update.$set?.profileId,
              relationship: "Guardian",
            };
            if (this._update.$set.role == "player") {
              relationObj = {
                _id: this._update.$set?.profileId,
                relationship: "player",
              };
            }

            let relationCheck = await ProfileModel.findOne({
              relatedProfile: {
                $elemMatch: { _id: this._update.$set?.profileId },
              },
              _id: profile._id,
            });

            if(this._update.$set.profileId.toString() == profile._id.toString()){
              await this.model.findOneAndUpdate(
                {
                  _id: originalInvite._id,
                  "relatedProfile._id": this._update.$set.profileId,
                },
                {
                  $pull: {
                    relatedProfile: { _id: this._update.$set.profileId }
                  }
                }
              );
            }

            if (!relationCheck && this._update.$set?.profileId?.toString() != profile._id.toString()) {
              await ProfileModel.updateOne(
                {
                  _id: profile._id,
                },
                {
                  $push: {
                    relatedProfile: relationObj,
                  },
                }
              );
            }
          }
        }

        await addMemberToGroupAccordingToRole({
          userId: this._update.$set.profileId
            ? this._update.$set.profileId.toString()
            : "",
          role: this._update.$set.role,
          teamId: originalInvite.teamId.toString(),
        });

        //move relations on profile if accepted team role has any relation, which not exists on profile
        if (
          originalInvite.relatedProfile &&
          originalInvite.relatedProfile.length > 0 &&
          this._update?.$set?.profileId
        ) {
          for (let relation of originalInvite.relatedProfile) {
            let relationObj = {
              _id: relation._id,
              relationship: relation.relationship,
            };

            // check if already relation exist
            let profileCheck = await ProfileModel.findOne({
              _id: this._update.$set.profileId,
              relatedProfile: { $elemMatch: { _id: relation._id } },
            });

            if(this._update.$set.profileId.toString() == relation._id.toString()){
              await this.model.findOneAndUpdate(
                {
                  _id: originalInvite._id,
                  "relatedProfile._id": this._update.$set.profileId,
                },
                {
                  $pull: {
                    relatedProfile: { _id: this._update.$set.profileId }
                  }
                }
              );
            }

            if (!profileCheck && this._update.$set.profileId.toString() != relation._id.toString()) {
              await ProfileModel.findOneAndUpdate(
                {
                  _id: this._update.$set.profileId,
                },
                {
                  $push: {
                    relatedProfile: relationObj,
                  },
                }
              );
            }
          }
        }

        if (
          originalInvite.relatedTeamRole.length > 0 &&
          this._update?.$set?.profileId
        ) {
          for (let relation of originalInvite.relatedTeamRole) {
            let relationObj = {
              _id: relation._id,
              relationship: relation.relationship,
            };
            // check if already relation exist
            let profileCheck = await ProfileModel.findOne({
              _id: this._update.$set.profileId,
              relatedTeamRole: { $elemMatch: { _id: relation._id } },
            });

            if (!profileCheck) {
              await ProfileModel.findOneAndUpdate(
                {
                  _id: this._update.$set.profileId,
                },
                {
                  $push: {
                    relatedTeamRole: relationObj,
                  },
                }
              );
            }
          }
        }
      }
      // Check if the `isDeleted` key is being updated from false to true
      if (this._update.$set?.isDeleted == true) {
      // status accepted check is added as few of the pending profiles also has profileId attached
        if (originalInvite.profileId && originalInvite.status == "Accepted") {
          await leaveGroupAccordingToRole({
            _id:originalInvite._id.toString(),
            teamId: originalInvite.teamId.toString(),
            memberId: originalInvite.profileId.toString(),
            role: originalInvite.role,
          });
        }

        //delete team role id from all registered events players.
        await EventRegistrationModel.updateMany(
          { players: { $in: [originalInvite._id] } },
          { $pull: { players: originalInvite._id } }
        );
      }
      // this is for role update
      if (
        this._update.$set?.role &&
        this._update.$set?.role != originalInvite.role &&
        originalInvite.profileId
      ) {
        if (originalInvite.role == "guestPlayer") {
          originalInvite.profileId = this._update.$set.profileId;
        }
        if (originalInvite.profileId) {
          await groupChangeDueToRoleUpdate({
            teamId: originalInvite.teamId.toString(),
            memberId: originalInvite.profileId.toString(),
            oldRole: originalInvite.role,
            newRole: this._update.$set.role,
          });
        }
      }

      if (this._update?.$set?.mobileNumber) {
        let mobile = this._update?.$set?.mobileNumber.toString();

        for (let x of CODES) {
          if (mobile.startsWith(x)) {
            this.countryCode = x;
          }
        }
      }

      // Check if the role updated, if yes then delete required requirements, that was not in the scope as per new team role.
      if (
        originalInvite?.role == "player" &&
        this._update.$set.role &&
        this._update.$set.role == "coach"
      ) {
        let extraRequirements = await RequirementSetupModel.find({
          name: { $in: ["Birth Certificate", "Grade Verification"] },
          applicableRoles: { $in: [this._update.$set.role] },
        }).select(["_id", "name"]);

        if (extraRequirements?.length > 0) {
          let deleteRequirementIds = [];
          for (let requiremet of extraRequirements) {
            deleteRequirementIds.push(requiremet._id);
          }

          let checkIfPlayerRoleExistInTeams = await this.model.find({
            profileId: originalInvite?.profileId,
            role: "player",
            isDeleted: false,
            status: "Accepted",
            _id: { $ne: originalInvite._id },
            teamId: { $ne: originalInvite.teamId },
          });

          let allPlayerTeamRoles = [];
          if (checkIfPlayerRoleExistInTeams.length > 0) {
            for (let role of checkIfPlayerRoleExistInTeams) {
              allPlayerTeamRoles.push(role._id);
            }
          }

          let checkIfRequirementsCreatedWithThisTeamRoles =
            await RequirementModel.find({
              teamRoleId: { $in: allPlayerTeamRoles },
              requirementTypeId: { $in: deleteRequirementIds },
              status: "required",
            });

          if (checkIfRequirementsCreatedWithThisTeamRoles.length < 1) {
            await RequirementModel.deleteMany({
              $or: [
                {
                  teamRoleId: originalInvite._id,
                },
                {
                  profileId: originalInvite.profileId,
                },
              ],
              requirementTypeId: { $in: deleteRequirementIds },
              status: "required",
            });
          }
        }
      }
    }
    next();
  } catch (error: any) {
    next(error);
  }
});

const pullDeletedTeamRoleId = async (doc:{isDeleted: Boolean, teamId: string, _id: string, status:string, profileId: string, role:string}) => {
   //pull teamRoleId from related team
   if(doc.isDeleted){
    await TeamModel.findByIdAndUpdate(doc.teamId, {
      $pull: { teamMembers: doc._id },
    });
    //delete team role id from all registered events players.
    await EventRegistrationModel.updateMany(
      { players: { $in: [doc._id] } },
      { $pull: { players: doc._id } }
    );
    if(doc.status == "Accepted"){
      await leaveGroupAccordingToRole({
        _id:doc._id.toString(),
        teamId: doc.teamId.toString(),
        memberId: doc.profileId.toString(),
        role: doc.role,
      });
    }
  }
}
teamRolesSchema.post("updateOne", async function (doc) {
  if (doc && doc?._id) {
    await updateRequirements(doc._id);
  }
  pullDeletedTeamRoleId(doc);
});

teamRolesSchema.post("findOneAndUpdate", async function (doc) {
  if (doc && doc?._id) {
    await updateRequirements(doc._id);
  }
  pullDeletedTeamRoleId(doc);
});

teamRolesSchema.post("save", async function (doc) {
  if (doc && doc?._id) {
    await TeamModel.findByIdAndUpdate(doc.teamId, {
      $addToSet: { teamMembers: doc._id },
    });
  }
});
teamRolesSchema.index({ profileId: -1 });
teamRolesSchema.index({ teamId: -1 });
teamRolesSchema.index({ calendarEventId: -1 });
teamRolesSchema.index({ status: 1 });
teamRolesSchema.index({ isDeleted: 1 });
teamRolesSchema.index({ mobileNumber: -1 });
teamRolesSchema.index({ role: -1 });
teamRolesSchema.index({ mobileNumber: -1, status: 1, isDeleted: 1 });


const TeamRoleModel =
  mongoose.models.teamRole || mongoose.model("teamRole", teamRolesSchema);
export default TeamRoleModel;

import EventRegistrationModel from "../eventRegistration/eventRegistration.model";
import RequirementModel from "../userDocument/requirement.model";
import RequirementSetupModel from "../userDocument/requirementType.model";
import ProfileModel from "../profile/profile.modal";
import NotificationTemplateModel from "../notification/notificationTemplate";
import NotificationModel from "../notification/notification.model";
import TeamModel from "../teams/team.model";
import {
  addMemberToGroupAccordingToRole,
  leaveGroupAccordingToRole,
  groupChangeDueToRoleUpdate,
} from "../../helpers/cometChat.helper";
import {
  updateRequirements,
} from "../../helpers/updateRequirements.helper";
