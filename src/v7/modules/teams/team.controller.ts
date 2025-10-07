import { isValidObjectId, Types, PipelineStage } from "mongoose";
import mongoose from "mongoose";
import { sendResponse } from "../../helpers/requestHandler.helper";
import TeamModel from "./team.model";
import EventRegistration from "../eventRegistration/eventRegistration.model";
import EventModel from "../event/event.model";
import DivisionModel from "../division/division.model";
import TeamRoleModel from "./teamRole.model";
import AccountModel from "../userAuth/user.model";
import ProfileModel from "../profile/profile.modal";
import LeaderboardModel from "../leaderboard/leaderboard.model";
import FcmNotification from "../../helpers/fcmNotification";
import coachEventInvite from "../coachEvent/coachEventInvitation.model";
import GameInvite from "../coachEvent/gameEventInvitation.model";
import CoachEvent from "../coachEvent/coachEvent.model";
import ScheduleGamesModel from "../schedulegames/schedulegames.model";
import StaffEventInvite from "../staff/eventInvite.model";
import StaffInvite from "../staff/staffInvite.model";
import StaffLevelModel from "../staff/staff.model";
import UserModel from "../userAuth/user.model";
import TeamRequirementModel from "../userDocument/teamRequirement.model";
import RequirementSetupModel from "../userDocument/requirementType.model";
import { utcToZonedTime } from "date-fns-tz";
import moment from "moment";
import {
  updateRequirements,
  createOrupdatemostRecentAAU,
  updateRequirementsOfATeam,
  updateProfileOnTeamInviteRequirements,
} from "../../helpers/updateRequirements.helper";
import {
  checkMinParticipationEvent,
  checkMaxParticipationEvent,
} from "../../helpers/checkParticipationEvent";
import {
  USER_ROLES,
  USER_ROLES_VALUE,
  GAME_STAFF_USER_ROLES,
  DEFAULT_TIMEZONE_OBJECT,
} from "../../config/constants";
import TEAM_DATA from "../../seeder/team.seeder";
import { sendSms } from "../../utils/twilio.util";
import { STATIC_TEAM_HOOP_DATA } from "../../config/constants";
import { AUDIENCE_TYPE, PERMISSIONS_ORDER } from "../../config/constants";
import { validateMongoObjectId } from "../../validationSchema/rules";
import ChatGroup from "../chatGroups/chatGroups.model";
import { generateJwt } from "../../helpers/jwt.helper";
import {
  updateRoleInCoachEvent,
  updateRoleInGameEvent,
} from "../../helpers/sendCoachEventInvitations";

import { relatedProfiles } from "../../helpers/relatedProfiles";
import { getLeaderboardPoints } from "../../../common/leaderboard/leaderboard.helper";
import {
  createGroup,
  addMemberToGroup,
  removeMemberFromGroup,
} from "../../helpers/cometChat.helper";
import { createAllInvitationsForTeamInvite } from "../../helpers/createGameInvitations";
import { updateProfileId } from "../../helpers/updateProfileId.helper";
import NCATeam from "./ncaStaticTeam.model";
import NBATeam from "./nbaStaticTeam.model";
import { addAward } from "../../helpers/fan.helper";
import {
  checkIfAlreadyExists,
  updateStatusFromDeclinedToPending,
  getProfileIdsOfATeamRoleWise,
} from "../../helpers/team.helper";

import logger from "../../../../app-config/utills/winston.util";
import { sendTeamInviteMsg } from "../../helpers/sendTeamInvite.helper";

import { registerProfileToAllTeamOrganizations } from "../../helpers/profileOrgRegistration.helper";
import { NextFunction, Response } from "express";
import { ValidatedRequest } from "../../routes";
import { cloneTeam } from "./cloneTeam";
import { generateInviteCode } from "../../helpers/inviteCode.helper";
import { relatedProfileTeamRolesFilterStage } from "../../../common/modules/userDetails/userDetails-helper";
import {
  getTeamRolesToSendPN,
  getSportData,
  getProfileTeamIds,
  getTeamRoleStatsDetailsLookup,
  getTeamCoachLastName,
} from "../../../common/modules/teams/team-helpers";
import { capitalizeFirstLetter } from "../../../common/helpers/string-utils";
import OrganizationModel from "../organization/organization.model";

import { sendPaymentVerificationEmail} from "../../../common/modules/eventRegistration/eventRegistration.helper"

import {
  indexById,
} from "../../../common/helpers/dict-utils";

/**
 * @method seederSaveTeamData
 * @description Save event into application
 * @returns {Object}
 */
export const seederSaveTeamData = async () => {
  try {
    const teamData = await TeamModel.countDocuments();
    if (teamData == 0) {
      await TeamModel.create(TEAM_DATA);
    }
  } catch (error: any) {
    throw new Error(error.message || "Something went wrong");
  }
};

/**
 * Description: get roles for accept team invitation
 * @param {} req
 * @param {*} res
 * @param {*} next
 */
export const getUserRoles = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (req.query.type == "gameStaff") {
      return sendResponse(
        res,
        true,
        200,
        "Roles fetched successfully.",
        GAME_STAFF_USER_ROLES
      );
    }
    return sendResponse(
      res,
      true,
      200,
      "Roles fetched successfully.",
      USER_ROLES
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

function randomString(length: number, chars: string) {
  let result = "";
  for (let i = length; i > 0; --i)
    result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}
/**
 * Description: Create team into the application
 * @param {name, primaryTeamColor, secondaryTeamColor, tertiaryTeamColor} req
 * @param {*} res
 * @param {*} next
 */
export const teamCreate = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    req.validated.createdBy = req.user.id;
    req.validated.teamJoinCode = await generateInviteCode("team");
    let userId = req.body.selectedProfileId
      ? req.body.selectedProfileId
      : req.user.id;
    const team = await TeamModel.create(req.validated);
    if (team && req.body.myRole) {
      // creating self entry in team for given role if not then make default coach
      let obj = {
        profileId: userId,
        mobileNumber: req.user.phone,
        teamId: team._id,
        status: "Accepted",
        role: req.body.myRole,
        name: req.body.selectedProfileName
          ? req.body.selectedProfileName
          : req.user.firstName,
        createdBy: req.user.id,
      };
      let teamInvite = await TeamRoleModel.create(obj);
      await TeamModel.findByIdAndUpdate(team._id, {
        $addToSet: { teamMembers: teamInvite._id },
      });

      await ProfileModel.findByIdAndUpdate(userId, {
        $addToSet: {
          teamRoles: teamInvite._id,
        },
      });
    }
    return sendResponse(res, true, 200, "Team created successfully.", team);
  } catch (error) {
    logger.error(`team.controller.teamCreate: internal error`, {
      error,
    });
    next(error);
  }
};

export const teamClone = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    req.validated.createdBy = req.user.id;
    req.validated.teamJoinCode = await generateInviteCode("team");
    let userId = req.body.selectedProfileId
      ? req.body.selectedProfileId
      : req.user.id;
    const now = new Date()
    if (req.body.shouldTeamDeactivate) {
      await TeamModel.findByIdAndUpdate(req.body.cloneFromTeamId, {
        $set: {
          deactivatedAt: now,
        },
        $push:{
          activationDeactivationHistory:{
            activityDate: now,
            status: "Deactivated",
            profileId: req.user.id
          }
        }
      });
    }

    if (req.body.shouldCloneTeamPhotos) {
      const teamGallery = await TeamModel.findById(
        req.body.cloneFromTeamId
      ).select(["galleryImages"]);
      req.validated.galleryImages = teamGallery.galleryImages;
    }

    const team = await TeamModel.create(req.validated);
    if (team) {
      await cloneTeam(
        userId,
        req.body.cloneFromTeamId,
        team,
        req.body.cloneTeamRoles,
        req.body.shouldCloneLibrary
      );
    }
    const newTeam = await TeamModel.findOne({ _id: team._id });
    return sendResponse(res, true, 200, "Team cloned successfully.", newTeam);
  } catch (error) {
    logger.error(`team.controller.teamCLone: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: getInvitedTeamMembers
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const getInvitedTeamMembers = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.teamId);
    const team = await TeamModel.findOne({ _id: req.query.teamId })
      .lean()
      .select(["name", "logo"]);
    if (!team) {
      {
        return sendResponse(res, false, 422, "Team not found.");
      }
    }
    const invitaions = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new Types.ObjectId(req.query.teamId as string),
          isDeleted: false,
          role: { $ne: "guestPlayer" },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "user",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
                  {
                    $project: {
                      phone: 1,
                    },
                  },
                ],
              },
            },
            { $unwind: { path: "$accountData" } },
            {
              $project: {
                _id: 1,
                firstName: 1,
                name: {
                  $concat: ["$firstName", " ", "$lastName"],
                },
                profileImage: 1,
                phone: "$accountData.phone",
              },
            },
          ],
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          inviteToAllBall: { $ifNull: ["$inviteToAllBall", true] },
          name: { $ifNull: ["$user.name", "$name"] },
          profileImage: { $ifNull: ["$user.profileImage", ""] },
          role: { $ifNull: ["$role", ""] },
          mobileNumber: { $ifNull: ["$user.phone", "$mobileNumber"] },
          status: { $ifNull: ["$status", ""] },
          memberId: { $ifNull: ["$profileId", ""] },
        },
      },
    ]);
    let counts = await TeamRoleModel.countDocuments({
      teamId: req.query.teamId,
      isDeleted: false,
    });
    return sendResponse(
      res,
      true,
      200,
      "Team invited members fetched successfully.",
      invitaions,
      counts
    );
  } catch (error) {
    logger.error(`team.controller.getInvitedTeamMembers: internal error`, {
      error,
    });
    next(error);
  }
};

// added function to auto add profile to team, profile selected from profile selected view
async function autoAddProfile(InviteId: string, teamId: string) {
  await TeamModel.findOneAndUpdate(
    { _id: teamId },
    { $addToSet: { teamMembers: InviteId } }
  );

  return true;
}

async function staffLevelEntry(organizationId: string, userId: string) {
  try {
    const checkStaffLevelEntryExist = await StaffLevelModel.findOne({
      user: userId,
      organizationid: organizationId,
    }).lean();

    if (!checkStaffLevelEntryExist) {
      await StaffLevelModel.create({
        user: userId,
        type: "referee",
        organizationid: organizationId,
      });
    }
  } catch (err) {
    logger.error(`team.controller.staffLevelEntry: internal error`, {
      err,
    });
    return err;
  }
}

async function inviteMembers(req: ValidatedRequest, next: NextFunction) {
  try {
    let team = await TeamModel.findOne({ _id: req.body.teamID }).lean();
    let user = await ProfileModel.findById(req.user.id).lean();
    let newMembers = [];
    // changing names to upper case for text messages
    if (user.firstName)
      user.firstName =
        user.firstName.charAt(0).toUpperCase() + user.firstName.slice(1);
    if (user.lastName)
      user.lastName =
        user.lastName.charAt(0).toUpperCase() + user.lastName.slice(1);

    let failedMobileNumbers = [];
    let memberIds = [];
    let successProfiles = [];
    let failedProfiles = [];
    let checkSelfProfileAdded = false;
    let selfProfileName = "";
    let orgInviteName = "";
    if (req.body.orgInviteId) {
      const organization = await OrganizationModel.findById(req.body.orgInviteId)
      if (organization) {
        orgInviteName = organization.nameOfOrganization
      }
    }
    if (req.body.members.length > 0) {
      for (let i of req.body.members) {
        if (i.profilesSelected != "false") {
          let selectedProfileId = i.mobileNumber;
          let checkExistInvite = await TeamRoleModel.findOne({
            profileId: selectedProfileId,
            role: i.role,
            teamId: req.body.teamID,
            isDeleted: false,
            $or: [{ status: "Pending" }, { status: "Accepted" }],
          }).lean();

          if (!checkExistInvite) {
            let hasPermissionToCreateNewTeamRole = false;
            if (PERMISSIONS_ORDER.includes(i.role)) {
              let permissionCheck = await checkTeamRolePermissions(
                null,
                i.role,
                selectedProfileId,
                req.body.teamID,
                PERMISSIONS_ORDER,
                next
              );

              if (permissionCheck?.status == true) {
                hasPermissionToCreateNewTeamRole = true;
              }

              if (permissionCheck?.status == "teamRoleUpdated") {
                let myNewProfile = await ProfileModel.findById(
                  selectedProfileId
                )
                  .lean()
                  .select(["firstName", "lastName"]);
                checkSelfProfileAdded = true;
                selfProfileName =
                  myNewProfile.firstName + " " + myNewProfile.lastName;
              }
            } else {
              hasPermissionToCreateNewTeamRole = true;
            }
            if (hasPermissionToCreateNewTeamRole) {
              let obj = {
                profileId: selectedProfileId,
                name: i.name,
                role: i.role,
                AAUnumber: i.AAUnumber,
                mobileNumber: req.user.phone,
                countryCode: i.countryCode ? i.countryCode : "",
                inviteToAllBall: i.inviteToAllBall ? i.inviteToAllBall : true,
                teamId: req.body.teamID,
                createdBy: user._id,
                status: "Accepted",
              } as any;
              if (req.body.orgInviteId) {
                obj.invitedByOrganization = new mongoose.Types.ObjectId(req.body.orgInviteId);
              }

              let checkIfDuplicate = await checkIfAlreadyExists({
                name: i.name,
                role: i.role,
                mobileNumber: req.user.phone,
                teamId: req.body.teamID,
              });
              if (!checkIfDuplicate) {
                let teamInviteResult = await TeamRoleModel.create(obj);

                //update profile with new team role
                let myNewProfile = await ProfileModel.findByIdAndUpdate(
                  selectedProfileId,
                  {
                    $push: {
                      teamRoles: teamInviteResult._id,
                    },
                  }
                );
                await TeamModel.findByIdAndUpdate(team._id, {
                  $addToSet: { teamMembers: teamInviteResult._id },
                });
                //memberIds
                memberIds.push({
                  profileId: selectedProfileId,
                  role: i.role,
                  teamInvite: teamInviteResult._id,
                });
                // auto add function calling
                await autoAddProfile(teamInviteResult._id, req.body.teamID);

                let successProfile = {
                  userId: selectedProfileId,
                  teamId: req.body.teamID,
                  role: i.role,
                };
                successProfiles.push(successProfile);

                checkSelfProfileAdded = true;
                selfProfileName =
                  myNewProfile.firstName + " " + myNewProfile.lastName;
                if (i.role == "Referee") {
                  await staffLevelEntry(team.organizationid, selectedProfileId);
                }
              } else if (
                checkIfDuplicate &&
                checkIfDuplicate?.status == "Declined"
              ) {
                const profileIdIsValid = isValidObjectId(selectedProfileId) 
                await updateStatusFromDeclinedToPending({
                  id: checkIfDuplicate._id,
                  name: i.name,
                  isMemberAddedFromWeb: i.isMemberAddedFromWeb || false,
                  status : profileIdIsValid ? "Accepted" : "Pending",
                  profileId: profileIdIsValid ?  selectedProfileId : null
                });

                //On Declined invite we are deleting all games RSVP's
                memberIds.push({
                  profileId: profileIdIsValid ? selectedProfileId :  "",
                  role: i.role,
                  teamInvite: checkIfDuplicate._id,
                });
              } else {
                failedProfiles.push(i.mobileNumber);
              }
            } else {
              failedProfiles.push(i.mobileNumber);
            }
          } else {
            if (checkExistInvite.status == "Pending") {
              let name = user.firstName + " " + user.lastName;
              if (req.body.orgInviteId) {
                name = orgInviteName
              }
              await sendTeamInviteMsg(
                name,
                team.name,
                checkExistInvite.mobileNumber,
                "Invite team module, when invitation is pending and again invite come to join same team",
                req.route.path,
                checkExistInvite.name
              );
            }

            if (i.role == "Referee") {
              await staffLevelEntry(team.organizationid, selectedProfileId);
            }
            failedProfiles.push(selectedProfileId);
          }
        } else {
          if (i.mobileNumber == "") {
            let obj = {
              name: i.name,
              role: i.role,
              mobileNumber: i.mobileNumber,
              countryCode: i.countryCode ? i.countryCode : "",
              inviteToAllBall: i.inviteToAllBall,
              AAUnumber: i.AAUnumber,
              teamId: req.body.teamID,
              createdBy: user._id,
            } as any;
            if (req.body.orgInviteId) {
              obj.invitedByOrganization = new mongoose.Types.ObjectId(req.body.orgInviteId);
            }
            let checkIfSameName = await TeamRoleModel.findOne({
              name: i.name,
              role: i.role,
              mobileNumber: i.mobileNumber,
              teamId: req.body.teamID,
            }).lean();
            if (!checkIfSameName) {
              let teamRole = await TeamRoleModel.create(obj);
              i._id = teamRole._id;
              newMembers.push(i);
              if (req.route.path == "/updateRostersAAU") {
                await createOrupdatemostRecentAAU({
                  userId: teamRole._id,
                  newAAU: i.AAUnumber,
                });
              }
              memberIds.push({
                profileId: "",
                role: i.role,
                teamInvite: teamRole._id,
              });
            }
          } else {
            let reg = /^\+(\d{2}|\d{1}|\d{3})?\d{10}$/.test(i.mobileNumber);
            if (reg) {
              let obj = {
                name: i.name,
                role: i.role,
                mobileNumber: i.mobileNumber,
                countryCode: i.countryCode ? i.countryCode : "",
                inviteToAllBall: i.inviteToAllBall,
                isMemberAddedFromWeb: i.isMemberAddedFromWeb || false,
                AAUnumber: i.AAUnumber,
                teamId: req.body.teamID,
                createdBy: user._id,
              } as any;
              if (req.body.orgInviteId) {
                obj.invitedByOrganization = new mongoose.Types.ObjectId(req.body.orgInviteId);
              }

              let checkIfDuplicate = await checkIfAlreadyExists({
                name: i.name,
                role: i.role,
                mobileNumber: i.mobileNumber,
                teamId: req.body.teamID,
              });

              if (!checkIfDuplicate) {
                let teamInviteResult = await TeamRoleModel.create(obj);
                i._id = teamInviteResult._id;
                newMembers.push(i);
                //send invitation to mobile number
                if (i?.inviteToAllBall == true) {
                  let name = user.firstName + " " + user.lastName;
                  if (req.body.orgInviteId) {
                    name = orgInviteName
                  }
                  await sendTeamInviteMsg(
                    name,
                    team.name,
                    i.mobileNumber,
                    "Invite team module, partial entry done on this phone number and invite sended",
                    req.route.path,
                    obj.name
                  );
                }
                memberIds.push({
                  profileId: "",
                  role: i.role,
                  teamInvite: teamInviteResult._id,
                });
                if (req.route.path == "/updateRostersAAU") {
                  await createOrupdatemostRecentAAU({
                    userId: teamInviteResult._id,
                    newAAU: i.AAUnumber,
                  });
                }
              } else if (
                checkIfDuplicate &&
                checkIfDuplicate?.status == "Declined"
              ) {
                await updateStatusFromDeclinedToPending({
                  id: checkIfDuplicate._id,
                  name: i.name,
                  isMemberAddedFromWeb: i.isMemberAddedFromWeb || false,
                });

                //On Declined invite we are deleting all games RSVP's
                memberIds.push({
                  profileId: "",
                  role: i.role,
                  teamInvite: checkIfDuplicate._id,
                });
              } else {
                failedMobileNumbers.push(i.mobileNumber);
              }
            } else {
              failedMobileNumbers.push(i.mobileNumber);
            }
          }
        }
      }
    }
    let obj = {
      failedMobileNumbers,
      failedProfiles,
      successProfiles,
      checkSelfProfileAdded,
      selfProfileName,
      newMembers,
    };
    await createAllInvitationsForTeamInvite(req, req.body.teamID, memberIds);
    return obj;
  } catch (err) {
    logger.error(`team.controller.inviteMembers: internal error`, {
      err,
    });
    next(err);
  }
}

/**
 * Description: Send Sms & PN for pending team members invitation
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const sendSmsToPendingTeamMembers = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let role;
    if (req.body.role == "supportingCast")
      role = ["guardian", "programManager"];
    else role = [req.body.role];
    //team exists
    const getTeam = await TeamModel.findById(req.body.teamId)
      .lean()
      .select(["name"]);
    if (!getTeam) {
      return sendResponse(res, false, 400, "Team not found.");
    }

    // login user exist in team
    let checkUserExist = await TeamRoleModel.findOne({
      teamId: req.body.teamId,
      profileId: req.user.id,
      isDeleted: false,
    })
      .lean()
      .select(["_id"]);
    if (!checkUserExist) {
      return sendResponse(res, false, 400, "You have already left the team.");
    }

    let getTeamMembers = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new mongoose.Types.ObjectId(req.body.teamId),
          status: "Pending",
          role: { $in: role },
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "mobileNumber",
          foreignField: "phone",
          as: "userData",
          pipeline: [
            {
              $match: {
                status: "active",
                isAuthorised: true,
                isDelete: false,
              },
            },
            {
              $lookup: {
                from: "notificationpreferences",
                localField: "_id",
                foreignField: "accountId",
                as: "setting",
                pipeline: [
                  {
                    $addFields: {
                      preferenceSetting: {
                        $filter: {
                          input: "$notificationPreferences",
                          as: "setting",
                          cond: {
                            $eq: ["$$setting.pnType", "invitation"],
                          },
                        },
                      },
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$setting",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                fcmToken: 1,
                preferenceSetting: {
                  $ifNull: ["$setting.preferenceSetting", []],
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$userData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          preferenceSetting: { $ifNull: ["$userData.preferenceSetting", []] },
          fcmToken: { $ifNull: ["$userData.fcmToken", null] },
          teamId: 1,
          profileId: 1,
          mobileNumber: 1,
          createdBy: 1,
        },
      },
    ]);

    //Get Team Coach
    let getTeamCoachResponse = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new Types.ObjectId(req.body.teamId),
          role: { $in: ["coach", "programManager", "assistantCoach"] }, //added 3 roles because this users has permissions to click on bell icon FE
          status: "Accepted",
          isDeleted: false,
        },
      },
      {
        $project: {
          profileId: 1,
          role: 1,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "user",
        },
      },
      {
        $unwind: {
          path: "$user",
          preserveNullAndEmptyArrays: true,
        },
      },
    ]);
    let getTeamCoach: any = getTeamCoachResponse[0];
    if (!getTeamCoach) {
      getTeamCoach = {
        user: {
          firstName: req.user.name.split(" ")[0],
          lastName: req.user.name.split(" ")[1],
        },
      };
    }
    //send sms and pn for all pending team invites
    let notificationSendedTokens: string[] = [];
    let notificationSendedPhone: string[] = [];
    for (let member of getTeamMembers) {
      //PN
      if (
        (member.fcmToken &&
          !notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length < 1) ||
        (member.fcmToken &&
          !notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length > 0 &&
          member.preferenceSetting[0].isActive)
      ) {
        const text = `${capitalizeFirstLetter(
          getTeamCoach.user.firstName
        )} ${capitalizeFirstLetter(
          getTeamCoach.user.lastName
        )} has invited you to join Team ${getTeam.name} on the All Ball App.`;
        FcmNotification(text, [member.fcmToken], {
          url: `allball://invitation/teamInvite`,
          pnType: "invitation",
          inviteType: "teamInvite",
          teamId: member.teamId.toString(),
        });
        notificationSendedTokens.push(member.fcmToken);
      }

      //sms
      if (
        member.mobileNumber &&
        !notificationSendedPhone.includes(member.mobileNumber)
      ) {
        await sendTeamInviteMsg(
          getTeamCoach.user.firstName + " " + getTeamCoach.user.lastName,
          getTeam.name,
          member.mobileNumber,
          "SendSmsAndPN API for all team pending invite",
          req.route.path,
          member.name
        );
        notificationSendedPhone.push(member.mobileNumber);
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "SMS sent successfully to all pending team members."
    );
  } catch (error) {
    logger.error(
      `team.controller.sendSmsToPendingTeamMembers: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};
/**
 * Description: team members invitation
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const inviteTeamMembers = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    //check if API call is from web?
    if(req.apiRequestFrom == "web"){
      req.user.id = req.defaultProfileId;
    }
    // send invite to all members invited in team
    const team = await TeamModel.findOne({ _id: req.body.teamID }).lean();
    if (!team) {
      return sendResponse(res, false, 422, "Team not found.");
    }

    if (req.body.members < 1) {
      return sendResponse(
        res,
        false,
        422,
        "Members required to send invitation."
      );
    }

    let result = await inviteMembers(req, next);

    if (result?.checkSelfProfileAdded == true) {
      return sendResponse(
        res,
        true,
        200,
        `Congratulations, ${result.selfProfileName} has been added to the team!`,
        {
          failedMobileNumbers: result?.failedMobileNumbers,
          failedProfiles: result?.failedProfiles,
          successProfiles: result?.successProfiles,
        }
      );
    } else {
      if (req.body.members?.length == 1) {
        let inviteData = req.body.members[0];

        if (inviteData?.inviteToAllBall) {
          return sendResponse(res, true, 200, "Team Member invites sent.", {
            failedMobileNumbers: result?.failedMobileNumbers,
            failedProfiles: result?.failedProfiles,
            successProfiles: result?.successProfiles,
          });
        }

        return sendResponse(res, true, 200, "Profile added to the team.", {
          failedMobileNumbers: result?.failedMobileNumbers,
          failedProfiles: result?.failedProfiles,
          successProfiles: result?.successProfiles,
        });
      }
      return sendResponse(
        res,
        true,
        200,
        "Members invited in team successfully.",
        {
          failedMobileNumbers: result?.failedMobileNumbers,
          failedProfiles: result?.failedProfiles,
          successProfiles: result?.successProfiles,
        }
      );
    }
  } catch (error) {
    logger.error(`team.controller.inviteTeamMembers: internal error`, {
      error,
    });
    next(error);
  }
};

async function getKidProfileInvitations(arrayOfKidsPhoneNumber: Array<string>) {
  let kidsInvitation = (await TeamRoleModel.aggregate([
    {
      $match: {
        $expr: {
          $and: [
            { $in: ["$mobileNumber", arrayOfKidsPhoneNumber] },
            { $eq: ["$status", "Pending"] },
            { $eq: ["$isDeleted", false] },
          ],
        },
      },
    },
    ...invitationDetails(),
  ])) as PipelineStage[];

  return kidsInvitation;
}

const invitationDetails = () => {
  return [
    {
      $lookup: {
        from: "teams",
        localField: "teamId",
        foreignField: "_id",
        as: "teamId",
        pipeline: [
          {
            $lookup: {
              from: "teamroles",
              localField: "_id",
              foreignField: "teamId",
              as: "acceptedTeamMembers",
              pipeline: [
                {
                  $match: {
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
                {
                  $project: {
                    teamId: 1,
                    profileId: 1,
                    role: 1,
                  },
                },
              ],
            },
          },
          {
            $lookup: {
              from: "organizations",
              localField: "organizationid",
              foreignField: "_id",
              as: "orgData",
              pipeline: [
                {
                  $project: {
                    nameOfOrganization: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$orgData",
              preserveNullAndEmptyArrays: true,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$teamId",
      },
    },
    {
      $lookup: {
        from: "organizations",
        localField: "invitedByOrganization",
        foreignField: "_id",
        as: "organization"
      }
    },
    {
      $unwind: {
        path: "$organization",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $lookup: {
        from: "profiles",
        localField: "createdBy",
        foreignField: "_id",
        as: "createdBy",
        pipeline: [
          {
            $project: {
              name: {
                $concat: ["$firstName", " ", "$lastName"],
              },
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: "$createdBy",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: { //Override the createdBy name with the org name if it exists
        "createdBy.name": {
          $ifNull: [
            "$organization.nameOfOrganization",
            "$createdBy.name"
          ]
        }
      }
    },
    {
      $project: {
        _id: 1,
        name: 1,
        mobileNumber: 1,
        teamId: 1,
        createdBy: 1,
        role: {
          $cond: {
            if: {
              $eq: ["$role", "guestPlayer"],
            },
            then: "player",
            else: "$role",
          },
        },
        status: 1,
        countryCode: 1,
        position: 1,
        jersey: 1,
        isDeleted: 1,
        createdAt: 1,
        updatedAt: 1,
        relatedProfile: 1,
        relatedTeamRole: 1,
      },
    },
    {
      $sort: {
        createdAt: -1,
      },
    },
  ] as PipelineStage[];
};
/**
 * Description: team's invitation
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const getAllTeamInvitations = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    let myInvitaions = await TeamRoleModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              { $eq: ["$mobileNumber", req.user.phone] },
              { $eq: ["$status", "Pending"] },
              { $eq: ["$isDeleted", false] },
            ],
          },
        },
      },
      ...invitationDetails(),
      { $skip: skipData },
      { $limit: limit },
    ]);

    const kidsPhoneNumber: Array<string> = [];
    let kidProfileDetails: any[] = [];
    if (req.query.getMyChildInvites && req.query.getMyChildInvites == "yes") {
      let profileKidsPhoneNumber = await ProfileModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(req.user.id),
          },
        },
        relatedProfileTeamRolesFilterStage({
          $ne: ["$$profile.relationship", "Guardian"],
        }),
        {
          $lookup: {
            from: "profiles",
            localField: "relatedProfiles._id",
            foreignField: "_id",
            as: "allKidsData",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $match: {
                        isAuthorised: true,
                        phone: { $ne: "" },
                      },
                    },
                    {
                      $project: {
                        phone: 1,
                        countryCode: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  phone: "$accountData.phone",
                  countryCode: "$accountData.countryCode",
                },
              },
            ],
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "relatedTeamRoles._id",
            foreignField: "_id",
            as: "allPendingKidsData",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                },
              },
              {
                $project: {
                  mobileNumber: 1,
                },
              },
            ],
          },
        },
      ]);
      if (profileKidsPhoneNumber[0].allKidsData.length > 0) {
        for (let kid of profileKidsPhoneNumber[0].allKidsData) {
          if (
            !kidsPhoneNumber.includes(kid.phone) &&
            kid.phone != req.user.phone
          ) {
            kidsPhoneNumber.push(kid.phone);
          }
        }
      }

      if (profileKidsPhoneNumber[0].allPendingKidsData.length > 0) {
        for (let kid of profileKidsPhoneNumber[0].allPendingKidsData) {
          if (
            !kidsPhoneNumber.includes(kid.mobileNumber) &&
            kid.mobileNumber != req.user.phone
          ) {
            kidsPhoneNumber.push(kid.mobileNumber);
          }
        }
      }

      kidProfileDetails = await getKidProfileInvitations(kidsPhoneNumber);
    }
    let counts = await TeamRoleModel.aggregate([
      {
        $match: {
          $expr: {
            $and: [
              { $eq: ["$mobileNumber", req.user.phone] },
              { $eq: ["$status", "Pending"] },
              { $eq: ["$isDeleted", false] },
            ],
          },
        },
      },
    ]);
    let invitaions: any[] = [...kidProfileDetails, ...myInvitaions];
    for (let i of invitaions) {
      let role;
      role = i.role;
      if (i.role == "assistantCoach") {
        role = "Assistant coach";
      }
      if (i.role == "programManager") {
        role = "Program manager";
      }
      if (i.role == "coach") {
        role = "Coach";
      }
      if (i.role == "guardian") {
        role = "Guardian";
      }
      if (i.role == "ClockManager") {
        role = "Clock manager";
      }
      if (i.role == "guestPlayer") {
        role = "Guest player";
      }
      i.teamId.title = `${i.name} is invited as a ${role} on the ${i.teamId.name} team!`;

      if (i.name == "") {
        i.teamId.title = `You're invited as a ${role} on the ${i.teamId.name} team!`;
      }

      if (i.teamId.organizationAdded == true) {
        i.teamId.title = `You're invited to work as a ${role} by the ${capitalizeFirstLetter(
          i.teamId.orgData.nameOfOrganization
        )} organization!`;
      }
    }

    // giving staff event invites coming from web app
    let date = new Date();
    let updatedDate: string | Date = utcToZonedTime(
      date,
      req.headers.timezone as string
    );
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate = updatedDate + " " + req.headers.offset;
    updatedDate = new Date(updatedDate).toISOString();
    //Get logged in user Account
    let profileData = await ProfileModel.findById(req.user.id)
      .lean()
      .select(["accountId"]);
    let staffInvites = await StaffEventInvite.aggregate([
      {
        $lookup: {
          from: "profiles",
          localField: "staffId",
          foreignField: "_id",
          as: "profileData",
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    "$accountId",
                    new Types.ObjectId(profileData.accountId),
                  ],
                },
              },
            },
          ],
        },
      },
      { $match: { profileData: { $ne: [] } } },
      {
        $lookup: {
          from: "events",
          let: {
            eventId: "$eventId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$_id", "$$eventId"],
                    },
                    {
                      $gte: ["$endDateTimezone", new Date(updatedDate)],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                name: 1,
                logo: 1,
                eventType: 1,
                startDate: "$startDateTimezone",
                endDate: "$endDateTimezone",
                locationDesc: 1,
                eventShortDescription: 1,
                registrationDeadline: 1,
                registrationOpenDateTimezone: 1,
                registrationDeadlineTimezone: 1,
                registrationOpenDate: 1,
                gender: 1,
                participation: 1,
                address: 1,
                city: 1,
                state: 1,
                format: 1,
              },
            },
          ],
          as: "gameData",
        },
      },
      { $match: { gameData: { $ne: [] } } },
      {
        $unwind: {
          path: "$gameData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "invitedBy",
          foreignField: "_id",
          as: "sendBy",
          pipeline: [
            {
              $project: {
                firstName: 1,
                lastName: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$sendBy",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          registrationOpenDate: "$gameData.registrationOpenDateTimezone",
          registrationDeadline: "$gameData.registrationDeadlineTimezone",
        },
      },
      {
        $project: {
          _id: 1,
          eventId: 1,
          staffId: 1,
          registrationOpenDate: 1,
          registrationDeadline: 1,
          date: "$gameData.startDate",
          status: {
            $cond: {
              //added condition to give same status as team invitations
              if: {
                $eq: ["$rsvp", "invited"],
              },
              then: "Pending",
              else: {
                $cond: {
                  if: {
                    $eq: ["$rsvp", "registered"],
                  },
                  then: "Accepted",
                  else: "Declined",
                },
              },
            },
          },
          sendBy: { $ifNull: ["$sendBy", {}] },
          gameData: 1,
        },
      },
      {
        $project: {
          _id: 1,
          eventId: 1,
          staffId: 1,
          date: 1,
          registrationCheck: {
            $cond: {
              if: {
                $or: [
                  {
                    $gt: ["$registrationOpenDate", new Date(updatedDate)],
                  },
                  {
                    $lt: ["$registrationDeadline", new Date(updatedDate)],
                  },
                ],
              },
              then: false,
              else: true,
            },
          },
          status: 1,
          sendBy: 1,
          gameData: 1,
        },
      },
      {
        $sort: {
          date: 1,
        },
      },
    ]);

    await Promise.all(
      staffInvites?.map(async (result) => {
        if (result.gameData.participation) {
          let minRangeEvent = await checkMinParticipationEvent(result.gameData);
          let maxRangeEvent = await checkMaxParticipationEvent(result.gameData);
          result.gameData.participation.minRange = minRangeEvent;
          result.gameData.participation.maxRange = maxRangeEvent;
        }
      })
    );

    let obj = {
      teamInvitaions: invitaions,
      staffInvites: staffInvites,
    };
    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Team's invitations fetched successfully.",
        totalRecords: counts.length,
        data: obj,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Team's invitations fetched successfully.",
      obj,
      counts.length
    );
  } catch (error) {
    logger.error(`team.controller.getAllTeamInvitations: internal error`, {
      error,
    });
  }
};

const checkTeamRolePermissions = async (
  newTeamRoleInvite: { _id: string } | null,
  role: string,
  profileId: any,
  teamId: any,
  PERMISSIONS_ORDER: string | any[],
  next: NextFunction
) => {
  try {
    //check if profile already has team role
    let profileTeamRole = await TeamRoleModel.findOne({
      teamId: teamId,
      profileId: profileId,
      status: "Accepted",
      isDeleted: false,
    }).lean();

    if (!profileTeamRole) {
      return {
        status: true,
      };
    }

    //if profile exist in team with player role
    if (profileTeamRole.role == "player" && role != "player") {
      let checkNonPlayerRoleExist = await TeamRoleModel.findOne({
        _id: { $ne: profileTeamRole._id },
        role: { $ne: "player" },
        teamId: teamId,
        profileId: profileId,
        status: "Accepted",
        isDeleted: false,
      }).lean();

      if (!checkNonPlayerRoleExist) {
        return {
          status: true,
        };
      }
      //if existing team role has low priority than new
      if (
        PERMISSIONS_ORDER.indexOf(checkNonPlayerRoleExist.role) >
        PERMISSIONS_ORDER.indexOf(role)
      ) {
        //update the new role on existing low priority team role
        let updatedRole = await TeamRoleModel.findByIdAndUpdate(
          checkNonPlayerRoleExist._id,
          {
            $set: {
              role: role,
            },
          },
          { new: true }
        );

        await GameInvite.updateMany(
          {
            teamInvite: checkNonPlayerRoleExist._id,
          },
          {
            $set: {
              role: role,
            },
          }
        );
        await coachEventInvite.updateMany(
          {
            teamInvite: checkNonPlayerRoleExist._id,
          },
          {
            $set: {
              role: role,
            },
          }
        );

        //delete the original invite
        await TeamRoleModel.findByIdAndUpdate(newTeamRoleInvite?._id, {
          $set: {
            isDeleted: true,
          },
        });

        return {
          status: "teamRoleUpdated",
          updatedRole: updatedRole,
        };
      } else {
        //delete new one
        await TeamRoleModel.findByIdAndUpdate(newTeamRoleInvite?._id, {
          $set: {
            isDeleted: true,
          },
        });

        return {
          status: false,
          existingTeamRole: checkNonPlayerRoleExist,
        };
      }
    }

    if (profileTeamRole.role != "player" && role != "player") {
      //if existing team role has low priority than new
      if (
        PERMISSIONS_ORDER.indexOf(profileTeamRole.role) >
        PERMISSIONS_ORDER.indexOf(role)
      ) {
        //update the new role on existing low priority team role
        let updatedRole = await TeamRoleModel.findByIdAndUpdate(
          profileTeamRole._id,
          {
            $set: {
              role: role,
            },
          },
          { new: true }
        );

        await GameInvite.updateMany(
          {
            teamInvite: profileTeamRole._id,
          },
          {
            $set: {
              role: role,
            },
          }
        );
        await coachEventInvite.updateMany(
          {
            teamInvite: profileTeamRole._id,
          },
          {
            $set: {
              role: role,
            },
          }
        );

        //delete the origional invite
        await TeamRoleModel.findByIdAndUpdate(newTeamRoleInvite?._id, {
          $set: {
            isDeleted: true,
          },
        });
        return {
          status: "teamRoleUpdated",
          updatedRole: updatedRole,
        };
      } else {
        //delete the origional invite
        await TeamRoleModel.findByIdAndUpdate(newTeamRoleInvite?._id, {
          $set: {
            isDeleted: true,
          },
        });

        return {
          status: false,
          existingTeamRole: profileTeamRole,
        };
      }
    }

    return {
      status: true,
    };
  } catch (err) {
    logger.error(`team.controller.checkTeamRolePermissions: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * Description: accept team invitation
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

export const acceptTeamInvitations = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!USER_ROLES_VALUE.includes(req.body.role)) {
      return sendResponse(res, false, 422, "Invalid user role.");
    }
    //When user clicked on add me on new invite flow
    if (req.body.type == "newTeamRole") {
      if (!req.body.teamId) {
        return sendResponse(res, false, 422, "Team id required.");
      }
      let profile = await ProfileModel.findById(req.body.selectedProfileId)
        .populate([{ path: "accountId", select: ["phone", "countryCode"] }])
        .lean();
      if (!profile) {
        return sendResponse(res, false, 404, "Selected profile not found.");
      }
      let newTeamRole = await TeamRoleModel.create({
        profileId: req.body.selectedProfileId,
        mobileNumber: req.body.updatedPhoneNumber
          ? req.body.updatedPhoneNumber
          : profile?.accountId.phone,
        countryCode: profile?.accountId.countryCode,
        name: profile.firstName,
        role: req.body.role,
        teamId: req.body.teamId,
      });
      if (newTeamRole) {
        //update existing invitation id to new, in add me flow
        req.body.invitationId = newTeamRole._id;
      } else {
        return sendResponse(res, false, 422, "Team role not created.");
      }
    }

    await validateMongoObjectId(req.body.invitationId);

    let team = await TeamRoleModel.findById(req.body.invitationId).lean();
    if (!team) {
      return sendResponse(res, false, 404, "Invitation not found.");
    }

    if (team.status == "Accepted") {
      return sendResponse(res, false, 422, "Invitation already accepted.");
    }
    //check if in team coach role already exist
    if (req.body.role == "coach") {
      let checkIfCoachExist = await TeamRoleModel.findOne({
        role: req.body.role,
        status: "Accepted",
        isDeleted: false,
        teamId: team.teamId,
      }).lean();

      if (checkIfCoachExist) {
        return sendResponse(
          res,
          false,
          422,
          "The team already has a coach assigned. Please select a different role."
        );
      }
    }


    let checkSameUser = await TeamRoleModel.findOne({
      //added this to avoid to accept same team by same member;
      profileId: req.body.selectedProfileId,
      mobileNumber: req.body.updatedPhoneNumber
        ? req.body.updatedPhoneNumber
        : team.mobileNumber,
      teamId: team.teamId,
      role: req.body.role,
      status: "Accepted",
      isDeleted: false,
    }).lean();

    //if same profile accept duplicate team role then soft delete the new one.
    if (checkSameUser) {
      await TeamRoleModel.findByIdAndUpdate(req.body.invitationId, {
        $set: {
          isDeleted: true,
        },
      });

      //check if any relations selected, if yes then create relation with existing team role
      if (req.body.relatedProfiles && req.body.relatedProfiles.length > 0) {
        //to create relations on related profiles
        await relatedProfiles(req, checkSameUser);
      }

      await coachEventInvite.deleteMany({
        teamInvite: req.body.invitationId,
      });

      await GameInvite.deleteMany({
        teamInvite: req.body.invitationId,
      });
      return sendResponse(
        res,
        true,
        200,
        "Team invitation accepted successfully.",
        checkSameUser
      );
    }

    if (PERMISSIONS_ORDER.includes(req.body.role)) {
      let permissionCheck = await checkTeamRolePermissions(
        team,
        req.body.role,
        req.body.selectedProfileId,
        team.teamId,
        PERMISSIONS_ORDER,
        next
      );

      if (permissionCheck?.status == false) {
        //to create relations on related profiles
        await relatedProfiles(req, permissionCheck?.existingTeamRole);
        return sendResponse(
          res,
          false,
          422,
          "Your profile is already on the team. Ask your Coach/Program Manager to edit your role for you. Or, you may change your role inside of your profile."
        );
      }

      if (permissionCheck?.status == "teamRoleUpdated") {
        //to create relations on related profiles
        await relatedProfiles(req, permissionCheck?.updatedRole);
        return sendResponse(
          res,
          true,
          200,
          "Team invitation accepted successfully.",
          permissionCheck?.updatedRole
        );
      }
    }

    //check if accepting invitation role is same as invitation send, if not create new invitation
    let aceptedInvitaion;
    if (
      team.role == req.body.role ||
      (team.role == "guestPlayer" && req.body.role == "player")
    ) {
      aceptedInvitaion = await TeamRoleModel.findByIdAndUpdate(
        req.body.invitationId,
        {
          $set: {
            profileId: req.body.selectedProfileId,
            status: "Accepted",
            mobileNumber: req.body.updatedPhoneNumber
              ? req.body.updatedPhoneNumber
              : team.mobileNumber,
            inviteToAllBall: true,
            role: req.body.role,
          },
        },
        { new: true }
      );
      if (team.role == "guestPlayer") {
        await TeamRoleModel.findByIdAndUpdate(
          req.body.invitationId,
          {
            $unset: {
              calendarEventId: "",
            },
          },
          { new: true }
        );
      }
    } else {
      await TeamRoleModel.findByIdAndUpdate(
        req.body.invitationId,
        {
          $unset: {
            profileId: "",
          },
        },
        { new: true }
      );

      let obj = {
        profileId: req.body.selectedProfileId,
        name: team.name,
        role: req.body.role,
        status: "Accepted",
        mobileNumber: req.body.updatedPhoneNumber
          ? req.body.updatedPhoneNumber
          : team.mobileNumber,
        teamId: team.teamId,
        createdBy: team.createdBy,
      };

      let checkIfDuplicate = await checkIfAlreadyExists({
        name: team.name,
        role: req.body.role,
        mobileNumber: team.mobileNumber,
        teamId: team.teamId,
      });
      if (checkIfDuplicate) {
        return sendResponse(
          res,
          false,
          422,
          "Team role already exists with same name and role"
        );
      }
      aceptedInvitaion = await TeamRoleModel.create(obj);

      //create new coach practice event/game event invite, which are created from aceepted team
      let profileIds = [];
      profileIds.push({
        profileId: req.body.selectedProfileId,
        role: req.body.role,
        teamInvite: aceptedInvitaion._id,
      });

      await createAllInvitationsForTeamInvite(req, team.teamId, profileIds);

      //remove profileId from existing practice/game type events invite to remove same entry
      await coachEventInvite.updateMany(
        {
          teamInvite: team._id,
          recipient: req.body.selectedProfileId,
        },
        {
          $unset: {
            recipient: "",
          },
        }
      );

      await GameInvite.updateMany(
        {
          teamInvite: team._id,
          recipient: req.body.selectedProfileId,
        },
        {
          $unset: {
            recipient: "",
          },
        }
      );
    }

    //to update profile id in all RSVP's which is created from accepted team role
    await updateProfileId(aceptedInvitaion._id, req.body.selectedProfileId);

    //update profile with new team role
    await ProfileModel.findByIdAndUpdate(req.body.selectedProfileId, {
      $push: {
        teamRoles: aceptedInvitaion._id,
      },
    });
    await TeamModel.findByIdAndUpdate(req.body.teamID, {
      $addToSet: { teamMembers: aceptedInvitaion._id },
    });
    req.body.invitationId = aceptedInvitaion._id;

    if (req.body.role == "Referee") {
      let orgTeam = await TeamModel.findById(team.teamId).lean();
      await staffLevelEntry(orgTeam.organizationid, req.body.selectedProfileId);
    }

    //to create relations on relatated profiles
    await relatedProfiles(req, aceptedInvitaion);

    // update role in RSVP coach event & game event
    await updateRoleInCoachEvent(req.body.role, team, req);
    await updateRoleInGameEvent(req.body.role, team, req);

    // Register this profile to any organizations related to this team's events
    await registerProfileToAllTeamOrganizations(req.body.selectedProfileId, req.body.teamId);
    await updateProfileOnTeamInviteRequirements(req.body.selectedProfileId, aceptedInvitaion._id);
    return sendResponse(
      res,
      true,
      200,
      "Team invitation accepted successfully.",
      aceptedInvitaion
    );
  } catch (error) {
    logger.error(`team.controller.acceptTeamInvitations: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: reject team invitation
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const rejectTeamInvitations = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // console.log("Inside reject Team Invitations");
    const invitation = await TeamRoleModel.findById(
      req.body.invitationId
    ).lean();
    if (!invitation) {
      return sendResponse(res, false, 404, "Invitation not found.");
    }

    let rejectedInvitaion = await TeamRoleModel.findOneAndUpdate(
      { _id: req.body.invitationId },
      {
        $set: {
          profileId: req.user.id,
          status: "Declined",
          mobileNumber: req.user.phone,
        },
      },
      { new: true }
    );

    //check if declined invite, is for org team
    let team = await TeamModel.findById(rejectedInvitaion.teamId).lean();
    if (team.organizationAdded == true) {
      //delete staff invite entry, to allow next time to invite
      await StaffInvite.findOneAndUpdate(
        {
          phone: req.user.phone,
          invitedOrganizationId: team.organizationid,
        },
        {
          $set: {
            isDeleted: true,
          },
        }
      );

      //find event invite related to rejected org
      let allEventInvite = await StaffEventInvite.aggregate([
        {
          $match: {
            staffId: new Types.ObjectId(req.user.id),
          },
        },
        {
          $lookup: {
            from: "events",
            localField: "eventId",
            foreignField: "_id",
            as: "eventData",
            pipeline: [
              {
                $match: {
                  organizationid: new Types.ObjectId(team.organizationid),
                },
              },
              {
                $project: {
                  _id: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$eventData",
            preserveNullAndEmptyArrays: false,
          },
        },
      ]);

      if (allEventInvite.length > 0) {
        let inviteIds = [];
        for (let invite of allEventInvite) {
          inviteIds.push(invite._id);
        }

        await StaffEventInvite.updateMany(
          { _id: { $in: inviteIds } },
          {
            $set: {
              rsvp: "rejected",
            },
          }
        );
      }
    }

    await GameInvite.deleteMany({
      teamInvite: invitation._id,
    });

    await coachEventInvite.deleteMany({
      teamInvite: invitation._id,
    });
    await updateRequirements(req.body.invitationId);
    return sendResponse(
      res,
      true,
      200,
      "Team invitation rejected successfully.",
      rejectedInvitaion
    );
  } catch (error) {
    logger.error(`team.controller.rejectTeamInvitations: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: get all teams
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const getAllTeams = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let query;

    query = TeamModel.find({ isDelete: "false", status: "active" })
      .lean()
      .populate("coaches players");

    // Sort
    if (req.query.sort) {
      const sortBy = (req.query.sort as string).split(",").join(" ");
      query = query.sort(sortBy);
    } else {
      query = query.sort("-createdAt");
    }

    //search by title query
    if (req.query.name != null && req.query.name != "") {
      query = query.regex("name", new RegExp(req.query.name as string, "i"));
    }

    //search by division query
    if (req.query.divisionId != null && req.query.divisionId != "") {
      query = query.regex(
        "divisionId",
        new RegExp(req.query.divisionId as string, "i")
      );
    }

    //search by event query
    if (req.query.eventId != null && req.query.eventId != "") {
      query = query.regex(
        "eventId",
        new RegExp(req.query.eventId as string, "i")
      );
    }

    // Pagination
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 500;
    const startIndex = (page - 1) * limit;
    const total = await TeamModel.countDocuments();

    query = query.skip(startIndex).limit(limit);

    // Executing query
    const teams = await query;

    return sendResponse(
      res,
      true,
      200,
      "Teams found successfully.",
      teams,
      total
    );
  } catch (error) {
    logger.error(`team.controller.getAllTeams: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: get team by id
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const getTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team id is required.");
    }
    await validateMongoObjectId(req.query.teamId);
    let team = await TeamModel.aggregate([
      {
        $match: {
          isDelete: false,
          _id: new Types.ObjectId(req.query.teamId as string),
        },
      },
      ...getTeamRoleStatsDetailsLookup(
        ["player"],
        "playerDetails",
        req.query.teamId
      ),
      ...getTeamRoleStatsDetailsLookup(
        ["coach", "assistantCoach"],
        "coachDetails",
        req.query.teamId
      ),
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $ne: ["$role", "coach"],
                    },
                    {
                      $ne: ["$role", "assistantCoach"],
                    },
                    {
                      $ne: ["$role", "player"],
                    },
                    {
                      $eq: ["$status", "Accepted"],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $project: {
                      _id: 1,
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                      name: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                invitationId: "$_id",
                _id: "$profileData._id",
                firstName: { $ifNull: ["$profileData.firstName", "$name"] },
                lastName: { $ifNull: ["$profileData.lastName", "$name"] },
                profileImage: "$profileData.profileImage",
                name: { $ifNull: ["$profileData.name", "$name"] },
              },
            },
            {
              $lookup: {
                from: "teamroles",
                let: {
                  profileId: "$_id",
                },
                localField: "_id",
                foreignField: "profileId",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: [
                              "$teamId",
                              new Types.ObjectId(req.query.teamId as string),
                            ],
                          },
                          {
                            $eq: ["$profileId", "$$profileId"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      _id: 0,
                      role: 1,
                      position: 1,
                      jersey: 1,
                    },
                  },
                ],
                as: "userInviteData",
              },
            },
            {
              $unwind: {
                path: "$userInviteData",
              },
            },
          ],
          as: "supportingCastDetails",
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$_id",
          },
          localField: "_id",
          foreignField: "teamId",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    //giving new array as a guestPlayers
                    {
                      $ne: ["$role", "guestPlayer"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                let: {
                  profile: "$profileId",
                  teamId: "$$teamId",
                  name: "$name",
                },
                foreignField:"_id",
                localField:"profileId",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$_id", "$$profile"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "requirements",
                      let: {
                        userID: "$_id",
                        teamId: "$$teamId",
                      },
                      foreignField:"profileId",
                      localField:"_id",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $eq: ["$profileId", "$$userID"],
                                },
                                {
                                  $eq: ["$status", "required"],
                                },
                              ],
                            },
                          },
                        },
                        {
                          $addFields: {
                            teamID: "$$teamId",
                          },
                        },
                        {
                          $lookup: {
                            from: "eventregistrations",
                            let: { requirementTypeId: "$requirementTypeId" },
                            localField: "teamID",
                            foreignField: "team",
                            as: "teamDocumentType",
                            pipeline: [
                              {
                                $lookup: {
                                  from: "events",
                                  localField: "event",
                                  foreignField: "_id",
                                  as: "eventData",
                                  pipeline: [
                                    {
                                      $match: {
                                        $expr: {
                                          $in: [
                                            "$$requirementTypeId",
                                            "$requirement.requirementSetupId",
                                          ],
                                        },
                                      },
                                    },
                                  ],
                                },
                              },
                              {
                                $unwind: {
                                  path: "$eventData",
                                  preserveNullAndEmptyArrays: false,
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$teamDocumentType",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $lookup: {
                            from: "requirementsetups",
                            localField: "requirementTypeId",
                            foreignField: "_id",
                            as: "documentType",
                          },
                        },
                        {
                          $unwind: {
                            path: "$documentType",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $sort: {
                            createdAt: -1,
                          },
                        },
                      ],
                      as: "userRequirements",
                    },
                  },
                  {
                    $lookup: {
                      from: "teamroles",
                      let: {
                        teamId: "$$teamId",
                      },
                      localField: "_id",
                      foreignField: "profileId",
                      as: "getEmptyJerseyNo",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                { $eq: ["$status", "Accepted"] },
                                { $eq: ["$isDeleted", false] },
                                { $eq: ["$jersey", ""] },
                                { $eq: ["$role", "player"] },
                                { $eq: ["$teamId", "$$teamId"] },
                              ],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $addFields: {
                      lengthOfGetEmptyJerseyNo: { $size: "$getEmptyJerseyNo" },
                    },
                  },
                  {
                    $addFields: {
                      isEmptyJerseyNo: {
                        $cond: {
                          if: { $gt: ["$lengthOfGetEmptyJerseyNo", 0] },
                          then: true,
                          else: false,
                        },
                      },
                    },
                  },
                  {
                    $addFields: {
                      jerseyPerferences: {
                        $ifNull: [
                          { $arrayElemAt: ["$jerseyPerferences", 0] },
                          {},
                        ],
                      },
                    },
                  },
                  {
                    $addFields: {
                      isEmptyJerseyPreferences: {
                        $cond: {
                          if: {
                            $eq: ["$jerseyPerferences", {}],
                          },
                          then: true,
                          else: {
                            $cond: {
                              if: {
                                $or: [
                                  {
                                    $eq: ["$jerseyPerferences.shirtSize", ""],
                                  },
                                  {
                                    $eq: ["$jerseyPerferences.waistSize", ""],
                                  },
                                  {
                                    $eq: [
                                      "$jerseyPerferences.jerseyNumberPerferences",
                                      [],
                                    ],
                                  },
                                ],
                              },
                              then: true,
                              else: false,
                            },
                          },
                        },
                      },
                    },
                  },
                  {
                    $addFields: {
                      isProfilePending: {
                        $cond: {
                          if: {
                            $or: [
                              // { // commented bcs https://app.asana.com/0/1204622053070498/1206386322361685
                              //   $eq: ["$isEmptyJerseyPreferences", true],
                              // },
                              {
                                $eq: ["$isEmptyJerseyNo", true],
                              },
                            ],
                          },
                          then: true,
                          else: false,
                        },
                      },
                    },
                  },
                  {
                    $project: {
                      firstName: { $ifNull: ["$firstName", "$$name"] },
                      lastName: { $ifNull: ["$lastName", ""] },
                      profileImage: 1,
                      name: { $ifNull: ["$name", "$$name"] },
                      userRequirements: 1,
                      isProfilePending: 1,
                      relatedTeamRole: {
                        $filter: {
                          input: "$relatedTeamRole",
                          as: "profile",
                          cond: {
                            $eq: ["$$profile.relationship", "Guardian"],
                          },
                        },
                      },
                      relatedProfile: {
                        $filter: {
                          input: "$relatedProfile",
                          as: "profile",
                          cond: {
                            $eq: ["$$profile.relationship", "Guardian"],
                          },
                        },
                      },
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "teamroles",
                localField: "userData.relatedTeamRole._id",
                foreignField: "_id",
                as: "relatedTeamRole",
                pipeline: [
                  {
                    $match: {
                      isDeleted: false,
                      profileId: { $exists: false },
                    },
                  },
                  {
                    $project: {
                      _id: 1,
                      relationship: "Guardian",
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "userData.relatedProfile._id",
                foreignField: "_id",
                as: "relatedProfile",
                pipeline: [
                  {
                    $match: {
                      isDelete: false,
                    },
                  },
                  {
                    $project: {
                      _id: 1,
                      relationship: "Guardian",
                    },
                  },
                ],
              },
            },
            {
              $lookup: {
                from: "requirements",
                let: {
                  teamRoleID: "$_id",
                },
                foreignField:"teamRoleId",
                localField:"_id",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$teamRoleId", "$$teamRoleID"],
                          },
                          {
                            $eq: ["$status", "required"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "documentType",
                    },
                  },
                  {
                    $unwind: {
                      path: "$documentType",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
                as: "teamRoleRequirements",
              },
            },
            {
              $addFields: {
                pendingRequirements: {
                  $ifNull: [
                    "$userData.userRequirements",
                    "$teamRoleRequirements",
                  ],
                },
                thirtyDayCheck: {
                  $dateDiff: {
                    startDate: {
                      $arrayElemAt: ["$userData.userRequirements.createdAt", 0],
                    },
                    endDate: new Date(),
                    unit: "day",
                  },
                },
              },
            },
            {
              $addFields: {
                pendingRequirementsCount: {
                  $size: "$pendingRequirements",
                },
                thirtyDayCheck: {
                  $dateDiff: {
                    startDate: {
                      $arrayElemAt: ["$userData.userRequirements.createdAt", 0],
                    },
                    endDate: new Date(),
                    unit: "day",
                  },
                },
              },
            },
            {
              $project: {
                result: {
                  $cond: {
                    //added condition if profile is temporary then give name from team invite table else from user table
                    if: {
                      $eq: ["$role", "guestPlayer"],
                    },
                    then: {
                      firstName: {
                        $ifNull: ["$name", ""],
                      },
                      inviteToAllBall: {
                        $ifNull: ["$inviteToAllBall", false],
                      },
                      inviteName: {
                        $ifNull: ["$name", ""],
                      },
                      lastName: {
                        $ifNull: ["", ""],
                      },
                      profileImage: {
                        $ifNull: ["", ""],
                      },
                      role: {
                        $ifNull: ["$role", ""],
                      },
                      status: {
                        $ifNull: ["$status", ""],
                      },
                      position: {
                        $ifNull: ["$position", ""],
                      },
                      jersey: {
                        $ifNull: ["$jersey", ""],
                      },
                      phone: "$mobileNumber",
                      countryCode: { $ifNull: ["$countryCode", ""] },
                      userId: "$_id",
                      name: {
                        $ifNull: ["$name", ""],
                      },
                      invitationId: "$_id",
                      createdAt: "$createdAt",
                      thirtyDayCheck: "$thirtyDayCheck",
                      isRequirementPending: {
                        $cond: {
                          if: {
                            $gt: ["$pendingRequirementsCount", 0],
                          },
                          then: {
                            $cond: {
                              if: {
                                $gt: ["$thirtyDayCheck", 30],
                              },
                              then: false,
                              else: true,
                            },
                          },
                          else: false,
                        },
                      },
                      isProfilePending: true, // for guest players this will always be true
                    },
                    else: {
                      userData: 1,
                      firstName: {
                        $ifNull: ["$userData.firstName", "$name"],
                      },
                      inviteToAllBall: {
                        $ifNull: ["$inviteToAllBall", false],
                      },
                      inviteName: {
                        $ifNull: ["$name", ""],
                      },
                      lastName: {
                        $ifNull: ["$userData.lastName", ""],
                      },
                      relatedProfile: {
                        $ifNull: ["$relatedProfile", []],
                      },
                      relatedTeamRole: {
                        $ifNull: ["$relatedTeamRole", []],
                      },
                      profileImage: {
                        $ifNull: ["$userData.profileImage", ""],
                      },
                      role: {
                        $ifNull: ["$role", ""],
                      },
                      status: {
                        $ifNull: ["$status", ""],
                      },
                      position: {
                        $ifNull: ["$position", ""],
                      },
                      jersey: {
                        $ifNull: ["$jersey", ""],
                      },
                      phone: "$mobileNumber",
                      countryCode: { $ifNull: ["$countryCode", ""] },
                      userId: "$userData._id",
                      invitationId: "$_id",
                      name: {
                        $ifNull: ["$userData.lastName", "$name"],
                      },
                      thirtyDayCheck: "$thirtyDayCheck",
                      isRequirementPending: {
                        $cond: {
                          if: {
                            $gt: ["$pendingRequirementsCount", 0],
                          },
                          then: {
                            $cond: {
                              if: {
                                $gt: ["$thirtyDayCheck", 30],
                              },
                              then: false,
                              else: true,
                            },
                          },
                          else: false,
                        },
                      },
                      isProfilePending: "$userData.isProfilePending",
                      createdAt: "$createdAt",
                    },
                  },
                },
              },
            },
            {
              $project: {
                firstName: "$result.firstName",
                lastName: "$result.lastName",
                profileImage: "$result.profileImage",
                relatedProfile: "$result.relatedProfile",
                inviteName: "$result.inviteName",
                relatedTeamRole: "$result.relatedTeamRole",
                role: "$result.role",
                status: "$result.status",
                position: "$result.position",
                jersey: "$result.jersey",
                phone: "$result.phone",
                countryCode: "$result.countryCode",
                userId: "$result.userId",
                name: "$result.name",
                inviteToAllBall: "$result.inviteToAllBall",
                invitationId: "$result.invitationId",
                createdAt: "$result.createdAt",
                isRequirementPending: "$result.isRequirementPending",
                thirtyDayCheck: "$result.thirtyDayCheck",
                profileMissing: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$result.isRequirementPending", true] },
                        { $eq: ["$result.role", "player"] },
                      ],
                    },
                    true,
                    {
                      $cond: [
                        { $eq: ["$result.role", "player"] },
                        { $ifNull: ["$result.isProfilePending", false] },
                        false,
                      ],
                    },
                  ],
                },
              },
            },
          ],
          as: "allMembers",
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$_id",
          },
          localField: "_id",
          foreignField: "teamId",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: ["$role", "guestPlayer"],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                let: {
                  profile: "$profileId",
                  name: "$name",
                },
                localField: "profileId",
                foreignField: "_id",
                pipeline: [
                  {
                    $project: {
                      firstName: { $ifNull: ["$firstName", "$$name"] },
                      lastName: { $ifNull: ["$lastName", ""] },
                      profileImage: 1,
                      name: { $ifNull: ["$name", "$$name"] },
                      relatedProfile: 1,
                      relatedTeamRole: 1,
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                firstName: { $ifNull: ["$userData.firstName", "$name"] },
                lastName: { $ifNull: ["$userData.lastName", ""] },
                profileImage: { $ifNull: ["$userData.profileImage", ""] },
                relatedProfile: { $ifNull: ["$userData.relatedProfile", []] },
                relatedTeamRole: { $ifNull: ["$userData.relatedTeamRole", []] },
                role: 1,
                status: 1,
                position: 1,
                jersey: 1,
                phone: "$mobileNumber",
                countryCode: { $ifNull: ["$countryCode", ""] },
                userId: { $ifNull: ["$userData._id", ""] },
                name: { $ifNull: ["$userData.name", "$name"] },
                invitationId: "$_id",
                inviteToAllBall: { $ifNull: ["$inviteToAllBall", false] },
                createdAt: { $ifNull: ["$createdAt", ""] },
              },
            },
          ],
          as: "guestPlayers",
        },
      },
      ...getSportData(),
      {
        $lookup:{
          from:"profiles",
          localField:"createdBy",
          foreignField:"_id",
          as : "createdByData"
        }
      },
      {
        $project: {
          name: 1,
          logo: 1,
          colorCode: 1,
          createdBy: 1,
          createdByName : {$ifNull:[{$first:"$createdByData.name"},""]},
          createdAt:1,
          deactivatedAt: { $ifNull: ["$deactivatedAt", ""] },
          primaryTeamColor: 1,
          secondaryTeamColor: 1,
          tertiaryTeamColor: 1,
          teamJoinCode: { $ifNull: ["$teamJoinCode", ""] },
          nameOfVenue: 1,
          clubName: 1,
          address: 1,
          city: 1,
          state: 1,
          zip: 1,
          location: 1,
          teamNameOnJersey: 1,
          teamNameOnTournaments: 1,
          playerDetails: 1,
          coachDetails: 1,
          supportingCastDetails: 1,
          allMembers: 1,
          guestPlayers: 1,
          organizationAdded: 1,
          organizationid: 1,
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          localSchoolName: 1,
          teamType: 1,
          teamTypeLocationName: 1,
          sportData: { $ifNull: ["$sportData", {}] },
          activationDeactivationHistory:{$ifNull:["$activationDeactivationHistory",[]]}
        },
      },
    ]);

    if (team.length < 1) {
      await ProfileModel.updateOne(
        { _id: req.user.id },
        {
          $set: {
            selectedTeam: "634e48d4c5dbb6dd91d01775",
          },
        }
      );
      return sendResponse(res, false, 404, "Team not found.");
    }
    let teamData:any = JSON.parse(JSON.stringify(team[0]))
    const profileIds = teamData?.activationDeactivationHistory.map((x:any) => x.profileId);
    const profilesData = await ProfileModel.find({_id:{$in:profileIds}}).lean()
    const profileById = indexById(profilesData)
    teamData.activationDeactivationHistory = teamData.activationDeactivationHistory.map((item:any) => {
      item.name = profileById[item.profileId.toString()]?.name ?? ""
      return item
    })
    //updated selected team Id in user
    interface MyQueryParams {
      changeSelectedTeam?: string | boolean; // Define your expected types for query params
      // Add other query parameters here if needed
    }
    let changeSelectedTeam = true;
    const queryParams = req.query as MyQueryParams;
    if (
      (queryParams.hasOwnProperty("changeSelectedTeam") &&
        queryParams.changeSelectedTeam == false) ||
      queryParams.changeSelectedTeam == "false"
    ) {
      changeSelectedTeam = false;
    }
    if (changeSelectedTeam) {
      await ProfileModel.updateOne(
        { _id: req.user.id },
        {
          $set: {
            selectedTeam: req.query.teamId,
          },
        }
      );
    }
    // find coach of team and return name
    let coachOfCurrentTeam = await TeamRoleModel.findOne({
      teamId: req.query.teamId,
      role: "coach",
      status: "Accepted",
      isDeleted: false,
    }).lean();

    if (coachOfCurrentTeam) {
      let coach = await ProfileModel.findById(coachOfCurrentTeam.profileId)
        .lean()
        .select(["firstName", "lastName"]);
      if (coach) {
        teamData.teamCoachLastName = coach.lastName;
      } else {
        teamData.teamCoachLastName = "";
      }
    } else {
      teamData.teamCoachLastName = "";
    }
    // get team chat groups
    teamData.chatGroupIds = await ChatGroup.find({
      teamId: req.query.teamId,
    })
      .lean()
      .select(["teamId", "groupId"]);
    // get team leaderboard
    let leaderboard = await LeaderboardModel.findOne({
      teamId: req.query.teamId,
    }).lean();
    if (!leaderboard) {
      teamData.leaderboardPoints = await getLeaderboardPoints();
    } else {
      if (leaderboard.leaderboardPoints.length < 1) {
        teamData.leaderboardPoints = await getLeaderboardPoints();
      } else {
        teamData.leaderboardPoints = leaderboard.leaderboardPoints;
      }
    }

    //Added for temporary basis to check offline API chaining performance
    if (
      req.route.path == "/getOfflineData/bucket1" ||
      req.route.path == "/getOfflineData/bucket3"
    ) {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Team found Successfully.",
        totalRecords: 0,
        data: teamData,
      };
    }
    return sendResponse(res, true, 200, "Team found Successfully.", teamData);
  } catch (error) {
    logger.error(`team.controller.getTeam: internal error`, {
      error,
    });
  }
};

/**
 * Description: Get LeaderBoard data by id team
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

//according to the new arch
export const getTeamLeaderBoard = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.teamId) {
      return sendResponse(res, false, 422, "Team id is required.");
    }
    let condition = {
      teamId: new Types.ObjectId(req.body.teamId),
    } as any;
    let dateCondition = {};
    let eventIds: Types.ObjectId[] = [];
    let calenderEventId = [];
    if (req.body.eventId.length > 0) {
      req.body.eventId.map((eventId: string) => {
        eventIds.push(new Types.ObjectId(eventId));
      });
      condition.eventid = { $in: eventIds };
    }
    let allowPlayerProfilePictures = true;
    if (req.body.eventId.length == 1) {
      if (Types.ObjectId.isValid(req.body.eventId[0] as string)) {
        let findEvent = await EventModel.findById(req.body.eventId[0])
          .lean()
          .select("allowPlayerProfilePictures");
        if (findEvent) {
          allowPlayerProfilePictures = findEvent?.allowPlayerProfilePictures;
        }
      }
    }
    if (req.body.startDate && req.body.endDate) {
      let [startDate, startTime, startOffset] = req.body.startDate.split(" ");
      startTime = "00:00:00";
      req.body.startDate = startDate + " " + startTime + " " + startOffset;
      let updatedStartDate = new Date(req.body.startDate).toISOString();
      let [date, time, offset] = req.body.endDate.split(" ");
      time = "23:59:59";
      req.body.endDate = date + " " + time + " " + offset;

      let updatedEndDate = new Date(req.body.endDate).toISOString();
      dateCondition = {
        $and: [
          {
            timestampDate: {
              $gte: new Date(updatedStartDate),
            },
          },
          {
            timestampDate: {
              $lte: new Date(updatedEndDate),
            },
          },
        ],
      };
    }

    let schedulegames = await ScheduleGamesModel.find({
      "teams.teamid": req.body.teamId,
      ...dateCondition,
      ...condition,
    })
      .select("eventid")
      .lean();

    calenderEventId = schedulegames.map((game) => game._id);
    let gamesCondition = { calendarEventId: { $in: calenderEventId } };
    let team = await TeamModel.aggregate([
      {
        $match: {
          isDelete: false,
          _id: new Types.ObjectId(req.body.teamId),
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          pipeline: [
            {
              $match:{
                isDeleted: false,
                role:"player",
                $or:[
                  {status:"Accepted"},
                  {status:"Pending"},
                ]
              }
            },
            {
              $lookup: {
                from: "stats",
                let: {
                  teamId: "$teamId",
                  playerId: "$_id",
                },
                localField: "teamId",
                foreignField: "teamId",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ["$teamId", "$$teamId"] },
                          { $eq: ["$playerId", "$$playerId"] },
                        ],
                      },
                    },
                  },
                  {
                    $match: {
                      ...gamesCondition,
                    },
                  },
                  {
                    $lookup: {
                      from: "stattypes",
                      localField: "statTypeId",
                      foreignField: "_id",
                      as: "statData",
                      pipeline: [
                        {
                          $project: {
                            _id: 1,
                            groupId: 1,
                            uniqueKey: 1,
                            pointValue: 1,
                            value: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$statData",
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                ],
                as: "gamePoints",
              },
            },
            {
              $unwind: {
                path: "$gamePoints",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "statgroups",
                localField: "gamePoints.statData.groupId",
                foreignField: "_id",
                as: "groupData",
                pipeline: [
                  {
                    $project: {
                      _id: 1,
                      uniqueKey: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$groupData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $group: {
                _id: {
                  teamId: "$teamId",
                  playerId: "$_id",
                },
                totalPoints: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: ["$gamePoints.statData.value", "positive"],
                          },
                        ],
                      },
                      "$gamePoints.statData.pointValue",
                      0,
                    ],
                  },
                },
                fouls: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$groupData.uniqueKey", "fouls"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                thirdPoints: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "thirdPoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                asst: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "asst"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                stl: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "stl"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                missThirdPoints: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "missThirdPoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                misstwoPoints: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "misstwoPoints",
                            ],
                          },
                        ],
                      },
                      1, // for calculating percentage of points
                      0,
                    ],
                  },
                },
                offReb: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "offReb"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                defReb: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "defReb"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                to: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "to"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                twoPoints: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "twoPoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                ft: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "onePoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                missFt: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$groupData.uniqueKey", "points"],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "missonePoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                blk: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$gamePoints.statData.uniqueKey", "blk"],
                      },
                      1,
                      0,
                    ],
                  },
                },
                fg: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "twoPoints",
                            ],
                          },
                          {
                            $eq: [
                              "$gamePoints.statData.uniqueKey",
                              "thirdPoints",
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
            {
              $lookup: {
                from: "teamroles",
                let: {
                  user: "$_id.playerId",
                },
                foreignField:"teamId",
                localField: "_id.teamId",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: [
                              "$teamId",
                              new Types.ObjectId(req.body.teamId),
                            ],
                          },
                          {
                            $eq: ["$_id", "$$user"],
                          },
                          {
                            $eq: ["$isDeleted", false],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $project: {
                      _id: 0,
                      role: 1,
                      position: 1,
                      jersey: 1,
                      profileId: 1,
                      name: 1,
                    },
                  },
                ],
                as: "userInviteData",
              },
            },
            {
              $unwind: {
                path: "$userInviteData",
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "userInviteData.profileId",
                foreignField: "_id",
                as: "userProfileData",
              },
            },
            {
              $unwind: {
                path: "$userProfileData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                asst: {
                  $ifNull: ["$asst", 0],
                },
                points: {
                  $ifNull: ["$totalPoints", 0],
                },
                thirdPoints: {
                  $ifNull: ["$thirdPoints", 0],
                },
                stl: {
                  $ifNull: ["$stl", 0],
                },
                fouls: {
                  $ifNull: ["$fouls", 0],
                },
                missThirdPoints: {
                  $ifNull: ["$missThirdPoints", 0],
                },
                twoPoints: {
                  $ifNull: ["$twoPoints", 0],
                },
                misstwoPoints: {
                  $ifNull: ["$misstwoPoints", 0],
                },
                totaltwoPoints: {
                  $ifNull: [
                    {
                      $add: ["$twoPoints", "$misstwoPoints"],
                    },
                    0,
                  ],
                },
                totalThirdPoints: {
                  $ifNull: [
                    {
                      $add: ["$thirdPoints", "$missThirdPoints"],
                    },
                    0,
                  ],
                },
                totalFts: {
                  $ifNull: [
                    {
                      $add: ["$ft", "$missFt"],
                    },
                    0,
                  ],
                },
                defReb: {
                  $ifNull: ["$defReb", 0],
                },
                offReb: {
                  $ifNull: ["$offReb", 0],
                },
                blk: {
                  $ifNull: ["$blk", 0],
                },
                to: {
                  $ifNull: ["$to", 0],
                },
                ft: {
                  $ifNull: ["$ft", 0],
                },
                missFt: {
                  $ifNull: ["$missFt", 0],
                },
                fg: {
                  $ifNull: ["$fg", 0],
                },
                teamId: "$_id.teamId",
                user: "$_id.playerId",
                userInviteData: 1,
                firstName: {
                  $ifNull: [
                    "$userProfileData.firstName",
                    "$userInviteData.name",
                  ],
                },
                lastName: { $ifNull: ["$userProfileData.lastName", ""] },
                profileImage: "$userProfileData.profileImage",
              },
            },
            {
              $project: {
                _id: "$_id.playerId",
                userInviteData: 1,
                firstName: {
                  $function: {
                    body: `function (name) {
                    name = name.toString();
                    name = name
                    .split(" ")
                    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                    .join(" ");
                       return name;
                    }`,
                    args: ["$firstName"],
                    lang: "js",
                  },
                },
                lastName: {
                  $function: {
                    body: `function (name) {
                      name = name
                      .split(" ")
                      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                      .join(" ");

                      return name;
                    }`,
                    args: ["$lastName"],
                    lang: "js",
                  },
                },
                profileImage: 1,
                teamId: 1,
                userId: 1,
                points: 1,
                ft: 1,
                totalFts: 1,
                twoPoints: 1,
                totaltwoPoints: 1,
                thirdPoints: 1,
                totalThirdPoints: 1,
                asst: 1,
                ftPercentage: {
                  $round:[{
                    $cond: {
                      if: {
                        $eq: ["$totalFts", 0],
                      },
                      then: 0,
                      else: {
                        $multiply: [
                          {
                            $divide: ["$ft", "$totalFts"],
                          },
                          100,
                        ],
                      },
                    },
                  },2]
                },
                thirdPointsPercentage: {
                  $round:[{
                    $cond: {
                      if: {
                        $eq: ["$totalThirdPoints", 0],
                      },
                      then: 0,
                      else: {
                        $multiply: [
                          {
                            $divide: ["$thirdPoints", "$totalThirdPoints"],
                          },
                          100,
                        ],
                      },
                    },
                  },2]
                },
                twoPointsPercentage: {
                  $round:[{
                    $cond: {
                      if: {
                        $eq: ["$totaltwoPoints", 0],
                      },
                      then: 0,
                      else: {
                        $multiply: [
                          {
                            $divide: ["$twoPoints", "$totaltwoPoints"],
                          },
                          100,
                        ],
                      },
                    },
                  },2]
                },
                stl: 1,
                defReb: 1,
                offReb: 1,
                fouls: 1,
                blk: 1,
                to: 1,
                fg: 1,
                sortFirstName: { $toLower: "$firstName" },
                sortLastName: { $toLower: "$lastName" },
              },
            },
            {
              $sort: {
                sortFirstName: 1,
                sortLastName: 1,
              },
            },
          ],
          as: "playerDetails",
        },
      },
      {
        $project: {
          name: 1,
          logo: 1,
          colorCode: 1,
          createdBy: 1,
          primaryTeamColor: 1,
          secondaryTeamColor: 1,
          tertiaryTeamColor: 1,
          teamJoinCode: 1,
          nameOfVenue: 1,
          clubName: 1,
          address: 1,
          city: 1,
          state: 1,
          zip: 1,
          location: 1,
          teamNameOnJersey: 1,
          teamNameOnTournaments: 1,
          playerDetails: 1,
          coachDetails: [],
          organizationAdded: 1,
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          localSchoolName: 1,
        },
      },
    ]);

    if (team.length < 1) {
      return sendResponse(res, false, 404, "Team not found.");
    }

    const result = team[0];
    let leaderboard = await LeaderboardModel.findOne({
      teamId: result._id,
    }).lean();
    if (!leaderboard) {
      result.leaderboardPoints = await getLeaderboardPoints();
    } else {
      if (leaderboard.leaderboardPoints.length < 1) {
        result.leaderboardPoints = await getLeaderboardPoints();
      } else {
        result.leaderboardPoints = leaderboard.leaderboardPoints;
      }
    }
    result.leaderboardPoints = result.leaderboardPoints.filter(
      (value: { key: string }) => value.key != "onePoints"
    ); // added to remove onePoints key
    result.allowPlayerProfilePictures = allowPlayerProfilePictures;

    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Team leaderboard found Successfully.",
        totalRecords: 0,
        data: result,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Team leaderboard found Successfully.",
      result
    );
  } catch (error) {
    logger.error(`team.controller.getTeamLeaderBoard: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Get Events list by registered teams for leaderBoard APIs filter
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

export const getEventsForLeaderBoard = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.teamId)
      return sendResponse(res, false, 400, "Team Id is required.");

    const getRegisteredEvents = await EventRegistration.aggregate([
      {
        $match: {
          team: new Types.ObjectId(req.query.teamId as string),
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                name: 1,
                logo: 1,
                allowPlayerProfilePictures: {
                  $ifNull: ["$allowPlayerProfilePictures", true],
                },
              },
            },
          ],
          as: "event",
        },
      },
      {
        $unwind: {
          path: "$event",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          eventName: "$event.name",
          eventLogo: "$event.logo",
          eventId: "$event._id",
          allowPlayerProfilePictures: {
            $ifNull: ["$event.allowPlayerProfilePictures", true],
          },
        },
      },
    ]);
    if (getRegisteredEvents.length === 0) {
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: false,
          statusCode: 400,
          statusMessage: "No events registered with this team.",
          totalRecords: 0,
        };
      }
      return sendResponse(
        res,
        false,
        400,
        "No events registered with this team."
      );
    }

    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Registered Events fetched Successfully.",
        totalRecords: 0,
        data: getRegisteredEvents,
      };
    }

    return sendResponse(
      res,
      true,
      200,
      "Registered Events fetched Successfully.",
      getRegisteredEvents
    );
  } catch (error) {
    logger.error(`team.controller.getEventsForLeaderBoard: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: join team
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

export const joinTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.teamJoinCode) {
      return sendResponse(res, false, 422, "Team join code required.");
    }
    let teamExistWithJoinCode = await TeamModel.find({
      teamJoinCode: req.body.teamJoinCode,
    })
      .lean()
      .select(["name", "logo"]);

    if (teamExistWithJoinCode.length < 1) {
      return sendResponse(
        res,
        false,
        404,
        "Teams not found, with given join code."
      );
    }
    if (teamExistWithJoinCode.length > 1) {
      return sendResponse(
        res,
        true,
        200,
        "Teams fetched Successfully.",
        teamExistWithJoinCode
      );
    }

    if (teamExistWithJoinCode.length == 1) {
      //check if already joined
      let checkIfJoined = await TeamRoleModel.findOne({
        profileId: req.user.id,
        isDeleted: false,
        role: req.body.role,
        teamId: teamExistWithJoinCode[0]._id,
        status: "Accepted",
      }).lean();

      if (checkIfJoined) {
        return sendResponse(res, false, 422, "Team already joined.");
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Team joined Successfully.",
      teamExistWithJoinCode
    );
  } catch (error) {
    logger.error(`team.controller.joinTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: joinTeamByTeamId
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

export const joinTeamByTeamId = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.teamId) {
      return sendResponse(res, false, 422, "Team id required.");
    }
    let teamInviteResult;
    let teamExistWithJoinCode = await TeamModel.find({
      _id: req.body.teamId,
    })
      .lean()
      .select(["name", "logo"]);

    if (!teamExistWithJoinCode) {
      return sendResponse(res, false, 404, "Team not found.");
    }

    req.user.id = req.body.selectedProfileId
      ? req.body.selectedProfileId
      : req.user.id;

    let selectedAccount = await ProfileModel.findById(req.user.id)
      .populate([{ path: "accountId", select: ["phone"] }])
      .lean();
    if (!selectedAccount) {
      return sendResponse(res, false, 404, "Selected profile not found.");
    }
    req.user.name = selectedAccount.firstName;

    req.user.phone = selectedAccount.accountId.phone;
    //check if already joined
    let checkIfJoined = await TeamRoleModel.findOne({
      profileId: req.user.id,
      mobileNumber: req.user.phone, // as per new requirement mobile no should be unique
      role: req.body.role,
      teamId: req.body.teamId,
      status: "Accepted",
      isDeleted: false,
    }).lean();

    //if same profile accept duplicate team role, then soft delete the new one.
    if (checkIfJoined) {
      //check if any relations selected, if yes then create relation with existing team role
      if (req.body.relatedProfiles && req.body.relatedProfiles.length > 0) {
        //to create relations on related profiles
        await relatedProfiles(req, checkIfJoined);
      }

      // Register this profile to any organizations related to this team's events
      await registerProfileToAllTeamOrganizations(req.user.id, req.body.teamId);

      return sendResponse(
        res,
        true,
        200,
        "Team invitation accepted successfully.",
        checkIfJoined
      );
    }

    //check if in team coach role already exist
    if (req.body.role == "coach") {
      const checkIfCoachExist = await TeamRoleModel.findOne({
        role: req.body.role,
        status: "Accepted",
        isDeleted: false,
        teamId: req.body.teamId,
      }).lean();

      if (checkIfCoachExist) {
        return sendResponse(
          res,
          false,
          422,
          "The team already has a coach assigned. Please select a different role."
        );
      }
    }

    if (PERMISSIONS_ORDER.includes(req.body.role)) {
      let permissionCheck = await checkTeamRolePermissions(
        null,
        req.body.role,
        req.body.selectedProfileId,
        req.body.teamId,
        PERMISSIONS_ORDER,
        next
      );

      if (permissionCheck?.status == false) {
        //to create relations on related profiles
        await relatedProfiles(req, permissionCheck?.existingTeamRole);
        return sendResponse(
          res,
          false,
          422,
          "Your profile is already on the team. Ask your Coach/Program Manager to edit your role for you. Or, you may change your role inside of your profile."
        );
      }

      if (permissionCheck?.status == "teamRoleUpdated") {
        //to create relations on related profiles
        await relatedProfiles(req, permissionCheck?.updatedRole);

        // Register this profile to any organizations related to this team's events
        await registerProfileToAllTeamOrganizations(
          req.user.id,
          req.body.teamId
        );

        return sendResponse(
          res,
          true,
          200,
          "Team invitation accepted successfully.",
          permissionCheck?.updatedRole
        );
      }
    }

    //not in scope as we are not assign profileid to pending profile
    //check if pending invite exist
    let checkIfPendingInvite = await TeamRoleModel.findOne({
      profileId: req.user.id,
      role: req.body.role,
      teamId: req.body.teamId,
      status: "Pending",
    }).lean();

    if (checkIfPendingInvite) {
      teamInviteResult = await TeamRoleModel.findByIdAndUpdate(
        checkIfPendingInvite._id,
        {
          $set: {
            status: "Accepted",
            role: req.body.role,
          },
        }
      );
      //update profile with new team role
      await ProfileModel.findByIdAndUpdate(req.user.id, {
        $push: {
          teamRoles: checkIfPendingInvite._id,
        },
      });
      await TeamModel.findByIdAndUpdate(req.body.teamId, {
        $addToSet: { teamMembers: checkIfPendingInvite._id },
      });
      await relatedProfiles(req, teamInviteResult);

      // Register this profile to any organizations related to this team's events
      await registerProfileToAllTeamOrganizations(req.user.id, req.body.teamId);

      return sendResponse(res, true, 200, "Team joined Successfully.");
    }

    let obj = {
      profileId: req.user.id,
      name: req.user.name,
      role: req.body.role,
      mobileNumber: req.user.phone,
      teamId: req.body.teamId,
      createdBy: req.user.id,
      status: "Accepted",
    };
    teamInviteResult = await TeamRoleModel.create(obj);

    //update profile with new team role
    await ProfileModel.findByIdAndUpdate(req.user.id, {
      $push: {
        teamRoles: teamInviteResult._id,
      },
    });
    await TeamModel.findByIdAndUpdate(teamExistWithJoinCode[0]._id, {
      $addToSet: { teamMembers: teamInviteResult._id },
    });

    //to create relations on related profiles
    await relatedProfiles(req, teamInviteResult);
    await createAllInvitationsForTeamInvite(req, req.body.teamId, [
      {
        profileId: req.user.id,
        role: req.body.role,
        teamInvite: teamInviteResult._id,
      },
    ]);

    // Register this profile to any organizations related to this team's events
    await registerProfileToAllTeamOrganizations(req.user.id, req.body.teamId);

    return sendResponse(res, true, 200, "Team joined Successfully.");
  } catch (error) {
    logger.error(`team.controller.joinTeamByTeamId: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: update team by id
 * @param {id, name, coaches,logo,colorCode,players} req
 * @param {*} res
 * @param {*} next
 */
export const updateTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    req.validated.updatedBy = req.user.id;
    let data = req.validated;
    const team = await TeamModel.findOne({
      _id: data.id,
      isDelete: "false",
    }).lean();
    if (!team) {
      return sendResponse(res, false, 404, "Team not found.");
    }

    const update = await TeamModel.findByIdAndUpdate(
      data.id,
      {
        $set: data,
      },
      { new: true, runValidators: true }
    );

    if (req.body.leaderboardPoints) {
      const getLeaderboardSetting = await LeaderboardModel.findOne({
        teamId: data.id,
      }).lean();
      if (!getLeaderboardSetting) {
        await LeaderboardModel.create({
          ...req.body,
          createdBy: req.user.id,
          teamId: data.id,
        });
      }

      await LeaderboardModel.updateOne(
        { teamId: data.id },
        {
          $set: {
            leaderboardPoints: req.body.leaderboardPoints,
            updatedBy: req.user.id,
          },
        }
      );
    }

    if (req.body.playerPositions) {
      req.body.playerPositions.map(
        async (player: { userId: string; position: string }) => {
          await TeamRoleModel.updateMany(
            { profileId: player.userId, teamId: data.id },
            {
              $set: {
                position: player.position,
              },
            }
          );
        }
      );
    }
    return sendResponse(res, true, 200, "Team updated successfully.", update);
  } catch (error) {
    logger.error(`team.controller.updateTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: delete team by id
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const deleteTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.validated;
    const team = await TeamModel.findById(id).lean();
    if (!team) {
      return sendResponse(res, false, 404, "Team not found.");
    }

    const update = await TeamModel.findByIdAndUpdate(
      id,
      {
        isDelete: true,
        active: false,
      },
      { new: true, runValidators: true }
    );

    return sendResponse(
      res,
      true,
      200,
      "Category deleted successfully.",
      update
    );
  } catch (error) {
    logger.error(`team.controller.deleteTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: get team counts used in teams counts
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getTeamsCounts = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const condition = {
      isDeleted: false,
    } as any;
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select(["createdBy", "organizationid", "isAdmin"]);

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let events = [];
    const eventCondition = {
      isDeleted: false,
    } as any;
    if (req.query.eventState == "current") {
      const currentDate = new Date(new Date().toISOString().split("T")[0]);
      eventCondition.startDate = { $lte: currentDate };
      eventCondition.endDate = { $gte: currentDate };
      eventCondition.status = "active";
    }

    if (currentUser.isAdmin) {
      events = await EventModel.find({ isDeleted: false }).select("_id").lean();
    } else {
      events = await EventModel.find({
        organizationid: currentUser.organizationid,
        ...eventCondition,
      })
        .select("_id")
        .lean();
    }

    let eventIds = [];
    if (!req.query.event) {
      eventIds = events.map((x) => new Types.ObjectId(x._id));
      condition.event = { $in: eventIds };
    } else {
      eventIds = [new Types.ObjectId(req.query.event as string)];
      condition.event = { $in: eventIds };
    }
    if (req.query.division) {
      const divisionIds = (req.query.division as string)
        .split(",")
        .filter(isValidObjectId)
        .map((val) => new Types.ObjectId(val));
      condition.division =
        divisionIds.length === 1 ? divisionIds[0] : { $in: divisionIds };
    }
    const filter: any = {};
    const coachFilter: any = {};

    (req.query.gender as string)
      ? (filter["divisionDetails.gender"] = {
          $regex: `^${req.query.gender}`,
        })
      : {};

    if(req.query.status == "paid"){
      condition.paymentStatus = req.query.status
    }
    if(req.query.status == "registered"){
      condition.paymentStatus = {$ne: "paid"}
    }

    req.query.coachId
      ? (coachFilter["coachDetails.profileId"] = new Types.ObjectId(
          req.query.coachId as string
        ))
      : {};

    const teams = await EventRegistration.aggregate([
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamDetails",
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "team",
          foreignField: "teams.teamid",
          as: "scheduledgames",
          pipeline: [
            {
              $match: {
                eventid: { $in: eventIds },
              },
            },
            {
              $project: {
                status: 1,
                isMoved: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teamcount: {
            $toString: {
              $size: {
                $filter: {
                  input: "$scheduledgames",
                  as: "game",
                  cond: {
                    $eq: ["$$game.isMoved", false],
                  },
                },
              },
            },
          },
          teamPublishedViewCount: {
            $toString: {
              $size: {
                $filter: {
                  input: "$scheduledgames",
                  as: "game",
                  cond: {
                    $eq: ["$$game.status", "published"],
                  },
                },
              },
            },
          },
          minimumGamePerteam: {
            $toString: "$minimumGamePerteam",
          },
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                $arrayElemAt: ["$teamDetails", 0],
              },
              "$$ROOT",
            ],
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "players",
          pipeline: [
            {
              $match: {
                role: "player",
                isDeleted: false,
              },
            },
            {
              $addFields: {
                acceptedCount: {
                  $cond: {
                    if: { $eq: ["$status", "Accepted"] },
                    then: 1,
                    else: 0,
                  },
                },
                pendingCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", true] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
                notInvitedCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", false] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "coaches",
          pipeline: [
            {
              $match: {
                $or: [
                  {
                    role: "coach",
                  },
                  {
                    role: "assistantCoach",
                  },
                ],
                isDeleted: false,
              },
            },
            {
              $addFields: {
                acceptedCount: {
                  $cond: {
                    if: { $eq: ["$status", "Accepted"] },
                    then: 1,
                    else: 0,
                  },
                },
                pendingCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", true] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
                notInvitedCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", false] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "fans",
          pipeline: [
            {
              $match: {
                $and: [
                  {
                    role: { $ne: "coach" },
                  },
                  {
                    role: { $ne: "assistantCoach" },
                  },
                  {
                    role: { $ne: "player" },
                  },
                  {
                    role: { $ne: "guestPlayer" },
                  },
                  {
                    isDeleted: false,
                  },
                ],
              },
            },
            {
              $addFields: {
                acceptedCount: {
                  $cond: {
                    if: { $eq: ["$status", "Accepted"] },
                    then: 1,
                    else: 0,
                  },
                },
                pendingCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", true] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
                notInvitedCount: {
                  $cond: {
                    if: {
                      $and: [
                        { $eq: ["$status", "Pending"] },
                        { $eq: ["$inviteToAllBall", false] },
                      ],
                    },
                    then: 1,
                    else: 0,
                  },
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "acceptedCoach",
          pipeline: [
            {
              $match: {
                status: {
                  $in: ["Accepted"],
                },
                isDeleted: false,
                role: "coach",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          coachDetails: { $arrayElemAt: ["$acceptedCoach", 0] },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coachDetails.profileId",
          foreignField: "_id",
          as: "coachData",
        },
      },
      {
        $addFields: {
          coachData: { $arrayElemAt: ["$coachData", 0] },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "pendingCoach",
          pipeline: [
            {
              $match: {
                status: {
                  $in: ["Pending"],
                },
                isDeleted: false,
                role: "coach",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          pendingCoachDetails: { $last: "$pendingCoach" },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "pendingCoachDetails.profileId",
          foreignField: "_id",
          as: "pendingCoachData",
        },
      },
      {
        $addFields: {
          pendingCoachData: { $arrayElemAt: ["$pendingCoachData", 0] },
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetails",
        },
      },
      {
        $match: { ...filter },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coaches.profileId",
          foreignField: "_id",
          as: "coachArr",
        },
      },
      {
        $addFields: {
          coach: { $arrayElemAt: ["$coachArr", 0] },
        },
      },
      {
        $match: { ...coachFilter },
      },
      {
        $unwind: {
          path: "$divisionDetails",
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "createdBy",
          foreignField: "_id",
          as: "registeredByDetail",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
              },
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                name: { $concat: ["$firstName", " ", "$lastName"] },
                phone: "$accountData.phone",
                email: { $ifNull: ["$email", "$accountData.email"] },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$registeredByDetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: { createdBy: "$createdBy", teamId: "$team" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$profileId", "$$createdBy"],
                    },
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                role: 1,
              },
            },
          ],
          as: "registeredByTeamRoles",
        },
      },
      // initialDivisionName
      {
        $lookup: {
          from: "divisions",
          localField: "initialDivision",
          foreignField: "_id",
          as: "initialDivisionDetails",
        },
      },
      {
        $unwind: {
          path: "$initialDivisionDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          acceptedPlayers: { $sum: "$players.acceptedCount" },
          pendingPlayers: { $sum: "$players.pendingCount" },
          notInvitedPlayers: { $sum: "$players.notInvitedCount" },
          acceptedCoaches: { $sum: "$coaches.acceptedCount" },
          pendingCoaches: { $sum: "$coaches.pendingCount" },
          notInvitedCoaches: { $sum: "$coaches.notInvitedCount" },
          acceptedFans: { $sum: "$fans.acceptedCount" },
          pendingFans: { $sum: "$fans.pendingCount" },
          notInvitedFans: { $sum: "$fans.notInvitedCount" },
          coachName: {
            $ifNull: [
              { $concat: ["$coachData.firstName", " ", "$coachData.lastName"] },
              "$coachDetails.name",
            ],
          },
        },
      },
      {
        $project: {
          name: { $ifNull: ["$registeredName", "$name"] },
          initialRegisteredName: 1,
          registeredByTeamRoles: 1,
          registeredByDetail: 1,
          registrationEmailRecipients: 1,
          lowerName: {
            $toLower: {
              // to ensure case insensitive sorting
              $ifNull: ["$name", ""],
            },
          },
          players: "$acceptedPlayers",
          pendingPlayers: 1,
          notInvitedPlayers: 1,
          coaches: "$acceptedCoaches",
          pendingCoaches: 1,
          notInvitedCoaches: 1,
          acceptedFans: 1,
          pendingFans: 1,
          notInvitedFans: 1,
          startDate: "$result.startDate",
          eventName: "$result.name",
          divisionName: {
            $ifNull: ["$divisionDetails.divisionName", ""],
          },
          initialDivisionName: {
            $ifNull: ["$initialDivisionDetails.divisionName", ""],
          },
          gender: {
            $ifNull: ["$divisionDetails.gender", ""],
          },
          status: 1,
          paid: 1,
          blockoutDates: 1,
          abbr: 1,
          logo: {
            $ifNull: ["$logo", ""],
          },
          paidDate: {
            $ifNull: ["$paidDate", ""],
          },
          teamId: "$team",
          divisionId: "$division",
          coachName: {
            $cond: {
              if: {
                $gt: [{ $bsonSize: "$coachDetails" }, 0],
              },
              then: "$coachName",
              else: {
                $ifNull: [
                  {
                    $concat: [
                      "$pendingCoachData.firstName",
                      " ",
                      "$pendingCoachData.lastName",
                    ],
                  },
                  {
                    $ifNull: ["$pendingCoachDetails.name", "No Coach"],
                  },
                ],
              },
            },
          },
          coachId: {
            $cond: {
              if: {
                $gt: [{ $bsonSize: "$coachDetails" }, 0],
              },
              then: "$coachData._id",
              else: {
                $ifNull: ["$pendingCoachData._id", ""],
              },
            },
          },
          paymentOption: 1,
          paymentNotes: 1,
          paymentReportedDate: { $ifNull: ["$paymentReportedDate", ""] },
          payment: 1,
          city: {
            $ifNull: ["$address.city", ""],
          },
          mailedDate: { $ifNull: ["$mailedDate", ""] },
          checkNumber: { $ifNull: ["$checkNumber", ""] },
          paymentVerifiedDate: { $ifNull: ["$paidDate", ""] },
          mailingAddress: { $ifNull: ["$mailingAddress", {}] },
          venmoUsername: { $ifNull: ["$venmoUsername", ""] },
          teamCount: {
            $concat: ["$teamcount", "/", "$minimumGamePerteam"],
          },
          teamPublishedViewCount: {
            $concat: ["$teamPublishedViewCount", "/", "$minimumGamePerteam"],
          },
          orgname: "$name",
          createdAt: "$createdAt",
          teamCreatedAt: { $arrayElemAt: ["$teamDetails.createdAt", 0] },
          sportId: { $arrayElemAt: ["$teamDetails.sportId", 0] },
          minimumGamePerteam: 1,
          leagueOperatorNotes: 1,
          payerName: 1,
          payerPhone: 1,
          payerRole: 1,
          payerPayMethod: 1,
          paymentStatus: 1,
          totalDue: 1,
          isPlaceholder: 1,
        },
      },
      {
        $sort: {
          lowerName: 1,
        },
      },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      teams,
      teams.length
    );
  } catch (error) {
    logger.error(`team.controller.getTeamsCounts: internal error`, {
      error,
    });
    next(error);
  }
};
/**
 * @method getTeamCoachPlayers
 * @param {objectId} id     Team Id to get coaches and players data
 * @description             Get Team all coaches and players by team id for mobile app
 * @returns {Object}
 */

export const getTeamCoachPlayers = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.id) {
      return sendResponse(res, false, 422, "Team id is required.");
    }
    let result = await TeamModel.aggregate([
      {
        $match: {
          isDelete: false,
          _id: new Types.ObjectId(req.params.id),
        },
      },
      {
        $lookup: {
          from: "playerdetails",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "playerId",
                foreignField: "_id",
                as: "userDetails",
              },
            },
            {
              $replaceRoot: {
                newRoot: {
                  $mergeObjects: [
                    {
                      $arrayElemAt: ["$userDetails", 0],
                    },
                    "$$ROOT",
                  ],
                },
              },
            },
            {
              $project: {
                userDetails: 0,
              },
            },
          ],
          as: "playerDetails",
        },
      },
      {
        $lookup: {
          from: "coachdetails",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "coachId",
                foreignField: "_id",
                as: "coachUserDetails",
              },
            },
            {
              $replaceRoot: {
                newRoot: {
                  $mergeObjects: [
                    {
                      $arrayElemAt: ["$coachUserDetails", 0],
                    },
                    "$$ROOT",
                  ],
                },
              },
            },
            {
              $project: {
                coachUserDetails: 0,
              },
            },
          ],
          as: "coachDetails",
        },
      },
      {
        $project: {
          name: 1,
          logo: 1,
          colorCode: 1,
          playerDetails: 1,
          coachDetails: 1,
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "Team coaches and players list.",
      result[0]
    );
  } catch (err) {
    logger.error(`team.controller.getTeamCoachPlayers: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * Description: get team export
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getTeamsExport = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const condition = {
      isDeleted: false,
    } as any;
    const currentUser = await AccountModel.findById(req.user.id)
      .lean()
      .select("createdBy organizationid");

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }
    const events = await EventModel.find({
      organizationid: currentUser.organizationid,
    })
      .select("_id")
      .lean();
    let eventIds = [];
    if (!req.query.event) {
      eventIds = events.map((x) => new Types.ObjectId(x._id));
      condition.event = { $in: eventIds };
    } else {
      eventIds = [new Types.ObjectId(req.query.event as string)];
      condition.event = { $in: eventIds };
    }
    req.query.division
      ? (condition.division = new Types.ObjectId(req.query.division as string))
      : {};
    let filter = {} as any;
    let coachFilter = {} as any;

    req.query.gender
      ? (filter["divisionDetails.gender"] = req.query.gender)
      : {};
    req.query.status ? (condition.status = req.query.status) : {};

    req.query.coachId
      ? (coachFilter["teamCoaches.profileId"] = new Types.ObjectId(
          req.query.coachId as string
        ))
      : {};

    const team = await EventRegistration.aggregate([
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $match: {
          ...condition,
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetails",
        },
      },
      {
        $match: { ...filter },
      },
      // {
      //   $match: {
      //     $expr: {
      //       $eq: ["$result.createdBy", new Types.ObjectId(req.user.id)],
      //     },
      //   },
      // },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "team",
        },
      },
      {
        $unwind: {
          path: "$team",
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team._id",
          foreignField: "teamId",
          as: "teamCoaches",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                $or: [
                  {
                    role: "coach",
                  },
                  {
                    role: "assistantCoach",
                  },
                ],
              },
            },
          ],
        },
      },
      {
        $match: { ...coachFilter },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "teamCoaches.profileId",
          foreignField: "_id",
          as: "coaches",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountDetail",
                pipeline: [
                  {
                    $project: {
                      email: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$accountDetail",
              },
            },
            {
              $project: {
                name: 1,
                email: "$accountDetail.email",
              },
            },
          ],
        },
      },
      {
        $project: {
          "team.logo": 1,
          "team.name": 1,
          "team._id": 1,
          division: 1,
          "coaches.name": 1,
          "coaches.email": 1,
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
    ]);

    const total = team.length;

    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      team,
      total
    );
  } catch (error) {
    logger.error(`team.controller.getTeamsExport: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method getTeamCoachPlayers
 * @param {objectId} id     Team Id to get coaches and players data
 * @description             Get Team all coaches and players by team id for mobile app
 * @returns {Object}
 */

export const getTeamCoachPlayersWebApp = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.id) {
      return sendResponse(
        res,
        false,
        422,
        "Event registration id is required."
      );
    }
    let registrationData = await EventRegistration.findById(req.params.id)
      .lean()
      .populate([{ path: "event", select: ["requirement"] }]);

    //fetching all requirements selected in event
    let allPlayersRequirements: Set<Types.ObjectId> | Types.ObjectId[] =
      new Set();
    let allCoachRequirements: Set<Types.ObjectId> | Types.ObjectId[] =
      new Set();
    if (registrationData && registrationData?.event?.requirement.length > 0) {
      // eslint-disable-next-line no-unsafe-optional-chaining
      for (let requirement of registrationData?.event?.requirement) {
        if (requirement.role == "player") {
          //check if requirement for AAU?
          let requirementSetupData = await RequirementSetupModel.findById(
            requirement.requirementSetupId
          ).lean();

          allPlayersRequirements.add(
            new Types.ObjectId(requirementSetupData?._id)
          );
        }

        if (requirement.role == "coach") {
          //check if requirement for AAU?
          let requirementSetupData = await RequirementSetupModel.findById(
            requirement.requirementSetupId
          ).lean();

          allCoachRequirements.add(
            new Types.ObjectId(requirementSetupData?._id)
          );
        }
      }
    }
    allPlayersRequirements = Array.from(allPlayersRequirements);
    allPlayersRequirements = allPlayersRequirements.map(
      (req) => new Types.ObjectId(req)
    );
    allCoachRequirements = Array.from(allCoachRequirements);
    allCoachRequirements = allCoachRequirements.map(
      (req) => new Types.ObjectId(req)
    );

    await updateRequirementsOfATeam(registrationData.team);

    let result = await EventRegistration.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(req.params.id),
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamDetails",
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                $arrayElemAt: ["$teamDetails", 0],
              },
              "$$ROOT",
            ],
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teams: "$team",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$teamId", "$$teams"],
                    },
                    {
                      $eq: ["$role", "player"],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "playerData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$playerData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                profileId: {
                  $ifNull: ["$profileId", ""],
                },
              },
            },
            {
              $lookup: {
                from: "requirements",
                let: {
                  userID: "$profileId",
                  teamRoleID: "$_id",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $or: [
                          {
                            $eq: ["$profileId", "$$userID"],
                          },
                          {
                            $eq: ["$teamRoleId", "$$teamRoleID"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "documentType",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $in: ["player", "$applicableRoles"],
                                },
                                {
                                  $in: ["$_id", allPlayersRequirements],
                                },
                              ],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$documentType",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $addFields: {
                      "documentType.requirementSetupType": {
                        $cond: {
                          if: {
                            $eq: [
                              "$documentType.requirementSetupType",
                              "waiver",
                            ],
                          },
                          then: "Waiver",
                          else: null,
                        },
                      },
                    },
                  },
                  {
                    $project: {
                      url: {
                        $ifNull: ["$attachment", []],
                      },
                      key: {
                        $ifNull: [
                          "$documentType.requirementSetupType",
                          "$documentType.name",
                        ],
                      },
                      status: "$status",
                      dateOfBirth: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      AAUnumber: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      graduationYear: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      signDate: {
                        $ifNull: ["$signDate", ""],
                      },
                      profileId: {
                        $ifNull: ["$profileId", ""],
                      },
                      createdAt: {
                        $ifNull: ["$createdAt", ""],
                      },
                    },
                  },
                  {
                    $sort: {
                      status: 1,
                      createdAt: 1,
                    },
                  },
                  {
                    $group: {
                      _id: "$key",
                      doc: {
                        $last: "$$ROOT",
                      },
                    },
                  },
                  {
                    $replaceRoot: {
                      newRoot: "$doc",
                    },
                  },
                ],
                as: "userDocuments",
              },
            },
            {
              $addFields: {
                "documentType.requirementSetupType": {
                  $cond: {
                    if: {
                      $eq: ["$documentType.requirementSetupType", "waiver"],
                    },
                    then: "Waiver",
                    else: null,
                  },
                },
              },
            },
            {
              $project: {
                _id: {
                  $ifNull: ["$playerData._id", "$_id"],
                },
                invitationId: "$_id",
                firstName: {
                  $ifNull: ["$playerData.firstName", "$name"],
                },
                isMemberAddedFromWeb: {
                  $ifNull: ["$isMemberAddedFromWeb", false],
                },
                lastName: {
                  $ifNull: ["$playerData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$playerData.profileImage", ""],
                },
                name: {
                  $ifNull: ["$playerData.name", "$name"],
                },
                email: {
                  $ifNull: ["$playerData.email", ""],
                },
                phone: {
                  $ifNull: ["$playerData.accountData.phone", "$mobileNumber"],
                },
                role: {
                  $ifNull: ["$role", ""],
                },
                status: {
                  $ifNull: ["$status", ""],
                },
                jerseyNumber: {
                  $ifNull: ["$jersey", ""],
                },
                position: {
                  $ifNull: ["$position", ""],
                },
                documents: {
                  $ifNull: [
                    {
                      $sortArray: {
                        input: "$userDocuments",
                        sortBy: {
                          key: 1,
                        },
                      },
                    },
                    [],
                  ],
                },
              },
            },
            {
              $addFields: {
                auuCardNumber: {
                  $filter: {
                    input: "$documents",
                    as: "doc",
                    cond: {
                      $eq: ["$$doc.key", "AAU Number"],
                    },
                  },
                },
              },
            },
            {
              $unwind: {
                path: "$auuCardNumber",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                auuCardNumber: { $ifNull: ["$auuCardNumber.AAUnumber", ""] },
              },
            },
            {
              $addFields: {
                birthdateObj: {
                  $filter: {
                    input: "$documents",
                    as: "doc",
                    cond: {
                      $eq: ["$$doc.key", "Birth Certificate"],
                    },
                  },
                },
              },
            },
            {
              $unwind: {
                path: "$birthdateObj",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                birthdate: { $ifNull: ["$birthdateObj.dateOfBirth", ""] },
              },
            },
            {
              $addFields: {
                gradeObj: {
                  $filter: {
                    input: "$documents",
                    as: "doc",
                    cond: {
                      $eq: ["$$doc.key", "Grade Verification"],
                    },
                  },
                },
              },
            },
            {
              $unwind: {
                path: "$gradeObj",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                grade: { $ifNull: ["$gradeObj.graduationYear", ""] },
              },
            },
            {
              $unset: ["gradeObj", "birthdateObj"],
            },
          ],
          as: "playerDetails",
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "coachDetails",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $in: ["$role", ["coach", "assistantCoach"]],
                    },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "userData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $project: {
                      _id: 1,
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                      email: 1,
                      phone: "$accountData.phone",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                profileId: {
                  $ifNull: ["$profileId", ""],
                },
              },
            },
            {
              $lookup: {
                from: "requirements",
                let: {
                  userID: "$profileId",
                  teamRoleID: "$_id",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $or: [
                          {
                            $eq: ["$profileId", "$$userID"],
                          },
                          {
                            $eq: ["$teamRoleId", "$$teamRoleID"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "documentType",
                      pipeline: [
                        {
                          $match: {
                            $expr: {
                              $and: [
                                {
                                  $in: ["coach", "$applicableRoles"],
                                },
                                {
                                  $in: ["$_id", allCoachRequirements],
                                },
                              ],
                            },
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$documentType",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $addFields: {
                      "documentType.requirementSetupType": {
                        $cond: {
                          if: {
                            $eq: [
                              "$documentType.requirementSetupType",
                              "waiver",
                            ],
                          },
                          then: "Waiver",
                          else: null,
                        },
                      },
                    },
                  },
                  {
                    $project: {
                      url: {
                        $ifNull: ["$attachment", []],
                      },
                      key: {
                        $ifNull: [
                          "$documentType.requirementSetupType",
                          "$documentType.name",
                        ],
                      },
                      status: "$status",
                      dateOfBirth: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      AAUnumber: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      graduationYear: {
                        $ifNull: ["$requirementBody", ""],
                      },
                      signDate: {
                        $ifNull: ["$signDate", ""],
                      },
                      profileId: {
                        $ifNull: ["$profileId", ""],
                      },
                    },
                  },
                  {
                    $sort: {
                      createdAt: 1,
                    },
                  },
                  {
                    $group: {
                      _id: "$key",
                      doc: {
                        $last: "$$ROOT",
                      },
                    },
                  },
                  {
                    $replaceRoot: {
                      newRoot: "$doc",
                    },
                  },
                ],
                as: "userDocuments",
              },
            },
            {
              $addFields: {
                userDocuments: {
                  $cond: {
                    if: {
                      $eq: ["$role", "assistantCoach"],
                    },
                    then: {
                      $filter: {
                        input: "$userDocuments",
                        as: "doc",
                        cond: {
                          $eq: ["$$doc.key", "AAU Number"],
                        },
                      },
                    },
                    else: "$userDocuments",
                  },
                },
              },
            },
            {
              $project: {
                _id: {
                  $ifNull: ["$userData._id", "$_id"],
                },
                invitationId: "$_id",
                isMemberAddedFromWeb: {
                  $ifNull: ["$isMemberAddedFromWeb", false],
                },
                firstName: {
                  $ifNull: ["$userData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$userData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
                email: {
                  $ifNull: ["$userData.email", ""],
                },
                role: {
                  $cond: {
                    if: {
                      $eq: ["$role", "assistantCoach"],
                    },
                    then: "Assistant coach",
                    else: "$role",
                  },
                },
                status: 1,
                phone: {
                  $ifNull: ["$userData.phone", "$mobileNumber"],
                },
                //if phone not exist giving phone number which was used to invite in team
                documents: {
                  $ifNull: [
                    {
                      $sortArray: {
                        input: "$userDocuments",
                        sortBy: {
                          key: 1,
                        },
                      },
                    },
                    [],
                  ],
                },
              },
            },
            {
              $addFields: {
                auuCardNumber: {
                  $filter: {
                    input: "$documents",
                    as: "doc",
                    cond: {
                      $eq: ["$$doc.key", "AAU Number"],
                    },
                  },
                },
              },
            },
            {
              $unwind: {
                path: "$auuCardNumber",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $addFields: {
                auuCardNumber: { $ifNull: ["$auuCardNumber.AAUnumber", ""] },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "otherDetails",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: {
                  $nin: ["coach", "assistantCoach", "player", "guestPlayer"],
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "userData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $project: {
                      _id: 1,
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                      email: 1,
                      zip: 1,
                      phone: "$accountData.phone",
                      status: 1,
                      gender: 1,
                      mailingAddress: 1,
                      height: 1,
                      createdAt: 1,
                      updatedAt: 1,
                      name: 1,
                      userDocuments: { $ifNull: ["$userDocuments", []] },
                      __v: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                _id: {
                  $ifNull: ["$userData._id", "$_id"],
                },
                invitationId: "$_id",
                isMemberAddedFromWeb: {
                  $ifNull: ["$isMemberAddedFromWeb", false],
                },
                firstName: {
                  $ifNull: ["$userData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$userData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
                email: {
                  $ifNull: ["$userData.email", ""],
                },
                role: {
                  $cond: {
                    if: {
                      $eq: ["$role", "programManager"],
                    },
                    then: "Program manager",
                    else: "$role",
                  },
                },
                phone: {
                  $ifNull: ["$userData.phone", "$mobileNumber"],
                },
                zip: {
                  $ifNull: ["$userData.zip", ""],
                },
                status: {
                  $ifNull: ["$status", ""],
                },
                gender: {
                  $ifNull: ["$userData.gender", ""],
                },
                location: {
                  $ifNull: ["$userData.location", {}],
                },
                mailingAddress: {
                  $ifNull: ["$userData.mailingAddress", {}],
                },
                height: {
                  $ifNull: ["$userData.height", ""],
                },
                createdAt: {
                  $ifNull: ["$userData.createdAt", ""],
                },
                updatedAt: {
                  $ifNull: ["$userData.updatedAt", ""],
                },
                name: {
                  $ifNull: ["$userData.name", "$name"],
                },
                __v: {
                  $ifNull: ["$userData.__v", ""],
                },
                documents: {
                  $ifNull: [
                    {
                      $sortArray: {
                        input: "$userData.userDocuments",
                        sortBy: {
                          key: 1,
                        },
                      },
                    },
                    [],
                  ],
                },
              },
            },
          ],
        },
      },
      {
        $project: {
          teamId: "$team",
          blockoutDates: 1,
          blockoutDateTime: {
            $ifNull: ["$blockoutDateTime", []],
          },
          name: {
            $ifNull: ["$registeredName", "$name"],
          },
          appName: "$name",
          playerDetails: 1,
          coachDetails: 1,
          otherDetails: 1,
          divisionId: "$division",
          logo: {
            $ifNull: ["$logo", ""],
          },
          coachNotes: {
            $ifNull: ["$coachNotes", ""],
          },
          abbr: 1,
          teamJoinCode: 1,
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "Team coaches and players list.",
      result[0]
    );
  } catch (err) {
    logger.error(`team.controller.getTeamCoachPlayersWebApp: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method updateTeamStatus
 * @param {objectId} id     Event Id  to update registered tem status
 * @description             update registered team status for event
 * @returns {message}
 */
export const updateTeamStatus = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await EventRegistration.findOneAndUpdate(
      {
        event: req.body.eventId,
        team: req.body.teamId,
      },
      {
        $set: {
          paid: true,
          status: "paid",
          paidDate: Date.now(),
        },
      },
      { new: true }
    );
    //Update team paid count in event
    await EventModel.findOneAndUpdate(
      { _id: req.body.eventId },
      { $inc: { "stats.teamsPaid": 1 } }
    );
    return sendResponse(
      res,
      true,
      200,
      "Registered team updated successfully."
    );
  } catch (err) {
    logger.error(`team.controller.updateTeamStatus: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method getTeamPlayersById
 * @param {objectId} id     Team Id to get all players
 * @description             used in mobile app  https://www.figma.com/file/i4CnWQJX7X0gc8ztIG0qd6/Baller-App?node-id=4886%3A107904
 * @returns {message}
 */
export const getTeamPlayersById = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.teamId);
    if (!req.query.teamId) {
      return sendResponse(res, true, 422, "Team id required.");
    }

    let condition = {} as any;
    condition.teamId = new Types.ObjectId(req.query.teamId as string);
    condition.status = { $ne: "Declined" };
    condition.isDeleted = false;
    condition.role = { $ne: "guestPlayer" };
    if (req.query.eventRegistration == "true") {
      condition.teamId = new Types.ObjectId(req.query.teamId as string);
      condition.status = "Accepted";
      condition.role = "player";
    }
    let result = await TeamRoleModel.aggregate([
      {
        $match: condition,
      },
      {
        $addFields: {
          Id: { $ifNull: ["$profileId", "$_id"] },
          teamRole: {
            $cond: {
              if: {
                $eq: ["$role", "player"],
              },
              then: "player",
              else: "nonPlayer",
            },
          },
        },
      },
      {
        $group: {
          _id: {
            Id: "$Id",
            teamRole: "$teamRole",
          },
          profileId: {
            $first: "$profileId",
          },
          role: {
            $first: "$role",
          },
          status: {
            $first: "$status",
          },
          name: {
            $first: "$name",
          },
          teamRoleid: {
            $first: "$_id",
          },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "result",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
                  {
                    $project: {
                      phone: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                _id: 1,
                name: { $concat: ["$firstName", " ", "$lastName"] },
                phone: "$accountData.phone",
                firstName: 1,
                lastName: 1,
                profileImage: 1,
                gender: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$result",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: { $ifNull: ["$teamRoleid", ""] },
          memberId: {
            _id: "$profileId",
            name: { $ifNull: ["$result.name", "$name"] },
            profileImage: { $ifNull: ["$result.profileImage", ""] },
            firstName: { $ifNull: ["$result.firstName", "$name"] },
            lastName: { $ifNull: ["$result.lastName", ""] },
            status: { $ifNull: ["$status", ""] },
          },
          role: { $ifNull: ["$role", ""] },
        },
      },
    ]);

    if (result.length < 1) {
      return sendResponse(res, true, 404, "Players detail not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Players detail fetched successfully.",
      result
    );
  } catch (err) {
    logger.error(`team.controller.getTeamPlayersById: internal error`, {
      err,
    });
    next(err);
  }
};

export const getTeamMembersAndRelations = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.teamId);
    if (!req.query.teamId) {
      return sendResponse(res, true, 422, "Team id required.");
    }

    let id = req.query.userId ? req.query.userId : req.user.id;

    let condition = {} as any;
    let parentDetail = [];
    let kidDetail = [];
    let result = [];
    condition.teamId = new Types.ObjectId(req.query.teamId as string);
    condition.status = { $ne: "Declined" };
    condition.isDeleted = false;
    condition.role = { $ne: "guestPlayer" };
    if (req.query.eventRegistration == "true") {
      condition.teamId = new Types.ObjectId(req.query.teamId as string);
      condition.status = "Accepted";
      condition.role = "player";
    }

    let isPendingProfile = await TeamRoleModel.findById(id).lean();
    if (isPendingProfile) {
      result = await TeamRoleModel.aggregate([
        {
          $match: condition,
        },
        {
          $addFields: {
            Id: { $ifNull: ["$profileId", "$_id"] },
            teamRole: {
              $cond: {
                if: {
                  $eq: ["$role", "player"],
                },
                then: "player",
                else: "nonPlayer",
              },
            },
          },
        },
        {
          $group: {
            _id: {
              Id: "$Id",
              teamRole: "$teamRole",
            },
            profileId: {
              $first: "$profileId",
            },
            role: {
              $first: "$role",
            },
            status: {
              $first: "$status",
            },
            name: {
              $first: "$name",
            },
            teamRoleid: {
              $first: "$_id",
            },
            createdAt: {
              $first: "$createdAt",
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "profileId",
            foreignField: "_id",
            as: "result",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  _id: 1,
                  name: { $concat: ["$firstName", " ", "$lastName"] },
                  phone: "$accountData.phone",
                  firstName: 1,
                  lastName: 1,
                  profileImage: 1,
                  gender: 1,
                  relatedProfile: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$result",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            pendingProfileId: new Types.ObjectId(id),
          },
        },
        //pending profile relation check
        {
          $lookup: {
            from: "teamroles",
            let: { teamRoleId: "$teamRoleid", profileId: "$profileId" },
            localField: "pendingProfileId",
            foreignField: "_id",
            as: "relationCheck",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $or: [
                          {
                            $in: ["$$teamRoleId", "$relatedTeamRole._id"],
                          },
                          {
                            $in: ["$$profileId", "$relatedProfile._id"],
                          },
                        ],
                      },
                      {
                        $eq: ["$isDeleted", false],
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
        {
          $addFields: {
            relationCount: {
              $size: "$relationCheck",
            },
          },
        },
        {
          $addFields: {
            hide: {
              $cond: {
                if: {
                  $gt: ["$relationCount", 0],
                },
                then: true,
                else: false,
              },
            },
          },
        },
        {
          $project: {
            _id: { $ifNull: ["$teamRoleid", ""] },
            memberId: {
              _id: { $ifNull: ["$profileId", ""] },
              name: { $ifNull: ["$result.name", "$name"] },
              profileImage: { $ifNull: ["$result.profileImage", ""] },
              firstName: { $ifNull: ["$result.firstName", "$name"] },
              lastName: { $ifNull: ["$result.lastName", ""] },
              status: { $ifNull: ["$status", ""] },
            },
            role: { $ifNull: ["$role", ""] },
            createdAt: 1,
            hide: 1,
          },
        },
        {
          $sort: {
            createdAt: 1,
          },
        },
      ]);

      parentDetail = await TeamRoleModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(id),
          },
        },
        {
          $project: {
            _id: 1,
            relatedProfiles: {
              $filter: {
                input: "$relatedProfile",
                as: "profile",
                cond: {
                  $eq: ["$$profile.relationship", "Guardian"],
                },
              },
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "relatedProfiles._id",
            foreignField: "_id",
            as: "profileDataTwo",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "profileId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        teamId: new Types.ObjectId(req.query.teamId as string),
                        isDeleted: false,
                        status: "Accepted",
                      },
                    },
                  ],
                },
              },
              {
                $addFields: {
                  teamRoleCount: {
                    $size: "$teamRole",
                  },
                },
              },
              {
                $addFields: {
                  hide: {
                    $cond: {
                      if: {
                        $gt: ["$teamRoleCount", 0],
                      },
                      then: true,
                      else: false,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $match: {
                        isAuthorised: true,
                      },
                    },
                    {
                      $project: {
                        phone: 1,
                        countryCode: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  hide: 1,
                  name: 1,
                  lastName: 1,
                  firstName: 1,
                  _id: 1,
                  profileImage: 1,
                  email: 1,
                  phone: "$accountData.phone",
                  countryCode: "$accountData.countryCode",
                  createdAt: 1,
                },
              },
              {
                $project: {
                  name: {
                    $toLower: {
                      $ifNull: ["$name", ""],
                    },
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: {
                    $ifNull: ["$_id", ""],
                  },
                  profileId: {
                    $ifNull: ["$_id", ""],
                  },
                  teamRoleId: "",
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                  email: {
                    $ifNull: ["$email", ""],
                  },
                  phone: {
                    $ifNull: ["$phone", ""],
                  },
                  countryCode: {
                    $ifNull: ["$countryCode", ""],
                  },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $group: {
                  name: {
                    $first: "$name",
                  },
                  lastName: {
                    $first: "$lastName",
                  },
                  firstName: {
                    $first: "$firstName",
                  },
                  _id: "$_id",
                  profileImage: {
                    $first: "$profileImage",
                  },
                  profileId: {
                    $first: "$profileId",
                  },
                  teamRoleId: {
                    $first: "$teamRoleId",
                  },
                  email: {
                    $first: "$email",
                  },
                  phone: {
                    $first: "$phone",
                  },
                  countryCode: {
                    $first: "$countryCode",
                  },
                  teamRolesCount: { $first: "$teamRolesCount" },
                  hide: { $first: "$hide" },
                  createdAt: { $first: "$createdAt" },
                },
              },
              {
                $project: {
                  name: {
                    $ifNull: ["$name", ""],
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: "$teamRoleId",
                  profileId: 1,
                  profileImage: 1,
                  email: 1,
                  phone: 1,
                  countryCode: 1,
                  teamRolesCount: 1,
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $project: {
                  _id: { $ifNull: ["$_id", ""] },
                  memberId: {
                    _id: { $ifNull: ["$profileId", ""] },
                    name: { $ifNull: ["$name", ""] },
                    lastName: { $ifNull: ["$lastName", ""] },
                    firstName: { $ifNull: ["$firstName", ""] },
                    profileImage: { $ifNull: ["$profileImage", ""] },
                  },
                  role: { $ifNull: ["$guardian", "guardian"] },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $sort: {
                  createdAt: 1,
                },
              },
            ],
          },
        },
        {
          $project: {
            parentData: "$profileDataTwo",
          },
        },
      ]);

      // giving kid detail
      kidDetail = await TeamRoleModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(id),
          },
        },
        {
          $project: {
            _id: 1,
            relatedProfiles: {
              $filter: {
                input: "$relatedProfile",
                as: "profile",
                cond: {
                  $ne: ["$$profile.relationship", "Guardian"],
                },
              },
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "relatedProfiles._id",
            foreignField: "_id",
            as: "kidDataTwo",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "profileId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        teamId: new Types.ObjectId(req.query.teamId as string),
                        isDeleted: false,
                        status: "Accepted",
                      },
                    },
                  ],
                },
              },
              {
                $addFields: {
                  teamRoleCount: {
                    $size: "$teamRole",
                  },
                },
              },
              {
                $addFields: {
                  hide: {
                    $cond: {
                      if: {
                        $gt: ["$teamRoleCount", 0],
                      },
                      then: true,
                      else: false,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $match: {
                        isAuthorised: true,
                      },
                    },
                    {
                      $project: {
                        phone: 1,
                        countryCode: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  hide: 1,
                  name: 1,
                  lastName: 1,
                  firstName: 1,
                  _id: 1,
                  profileImage: 1,
                  email: 1,
                  phone: "$accountData.phone",
                  countryCode: "$accountData.countryCode",
                  createdAt: 1,
                },
              },
              {
                $project: {
                  name: {
                    $toLower: {
                      $ifNull: ["$name", ""],
                    },
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: {
                    $ifNull: ["$_id", ""],
                  },
                  profileId: {
                    $ifNull: ["$_id", ""],
                  },
                  teamRoleId: "",
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                  email: {
                    $ifNull: ["$email", ""],
                  },
                  phone: {
                    $ifNull: ["$phone", ""],
                  },
                  countryCode: {
                    $ifNull: ["$countryCode", ""],
                  },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $group: {
                  name: {
                    $first: "$name",
                  },
                  lastName: {
                    $first: "$lastName",
                  },
                  firstName: {
                    $first: "$firstName",
                  },
                  _id: "$_id",
                  profileImage: {
                    $first: "$profileImage",
                  },
                  profileId: {
                    $first: "$profileId",
                  },
                  teamRoleId: {
                    $first: "$teamRoleId",
                  },
                  email: {
                    $first: "$email",
                  },
                  phone: {
                    $first: "$phone",
                  },
                  countryCode: {
                    $first: "$countryCode",
                  },
                  hide: {
                    $first: "$hide",
                  },
                  createdAt: { $first: "$createdAt" },
                },
              },
              {
                $project: {
                  _id: { $ifNull: ["$teamRoleId", ""] },
                  memberId: {
                    _id: { $ifNull: ["$profileId", ""] },
                    name: { $ifNull: ["$name", ""] },
                    lastName: { $ifNull: ["$lastName", ""] },
                    firstName: { $ifNull: ["$firstName", ""] },
                    profileImage: { $ifNull: ["$profileImage", ""] },
                  },
                  role: { $ifNull: ["$player", "player"] },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $sort: {
                  createdAt: 1,
                },
              },
            ],
          },
        },
        {
          $project: {
            kidData: "$kidDataTwo",
          },
        },
      ]);
    } else {
      result = await TeamRoleModel.aggregate([
        {
          $match: condition,
        },
        {
          $addFields: {
            Id: { $ifNull: ["$profileId", "$_id"] },
            teamRole: {
              $cond: {
                if: {
                  $eq: ["$role", "player"],
                },
                then: "player",
                else: "nonPlayer",
              },
            },
          },
        },
        {
          $group: {
            _id: {
              Id: "$Id",
              teamRole: "$teamRole",
            },
            profileId: {
              $first: "$profileId",
            },
            role: {
              $first: "$role",
            },
            status: {
              $first: "$status",
            },
            name: {
              $first: "$name",
            },
            teamRoleid: {
              $first: "$_id",
            },
            createdAt: {
              $first: "$createdAt",
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "profileId",
            foreignField: "_id",
            as: "result",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  _id: 1,
                  name: { $concat: ["$firstName", " ", "$lastName"] },
                  phone: "$accountData.phone",
                  firstName: 1,
                  lastName: 1,
                  profileImage: 1,
                  gender: 1,
                  relatedProfile: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$result",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            userId: new Types.ObjectId(id),
          },
        },
        //pending profile relation check
        {
          $lookup: {
            from: "profiles",
            let: { teamRoleId: "$teamRoleid", profileId: "$profileId" },
            localField: "userId",
            foreignField: "_id",
            as: "relationCheck",
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $or: [
                          {
                            $in: ["$$teamRoleId", "$relatedTeamRole._id"],
                          },
                          {
                            $in: ["$$profileId", "$relatedProfile._id"],
                          },
                        ],
                      },
                      {
                        $eq: ["$isDelete", false],
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
        {
          $addFields: {
            relationCount: {
              $size: "$relationCheck",
            },
          },
        },
        {
          $addFields: {
            hide: {
              $cond: {
                if: {
                  $gt: ["$relationCount", 0],
                },
                then: true,
                else: false,
              },
            },
          },
        },
        {
          $project: {
            _id: { $ifNull: ["$teamRoleid", ""] },
            memberId: {
              _id: { $ifNull: ["$profileId", ""] },
              name: { $ifNull: ["$result.name", "$name"] },
              profileImage: { $ifNull: ["$result.profileImage", ""] },
              firstName: { $ifNull: ["$result.firstName", "$name"] },
              lastName: { $ifNull: ["$result.lastName", ""] },
              status: { $ifNull: ["$status", ""] },
            },
            role: { $ifNull: ["$role", ""] },
            createdAt: 1,
            hide: 1,
          },
        },
        {
          $sort: {
            createdAt: 1,
          },
        },
      ]);

      parentDetail = await ProfileModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(id),
          },
        },
        {
          $project: {
            _id: 1,
            relatedProfiles: {
              $filter: {
                input: "$relatedProfile",
                as: "profile",
                cond: {
                  $eq: ["$$profile.relationship", "Guardian"],
                },
              },
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "relatedProfiles._id",
            foreignField: "_id",
            as: "profileDataTwo",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "profileId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        teamId: new Types.ObjectId(req.query.teamId as string),
                        isDeleted: false,
                        status: "Accepted",
                      },
                    },
                  ],
                },
              },
              {
                $addFields: {
                  teamRoleCount: {
                    $size: "$teamRole",
                  },
                },
              },
              {
                $addFields: {
                  hide: {
                    $cond: {
                      if: {
                        $gt: ["$teamRoleCount", 0],
                      },
                      then: true,
                      else: false,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $match: {
                        isAuthorised: true,
                      },
                    },
                    {
                      $project: {
                        phone: 1,
                        countryCode: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  hide: 1,
                  name: 1,
                  lastName: 1,
                  firstName: 1,
                  _id: 1,
                  profileImage: 1,
                  email: 1,
                  phone: "$accountData.phone",
                  countryCode: "$accountData.countryCode",
                  createdAt: 1,
                },
              },
              {
                $project: {
                  name: {
                    $toLower: {
                      $ifNull: ["$name", ""],
                    },
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: {
                    $ifNull: ["$_id", ""],
                  },
                  profileId: {
                    $ifNull: ["$_id", ""],
                  },
                  teamRoleId: "",
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                  email: {
                    $ifNull: ["$email", ""],
                  },
                  phone: {
                    $ifNull: ["$phone", ""],
                  },
                  countryCode: {
                    $ifNull: ["$countryCode", ""],
                  },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $group: {
                  name: {
                    $first: "$name",
                  },
                  lastName: {
                    $first: "$lastName",
                  },
                  firstName: {
                    $first: "$firstName",
                  },
                  _id: "$_id",
                  profileImage: {
                    $first: "$profileImage",
                  },
                  profileId: {
                    $first: "$profileId",
                  },
                  teamRoleId: {
                    $first: "$teamRoleId",
                  },
                  email: {
                    $first: "$email",
                  },
                  phone: {
                    $first: "$phone",
                  },
                  countryCode: {
                    $first: "$countryCode",
                  },
                  hide: { $first: "$hide" },
                  teamRolesCount: { $first: "$teamRolesCount" },
                  createdAt: { $first: "$createdAt" },
                },
              },
              {
                $project: {
                  name: {
                    $ifNull: ["$name", ""],
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: "$teamRoleId",
                  profileId: 1,
                  profileImage: 1,
                  email: 1,
                  phone: 1,
                  countryCode: 1,
                  teamRolesCount: 1,
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $project: {
                  _id: { $ifNull: ["$_id", ""] },
                  memberId: {
                    _id: { $ifNull: ["$profileId", ""] },
                    name: { $ifNull: ["$name", ""] },
                    lastName: { $ifNull: ["$lastName", ""] },
                    firstName: { $ifNull: ["$firstName", ""] },
                    profileImage: { $ifNull: ["$profileImage", ""] },
                  },
                  role: { $ifNull: ["$guardian", "guardian"] },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $sort: {
                  createdAt: 1,
                },
              },
            ],
          },
        },
        {
          $project: {
            parentData: "$profileDataTwo",
          },
        },
      ]);

      // giving kid detail
      kidDetail = await ProfileModel.aggregate([
        {
          $match: {
            _id: new Types.ObjectId(id),
          },
        },
        {
          $project: {
            _id: 1,
            relatedProfiles: {
              $filter: {
                input: "$relatedProfile",
                as: "profile",
                cond: {
                  $ne: ["$$profile.relationship", "Guardian"],
                },
              },
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "relatedProfiles._id",
            foreignField: "_id",
            as: "kidDataTwo",
            pipeline: [
              {
                $match: {
                  isDelete: false,
                },
              },
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "profileId",
                  as: "teamRole",
                  pipeline: [
                    {
                      $match: {
                        teamId: new Types.ObjectId(req.query.teamId as string),
                        isDeleted: false,
                        status: "Accepted",
                      },
                    },
                  ],
                },
              },
              {
                $addFields: {
                  teamRoleCount: {
                    $size: "$teamRole",
                  },
                },
              },
              {
                $addFields: {
                  hide: {
                    $cond: {
                      if: {
                        $gt: ["$teamRoleCount", 0],
                      },
                      then: true,
                      else: false,
                    },
                  },
                },
              },
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $match: {
                        isAuthorised: true,
                      },
                    },
                    {
                      $project: {
                        phone: 1,
                        countryCode: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  hide: 1,
                  name: 1,
                  lastName: 1,
                  firstName: 1,
                  _id: 1,
                  profileImage: 1,
                  email: 1,
                  phone: "$accountData.phone",
                  countryCode: "$accountData.countryCode",
                  createdAt: 1,
                },
              },
              {
                $project: {
                  name: {
                    $toLower: {
                      $ifNull: ["$name", ""],
                    },
                  },
                  lastName: {
                    $ifNull: ["$lastName", ""],
                  },
                  firstName: {
                    $ifNull: ["$firstName", ""],
                  },
                  _id: {
                    $ifNull: ["$_id", ""],
                  },
                  profileId: {
                    $ifNull: ["$_id", ""],
                  },
                  teamRoleId: "",
                  profileImage: {
                    $ifNull: ["$profileImage", ""],
                  },
                  email: {
                    $ifNull: ["$email", ""],
                  },
                  phone: {
                    $ifNull: ["$phone", ""],
                  },
                  countryCode: {
                    $ifNull: ["$countryCode", ""],
                  },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $group: {
                  name: {
                    $first: "$name",
                  },
                  lastName: {
                    $first: "$lastName",
                  },
                  firstName: {
                    $first: "$firstName",
                  },
                  _id: "$_id",
                  profileImage: {
                    $first: "$profileImage",
                  },
                  profileId: {
                    $first: "$profileId",
                  },
                  teamRoleId: {
                    $first: "$teamRoleId",
                  },
                  email: {
                    $first: "$email",
                  },
                  phone: {
                    $first: "$phone",
                  },
                  countryCode: {
                    $first: "$countryCode",
                  },
                  hide: {
                    $first: "$hide",
                  },
                  createdAt: { $first: "$createdAt" },
                },
              },
              {
                $project: {
                  _id: { $ifNull: ["$teamRoleId", ""] },
                  memberId: {
                    _id: { $ifNull: ["$profileId", ""] },
                    name: { $ifNull: ["$name", ""] },
                    lastName: { $ifNull: ["$lastName", ""] },
                    firstName: { $ifNull: ["$firstName", ""] },
                    profileImage: { $ifNull: ["$profileImage", ""] },
                  },
                  role: { $ifNull: ["$player", "player"] },
                  hide: 1,
                  createdAt: 1,
                },
              },
              {
                $sort: {
                  createdAt: 1,
                },
              },
            ],
          },
        },
        {
          $project: {
            kidData: "$kidDataTwo",
          },
        },
      ]);
    }
    let parentIDS = [];
    let parentData = [];
    if (parentDetail[0].parentData.length > 0) {
      for (let parent of parentDetail[0].parentData) {
        if (parent.memberId._id == "") {
          parentData.push(parent);
        } else {
          if (parentData.length < 1) {
            parentData.push(parent);
            parentIDS.push(parent.memberId._id.toString());
          }
          if (!parentIDS.includes(parent.memberId._id.toString())) {
            parentData.push(parent);
            parentIDS.push(parent.memberId._id.toString());
          }
        }
      }
    }

    let kidIDS = [];
    let kidData = [];
    if (kidDetail[0].kidData.length > 0) {
      for (let kid of kidDetail[0].kidData) {
        if (kid.memberId._id == "") {
          kidData.push(kid);
        } else {
          if (kidData.length < 1) {
            kidData.push(kid);
            kidIDS.push(kid.memberId._id.toString());
          }
          if (!kidIDS.includes(kid.memberId._id.toString())) {
            kidData.push(kid);
            kidIDS.push(kid.memberId._id.toString());
          }
        }
      }
    }

    if (result.length < 1) {
      return sendResponse(res, true, 404, "Players detail not found.");
    }

    return sendResponse(
      res,
      true,
      200,
      "Players detail fetched successfully.",
      {
        teamMembers: result,
        parentDetails: parentData,
        kidDetails: kidData,
      }
    );
  } catch (err) {
    logger.error(`team.controller.getTeamMembersAndRelations: internal error`, {
      err,
    });
    next(err);
  }
};

function checkTeam(team: { teamId: null }) {
  if (team.teamId != null) return team;
}

/**
 * @method filterTeamMembers
 * @param {eventId,gender,divisionId,team,role}
 * @description             Created for messages tab in web app to filter members on basis of event,team,role,gender and division
 * @returns {[Object]}
 */
export const filterTeamMembers = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const loggedInUser = await UserModel.findById(req.user.id)
      .select(["organizationid"])
      .lean();
    if (!loggedInUser) {
      return sendResponse(res, false, 404, "Logged in user not found.");
    }
    const limit = req.query.limit
      ? parseInt(req.query.limit as string)
      : 100000;
    const page = req.query.page ? parseInt(req.query.page as string) : 1;
    const skipData = limit * (page - 1);
    const condition = {
      organizationid: new Types.ObjectId(loggedInUser.organizationid),
      isDeleted: false,
    };
    const pipeline = webchatPipelineHelper(condition, req);
    const totalMembers = await EventModel.aggregate(pipeline);
    const returnAsPerPagination = totalMembers.slice(
      skipData,
      skipData + limit
    );
    return sendResponse(
      res,
      true,
      200,
      "Members filtered successfully.",
      returnAsPerPagination,
      totalMembers.length
    );
  } catch (error) {
    logger.error(`team.controller.filterTeamMembers: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method getTeamByUserId
 * @param {objectId} id     user id to get all teams
 * @description             used in mobile app
 * @returns {message}
 */
export const getTeamByUserId = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.userId);
    if (!req.query.userId) {
      return sendResponse(res, false, 422, "User id required.");
    }
    let check = await ProfileModel.findOne({
      _id: req.query.userId,
    }).lean();
    if (!check) {
      return sendResponse(res, false, 404, "User not found.");
    }
    // eslint-disable-next-line no-prototype-builtins
    if (!check.hasOwnProperty("selectedTeam")) {
      check.selectedTeam = "634e48d4c5dbb6dd91d01775";
    }
    let condition = {
      profileId: new Types.ObjectId(req.query.userId as string),
      status: "Accepted",
      isDeleted: false,
    };

    let result = await TeamRoleModel.aggregate([
      {
        $match: { ...condition },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$teamId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $eq: ["$teamId", "$$teamId"],
                    },
                    {
                      $eq: [
                        "$profileId",
                        new Types.ObjectId(req.query.userId as string),
                      ],
                    },
                    {
                      $eq: ["$isDeleted", false],
                    },
                    {
                      $eq: ["$status", "Accepted"],
                    },
                  ],
                },
              },
            },
            {
              $project: {
                role: 1,
              },
            },
          ],
          as: "teaminvites",
        },
      },
      {
        $addFields: {
          myTeamRole: {
            $function: {
              body: function (teaminvites: any[]) {
                if (teaminvites.length == 0) {
                  return "";
                } else if (teaminvites.length > 1) {
                  let roles = ["coach", "assistantCoach", "programManager"];
                  let role = "";
                  let teamRoles = [];
                  for (let invite of teaminvites) {
                    if (roles.includes(invite.role)) {
                      return invite.role;
                    } else {
                      teamRoles.push(invite.role);
                      role = invite.role;
                    }
                  }
                  if (teamRoles.includes("guardian")) {
                    role = "guardian";
                  }
                  return role;
                } else {
                  return teaminvites[0].role;
                }
              },
              args: ["$teaminvites"],
              lang: "js",
            },
          },
        },
      },
      {
        $group: {
          _id: {
            teamId: "$teamId",
          },
          teamId: {
            $first: "$teamId",
          },
          invitationId: {
            $first: "$_id",
          },
          role: {
            $first: "$myTeamRole",
          },
          createdAt: {
            $first: "$createdAt",
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "teamId",
          foreignField: "teamId",
          as: "teamCoachData",
          pipeline: [
            {
              $match: {
                role: "coach",
                status: "Accepted",
                isDeleted: false,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $project: {
                      lastName: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teamCoachData: {
            $first: "$teamCoachData",
          },
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teamId",
          foreignField: "_id",
          as: "teamId",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            ...getSportData(),
            {
              $project: {
                name: 1,
                organizationAdded: 1,
                logo: 1,
                teamJoinCode: { $ifNull: ["$teamJoinCode", ""] },
                primaryTeamColor: 1,
                secondaryTeamColor: 1,
                tertiaryTeamColor: 1,
                colorCode: 1,
                gender: 1,
                minGrade: 1,
                maxGrade: 1,
                organizationid: 1,
                deactivatedAt: { $ifNull: ["$deactivatedAt", ""] },
                sportData: { $ifNull: ["$sportData", {}] },
                createdAt: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamId",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "teamId._id",
          foreignField: "teams.teamid",
          as: "lastScheduledGame",
          pipeline: [
            {
              $match: {
                status: "published",
              },
            },
            {
              $sort: {
                createdAt: -1,
              },
            },
            {
              $limit: 1,
            },
            {
              $project: {
                createdAt: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$lastScheduledGame",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "coachevents",
          localField: "teamId._id",
          foreignField: "myTeam",
          as: "lastPracticeGame",
          pipeline: [
            {
              $match: {
                isDeleted: false,
              },
            },
            {
              $sort: {
                createdAt: -1,
              },
            },
            {
              $limit: 1,
            },
            {
              $project: {
                createdAt: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$lastPracticeGame",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          greaterDate: {
            $cond: {
              if: {
                $gt: [
                  "$lastScheduledGame.createdAt",
                  "$lastPracticeGame.createdAt",
                ],
              },
              then: "$lastScheduledGame.createdAt",
              else: "$lastPracticeGame.createdAt",
            },
          },
        },
      },
      {
        $addFields: {
          greaterDate: { $ifNull: ["$greaterDate", "$createdAt"] },
        },
      },
      {
        $sort: {
          greaterDate: -1,
        },
      },
      {
        $project: {
          _id: "$invitationId",
          teamId: 1,
          role: 1,
          createdAt: 1,
          teamCoachLastName: {
            $ifNull: ["$teamCoachData.profileData.lastName", ""],
          },
        },
      },
    ]);

    result.unshift(STATIC_TEAM_HOOP_DATA);
    const filterResult = result.filter(checkTeam);
    if (filterResult.length < 1) {
      //Added for temporary basis to check offline API chaining performance
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          result: [],
          teamId: STATIC_TEAM_HOOP_DATA._id,
        };
      }
      return sendResponse(res, true, 404, "Teams detail not found.");
    }
    let isTeamCorrect = false;
    for (let team of filterResult) {
      if (
        JSON.stringify(team.teamId._id) === JSON.stringify(check.selectedTeam)
      )
        isTeamCorrect = true;
    }
    if (!isTeamCorrect) check.selectedTeam = "634e48d4c5dbb6dd91d01775";

    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Teams detail fetched successfully.",
        totalRecords: 0,
        data: {
          result: filterResult,
          teamId: check.selectedTeam,
        },
      };
    }
    return sendResponse(res, true, 200, "Teams detail fetched successfully.", {
      result: filterResult,
      teamId: check.selectedTeam,
    });
  } catch (err) {
    logger.error(`team.controller.getTeamByUserId: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method getMyHomeTeams
 * @param {objectId} id     user id to get all teams
 * @description             used in mobile app
 * @returns {message}
 */
export const getMyHomeTeams = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let searchByName = "",
      result,
      totalCount: any = 0;
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 100;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);
    if (req.query.searchByName) searchByName = req.query.searchByName as string;
    await validateMongoObjectId(req.query.userId);
    if (!req.query.userId) {
      return sendResponse(res, false, 422, "User id required.");
    }
    let check = await ProfileModel.findById(req.query.userId).lean();
    if (!check) {
      return sendResponse(res, false, 404, "User not found.");
    }
    // eslint-disable-next-line no-prototype-builtins
    if (!check.hasOwnProperty("selectedTeam")) {
      check.selectedTeam = "634e48d4c5dbb6dd91d01775";
    }
    let condition: any = {
      status: "Accepted",
    };
    if (!req.query.searchByName)
      condition.teamId = {
        $ne: new Types.ObjectId(check.selectedTeam as string),
      };

    let phoneNumbers: any = await AccountModel.find({
      $and: [
        {
          phone: {
            $exists: true,
          },
        },
        {
          phone: {
            $ne: "",
          },
        },
        { isDelete: false },
        {
          isAdmin: true,
        },
      ],
    })
      .lean()
      .select(["phone"]);

    phoneNumbers = phoneNumbers.map((obj: any) => obj.phone);
    if (phoneNumbers.includes(req.user.phone as string)) {
      let eventCondition: any = {};
      if (req.query.eventId) {
        if (Types.ObjectId.isValid(req.query.eventId as string)) {
          let check = await EventModel.findById(req.query.eventId)
            .select("_id")
            .lean();
          if (!check) {
            return sendResponse(res, false, 404, "Event not found.");
          }
          eventCondition.event = check._id;
        }
      }
      let eventRegistration = await EventRegistration.find({
        ...eventCondition,
        registeredName: { $regex: searchByName, $options: "i" },
      })
        .lean()
        .select("team");
      eventRegistration = JSON.parse(JSON.stringify(eventRegistration));
      let byRegisteredName = eventRegistration.map(
        (x) => new Types.ObjectId(x.team)
      );

      let matchArray: any[] = [
        {
          "teamId.name": { $regex: searchByName, $options: "i" },
        },
      ];

      matchArray.push({ "teamId._id": { $in: byRegisteredName } });
      matchArray.push({
        stringId: { $regex: searchByName, $options: "i" },
      });

      let pipeline: PipelineStage[] = [
        {
          $match: {
            isDelete: false,
          },
        },
        ...getSportData(),
        {
          $project: {
            _id: "$_id",
            teamId: {
              _id: "$_id",
              name: "$name",
              organizationAdded: "$organizationAdded",
              logo: "$logo",
              primaryTeamColor: "$primaryTeamColor",
              secondaryTeamColor: "$secondaryTeamColor",
              tertiaryTeamColor: "$tertiaryTeamColor",
              colorCode: "$colorCode",
              gender: "$gender",
              minGrade: "$minGrade",
              maxGrade: "$maxGrade",
              createdAt: "$createdAt",
              teamJoinCode: "$teamJoinCode",
              sportData: { $ifNull: ["$sportData", {}] },
            },
            role: "coach",
          },
        },
        {
          $addFields: {
            stringId: { $toString: "$_id" },
          },
        },
        ...getTeamCoachLastName(),
        {
          $match: {
            $or: matchArray,
          },
        },
        {
          $sort: {
            "teamId.createdAt": -1,
          },
        },
        {
          $project: {
            stringId: 0,
          },
        },
        {
          $setWindowFields: {
            output: { total: { $count: {} } },
          },
        },
      ];
      pipeline.push({ $skip: skipData }, { $limit: limit });
      result = await TeamModel.aggregate(pipeline);
      if (result.length > 0) {
        totalCount = result[0].total;
      }
    } else {
      condition.profileId = new Types.ObjectId(req.query.userId as string);

      result = await TeamRoleModel.aggregate([
        {
          $match: {
            ...condition,
          },
        },
        {
          $lookup: {
            from: "teams", // Replace "teams" with the actual name of the Team collection
            localField: "teamId",
            foreignField: "_id",
            as: "teamId",
          },
        },
        {
          $unwind: "$teamId",
        },
        {
          $match: {
            "teamId.name": { $regex: searchByName, $options: "i" },
          },
        },
        {
          $project: {
            _id: 1,
            role: 1,
            teamId: {
              _id: 1,
              name: 1,
              organizationAdded: 1,
              logo: 1,
              primaryTeamColor: 1,
              secondaryTeamColor: 1,
              tertiaryTeamColor: 1,
              colorCode: 1,
              gender: 1,
              minGrade: 1,
              maxGrade: 1,
            },
          },
        },
        ...getTeamCoachLastName(),
        {
          $sort: { createdAt: -1 },
        },
        {
          $skip: skipData,
        },
        {
          $limit: limit,
        },
      ]);

      totalCount = await TeamRoleModel.countDocuments({
        ...condition,
      })
        .lean()
        .select(["_id"]);
    }

    const getSelectedTeamData = await TeamRoleModel.findOne({
      teamId: check.selectedTeam,
    })
      .populate([
        {
          path: "teamId",
          select: [
            "name",
            "organizationAdded",
            "logo",
            "primaryTeamColor",
            "secondaryTeamColor",
            "tertiaryTeamColor",
            "colorCode",
            "gender",
            "minGrade",
            "maxGrade",
          ],
          // skipInvalidIds: true,
        },
      ])
      .lean()
      .select(["_id", "role"]);

    if ((req.query.page as string) == "1" && !req.query.searchByName) {
      if (
        getSelectedTeamData &&
        getSelectedTeamData.teamId._id.toString() != "634e48d4c5dbb6dd91d01775"
      ) {
        result.unshift(getSelectedTeamData);
      }
      result.unshift(STATIC_TEAM_HOOP_DATA);
    }
    let filterResult = result.filter(checkTeam);
    if (filterResult.length < 1) {
      return sendResponse(res, true, 404, "Teams detail not found.");
    }

    return sendResponse(
      res,
      true,
      200,
      "Teams detail fetched successfully.",
      {
        result: filterResult,
        teamId: check.selectedTeam,
      },
      totalCount
    );
  } catch (err) {
    logger.error(`team.controller.getMyHomeTeams: internal error`, {
      err,
    });
    next(err);
  }
};
/**
 * @method getMyteamsChatDetails
 * @param {objectId} id     user id to get all teams
 * @description             used in mobile app
 * @returns {message}
 */
export const getMyteamsChatDetails = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.userId);
    if (!req.query.userId) {
      return sendResponse(res, true, 422, "User id required.");
    }
    // Fetch all team ids of user
    const userTeamIds = await getProfileTeamIds(req.query.userId as string)
    let pipelineForTeamGroups: PipelineStage[] = [
      {
        $match:{
          _id: { $in: userTeamIds },
          isDelete:false
        }
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          let: { teamId: "$_id" },
          as: "myInvite",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                status: "Accepted",
                profileId: new Types.ObjectId(req.query.userId as string),
              }
            },
            {
              $project: {
                profileId: 1,
                role: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$myInvite",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "chatgroups",
          localField: "_id",
          foreignField: "teamId",
          as: "teamChatGroups",
          pipeline: [
            {
              $project: {
                teamId: { $toString: "$teamId" },
                groupId: { $toString: "$groupId" },
              },
            },
            {
              $addFields: {
                announcementGroup: {
                  $toString: { $concat: ["psa", { $toString: "$teamId" }] },
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "playerDetails",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: "player",
                status: "Accepted",
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "playerDetails",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$playerDetails",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $group: {
                _id: "$playerDetails._id",
                firstName: { $first: "$playerDetails.firstName" },
                lastName: { $first: "$playerDetails.lastName" },
                profileImage: { $first: "$playerDetails.profileImage" },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "coachDetails",
          pipeline: [
            {
              $match: {
                $or: [
                  {
                    role: "coach",
                  },
                  {
                    role: "assistantCoach",
                  },
                ],
                status: "Accepted",
                isDeleted: false,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "coachDetails",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$coachDetails",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $group: {
                _id: "$coachDetails._id",
                firstName: { $first: "$coachDetails.firstName" },
                lastName: { $first: "$coachDetails.lastName" },
                profileImage: { $first: "$coachDetails.profileImage" },
                role: { $first: "$role" },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "supportingCastDetails",
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    {
                      $ne: ["$role", "coach"],
                    },
                    {
                      $ne: ["$role", "player"],
                    },
                    {
                      $ne: ["$role", "assistantCoach"],
                    },
                  ],
                },
                status: "Accepted",
                isDeleted: false,
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "supportingCastDetails",
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$supportingCastDetails",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $group: {
                _id: "$supportingCastDetails._id",
                firstName: { $first: "$supportingCastDetails.firstName" },
                lastName: { $first: "$supportingCastDetails.lastName" },
                profileImage: { $first: "$supportingCastDetails.profileImage" },
              },
            },
          ],
        },
      },
      {
        $addFields: {
          "teamChatGroups.teamName": "$name",
        },
      },
      {
        $project: {
          name: 1,
          logo: 1,
          colorCode: 1,
          playerDetails: 1,
          coachDetails: 1,
          gender: { $ifNull: ["$gender", ""] },
          minGrade: { $ifNull: ["$minGrade", ""] },
          maxGrade: { $ifNull: ["$maxGrade", ""] },
          teamChatGroups: {
            $filter: {
              input: "$teamChatGroups",
              as: "group",
              cond: {
                $ne: [
                  "$$group.groupId",
                  { $concat: ["psa", "$$group.teamId"] },
                ],
              },
            },
          },
          teamCoachArray: {
            $filter: {
              input: "$coachDetails",
              as: "group",
              cond: {
                $eq: ["$$group.role", "coach"],
              },
            },
          },
          supportingCastDetails: 1,
          profileId: "$myInvite.profileId",
          role: "$myInvite.role",
          createdAt: 1,
        },
      },
      {
        $addFields: {
          teamCoach: { $arrayElemAt: ["$teamCoachArray", 0] },
        },
      },
      {
        $addFields: {
          teamCoachLastName: { $ifNull: ["$teamCoach.lastName", ""] },
        },
      },
    ];
    let teamGroups = await TeamModel.aggregate(pipelineForTeamGroups);
    let teamIds = [];
    for (let singleTeam of teamGroups) {
      teamIds.push(singleTeam._id);
    }
    let leagueGroups = await EventRegistration.aggregate([
      {
        $match: {
          team: { $in: teamIds },
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                name: 1,
                logo: 1,
                organizationid: 1,
              },
            },
          ],
          as: "eventDetail",
        },
      },
      {
        $unwind: "$eventDetail",
      },
      {
        $addFields: {
          eventName: "$eventDetail.name",
          eventLogo: "$eventDetail.logo",
          eventId: "$eventDetail._id",
          eventOrganization: "$eventDetail.organizationid",
        },
      },
      {
        $lookup: {
          from: "chatgroups",
          localField: "event",
          foreignField: "eventId",
          pipeline: [
            {
              $project: {
                groupId: 1,
              },
            },
          ],
          as: "leagueChatGroups",
        },
      },
      // teamIds used to fetch these are already confirming user is part of team
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                isDeleted: false,
                profileId: new Types.ObjectId(req.query.userId as string),
              },
            },
            {
              $project: {
                usersId: "$profileId",
              },
            },
          ],
          as: "leagueMembers",
        },
      },
      {
        $match: {
          leagueMembers: { $ne: [] },
        },
      },
      {
        $lookup: {
          from: "userorganizations",
          localField: "eventOrganization",
          foreignField: "organizationid",
          pipeline: [
            {
              $project: {
                usersid: "$userid",
              },
            },
          ],
          as: "leagueOrganizationMembers",
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $project: {
          eventLogo: 1,
          eventName: 1,
          eventId: 1,
          createdAt: 1,
          chatGroups: "$leagueChatGroups",
          leagueMembers: 1,
          leagueOrganizationMembers: 1,
        },
      },
      {
        $group: {
          _id: "$eventName",
          latestRegisteredEventTime: { $max: "$createdAt" },
          leagueMembers: { $push: "$leagueMembers" },
          document: { $first: "$$ROOT" },
        },
      },
      { $replaceRoot: { newRoot: "$document" } },
    ]);
    pipelineForTeamGroups.length -= 1;
    pipelineForTeamGroups.push(
      {
        $project: {
          name: 1,
          logo: 1,
          colorCode: 1,
          playerDetails: 1,
          coachDetails: 1,
          // teamChatGroups: 1,
          teamChatGroups: {
            $filter: {
              input: "$teamChatGroups",
              as: "group",
              cond: {
                $eq: [
                  "$$group.groupId",
                  { $concat: ["psa", "$$group.teamId"] },
                ],
              },
            },
          },
          supportingCastDetails: 1,
          profileId: "$myInvite.profileId",
          role: "$myInvite.role",
          createdAt: 1,
        },
      },
      {
        $match: {
          teamChatGroups: { $ne: [] },
        },
      }
    );
    let teamAnnouncementGroups = await TeamModel.aggregate(
      pipelineForTeamGroups
    );
    if (teamGroups.length < 1) {
      if (req.route.path == "/getOfflineData/bucket1") {
        return {
          status: true,
          statusCode: 404,
          statusMessage: "Teams detail not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 404, "Teams detail not found.");
    }
    let announcements = {
      leagueGroups: leagueGroups,
      teamAnnouncements: teamAnnouncementGroups,
    };

    let announcement = {
      _id: "teamAndLeaguesAnnouncements",
      name: "Announcement",
    };

    const data = {
      teamArray: teamGroups,
      leagueArray: leagueGroups,
      announcements,
      announcement,
    };
    //Added for temporary basis to check offline API chaining performance
    if (req.route.path == "/getOfflineData/bucket1") {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Teams detail fetched successfully.",
        totalRecords: 0,
        data,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "Teams detail fetched successfully.",
      data
    );
  } catch (err) {
    logger.error(`team.controller.getMyteamsChatDetails: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method getUpdateTokenByTeamId
 * @param {objectId} id     To get updated token by team id
 * @description             used in mobile app  to get token by team
 * @returns {message}
 */
export const getUpdateTokenByTeamId = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await validateMongoObjectId(req.query.teamId);
    if (!req.query.teamId) {
      return sendResponse(res, true, 422, "Team Id required.");
    }

    if (!req.query.role) {
      return sendResponse(res, true, 422, "Team role required.");
    }

    let result = await TeamRoleModel.findOne({
      profileId: req.user.id as string,
      status: "Accepted",
      teamId: req.query.teamId,
    }).lean();

    if (!result) return sendResponse(res, false, 404, "Team Id not found.");

    const token = await generateJwt({
      id: req.user.id as string,
      role: req.query.role,
      phone: result.mobileNumber,
    });

    return sendResponse(res, true, 200, "User updated token.", token);
  } catch (err) {
    logger.error(`team.controller.getUpdateTokenByTeamId: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method createTeamWebApp
 * @param {}
 * @description             Crate Team Used in Web App
 * @returns {message}
 */
export const createTeamWebApp = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.body.eventId);
    let checkEventExist = await EventModel.findById(req.body.eventId).lean();
    if (!checkEventExist) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    if (!req.body.divisionId) {
      return sendResponse(res, true, 422, "Division id required.");
    }
    await validateMongoObjectId(req.body.divisionId);

    let checkDivisionExist = await DivisionModel.findById(
      req.body.divisionId
    ).lean();
    if (!checkDivisionExist) {
      return sendResponse(res, true, 404, "Division not found.");
    }

    let selectedZone = checkEventExist.timezone
      ? checkEventExist.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let currentDate = new Date();
    let updatedDate: string | Date = utcToZonedTime(
      currentDate,
      selectedZone.value
    );
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate =
      updatedDate +
      " " +
      selectedZone.label.substring(1, selectedZone.label.indexOf(")"));
    updatedDate = new Date(updatedDate).toISOString();

    let checkCoachExist,
      defaultPmProfile,
      defaultCoachProfile,
      coachProfileId,
      programMangerProfileId;
    if (req.body.coachPhoneNumber) {
      let coachName = req.body.coachName;
      coachName = coachName.trim().replace(/ +/g, " ");
      coachName = coachName.split(" ");
      checkCoachExist = await AccountModel.findOne({
        phone: req.body.coachPhoneNumber,
      }).lean();

      if (!checkCoachExist) {
        checkCoachExist = await AccountModel.create({
          phone: req.body.coachPhoneNumber,
        });

        defaultCoachProfile = await ProfileModel.create({
          firstName: coachName.length > 0 ? coachName[0] : "",
          lastName: coachName.length > 1 ? coachName[1] : "",
          name: req.body.coachName?.trim().replace(/ +/g, " "),
          accountId: checkCoachExist._id,
        });
        coachProfileId = defaultCoachProfile._id;
        //update default profile id to account
        await AccountModel.findByIdAndUpdate(checkCoachExist._id, {
          $set: {
            defaultProfileId: defaultCoachProfile._id,
            profiles: [defaultCoachProfile._id],
          },
        });
      } else {
        //Get default profile
        let defaultProfile = await ProfileModel.findOne({
          accountId: checkCoachExist._id,
          isDelete: false,
        }).lean();
        coachProfileId = defaultProfile._id;
      }
    }

    let checkProgramManagerExist;
    if (req.body.programeManagerCheck == true) {
      checkProgramManagerExist = await AccountModel.findOne({
        phone: req.body.programManagerPhoneNumber,
      }).lean();

      let programManagerName = req.body.programeManagerName;
      programManagerName = programManagerName.trim().replace(/ +/g, " ");
      programManagerName = programManagerName.split(" ");

      if (!checkProgramManagerExist) {
        checkProgramManagerExist = await AccountModel.create({
          phone: req.body.programManagerPhoneNumber,
        });

        defaultPmProfile = await ProfileModel.create({
          firstName: programManagerName.length > 0 ? programManagerName[0] : "",
          lastName: programManagerName.length > 1 ? programManagerName[1] : "",
          name: req.body.programeManagerName?.trim().replace(/ +/g, " "),
          accountId: checkProgramManagerExist._id,
        });
        programMangerProfileId = defaultPmProfile._id;
        //update default profile id to account
        await AccountModel.findByIdAndUpdate(checkProgramManagerExist._id, {
          $set: {
            defaultProfileId: defaultPmProfile._id,
            profiles: [defaultPmProfile._id],
          },
        });
      } else {
        //Get default profile
        let defaultProfile = await ProfileModel.findOne({
          accountId: checkProgramManagerExist._id,
          isDelete: false,
        }).lean();
        programMangerProfileId = defaultProfile._id;
      }
    }

    let teamObj = {
      ...req.body,
    };

    if (req.body.coachPhoneNumber) {
      teamObj.coaches = checkCoachExist._id;
      teamObj.createdBy = checkCoachExist._id;
    }
    if (req.body.programeManagerCheck == true) {
      teamObj.supportingCast = checkProgramManagerExist._id;
    }
    teamObj.divisions = req.body.divisionId;
    teamObj.teamJoinCode = randomString(
      6,
      "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    );
    let team = await TeamModel.create(teamObj);
    if (team) {
      // update user with selected Team so that in mobile end team visible
      if (req.body.coachPhoneNumber) {
        await AccountModel.updateOne(
          { _id: checkCoachExist._id },
          {
            $set: {
              selectedTeam: team._id,
            },
          }
        );
        let teamRoleEntry = await TeamRoleModel.create({
          profileId: coachProfileId,
          status: "Accepted",
          name: checkCoachExist.name,
          mobileNumber: checkCoachExist.phone,
          teamId: team._id,
          role: "coach",
        });
        //update team whith created team role
        await TeamModel.findByIdAndUpdate(team._id, {
          $addToSet: { teamMembers: teamRoleEntry._id },
        });
      }

      if (req.body.programeManagerCheck == true) {
        let teamRoleEntry = await TeamRoleModel.create({
          profileId: programMangerProfileId,
          status: "Accepted",
          name: checkProgramManagerExist.name,
          mobileNumber: checkProgramManagerExist.phone,
          teamId: team._id,
          role: "programManager",
        });

        //update team whith created team role
        await TeamModel.findByIdAndUpdate(team._id, {
          $addToSet: { teamMembers: teamRoleEntry._id },
        });
      }

      // new logic
      let abbr = "";

      let teamCoach = await TeamRoleModel.findOne({
        teamId: team._id,
        role: "coach",
        status: "Accepted",
      })
        .populate("profileId")
        .lean();
      let coachName = "N/A";
      if (teamCoach) {
        coachName = teamCoach.profileId?.lastName.slice(0, 3).toUpperCase();
      }
      let teamNames = team.name.split(" ");
      let teamCharacters = "";
      if (teamNames.length > 1) {
        for (let team of teamNames) {
          teamCharacters = teamCharacters.concat(team.charAt(0).toUpperCase());
        }
      } else {
        teamCharacters = teamNames[0].slice(0, 2).toUpperCase();
      }
      // eslint-disable-next-line no-unused-vars
      abbr = teamCharacters.concat("-", coachName).toUpperCase();

      if (
        moment(checkEventExist.registrationDeadlineTimezone).format(
          "YYYY-MM-DD"
        ) < moment(updatedDate).format("YYYY-MM-DD")
      ) {
        req.body.totalEventCosting += Number(
          checkEventExist.lateRegistrationFee
        );
      }

      await EventRegistration.create({
        team: team._id,
        event: req.body.eventId,
        gender: checkDivisionExist.gender,
        abbr: "",
        division: req.body.divisionId,
        createdBy: coachProfileId ? coachProfileId : programMangerProfileId,
        minimumGamePerteam: req.body.minimumGamePerteam,
        perGameCosting: req.body.perGameCosting,
        divisionCost: req.body.divisionCost,
        totalEventCosting: req.body.perGameCosting + req.body.divisionCost,
        registeredName: req.body.registeredName
          ? req.body.registeredName
          : team.name,
        coachNotes: req.body.coachNotes,
        totalDue: req.body.totalEventCosting,
        registrationFee: req.body.totalEventCosting,
        termsAndCondition: true,
      });
      let text = `Hello ${req.body.coachName}! ${checkEventExist.name} has invited you to join team ${req.body.name} on the All Ball App where you will find your practice and game schedule and see all team communication. Download the app now so you don't miss anything! https://link.allballapp.com/d7qckAAAEMb

Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv`;

      if (req.body.coachPhoneNumber) {
        await sendSms(
          checkCoachExist.phone,
          text,
          "Invite Coach and ProgramManager to event while creating team from web",
          req.route.path
        );
      }

      if (req.body.programeManagerCheck == true) {
        text = `Hello ${req.body.programeManagerName}! ${checkEventExist.name} has invited you to join team ${req.body.name} on the All Ball App where you will find your practice and game schedule and see all team communication. Download the app now so you don't miss anything! https://link.allballapp.com/d7qckAAAEMb

Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv`;
        await sendSms(
          checkProgramManagerExist.phone,
          text,
          "Invite Coach and ProgramManager to event while creating team from web",
          req.route.path
        );
      }

      if (checkEventExist?.requirement?.length > 0) {
        const requirements = checkEventExist?.requirement;
        let teamRequirements = [];
        for (let requirement of requirements) {
          let checkIfTeamRequirementCreated =
            await TeamRequirementModel.findOne({
              //added check only on requirement setup and team id, and role
              requirementTypeId: requirement.requirementSetupId,
              teamId: team._id,
              applicableTeamRoles: { $in: [requirement.role] },
            }).lean();

          if (!checkIfTeamRequirementCreated) {
            teamRequirements.push({
              requirementTypeId: requirement.requirementSetupId,
              teamId: team._id,
              applicableTeamRoles: requirement.role,
              type: "event",
              neededByDate: checkEventExist.startDateTimezone,
              eventId: checkEventExist._id,
            });
          }
        }
        await TeamRequirementModel.create(teamRequirements);
        await updateRequirementsOfATeam(team._id);
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "Team created and registered for given event successfully.",
      team
    );
  } catch (err) {
    logger.error(`team.controller.createTeamWebApp: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method searchNcaTeam
 * @query {name}            team name to search
 * @description             used in mobile app
 * @returns {data}
 */
export const searchNcaTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let condition: any = {};
    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);

    let teamData = await NCATeam.find(condition)
      .lean()
      .skip(skipData)
      .limit(limit);
    let teamDataCount = await NCATeam.find(condition).lean();

    if (teamData.length < 1) {
      return sendResponse(res, true, 404, "Team not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      teamData,
      teamDataCount.length
    );
  } catch (error) {
    logger.error(`team.controller.searchNcaTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method searchNbaTeam
 * @query {name}            team name to search
 * @description             used in mobile app
 * @returns {data}
 */
export const searchNbaTeam = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let condition: any = {};
    req.query.search
      ? (condition.name = { $regex: req.query.search, $options: "i" })
      : {};
    let limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    let page = req.query.page ? parseInt(req.query.page as string) : 1;
    let skipData = limit * (page - 1);

    let teamData = await NBATeam.find(condition)
      .lean()
      .skip(skipData)
      .limit(limit);
    let teamDataCount = await NBATeam.find(condition).lean();

    if (teamData.length < 1) {
      return sendResponse(res, true, 404, "Team not found.");
    }

    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      teamData,
      teamDataCount.length
    );
  } catch (error) {
    logger.error(`team.controller.searchNbaTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method uploadGalleryImages
 * @query {eventId}            event id to get all registered teams for given event id
 * @description                used in web app
 * @returns {data}
 */
export const uploadGalleryImages = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const getTeam = await TeamModel.findById(req.body.teamId).lean();
    if (!getTeam) {
      return sendResponse(res, false, 400, "Team not found.");
    }

    const award = await addAward({
      fanId: req.user.id,
      activityName: "TeamPhotoAddition",
      teamId: req.body.teamId,
    });
    await TeamModel.updateOne(
      { _id: req.body.teamId },
      {
        $addToSet: {
          galleryImages: req.body.galleryImages,
        },
      }
    );
    const allTeamMembers = await getTeamRolesToSendPN(
      {
        isDeleted: false,
        profileId: { $ne: new mongoose.Types.ObjectId(req.user.id) },
        teamId: new mongoose.Types.ObjectId(req.body.teamId),
      },
      {
        $filter: {
          input: "$notificationPreferences",
          as: "setting",
          cond: {
            $eq: ["$$setting.pnType", "picture"],
          },
        },
      }
    );

    let notificationSendedTokens: string[] = [];
    for (let member of allTeamMembers) {
      if (
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length < 1) ||
        (!notificationSendedTokens.includes(member.fcmToken) &&
          member.preferenceSetting.length > 0 &&
          member.preferenceSetting[0].isActive)
      ) {
        FcmNotification(
          `📸 New Photo Alert! Just uploaded on team ${capitalizeFirstLetter(
            getTeam.name
          )}! 📸`,
          [member.fcmToken],
          {
            url: `allball://picture/${req.body.teamId.toString()}/${member.profileId.toString()}`,
            teamId: req.body.teamId.toString(),
            pnType: "picture",
            profileId: member.profileId.toString(),
          }
        );
        notificationSendedTokens.push(member.fcmToken);
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Team gallery updated successfully.",
      null,
      0,
      award
    );
  } catch (err) {
    logger.error(`team.controller.uploadGalleryImages: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method deleteGalleryImages
 * @query {eventId}            event id to get all registered teams for given event id
 * @description                used in web app
 * @returns {data}
 */
export const deleteGalleryImages = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const getTeam = await TeamModel.findById(req.body.teamId).lean();
    if (!getTeam) {
      return sendResponse(res, false, 400, "Team not found.");
    }

    await TeamModel.updateOne(
      { _id: req.body.teamId },
      {
        $pull: {
          galleryImages: { $in: req.body.galleryImages },
        },
      }
    );
    return sendResponse(res, true, 200, "Team gallery deleted successfully.");
  } catch (err) {
    logger.error(`team.controller.deleteGalleryImages: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method getGalleryImages
 * @query {eventId}            event id to get all registered teams for given event id
 * @description                used in web app
 * @returns {data}
 */
export const getGalleryImages = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const getTeam = await TeamModel.findById(req.query.teamId)
      .lean()
      .select(["galleryImages"]);
    if (!getTeam) {
      return sendResponse(res, false, 400, "Team not found.");
    }
    return sendResponse(
      res,
      true,
      200,
      "Team gallery fetched successfully.",
      getTeam
    );
  } catch (error) {
    logger.error(`team.controller.getGalleryImages: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method updateTeamRole
 * @query {teamId, memberId}   team id and member id to update team role
 * @description                used in mobile app
 * @returns {data}
 */
export const updateTeamRole = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let updateFailTeams = [];

    await updateRequirements(req.body.invitationId);
    if (req.body.invitationId != "" && req.body.invitationId != null) {
      //find in team role, if user not registered
      let checkTeamRole = await TeamRoleModel.findById(
        req.body.invitationId
      ).lean();
      if (checkTeamRole) {
        let checkCoachRoleExist;
        if (req.body.role == "coach") {
          checkCoachRoleExist = await TeamRoleModel.findOne({
            teamId: checkTeamRole.teamId,
            _id: { $ne: req.body.invitationId },
            status: "Accepted",
            role: "coach",
            isDeleted: false,
          }).lean();
        }

        let role = req.body.role;
        if (checkCoachRoleExist) {
          role = checkTeamRole.role;
        }

        //if a player role is changed to a non-player role, and the team member already has a non-player role on the team - allow the user to save the change.
        //On the BE - determine which of the two non-player teamroles is higher priority and keep that one, but soft-delete the other teamroles record.
        if (checkTeamRole.role == "player" && role != "player") {
          let checkIfNonPlayerExist = await TeamRoleModel.findOne({
            teamId: req.body.teamId,
            profileId: checkTeamRole.profileId,
            status: "Accepted",
            role: { $ne: "player" },
            isDeleted: false,
          }).lean();

          if (checkIfNonPlayerExist) {
            //if existing team role has low priority than new
            if (
              PERMISSIONS_ORDER.indexOf(checkIfNonPlayerExist.role) >
              PERMISSIONS_ORDER.indexOf(role)
            ) {
              await TeamRoleModel.findByIdAndUpdate(checkIfNonPlayerExist._id, {
                $set: { isDeleted: true },
              });
            } else {
              await TeamRoleModel.findByIdAndUpdate(req.body.invitationId, {
                $set: { isDeleted: true },
              });
            }
          }
        }

        await TeamRoleModel.updateOne(
          { _id: req.body.invitationId },
          {
            $set: {
              role: role,
            },
          }
        );

        await GameInvite.updateMany(
          {
            teamInvite: req.body.invitationId,
          },
          {
            $set: {
              role: role,
            },
          }
        );
        await coachEventInvite.updateOne(
          {
            teamInvite: req.body.invitationId,
          },
          {
            $set: {
              role: role,
            },
          }
        );
        return sendResponse(res, true, 200, "Role updated successfully.");
      } else {
        return sendResponse(res, false, 404, "User not found.");
      }
    }
    const getTeam = await TeamModel.findById(req.body.teamId)
      .lean()
      .select(["_id"]);
    if (!getTeam) {
      return sendResponse(res, false, 400, "Team not found.");
    }

    let oldMyRoleInTeam = await TeamRoleModel.findOne({
      teamId: req.body.teamId,
      profileId: req.body.userId,
      isDeleted: false,
      status: "Accepted",
    }).lean();
    let checkCoachRoleExist;
    if (req.body.role == "coach") {
      checkCoachRoleExist = await TeamRoleModel.findOne({
        teamId: req.body.teamId,
        profileId: { $ne: req.body.userId },
        status: "Accepted",
        role: "coach",
        isDeleted: false,
      }).lean();
    }

    let role = req.body.role;
    if (checkCoachRoleExist) {
      let failObj = {
        teamId: req.body.teamId,
        reason: "Coach role exist in team, can't update role.",
      };

      updateFailTeams.push(failObj);
      role = oldMyRoleInTeam.role;
    }

    await TeamRoleModel.updateOne(
      { _id: oldMyRoleInTeam._id },
      {
        $set: {
          role: role,
        },
      }
    );

    if (!checkCoachRoleExist) {
      if (req.body.role != oldMyRoleInTeam.role) {
        let allEventsCreated = await CoachEvent.find({
          $or: [
            {
              myTeam: req.body.teamId,
              isDeleted: false,
            },
            {
              opponentTeamId: req.body.teamId,
              isDeleted: false,
            },
          ],
        }).lean();

        for (let event of allEventsCreated) {
          await coachEventInvite.updateOne(
            {
              coachEvent: event._id,
              recipient: req.body.userId,
              isDeleted: false,
            },
            {
              $set: {
                role: req.body.role,
              },
            }
          );
        }

        await GameInvite.updateMany(
          {
            teamId: req.body.teamId,
            recipient: req.body.userId,
            isDeleted: false,
          },
          {
            $set: {
              role: req.body.role,
            },
          }
        );
      }
      return sendResponse(res, true, 200, "Role updated successfully.");
    }
  } catch (error) {
    logger.error(`team.controller.updateTeamRole: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method paidAlertToEventCoaches
 * @params {event}   Event id
 * @description      Send SMS to coaches who have not paid to event yet
 * @returns {data}
 */
export const paidAlertToEventCoaches = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.eventId) {
      return sendResponse(res, false, 400, "Please provide valid event id");
    }

    await validateMongoObjectId(req.body.eventId);

    const eventData = await EventModel.findById(req.body.eventId).populate("organizationid").lean();
    if(!eventData){
      return sendResponse(res, false, 404, "No event found");
    }
    const eventName = eventData?.name || "All Ball"
    const orgnanizationName = eventData?.organizationid?.nameOfOrganization	|| "All Ball"
    // let text = `${eventData.name} is reminding you about the registration payment due. Please complete the remaining charge as soon as possible.`;
    let text = `${orgnanizationName} is reminding you about the registration payment due for ${eventName}. Please complete the remaining charge as soon as possible.`
    if (req.body.teamId) {
      await validateMongoObjectId(req.body.teamId);

      const eventRegistrationDetails = await EventRegistration.aggregate([
        {
          $match: {
            event: new Types.ObjectId(req.body.eventId),
            team: new Types.ObjectId(req.body.teamId),
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "createdBy",
            foreignField: "_id",
            as: "result",
            pipeline: [
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  firstName: 1,
                  lastName: 1,
                  phone: "$accountData.phone",
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$result",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            phone: "$result.phone",
          },
        },
        {
          $lookup: {
            from: "users",
            localField: "createdBy",
            foreignField: "_id",
            as: "accountData",
            pipeline: [
              {
                $project: {
                  phone: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$accountData",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $project: {
            accountPhone: "$accountData.phone",
            phone: 1,
          },
        },
        {
          $project: {
            phone: {
              $ifNull: ["$phone", "$accountPhone"],
            },
          },
        },
      ]);

      if (
        eventRegistrationDetails.length > 0 &&
        eventRegistrationDetails[0]?.phone
      ) {
        await sendSms(
          eventRegistrationDetails[0].phone,
          text,
          "Alert to all coaches of event who have not paid yet",
          req.route.path
        );
      }

      return sendResponse(res, true, 200, text);
    } else {
      let coachData = await EventRegistration.aggregate([
        {
          $match: {
            event: new Types.ObjectId(req.body.eventId),
            paid: false,
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "team",
            foreignField: "_id",
            as: "teamsArr",
            pipeline: [
              {
                $lookup: {
                  from: "teamroles",
                  localField: "_id",
                  foreignField: "teamId",
                  as: "coachTeamRoles",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $and: [
                            {
                              $in: ["$role", ["coach", "assistantCoach"]],
                            },
                            {
                              $eq: ["$isDeleted", false],
                            },
                          ],
                        },
                      },
                    },
                    {
                      $project: {
                        profileId: 1,
                      },
                    },
                  ],
                },
              },
              {
                $project: {
                  coaches: "$coachTeamRoles",
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamsArr",
          },
        },
        {
          $addFields: {
            teamCoaches: "$teamsArr.coaches",
          },
        },
        {
          $unwind: {
            path: "$teamCoaches",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: "event",
            teamcoachesArray: {
              $push: "$teamCoaches",
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "teamcoachesArray.profileId",
            foreignField: "_id",
            as: "result",
            pipeline: [
              {
                $lookup: {
                  from: "users",
                  localField: "accountId",
                  foreignField: "_id",
                  as: "accountData",
                  pipeline: [
                    {
                      $project: {
                        phone: 1,
                      },
                    },
                  ],
                },
              },
              {
                $unwind: {
                  path: "$accountData",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $project: {
                  firstName: 1,
                  lastName: 1,
                  phone: "$accountData.phone",
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$result",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $project: {
            coach: "$result",
          },
        },
      ]);

      if (coachData.length > 0) {
        for (let coach of coachData) {
          if (coach.coach.phone) {
            await sendSms(
              coach.coach.phone,
              text,
              "Alert to all coaches of event who have not paid yet",
              req.route.path
            );
          }
        }
        return sendResponse(res, true, 200, text);
      }
    }
    return sendResponse(res, true, 200, "Coach not added in this event yet.");
  } catch (error) {
    logger.error(`team.controller.paidAlertToEventCoaches: internal error`, {
      error,
    });
    next(error);
  }
};
/**
 * @method updateGuestPlayerMobileNumber
 * @params {event}   Event id
 * @description      Send SMS to coaches who have not paid to event yet
 * @returns {data}
 */
export const updateGuestPlayerMobileNumber = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.invitationId) {
      return sendResponse(
        res,
        false,
        400,
        "Please provide valid invitation id"
      );
    }
    validateMongoObjectId(req.body.invitationId);

    //check if coach role
    let loggedInProfile = await ProfileModel.findById(req.user.id).lean();
    let roleOfloggedInProfile = await TeamRoleModel.findOne({
      teamId: loggedInProfile.selectedTeam,
      profileId: req.user.id,
      isDeleted: false,
      $or: [
        {
          role: "coach",
        },
        {
          role: "programManager",
        },
      ],
    }).lean();
    if (!roleOfloggedInProfile) {
      return sendResponse(
        res,
        false,
        400,
        "Only coach can update guest player details."
      );
    }

    let teamInvite = await TeamRoleModel.findByIdAndUpdate(
      req.body.invitationId,
      {
        $set: {
          mobileNumber: req.body.mobileNumber,
          countryCode: req.body.countryCode,
        },
      }
    );
    let team = await TeamModel.findById(teamInvite.teamId).lean();
    let name = `${loggedInProfile.firstName} ${loggedInProfile.lastName}`;
    await sendTeamInviteMsg(
      name,
      team.name,
      req.body.mobileNumber,
      "guest player update phone",
      req.route.path,
      teamInvite.name
    );

    let checkIfProfileExist = await AccountModel.findOne({
      phone: req.body.mobileNumber,
      isAuthorised: true,
    }).lean();
    if (checkIfProfileExist) {
      if (checkIfProfileExist.fcmToken) {
        const text = `${name} has invited you to join Team ${team.name} on the All Ball App. Please download the app to accept your invite. Watch the brief All Ball intro video: https://youtu.be/FcenuSW6ZW0?si=p5r6dK7-a-ihwUSv`;
        FcmNotification(text, [checkIfProfileExist.fcmToken], {
          url: `allball://invitation/teamInvite`,
        });
      }
    }
    return sendResponse(res, true, 200, "Invitation send successfully.");
  } catch (error) {
    logger.error(
      `team.controller.updateGuestPlayerMobileNumber: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * Description: get team counts
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getSelectedDivisonTeams = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select("createdBy organizationid");

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    if (!req.query.event) {
      return sendResponse(res, false, 404, "Please provide Event Id");
    }

    if (!req.query.division) {
      return sendResponse(res, true, 200, "", []);
    }
    let splitDivisonIds = (req.query.division as string).split(",");
    let divisionIds = splitDivisonIds.map((x: string) => new Types.ObjectId(x));

    const teams = await DivisionModel.aggregate([
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $match: {
          _id: {
            $in: divisionIds,
          },
        },
      },
      {
        $lookup: {
          from: "eventregistrations",
          localField: "_id",
          foreignField: "division",
          as: "teams",
          pipeline: [
            {
              $project: {
                team: 1,
                registeredName: 1,
              },
            },
            // {
            //   $lookup: {
            //     from: "teams",
            //     localField: "team",
            //     foreignField: "_id",
            //     as: "teamDetails",
            //   },
            // },
            // {
            //   $unwind: {
            //     path: "$teamDetails",
            //   },
            // },
            {
              $addFields: {
                teamName: "$registeredName",
              },
            },
            // {
            //   $unset: "teamDetails",
            // },
          ],
        },
      },
      {
        $project: {
          divisionName: 1,
          teams: 1,
        },
      },
    ]);

    const total = teams.length;
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      teams,
      total
    );
  } catch (error) {
    logger.error(`team.controller.getSelectedDivisonTeams: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: get team rosters AAU numbers details
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getTeamRostersAAUnumber = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.teamId) {
      return sendResponse(res, false, 404, "Team id required.");
    }

    const teams = await TeamModel.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(req.query.teamId as string),
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "playerDetails",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: "player",
                status: {
                  $ne: "Declined",
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                            countryCode: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $lookup: {
                      from: "requirements",
                      localField: "_id",
                      foreignField: "profileId",
                      as: "requirementData",
                      pipeline: [
                        {
                          $lookup: {
                            from: "requirementsetups",
                            localField: "requirementTypeId",
                            foreignField: "_id",
                            as: "defaultAAU",
                            pipeline: [
                              {
                                $match: {
                                  name: "AAU Number",
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$defaultAAU",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $sort: {
                            createdAt: -1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $addFields: {
                      requirementData: {
                        $arrayElemAt: ["$requirementData", 0],
                      },
                    },
                  },
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      firstName: 1,
                      lastName: 1,
                      auuCardNumber: {
                        $ifNull: ["$requirementData.requirementBody", ""],
                      },
                      phone: "$accountData.phone",
                      requirementBody: "$requirementData.requirementBody",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "requirements",
                localField: "_id",
                foreignField: "teamRoleId",
                as: "teamRoleRequirementData",
                pipeline: [
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "defaultAAU",
                      pipeline: [
                        {
                          $match: {
                            name: "AAU Number",
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$defaultAAU",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $sort: {
                      createdAt: -1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                teamRoleRequirementData: {
                  $arrayElemAt: ["$teamRoleRequirementData", 0],
                },
              },
            },
            {
              $project: {
                name: {
                  $ifNull: ["$profileData.name", "$name"],
                },
                profileId: {
                  $ifNull: ["$profileData._id", ""],
                },
                firstName: {
                  $ifNull: ["$profileData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$profileData.lastName", ""],
                },
                // : {
                //   $ifNull: [
                //     "$profileData.auuCardNumber",
                //     { $ifNull: ["$teamRoleRequirementData.AAUnumber", ""] },
                //   ],
                // },
                AAUnumber: {
                  $ifNull: [
                    "$profileData.requirementBody",
                    {
                      $ifNull: ["$teamRoleRequirementData.requirementBody", ""],
                    },
                  ],
                },
                mobileNumber: {
                  $ifNull: ["$accountData.phone", "$mobileNumber"],
                },
                countryCode: {
                  $ifNull: ["$accountData.countryCode", "$countryCode"],
                },
                inviteToAllBall: {
                  $ifNull: ["$inviteToAllBall", true],
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "coachDetails",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: "coach",
                status: {
                  $ne: "Declined",
                },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "profileData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                            countryCode: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $lookup: {
                      from: "requirements",
                      localField: "_id",
                      foreignField: "profileId",
                      as: "requirementData",
                      pipeline: [
                        {
                          $lookup: {
                            from: "requirementsetups",
                            localField: "requirementTypeId",
                            foreignField: "_id",
                            as: "defaultAAU",
                            pipeline: [
                              {
                                $match: {
                                  name: "AAU Number",
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$defaultAAU",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $sort: {
                            createdAt: -1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $addFields: {
                      requirementData: {
                        $arrayElemAt: ["$requirementData", 0],
                      },
                    },
                  },
                  {
                    $project: {
                      name: {
                        $concat: ["$firstName", " ", "$lastName"],
                      },
                      firstName: 1,
                      lastName: 1,
                      auuCardNumber: {
                        $ifNull: ["$requirementData.requirementBody", ""],
                      },
                      phone: "$accountData.phone",
                      requirementBody: "$requirementData.requirementBody",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$profileData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "requirements",
                localField: "_id",
                foreignField: "teamRoleId",
                as: "teamRoleRequirementData",
                pipeline: [
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "defaultAAU",
                      pipeline: [
                        {
                          $match: {
                            name: "AAU Number",
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$defaultAAU",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $sort: {
                      createdAt: -1,
                    },
                  },
                ],
              },
            },
            {
              $addFields: {
                teamRoleRequirementData: {
                  $arrayElemAt: ["$teamRoleRequirementData", 0],
                },
              },
            },
            {
              $project: {
                profileData: 1,
                name: {
                  $ifNull: ["$profileData.name", "$name"],
                },
                profileId: {
                  $ifNull: ["$profileData._id", ""],
                },
                firstName: {
                  $ifNull: ["$profileData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$profileData.lastName", ""],
                },
                AAUnumber: {
                  $ifNull: [
                    "$profileData.requirementBody",
                    {
                      $ifNull: ["$teamRoleRequirementData.requirementBody", ""],
                    },
                  ],
                },
                mobileNumber: {
                  $ifNull: ["$accountData.phone", "$mobileNumber"],
                },
                countryCode: {
                  $ifNull: ["$accountData.countryCode", "$countryCode"],
                },
                inviteToAllBall: {
                  $ifNull: ["$inviteToAllBall", true],
                },
              },
            },
          ],
        },
      },
      {
        $project: {
          playerDetails: 1,
          coachDetails: 1,
          name: 1,
          logo: 1,
        },
      },
    ]);

    let coachDetail = [];
    if (teams.length > 0) {
      if (teams[0].coachDetails.length > 1) {
        for (let coach of teams[0].coachDetails) {
          if (coach.profileData) {
            coachDetail.push(coach);
          }
        }

        if (coachDetail.length == 0) {
          coachDetail.push(teams[0].coachDetails[0]);
        }

        teams[0].coachDetails = coachDetail;
      }
    }

    return sendResponse(res, true, 200, "Team fetch successfully.", teams);
  } catch (error) {
    logger.error(`team.controller.getTeamRosteresAAUnumber: internal error`, {
      error,
    });
    next(error);
  }
};
/**
 * Description: get team rosters AAU numbers details
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */

export const updateRostersAAUnumber = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.teamId) {
      return sendResponse(res, false, 404, "Team id required.");
    }

    if (req.body.updatedRosters.length > 0) {
      for (let teamRole of req.body.updatedRosters) {
        await TeamRoleModel.findByIdAndUpdate(
          teamRole._id,
          {
            $set: {
              mobileNumber: teamRole.mobileNumber,
              countryCode: teamRole.countryCode ? teamRole.countryCode : "",
              name: teamRole.name,
              inviteToAllBall: teamRole.inviteToAllBall,
            },
          },
          { new: true }
        );

        if (teamRole?.isParticipating == true) {
          if (teamRole.AAUnumber)
            await createOrupdatemostRecentAAU({
              userId: teamRole?.profileId ? teamRole?.profileId : teamRole?._id,
              newAAU: teamRole?.AAUnumber,
            });
        }
      }
    }

    let result;
    if (req.body.members.length > 0) {
      req.body.teamID = req.body.teamId;
      result = await inviteMembers(req, next);
    }

    result = {
      failedMobileNumbers: result ? result.failedMobileNumbers : [],
      failedProfiles: result ? result.failedProfiles : [],
      newMembers: result ? result.newMembers : [],
      updatedMembers: req.body.updatedRosters,
    };

    return sendResponse(res, true, 200, "Roster updated successfully.", result);
  } catch (error) {
    logger.error(`team.controller.updateRostersAAUnumber: internal error`, {
      error,
    });
    next(error);
  }
};

export const inviteToAllBallReminder = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.invitationId) {
      return sendResponse(res, false, 404, "Team role id required.");
    }

    //check if API call is from web?
    if (req.apiRequestFrom == "web") {
      req.user.id = req.defaultProfileId;
    }
    if (req.body.phone) {
      await TeamRoleModel.updateOne(
        {
          _id: req.body.invitationId,
        },
        {
          $set: {
            mobileNumber: req.body.phone,
            countryCode: req.body.countryCode,
          },
        }
      );
    }
    let teamRole = await TeamRoleModel.findById(req.body.invitationId).lean();
    if (!teamRole) {
      return sendResponse(res, false, 404, "Team role not found.");
    }

    // if (teamRole.createdBy) { https://app.asana.com/0/1204639409389997/1205499153358709
    let loggedInProfile = await ProfileModel.findById(req.user.id).lean();
    let team = await TeamModel.findById(teamRole.teamId).lean();
    if (loggedInProfile) {
      await sendTeamInviteMsg(
        loggedInProfile.firstName + " " + loggedInProfile.lastName,
        team.name,
        teamRole.mobileNumber,
        "Invite team module, when invitation is pending and again invite come to join same team",
        req.route.path,
        loggedInProfile.name
      );
    }

    //check if team role status is Declined if yes change it to pending state
    if(teamRole.status == "Declined"){
      await updateStatusFromDeclinedToPending({
        id: teamRole._id,
        name: teamRole.name,
        isMemberAddedFromWeb: req.apiRequestFrom ? true : false,
      });
    }
    await TeamRoleModel.findByIdAndUpdate(req.body.invitationId, {
      $set: {
        inviteToAllBall: true,
      },
    });
    // }

    return sendResponse(res, true, 200, "Invite SMS sent successfully.");
  } catch (error) {
    logger.error(`team.controller.inviteToAllBallReminder: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: get team coaches
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getCoachList = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const condition: any = {
      isDeleted: false,
    };
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select("createdBy organizationid");

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    if (!req.query.event) {
      return sendResponse(res, false, 422, "User not found.");
    }
    if (!Types.ObjectId.isValid(req.query.event as string)) {
      return sendResponse(res, false, 422, "Invalid event id.");
    }
    condition.event = new Types.ObjectId(req.query.event as string);
    req.query.division
      ? (condition.division = new Types.ObjectId(req.query.division as string))
      : {};
    let filter: any = {};
    req.query.gender
      ? (filter["divisionDetails.gender"] = {
          $regex: `^${req.query.gender}`,
        })
      : {};
    req.query.status ? (condition.status = req.query.status) : {};
    req.query.team
      ? (condition.team = new Types.ObjectId(req.query.team as string))
      : {};

    const team = await EventRegistration.aggregate([
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetails",
        },
      },
      {
        $match: { ...filter },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "acceptedCoach",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                isDeleted: false,
                role: "coach",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          coachDetails: { $arrayElemAt: ["$acceptedCoach", 0] },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coachDetails.profileId",
          foreignField: "_id",
          as: "coachData",
        },
      },
      {
        $addFields: {
          coachData: { $arrayElemAt: ["$coachData", 0] },
        },
      },
      {
        $project: {
          coachName: {
            $ifNull: [
              { $concat: ["$coachData.firstName", " ", "$coachData.lastName"] },
              "No coach",
            ],
          },
          coachId: "$coachData._id",
        },
      },
      {
        $match: {
          coachId: { $exists: true },
        },
      },
      {
        $group: {
          _id: "$coachId",
          coachId: { $first: "$coachId" },
          coachName: { $first: "$coachName" },
        },
      },
      {
        $addFields: {
          lowerName: { $toLower: "$coachName" },
        },
      },
      {
        $sort: {
          lowerName: 1,
        },
      },
      {
        $unset: ["lowerName"],
      },
    ]);

    const total = team.length;
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      team,
      total
    );
  } catch (error) {
    logger.error(`team.controller.getCoachList: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method teamwebapp join code
 * @param {}
 * @description             teamwebapp join code
 * @returns {message}
 */
export const registerByTeamCode = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.body.eventId);
    let checkEventExist = await EventModel.findById(req.body.eventId).lean();
    if (!checkEventExist) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    if (!req.body.divisionId) {
      return sendResponse(res, true, 422, "Division id required.");
    }
    await validateMongoObjectId(req.body.divisionId);

    let checkDivisionExist = await DivisionModel.findById(
      req.body.divisionId
    ).lean();
    if (!checkDivisionExist) {
      return sendResponse(res, true, 404, "Division not found.");
    }

    let team = await TeamModel.findOne({
      teamJoinCode: req.body.teamJoinCode,
    }).lean();
    if (!team) {
      return sendResponse(
        res,
        false,
        400,
        "This Team Join Code does not exist. Please review and try again."
      );
    }

    if (team) {
      let checkRegistered = await EventRegistration.findOne({
        team: team._id,
        event: req.body.eventId,
      }).lean();
      if (checkRegistered) {
        return sendResponse(
          res,
          false,
          400,
          "Team with given Join Code is already registered to the selected event. Please review and try again."
        );
      }
      // update user with selected Team so that in mobile end team visible
      let teamRoleEntry = await TeamRoleModel.findOne({
        status: "Accepted",
        mobileNumber: { $regex: `${req.body.phone}$` },
        teamId: team._id,
        isDeleted: false,
        role: { $in: ["programManager", "coach", "assistantCoach"] },
        profileId: { $exists: true },
      }).lean();
      if (!teamRoleEntry) {
        return sendResponse(
          res,
          false,
          400,
          "The last 4 digits of the phone number provided do not match any users on the given team. Please review the information and try again."
        );
      }
      let teamCoach = await TeamRoleModel.findOne({
        teamId: team._id,
        role: "coach",
        isDeleted: false,
        status: "Accepted",
      })
        .populate("profileId")
        .lean();

      // new logic
      let abbr = "";
      let coachName = "NA";
      if (teamCoach) {
        coachName = teamCoach?.profileId?.lastName
          ? teamCoach.profileId.lastName.slice(0, 3)
          : "";
      }
      let teamNames = team.name.split(" ");
      let teamCharacters = "";
      if (teamNames.length > 1) {
        for (let team of teamNames) {
          teamCharacters = teamCharacters.concat(team.charAt(0).toUpperCase());
        }
      } else {
        teamCharacters = teamNames[0].slice(0, 2).toUpperCase();
      }
      // eslint-disable-next-line no-unused-vars
      abbr = teamCharacters.concat("-", coachName).toUpperCase();

      await EventRegistration.create({
        team: team._id,
        event: req.body.eventId,
        gender: checkDivisionExist.gender,
        abbr: "",
        division: req.body.divisionId,
        createdBy: teamCoach?.profileId?._id || teamRoleEntry?.profileId,
        minimumGamePerteam: req.body.minimumGamePerteam,
        perGameCosting: req.body.perGameCosting,
        divisionCost: req.body.divisionCost,
        totalEventCosting: req.body.perGameCosting + req.body.divisionCost,
        registeredName: req.body.registeredName
          ? req.body.registeredName
          : team.name,
        // coachNotes: req.body.coachNotes,
      });

      if (checkEventExist?.requirement?.length > 0) {
        const requirements = checkEventExist?.requirement;
        let teamRequirements = [];
        for (let requirement of requirements) {
          teamRequirements.push({
            requirementTypeId: requirement.requirementSetupId,
            teamId: team._id,
            applicableTeamRoles: requirement.role,
            type: "event",
            neededByDate: checkEventExist.startDateTimezone,
            eventId: checkEventExist._id,
          });
        }
        await TeamRequirementModel.create(teamRequirements);
        await updateRequirementsOfATeam(team._id);
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "Team created and registered for given event successfully.",
      team
    );
  } catch (err) {
    logger.error(`team.controller.registerByTeamCode: internal error`, {
      err,
    });
    next(err);
  }
};

export const updatePendingTeamRole = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    let checkIfTeamRole = await TeamRoleModel.findById(
      req.validated.teamRoleId
    ).lean();
    if (!checkIfTeamRole) {
      return sendResponse(res, false, 404, "Team role not found.");
    }
    let updatedTeamRole = await TeamRoleModel.findByIdAndUpdate(
      req.validated.teamRoleId,
      { $set: { ...req.validated } },
      { new: true }
    );

    await GameInvite.updateMany(
      {
        teamInvite: updatedTeamRole._id,
      },
      {
        $set: {
          role: req.validated.role,
        },
      }
    );
    await coachEventInvite.updateOne(
      {
        teamInvite: updatedTeamRole._id,
      },
      {
        $set: {
          role: req.validated.role,
        },
      }
    );

    if (
      checkIfTeamRole.createdBy &&
      checkIfTeamRole.mobileNumber != req.validated.mobileNumber
    ) {
      let teamRoleCreatedBy = await ProfileModel.findById(
        checkIfTeamRole.createdBy
      ).lean();
      let team = await TeamModel.findById(checkIfTeamRole.teamId).lean();
      if (teamRoleCreatedBy) {
        await sendTeamInviteMsg(
          teamRoleCreatedBy.firstName + " " + teamRoleCreatedBy.lastName,
          team.name,
          req.validated.mobileNumber,
          "update team role",
          req.route.path,
          checkIfTeamRole.name
        );
      }
      await TeamRoleModel.findByIdAndUpdate(req.validated.teamRoleId, {
        $set: {
          inviteToAllBall: true,
        },
      });
    }
    return sendResponse(
      res,
      true,
      200,
      "Team role updated succesfully.",
      updatedTeamRole
    );
  } catch (err) {
    logger.error(`team.controller.updatePendingTeamRole: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method createTeamWebApp
 * @param {}
 * @description             Crate Team Used in Web App
 * @returns {message}
 */
export const registerTeamByIdInEvent = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.eventId) {
      return sendResponse(res, true, 422, "Event id required.");
    }
    await validateMongoObjectId(req.params.eventId);
    let checkEventExist = await EventModel.findById(req.params.eventId)
      .populate([{ path: "organizationid", select: ["nameOfOrganization"] }])
      .lean();
    if (!checkEventExist) {
      return sendResponse(res, true, 404, "Event not found.");
    }
    if (!req.body.divisionId) {
      return sendResponse(res, true, 422, "Division id required.");
    }
    await validateMongoObjectId(req.body.divisionId);
    let checkIfTeamRegisteredToEvent = await EventRegistration.find({
      event: req.params.eventId,
      team: req.body.teamId,
    }).lean();

    if (checkIfTeamRegisteredToEvent.length > 0) {
      return sendResponse(
        res,
        true,
        422,
        "Team is already registered to the selected event."
      );
    }

    let selectedZone = checkEventExist.timezone
      ? checkEventExist.timezone
      : DEFAULT_TIMEZONE_OBJECT;
    let currentDate = new Date();
    let updatedDate: string | Date = utcToZonedTime(
      currentDate,
      selectedZone.value
    );
    updatedDate = moment(updatedDate).format("yyyy-MM-DD HH:mm:ss");
    updatedDate =
      updatedDate +
      " " +
      selectedZone.label.substring(1, selectedZone.label.indexOf(")"));
    updatedDate = new Date(updatedDate).toISOString();

    let teamsData: any | any[] = await TeamModel.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(req.body.teamId),
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "_id",
          foreignField: "teamId",
          as: "teamRoleData",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                status: "Accepted",
              },
            },
            {
              $sort: {
                createdAt: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "teamRoleData.profileId",
          foreignField: "_id",
          as: "usersprofile",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "usersData",
                pipeline: [
                  {
                    $project: {
                      phone: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$usersData",
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$usersprofile",
        },
      },
      {
        $project: {
          createdBy: 1,
          name: 1,
          phone: "$usersprofile.usersData.phone",
        },
      },
    ]);

    let divisionData = await DivisionModel.findOne({
      _id: req.body.divisionId,
    }).lean();

    if (
      moment(checkEventExist.registrationDeadlineTimezone).format(
        "YYYY-MM-DD"
      ) < moment(updatedDate).format("YYYY-MM-DD")
    ) {
      req.body.totalEventCosting += Number(checkEventExist.lateRegistrationFee);
    }

    await EventRegistration.create({
      team: req.body.teamId,
      event: req.params.eventId,
      gender: divisionData.gender,
      abbr: "",
      division: req.body.divisionId,
      createdBy: teamsData[0]?.createdBy,
      minimumGamePerteam: req.body.minimumGamePerteam,
      perGameCosting: divisionData.cost,
      divisionCost: divisionData.baseCost,
      totalEventCosting:
        parseInt(divisionData.cost ? divisionData.cost : 0) +
        divisionData.baseCost
          ? divisionData.baseCost
          : 0,
      registeredName: req.body.registeredName
        ? req.body.registeredName
        : teamsData[0].name,
      coachNotes: "",
      totalDue: req.body.totalEventCosting,
      registrationFee: req.body.totalEventCosting,
    });

    await updateRequirementsOfATeam(req.body.teamId);
    let smsSentNumbers: string[] = [];
    if (teamsData.length) {
      for (let member of teamsData) {
        let text = `${capitalizeFirstLetter(
          checkEventExist.organizationid.nameOfOrganization
        )} has added you to ${capitalizeFirstLetter(
          checkEventExist.name
        )} League on the All Ball App.`;
        if (member.phone && !smsSentNumbers.includes(member.phone)) {
          await sendSms(
            member.phone,
            text,
            "Invite Coach and ProgramManager to event while creating team from web",
            req.route.path
          );
          smsSentNumbers.push(member.phone);
        }
      }
    }

    if (checkEventExist?.requirement?.length > 0) {
      const requirements = checkEventExist?.requirement;
      let teamRequirements = [];
      for (let requirement of requirements) {
        let checkIfTeamRequirementCreated = await TeamRequirementModel.findOne({
          //added check only on requirement setup and team id, and role
          requirementTypeId: requirement.requirementSetupId,
          teamId: teamsData[0]._id,
          applicableTeamRoles: { $in: [requirement.role] },
        }).lean();

        if (!checkIfTeamRequirementCreated) {
          teamRequirements.push({
            requirementTypeId: requirement.requirementSetupId,
            teamId: teamsData[0]._id,
            applicableTeamRoles: requirement.role,
            type: "event",
            neededByDate: checkEventExist.startDateTimezone,
            eventId: checkEventExist._id,
          });
        }
      }
      await TeamRequirementModel.create(teamRequirements);
      await updateRequirementsOfATeam(teamsData[0]._id);
    }

    return sendResponse(
      res,
      true,
      200,
      "Team created and registered for given event successfully.",
      []
    );
  } catch (err) {
    logger.error(`team.controller.registerTeamByIdInEvent: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * Description: findwithcoachnumber
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */

export const findWithCoachNumber = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { findWithCoachNumber, teamJoinCode } = req.body;
    let teamData: any[] = [];
    if (findWithCoachNumber) {
      let searchData = [];
      searchData = await TeamRoleModel.find({
        role: { $in: ["coach", "programManager", "assistantCoach"] },
        status: "Accepted",
        isDeleted: false,
        mobileNumber: findWithCoachNumber,
      }).lean();

      searchData = searchData.map((e) => e.teamId);
      teamData = await TeamModel.find({ _id: { $in: searchData } })
        .lean()
        .select(["name", "logo"]);
    } else if (teamJoinCode) {
      teamData = await TeamModel.find({ teamJoinCode })
        .lean()
        .select(["name", "logo"]);
    }

    if (teamData.length === 0) {
      return sendResponse(
        res,
        false,
        422,
        "No team found. Please review and try again"
      );
    }

    return sendResponse(res, true, 200, "Team search Successfully.", teamData);
  } catch (error) {
    logger.error(`team.controller.findWithCoachNumber: internal error`, {
      error,
    });
    next(error);
  }
};
export const updateRegistrationEvent = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select(["createdBy", "organizationid", "isAdmin"]);
    if (!currentUser) return sendResponse(res, false, 404, "User not found.");

    const eventRegistrationDetails = await EventRegistration.findOne({
      event: req.body.eventId,
      team: req.body.teamId,
    }).lean();

    if (!eventRegistrationDetails) {
      return sendResponse(
        res,
        false,
        404,
        "eventRegistrationDetails not found."
      );
    }
    let status = eventRegistrationDetails?.status;
    let paymentStatus = eventRegistrationDetails?.paymentStatus
    let paid = eventRegistrationDetails?.paid
    const sendMailVerification = req.body.paidDate && !eventRegistrationDetails.paidDate
    let paidDate = new Date(req.body.paidDate)
    if(sendMailVerification){
      paid = true;
      status = "paid";
      paymentStatus = "paid";
    }
    const updatedEvent = await EventRegistration.findByIdAndUpdate(
      eventRegistrationDetails._id,
      {
        $set: {
          ...req.body,
          paidDate,
          paid,
          status,
          paymentStatus
        },
      },
      { new: true }
    );

    if (sendMailVerification) {
      sendPaymentVerificationEmail(eventRegistrationDetails._id)
    }

    return sendResponse(res, true, 200, "Updated successfully.", updatedEvent);
  } catch (error) {
    logger.error(`team.controller.updateRegistrationEvent: internal error`, {
      error,
    });
    next(error);
  }
};

export const getAudienceType = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    return sendResponse(
      res,
      true,
      200,
      "Get audience type successfully.",
      AUDIENCE_TYPE
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

export const createDynamicGroupForAnnouncements = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.body.channelName) {
      return sendResponse(res, false, 422, "Channel name is required.");
    }

    if (!req.body.audience) {
      return sendResponse(res, false, 422, "Audience array is required.");
    }
    if (!req.body.teamIds) {
      return sendResponse(res, false, 422, "Team Ids array is required.");
    }
    if (req.body.audience.length == 0) {
      return sendResponse(res, false, 422, "Please select audience.");
    }
    if (req.body.teamIds.length == 0) {
      return sendResponse(res, false, 422, "Please select teams.");
    }

    let participantsArray = [];

    let { channelName, audience, teamIds } = req.body;
    await createGroup({
      guid: channelName,
      name: channelName,
      organizationId: ["teamAndLeaguesAnnouncements"],
    });

    // for everyone
    if (audience.includes("everyone")) {
      let profiles = await getProfileIdsOfATeamRoleWise(teamIds, ["everyone"]);
      participantsArray.push(profiles);
      participantsArray = participantsArray.flat();

      await addMemberToGroup({
        groupId: channelName,
        participantsArray: participantsArray,
      } as any);
      return sendResponse(res, true, 200, "Group created successfully");
    }

    // for other cases
    if (audience.includes("allLeadership")) {
      let profiles = await getProfileIdsOfATeamRoleWise(teamIds, [
        "programManager",
        "coach",
        "assistantCoach",
      ]);
      participantsArray.push(profiles);
    }

    if (audience.includes("allPlayers")) {
      let profiles = await getProfileIdsOfATeamRoleWise(teamIds, ["player"]);
      participantsArray.push(profiles);
    }

    if (audience.includes("allGuardians")) {
      let profiles = await getProfileIdsOfATeamRoleWise(teamIds, ["guardian"]);
      participantsArray.push(profiles);
    }

    participantsArray = participantsArray.flat();
    await addMemberToGroup({
      groupId: channelName,
      participantsArray: participantsArray,
    } as any);

    return sendResponse(res, true, 200, "Group created successfully");
  } catch (error) {
    logger.error(
      `team.controller.createDynamicGroupForAnnouncements: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * Description: get team list for scheduler page
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
export const getTeamListForSchedulerPage = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const condition: any = {
      isDeleted: false,
    };
    const currentUser = await AccountModel.findOne({
      _id: req.user.id,
    })
      .lean()
      .select(["createdBy", "organizationid", "isAdmin"]);

    if (!currentUser) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let events = [];

    if (currentUser.isAdmin) {
      events = await EventModel.find({ isDeleted: false }).select("_id").lean();
    } else {
      events = await EventModel.find({
        organizationid: currentUser.organizationid,
      })
        .select("_id")
        .lean();
    }

    let eventIds = [];
    if (!req.query.event) {
      eventIds = events.map((x) => new Types.ObjectId(x._id));
      condition.event = { $in: eventIds };
    } else {
      eventIds = [new Types.ObjectId(req.query.event as string)];
      condition.event = { $in: eventIds };
    }
    req.query.division
      ? (condition.division = new Types.ObjectId(req.query.division as string))
      : {};
    let filter: any = {};
    let coachFilter: any = {};

    req.query.gender
      ? (filter["divisionDetails.gender"] = {
          $regex: `^${req.query.gender}`,
        })
      : {};
    req.query.status ? (condition.status = req.query.status) : {};

    req.query.coachId
      ? (coachFilter["coachDetails.profileId"] = new Types.ObjectId(
          req.query.coachId as string
        ))
      : {};

    const team = await EventRegistration.aggregate([
      {
        $match: { ...condition },
      },

      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamDetails",
        },
      },
      {
        $lookup: {
          from: "schedulegames",
          localField: "team",
          foreignField: "teams.teamid",
          as: "scheduledgames",
          pipeline: [
            {
              $match: {
                eventid: { $in: eventIds },
              },
            },
            {
              $project: {
                status: 1,
                isMoved: 1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          teamcount: {
            $toString: {
              $size: {
                $filter: {
                  input: "$scheduledgames",
                  as: "game",
                  cond: {
                    $eq: ["$$game.isMoved", false],
                  },
                },
              },
            },
          },
          teamPublishedViewCount: {
            $toString: {
              $size: {
                $filter: {
                  input: "$scheduledgames",
                  as: "game",
                  cond: {
                    $eq: ["$$game.status", "published"],
                  },
                },
              },
            },
          },
          minimumGamePerteam: {
            $toString: "$minimumGamePerteam",
          },
        },
      },
      {
        $replaceRoot: {
          newRoot: {
            $mergeObjects: [
              {
                $arrayElemAt: ["$teamDetails", 0],
              },
              "$$ROOT",
            ],
          },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "coaches",
          pipeline: [
            {
              $match: {
                $or: [
                  {
                    role: "coach",
                  },
                  {
                    role: "assistantCoach",
                  },
                ],
                isDeleted: false,
              },
            },
            {
              $addFields: {
                acceptedCount: {
                  $cond: {
                    if: { $eq: ["$status", "Accepted"] },
                    then: 1,
                    else: 0,
                  },
                },
                pendingCount: {
                  $cond: {
                    if: { $eq: ["$status", "Pending"] },
                    then: 1,
                    else: 0,
                  },
                },
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "team",
          foreignField: "teamId",
          as: "acceptedCoach",
          pipeline: [
            {
              $match: {
                status: {
                  $in: ["Accepted"],
                },
                isDeleted: false,
                role: "coach",
              },
            },
          ],
        },
      },
      {
        $addFields: {
          coachDetails: { $arrayElemAt: ["$acceptedCoach", 0] },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coachDetails.profileId",
          foreignField: "_id",
          as: "coachData",
        },
      },
      {
        $addFields: {
          coachData: { $arrayElemAt: ["$coachData", 0] },
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "result",
        },
      },
      {
        $lookup: {
          from: "divisions",
          localField: "division",
          foreignField: "_id",
          as: "divisionDetails",
        },
      },
      {
        $match: { ...filter },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "coaches.profileId",
          foreignField: "_id",
          as: "coachArr",
        },
      },
      {
        $addFields: {
          coach: { $arrayElemAt: ["$coachArr", 0] },
        },
      },
      {
        $match: { ...coachFilter },
      },
      {
        $unwind: {
          path: "$divisionDetails",
        },
      },
      {
        $unwind: {
          path: "$result",
        },
      },
      {
        $project: {
          name: { $ifNull: ["$registeredName", "$name"] },
          lowerName: {
            $toLower: {
              // to ensure case insensitive sorting
              $ifNull: ["$name", ""],
            },
          },
          eventName: "$result.name",
          divisionName: {
            $ifNull: ["$divisionDetails.divisionName", ""],
          },
          divisionGameDuration: "$divisionDetails.divisionGameDuration",
          gender: {
            $ifNull: ["$divisionDetails.gender", ""],
          },
          status: 1,
          paid: 1,
          abbr: 1,
          teamId: "$team",
          divisionId: "$division",
          coachName: {
            $cond: {
              if: {
                $gt: [{ $bsonSize: "$coachDetails" }, 0],
              },
              then: "$coachName",
              else: {
                $ifNull: [
                  {
                    $concat: [
                      "$pendingCoachData.firstName",
                      " ",
                      "$pendingCoachData.lastName",
                    ],
                  },
                  {
                    $ifNull: ["$pendingCoachDetails.name", "No Coach"],
                  },
                ],
              },
            },
          },
          coachId: {
            $cond: {
              if: {
                $gt: [{ $bsonSize: "$coachDetails" }, 0],
              },
              then: "$coachData._id",
              else: {
                $ifNull: ["$pendingCoachData._id", ""],
              },
            },
          },
          payment: 1,
          teamCount: {
            $concat: ["$teamcount", "/", "$minimumGamePerteam"],
          },
          teamPublishedViewCount: {
            $concat: ["$teamPublishedViewCount", "/", "$minimumGamePerteam"],
          },
          minimumGamePerteam: 1,
          totalDue: 1,
          coachNotes: { $ifNull: ["$coachNotes", ""] },
          numCount: { $toInt: "$teamcount" },
          numPublishedCount: {
            $toInt: { $ifNull: ["$teamPublishedViewCount", 0] },
          },
          denomCount: { $toInt: "$minimumGamePerteam" },
        },
      },
      {
        $sort: {
          lowerName: 1,
        },
      },
    ]);

    const total = team.length;
    return sendResponse(
      res,
      true,
      200,
      "Team found successfully.",
      team,
      total
    );
  } catch (error) {
    logger.error(
      `team.controller.getTeamListForSchedulerPage: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

export const getAllMergeRequest = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    //check if user is coach on team
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team id required.");
    }

    if (!req.query.userId) {
      return sendResponse(res, false, 422, "User id required.");
    }
    let isCoach = await TeamRoleModel.findOne({
      profileId: req.user.id,
      teamId: req.query.teamId,
      status: "Accepted",
      isDeleted: false,
      role: { $in: ["coach", "assistantCoach", "programManager"] },
    }).lean();
    let profile = await ProfileModel.findOne({
      _id: req.query.userId,
    })
      .select(["accountId"])
      .lean();

    let checkIfAdmin = await ProfileModel.findOne({
      isAdmin: true,
      _id: profile.accountId,
      isDelete: false,
    }).lean();
    if (!isCoach || !checkIfAdmin) {
      return sendResponse(res, false, 422, "Users don't have access.");
    }
    //find all merge request of selected team
    let mergeRequest = await TeamRoleModel.find({
      teamId: req.query.teamId,
      mergeApprovedDate: { $exists: false },
      $and: [
        {
          mergedIntoId: { $exists: true },
        },
        {
          mergedIntoId: { $ne: null },
        },
      ],
      isDeleted: false,
      status: {
        $ne: "Declined",
      },
    }).lean();

    return sendResponse(
      res,
      true,
      200,
      "Merge requests fetch successfully.",
      mergeRequest
    );
  } catch (error) {
    logger.error(`team.controller.getAllMergeRequest: internal error`, {
      error,
    });
    next(error);
  }
};

export const getTeamMembersToMerge = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    //check if user is coach on team
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team id required.");
    }

    if (!req.query.role) {
      return sendResponse(res, false, 422, "Selected team role required.");
    }

    let condition = {};
    if (req.query.role == "player") {
      condition = {
        teamId: new Types.ObjectId(req.query.teamId as string),
        status: { $ne: "Declined" },
        isDeleted: false,
        role: { $in: ["player", "guestPlayer"] },
      };
    } else {
      condition = {
        teamId: new Types.ObjectId(req.query.teamId as string),
        status: { $ne: "Declined" },
        isDeleted: false,
        role: { $nin: ["player", "guestPlayer"] },
      };
    }
    let teamMembers = await TeamRoleModel.aggregate([
      {
        $match: { ...condition },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "profileData",
          pipeline: [
            {
              $project: {
                name: 1,
                firstName: 1,
                lastName: 1,
                profileImage: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$profileData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          profileId: { $ifNull: ["$profileData._id", ""] },
          _id: 1,
          name: { $ifNull: ["$profileData.name", "$name"] },
          firstName: { $ifNull: ["$profileData.firstName", "$name"] },
          lastName: { $ifNull: ["$profileData.lastName", ""] },
          profileImage: { $ifNull: ["$profileData.profileImage", ""] },
          role: 1,
        },
      },
    ]);

    return sendResponse(
      res,
      true,
      200,
      "Team members fetch successfully.",
      teamMembers
    );
  } catch (error) {
    logger.error(`team.controller.getTeamMembersToMerge: internal error`, {
      error,
    });
    next(error);
  }
};

export const getMergeDetails = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // eslint-disable-next-line no-unused-vars
    let previewLabels = [
      {
        key: "profileImage",
        displayName: "Main Profile",
        orderNumber: 1,
        type: "image",
      },
      {
        key: "createdAt",
        displayName: "Created Date",
        orderNumber: 2,
        type: "text",
      },
      {
        key: "phone",
        displayName: "Phone Number",
        orderNumber: 3,
        type: "text",
      },
      {
        key: "classOf",
        displayName: "High School Graduatuin Year",
        orderNumber: 4,
        type: "text",
      },
      {
        key: "participatedGames",
        displayName: "Games Participated In",
        orderNumber: 5,
        type: "text",
      },
      {
        key: "statsRecorded",
        displayName: "Stats Recorded",
        orderNumber: 6,
        type: "text",
      },
      {
        key: "AAU",
        displayName: "AAU #",
        orderNumber: 7,
        type: "text",
      },
      {
        key: "birthCertificate",
        displayName: "Birth Certificate",
        orderNumber: 8,
        type: "document",
      },
      {
        key: "gradeVerification",
        displayName: "Grade Verification",
        orderNumber: 9,
        type: "document",
      },
      {
        key: "waiversSigned",
        displayName: "Waivers Signed",
        orderNumber: 10,
        type: "text",
      },
    ];
    //check if user is coach on team
    if (!req.query.teamRoleId) {
      return sendResponse(res, false, 422, "Team role id required.");
    }
    let mergeDetails = await TeamRoleModel.aggregate([
      {
        $match: { _id: new Types.ObjectId("64be1a32654cdde2018ad8e7") },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "mergedIntoId",
          foreignField: "_id",
          as: "mainProfileData",
          pipeline: [
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                as: "ProfileData",
                pipeline: [
                  {
                    $lookup: {
                      from: "users",
                      localField: "accountId",
                      foreignField: "_id",
                      as: "accountData",
                      pipeline: [
                        {
                          $project: {
                            phone: 1,
                          },
                        },
                      ],
                    },
                  },
                  {
                    $unwind: {
                      path: "$accountData",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                  {
                    $project: {
                      name: 1,
                      firstName: 1,
                      lastName: 1,
                      profileImage: 1,
                      phone: "$accountData.phone",
                      classOf: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$ProfileData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "gameinvites",
                localField: "_id",
                foreignField: "teamInvite",
                as: "totalGames",
                pipeline: [
                  {
                    $match: {
                      status: "Going",
                      isDeleted: false,
                    },
                  },
                ],
              },
            },
            {
              $project: {
                profileId: {
                  $ifNull: ["$ProfileData._id", ""],
                },
                _id: 1,
                name: {
                  $ifNull: ["$ProfileData.name", "$name"],
                },
                firstName: {
                  $ifNull: ["$ProfileData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$ProfileData.lastName", ""],
                },
                profileImage: {
                  $ifNull: ["$ProfileData.profileImage", ""],
                },
                classOf: {
                  $ifNull: ["$ProfileData.classOf", ""],
                },
                phone: {
                  $ifNull: ["$ProfileData.phone", "$mobileNumber"],
                },
                role: 1,
                createdAt: 1,
                participatedGames: {
                  $size: "$totalGames",
                },
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$mainProfileData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "profileId",
          foreignField: "_id",
          as: "mergeProfileData",
          pipeline: [
            {
              $lookup: {
                from: "users",
                localField: "accountId",
                foreignField: "_id",
                as: "accountData",
                pipeline: [
                  {
                    $project: {
                      phone: 1,
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$accountData",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $project: {
                name: 1,
                firstName: 1,
                lastName: 1,
                profileImage: 1,
                phone: "$accountData.phone",
                classOf: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "gameinvites",
          localField: "_id",
          foreignField: "teamInvite",
          as: "totalGames",
          pipeline: [
            {
              $match: {
                status: "Going",
                isDeleted: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$mergeProfileData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          "mergeProfileData.profileId": {
            $ifNull: ["$mergeProfileData._id", ""],
          },
          "mergeProfileData._id": "$_id",
          "mergeProfileData.name": {
            $ifNull: ["$mergeProfileData.name", "$name"],
          },
          "mergeProfileData.firstName": {
            $ifNull: ["$mergeProfileData.firstName", "$name"],
          },
          "mergeProfileData.lastName": {
            $ifNull: ["$mergeProfileData.lastName", ""],
          },
          "mergeProfileData.profileImage": {
            $ifNull: ["$mergeProfileData.profileImage", ""],
          },
          "mergeProfileData.classOf": {
            $ifNull: ["$mergeProfileData.classOf", ""],
          },
          "mergeProfileData.phone": {
            $ifNull: ["$mergeProfileData.phone", "$mobileNumber"],
          },
          "mergeProfileData.role": "$role",
          "mergeProfileData.createdAt": "$createdAt",
          mainProfileData: 1,
        },
      },
    ]);

    if (mergeDetails.length == 0) {
      return sendResponse(res, true, 404, "Team role not found");
    }
    return sendResponse(res, true, 200, "Team members fetch successfully.", {
      mainProfile: mergeDetails[0].mainProfileData,
      mergeProfile: mergeDetails[0].mergeProfileData,
    });
  } catch (error) {
    logger.error(`team.controller.getMergeDetails: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method addMemberToWebGroupchats
 * @param {eventId,gender,divisionId,team,role}
 * @description             Created for messages tab in web app to filter members on basis of event,team,role,gender and division
 * @returns {[Object]}
 */
export const addMemberToWebGroupchats = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const loggedInUser = await UserModel.findById(req.user.id)
      .lean()
      .select(["organizationid"]);
    if (!loggedInUser) {
      return sendResponse(res, false, 404, "Logged in user not found.");
    }
    const condition = {
      organizationid: new Types.ObjectId(loggedInUser.organizationid),
      isDeleted: false,
    };
    if (req.body?.removeMemberFromGroup?.length > 0) {
      for (let memberId of req.body.removeMemberFromGroup) {
        removeMemberFromGroup({ groupId: req.body.guid, memberId });
      }
    }
    if (!req.body.isAllSelected) {
      await addMemberToGroup({
        groupId: req.body.guid,
        participantsArray: req.body.members,
        isWebRequest: true,
      } as any);
      return sendResponse(
        res,
        true,
        200,
        "Group created successfully.",
        {},
        req.body.members.length
      );
    }
    const pipeline = webchatPipelineHelper(condition, req);
    if (req.body.unselected && req.body.unselected.length > 0) {
      const unselectedMembers = req.body.unselected.map((singleId: string) => {
        if (Types.ObjectId.isValid(singleId)) {
          return new Types.ObjectId(singleId);
        }
      });

      pipeline.push({
        $match: { userId: { $nin: unselectedMembers } },
      });
    }

    const totalMembers = await EventModel.aggregate(pipeline);
    if (!hasPlayerCoachInTeam(totalMembers)) {
      return sendResponse(
        res,
        false,
        422,
        "You must create a group chat with the player's coach or program manager included."
      );
    }
    const members = totalMembers.map((singleId) => {
      return singleId.userId.toString();
    });
    await addMemberToGroup({
      groupId: req.body.guid,
      participantsArray: members,
      isWebRequest: true,
    } as any);
    return sendResponse(
      res,
      true,
      200,
      "Group created successfully.",
      {},
      members.length
    );
  } catch (error) {
    logger.error(`team.controller.addMemberToWebGroupchats: internal error`, {
      error,
    });
    next(error);
  }
};

export const getTeamsByEventId = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.params.eventId) {
      return sendResponse(res, false, 422, "Team id is required.");
    }
    const eventId = req.params.eventId;
    const teams = await EventRegistration.aggregate([
      { $match: { event: new Types.ObjectId(eventId) } },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamData",
        },
      },
      { $unwind: "$teamData" },
      {
        $replaceRoot: {
          newRoot: "$teamData",
        }, // Replace the root document to include the reconstructed teams array
      },
    ]);
    return sendResponse(res, true, 200, "Success", teams);
  } catch (error) {
    logger.error(`team.controller.getTeamsByEventId: internal error`, {
      error,
    });
    next(error);
  }
};

export const getTeamsByEventIds = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.eventIds) {
      return sendResponse(res, false, 422, "eventIds is required.");
    }
    const eventIds = (req.query.eventIds as string)
      .split(",")
      .map((id: string) => new Types.ObjectId(id));

    const teams = await EventRegistration.aggregate([
      { $match: { event: { $in: eventIds } } },
      {
        $lookup: {
          from: "teams",
          localField: "team",
          foreignField: "_id",
          as: "teamData",
        },
      },
      { $unwind: "$teamData" },
      {
        $replaceRoot: {
          newRoot: "$teamData",
        }, // Replace the root document to include the reconstructed teams array
      },
    ]);
    return sendResponse(res, true, 200, "Success", teams);
  } catch (error) {
    logger.error(`team.controller.getTeamsByEventIds: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 *
 * @param {*} condition
 * @param {*} req
 * @returns {Array}
 */
const webchatPipelineHelper = (
  condition: any,
  req: ValidatedRequest
): PipelineStage[] => {
  const arrForEventReg = [];
  if (req.query.eventState === "current") {
    const currentDate = new Date(new Date().toISOString().split("T")[0]);
    condition.startDate = { $lte: currentDate };
    condition.endDate = { $gte: currentDate };
    condition.status = "active";
  }
  if (isValidObjectId(req.query.eventId)) {
    condition._id = new Types.ObjectId(req.query.eventId as string);
  }
  if (isValidObjectId(req.query.team)) {
    arrForEventReg.push({
      $match: {
        team: new Types.ObjectId(req.query.team as string),
      },
    });
  }
  if (isValidObjectId(req.query.divisionId)) {
    arrForEventReg.push({
      $match: { division: new Types.ObjectId(req.query.divisionId as string) },
    });
  }
  if (req.query.gender) {
    arrForEventReg.push({
      $lookup: {
        from: "divisions",
        localField: "division",
        foreignField: "_id",
        as: "divisionDetail",
        pipeline: [
          {
            $match: { gender: req.query.gender },
          },
        ],
      },
    });
    arrForEventReg.push({
      $unwind: "$divisionDetail",
    });
  }
  const nameSearch: any = {};
  if (req.query.searchName) {
    const searchObj = { $regex: req.query.searchName, $options: "i" };
    nameSearch.pipeline = [
      {
        $match: {
          $or: [{ firstName: searchObj }, { lastName: searchObj }],
        },
      },
    ];
  }
  const teamRoleFilters: any = {};
  if (req.query.role) {
    teamRoleFilters.role = { $in: (req.query.role as string).split(",") };
  }
  return [
    {
      $match: condition,
    },
    {
      $lookup: {
        from: "eventregistrations",
        localField: "_id",
        foreignField: "event",
        as: "result",
        pipeline: arrForEventReg,
      },
    },
    {
      $project: {
        teamsId: {
          $map: {
            input: "$result",
            as: "teamObj",
            in: "$$teamObj.team",
          },
        },
      },
    },
    {
      $lookup: {
        from: "teamroles",
        localField: "teamsId",
        foreignField: "teamId",
        pipeline: [
          {
            $match: {
              isDeleted: false,
              status: "Accepted",
              ...teamRoleFilters,
            },
          },
          {
            $project: {
              profileId: 1,
              role: 1,
              teamId: 1,
              status: 1,
              position: 1,
              jersey: 1,
              mobileNumber: 1,
            },
          },
        ],
        as: "teamRoleData",
      },
    },
    {
      $unwind: {
        path: "$teamRoleData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $addFields: {
        profileId: "$teamRoleData.profileId",
        role: "$teamRoleData.role",
        team: "$teamRoleData.teamId",
        position: "$teamRoleData.position",
        jersey: "$teamRoleData.jersey",
        phone: "$teamRoleData.mobileNumber",
        status: "$teamRoleData.status",
      },
    },
    {
      $addFields: {
        sortOrder: {
          $switch: {
            branches: [
              {
                case: { $in: ["$role", ["coach", "assistantCoach"]] },
                then: 0,
              },
              { case: { $eq: ["$role", "programManager"] }, then: 1 },
              { case: { $in: ["$role", ["guardian", "gaurdian"]] }, then: 2 },
              { case: { $eq: ["$role", "player"] }, then: 3 },
            ],
            default: 4,
          },
        },
      },
    },
    {
      $sort: { sortOrder: 1 },
    },
    {
      $group: {
        _id: "$profileId",
        teamRoles: {
          $push: {
            team: "$team",
            role: "$role",
          },
        },
        doc: {
          $first: "$$ROOT",
        },
      },
    },
    {
      $addFields: {
        "doc.teamRoles": "$teamRoles",
      },
    },
    {
      $replaceRoot: { newRoot: "$doc" },
    },
    {
      $lookup: {
        from: "profiles",
        localField: "profileId",
        foreignField: "_id",
        as: "profileData",
        ...nameSearch,
      },
    },
    {
      $unwind: {
        path: "$profileData",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $project: {
        _id: "$profileId",
        userId: "$profileId",
        name: { $ifNull: ["$profileData.firstName", ""] },
        firstName: {
          $toLower: {
            // to ensure case insensitive sorting
            $ifNull: ["$profileData.firstName", ""],
          },
        },
        lastName: { $ifNull: ["$profileData.lastName", ""] },
        profileImage: { $ifNull: ["$profileData.profileImage", ""] },
        team: 1,
        role: { $ifNull: ["$role", ""] },
        status: { $ifNull: ["$status", ""] },
        teamRoles: 1,
        position: { $ifNull: ["$position", ""] },
        jersey: { $ifNull: ["$jersey", ""] },
      },
    },
    {
      $sort: {
        firstName: 1,
        _id: -1,
      },
    },
  ];
};

function hasPlayerCoachInTeam(arr: any) {
  let hasPlayerWithoutCoach = false;
  arr = JSON.parse(JSON.stringify(arr));
  for (const person of arr) {
    if (person.teamRoles.some((item: any) => item.role === "player")) {
      // Check if a coach for this team has already been found
      if (
        !hasPlayerWithoutCoach &&
        !arr.some((coach: any) =>
          coach.teamRoles.some(
            (user: any) =>
              ["coach", "assistantCoach", "programManager"].includes(
                user.role
              ) && person.teamRoles.some((item: any) => item.team === user.team)
          )
        )
      ) {
        hasPlayerWithoutCoach = true;
        break; // Early exit if a player without a coach is found
      }
    }
  }

  return !hasPlayerWithoutCoach;
}

export const getMyTeams = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.userId) {
      return sendResponse(res, false, 422, "user id is required.");
    }

    return await TeamRoleModel.aggregate([
      {
        $match: {
          profileId: new mongoose.Types.ObjectId(req.query.userId as string),
          status: "Accepted",
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teamId",
          foreignField: "_id",
          as: "teamData",
          pipeline: [
            {
              $match: {
                deactivatedAt: { $exists: false },
              },
            },
            {
              $project: {
                _id: 1,
                organizationAdded: 1,
                organizationid: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$teamData",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $project: {
          teamId: 1,
          organizationAdded: "$teamData.organizationAdded",
          organizationid: "$teamData.organizationid",
        },
      },
    ]);
  } catch (err) {
    logger.error(`team.controller.getMyTeams: internal error`, {
      err,
    });
    next(err);
  }
};


/**
 * Description: get teams by teamIds
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
export const getTeams = async (
  req: ValidatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "Team id's is required.");
    }
    let teamIds: mongoose.Types.ObjectId[] = []
    if ((req.query.teamId as string).includes("%2C")) {
      req.query.teamId = (req.query.teamId as string).split("%2C");
    } else {
      req.query.teamId = (req.query.teamId as string).split(",");
    }
    if ((req.query.teamId as string[]).length > 0) {
      teamIds = req.query.teamId.map((id:any) => {
        validateMongoObjectId(id);
        return new mongoose.Types.ObjectId(id);
      });
    }

    let teams = await TeamModel.aggregate([
      {
        $match: {
          isDelete: false,
          _id: { $in: teamIds },
        },
      },
      {
        $lookup: {
          from: "teamroles",
          foreignField: "teamId",
          localField: "_id",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: { $ne: "guestPlayer" },
              },
            },
            {
              $lookup: {
                from: "profiles",
                localField: "profileId",
                foreignField: "_id",
                let: {
                  name: "$name",
                  teamId: "$teamId",
                },
                pipeline: [
                  {
                    $lookup: {
                      from: "requirements",
                      let: {
                        teamId: "$$teamId",
                      },
                      localField: "_id",
                      foreignField: "profileId",
                      pipeline: [
                        {
                          $match: {
                            status: "required",
                          },
                        },
                        {
                          $addFields: {
                            teamID: "$$teamId",
                          },
                        },
                        {
                          $lookup: {
                            from: "eventregistrations",
                            let: { requirementTypeId: "$requirementTypeId" },
                            localField: "teamID",
                            foreignField: "team",
                            as: "teamDocumentType",
                            pipeline: [
                              {
                                $lookup: {
                                  from: "events",
                                  localField: "event",
                                  foreignField: "_id",
                                  as: "eventData",
                                  pipeline: [
                                    {
                                      $match: {
                                        $expr: {
                                          $in: [
                                            "$$requirementTypeId",
                                            "$requirement.requirementSetupId",
                                          ],
                                        },
                                        isDeleted: false,
                                      },
                                    },
                                  ],
                                },
                              },
                              {
                                $unwind: {
                                  path: "$eventData",
                                  preserveNullAndEmptyArrays: false,
                                },
                              },
                            ],
                          },
                        },
                        {
                          $unwind: {
                            path: "$teamDocumentType",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $lookup: {
                            from: "requirementsetups",
                            localField: "requirementTypeId",
                            foreignField: "_id",
                            as: "documentType",
                          },
                        },
                        {
                          $unwind: {
                            path: "$documentType",
                            preserveNullAndEmptyArrays: false,
                          },
                        },
                        {
                          $sort: {
                            createdAt: -1,
                          },
                        },
                      ],
                      as: "userRequirements",
                    },
                  },
                  {
                    $project: {
                      firstName: { $ifNull: ["$firstName", "$$name"] },
                      lastName: { $ifNull: ["$lastName", ""] },
                      profileImage: 1,
                      userRequirements: 1,
                      name: { $ifNull: ["$name", "$$name"] },
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: "requirements",
                let: {
                  teamRoleID: "$_id",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          {
                            $eq: ["$teamRoleId", "$$teamRoleID"],
                          },
                          {
                            $eq: ["$status", "required"],
                          },
                        ],
                      },
                    },
                  },
                  {
                    $lookup: {
                      from: "requirementsetups",
                      localField: "requirementTypeId",
                      foreignField: "_id",
                      as: "documentType",
                    },
                  },
                  {
                    $unwind: {
                      path: "$documentType",
                      preserveNullAndEmptyArrays: false,
                    },
                  },
                ],
                as: "teamRoleRequirements",
              },
            },
            {
              $addFields: {
                pendingRequirements: {
                  $ifNull: [
                    "$userData.userRequirements",
                    "$teamRoleRequirements",
                  ],
                },
                thirtyDayCheck: {
                  $dateDiff: {
                    startDate: {
                      $arrayElemAt: ["$userData.userRequirements.createdAt", 0],
                    },
                    endDate: new Date(),
                    unit: "day",
                  },
                },
              },
            },
            {
              $addFields: {
                pendingRequirementsCount: {
                  $size: "$pendingRequirements",
                },
                thirtyDayCheck: {
                  $dateDiff: {
                    startDate: {
                      $arrayElemAt: ["$userData.userRequirements.createdAt", 0],
                    },
                    endDate: new Date(),
                    unit: "day",
                  },
                },
              },
            },
            {
              $addFields: {
                isRequirementPending: {
                  $cond: {
                    if: {
                      $gt: ["$pendingRequirementsCount", 0],
                    },
                    then: {
                      $cond: {
                        if: {
                          $gt: ["$thirtyDayCheck", 30],
                        },
                        then: false,
                        else: true,
                      },
                    },
                    else: false,
                  },
                },
              },
            },
            {
              $project: {
                firstName: {
                  $ifNull: ["$userData.firstName", "$name"],
                },
                lastName: {
                  $ifNull: ["$userData.lastName", ""],
                },
                inviteName: {
                  $ifNull: ["$name", ""],
                },
                profileImage: {
                  $ifNull: ["$userData.profileImage", ""],
                },
                role: {
                  $ifNull: ["$role", ""],
                },
                status: {
                  $ifNull: ["$status", ""],
                },
                name: {
                  $ifNull: ["$userData.lastName", "$name"],
                },
                jersey: {
                  $ifNull: ["$jersey", ""],
                },
                userId: { $ifNull: ["$userData._id", ""] },
                inviteToAllBall: { $ifNull: ["$inviteToAllBall", false] },
                invitationId: "$_id",
                isRequirementPending: 1,
                profileMissing: {
                  $cond: [
                    {
                      $and: [
                        {
                          $eq: ["$isRequirementPending", true],
                        },
                        {
                          $eq: ["$role", "player"],
                        },
                      ],
                    },
                    true,
                    {
                      $cond: [
                        {
                          $eq: ["$role", "player"],
                        },
                        {
                          $ifNull: ["$isProfilePending", false],
                        },
                        false,
                      ],
                    },
                  ],
                },
              },
            },
          ],
          as: "allMembers",
        },
      },
      {
        $lookup: {
          from: "teamroles",
          let: {
            teamId: "$_id",
          },
          foreignField: "teamId",
          localField: "_id",
          pipeline: [
            {
              $match: {
                isDeleted: false,
                role: "guestPlayer",
              },
            },
            {
              $lookup: {
                from: "profiles",
                foreignField: "_id",
                localField: "profileId",
                let: {
                  profile: "$profileId",
                  name: "$name",
                },
                pipeline: [
                  {
                    $project: {
                      firstName: { $ifNull: ["$firstName", "$$name"] },
                      lastName: { $ifNull: ["$lastName", ""] },
                      profileImage: 1,
                      name: { $ifNull: ["$name", "$$name"] },
                      relatedProfile: 1,
                      relatedTeamRole: 1,
                    },
                  },
                ],
                as: "userData",
              },
            },
            {
              $unwind: {
                path: "$userData",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                firstName: { $ifNull: ["$userData.firstName", "$name"] },
                lastName: { $ifNull: ["$userData.lastName", ""] },
                profileImage: { $ifNull: ["$userData.profileImage", ""] },
                relatedProfile: { $ifNull: ["$userData.relatedProfile", []] },
                relatedTeamRole: { $ifNull: ["$userData.relatedTeamRole", []] },
                role: 1,
                status: 1,
                position: 1,
                jersey: 1,
                phone: "$mobileNumber",
                countryCode: { $ifNull: ["$countryCode", ""] },
                userId: { $ifNull: ["$userData._id", ""] },
                name: { $ifNull: ["$userData.name", "$name"] },
                invitationId: "$_id",
                inviteToAllBall: { $ifNull: ["$inviteToAllBall", false] },
                createdAt: { $ifNull: ["$createdAt", ""] },
                inviteName: {
                  $ifNull: ["$name", ""],
                },
              },
            },
          ],
          as: "guestPlayers",
        },
      },
      ...getSportData(),
      {
        $addFields: {
          teamCoach: {
            $filter: {
              input: "$allMembers",
              as: "item",
              cond: {
                $and: [
                  {
                    $eq: ["$$item.role", "coach"],
                  },
                  {
                    $eq: ["$$item.status", "Accepted"],
                  },
                ],
              },
            },
          },
        },
      },
      {
        $project: {
          name: 1,
          logo: 1,
          teamJoinCode: { $ifNull: ["$teamJoinCode", ""] },
          allMembers: 1,
          guestPlayers: 1,
          sportData: { $ifNull: ["$sportData", {}] },
          minGrade: 1,
          maxGrade: 1,
          gender: 1,
          teamCoachLastName: {
            $ifNull: [{ $first: "$teamCoach.lastName" }, ""],
          },
          createdAt: 1,
          organizationAdded: 1,
          deactivatedAt: { $ifNull: ["$deactivatedAt", ""] },
        },
      },
    ]);

    if (teams.length < 1) {
      await ProfileModel.updateOne(
        { _id: req.user.id },
        {
          $set: {
            selectedTeam: "634e48d4c5dbb6dd91d01775",
          },
        }
      );
      if (
        req.route.path == "/getOfflineData/bucket1"
      ) {
        return {
          status: true,
          statusCode: 404,
          statusMessage: "Teams not found.",
          totalRecords: 0,
        };
      }
      return sendResponse(res, true, 404, "Teams not found.");
    }

    if (
      req.route.path == "/getOfflineData/bucket1"
    ) {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "Teams found Successfully.",
        totalRecords: teams.length,
        data: teams
      };
    }
    return sendResponse(res, true, 200, "Teams found Successfully.", teams, teams.length);
  } catch (error) {
    logger.error(`team.controller.getTeam: internal error`, {
      error,
    });
  }
};
