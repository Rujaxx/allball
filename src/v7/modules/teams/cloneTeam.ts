import mongoose from "mongoose"
import TeamModel, { Team } from "./team.model"
import TeamRoleModel, { TeamRole } from "./teamRole.model"
import ProfileModel from "../profile/profile.modal"
import TeamLibraryModel from "../library/teamLibrary.model"
import { sendTeamInviteMsg } from "../../helpers/sendTeamInvite.helper"
import FcmNotification from "../../helpers/fcmNotification";
import { capitalizeFirstLetter } from "../../../common/helpers/string-utils";

export const cloneTeam = async (
    createdById: mongoose.Types.ObjectId,
    oldTeamId: mongoose.Types.ObjectId,
    team: Team,
    teamRoles: { teamRoleId: mongoose.Types.ObjectId, roleType: string }[],
    shouldCloneLibrary: boolean) => {

    const originalTeamRoles: TeamRole[] = await TeamRoleModel.find(
        {
            _id: { $in: teamRoles.map(role => new mongoose.Types.ObjectId(role.teamRoleId)) },
            teamId: oldTeamId
        }
    )

    const filteredRoles =  originalTeamRoles.filter(role => {
        return teamRoles.find(newRole => newRole.teamRoleId.toString() === role._id?.toString())
    })

    const newRoles = filteredRoles.map(role => ({
        profileId: role.profileId,
        mobileNumber: role.mobileNumber,
        teamId: team._id,
        status: role.status,
        jersey: role.jersey,
        position: role.position,
        AAUnumber: role.AAUnumber,
        relatedProfile: role.relatedProfile,
        relatedTeamRole: role.relatedTeamRole,
        role: teamRoles.find(teamRole => teamRole.teamRoleId.toString() === role._id?.toString())?.roleType,
        name: role.name,
        createdBy: createdById,
    }))
    const newTeamRoles = await TeamRoleModel.create(newRoles) //insertMany changes to create, as preHook middleware not working on insertMany
    for(const newTeamRole of newTeamRoles) {
        if (newTeamRole.profileId) {
            await ProfileModel.findByIdAndUpdate(newTeamRole.profileId, {
                $addToSet: {
                    teamRoles: newTeamRole._id
                }
            })
            const roleArrayMap: Record<string, any> = {
                coach: "coaches",
                assistantCoach: "coaches",
                player: "players",
                guardian: "supportingCast",
                programManager: "supportingCast",
                manager: "supportingCast",
            }
            await TeamModel.findByIdAndUpdate(team._id, {
                $addToSet: {
                    teamMembers: newTeamRole._id,
                    [roleArrayMap[newTeamRole.role]]: newTeamRole._id
                }
            });
        }
    }
    const teamCreator = await ProfileModel.findById(createdById);

    let autoAcceptedProfiles: mongoose.Types.ObjectId[] = [];
    for (const role of filteredRoles) {
      if (role.mobileNumber && role.status == "Pending") {  //Added check to send team invite message only for pending team roles.
        const phone = (role.mobileNumber || "").startsWith("+")
          ? role.mobileNumber
          : role.countryCode + role.mobileNumber;
        sendTeamInviteMsg(
          teamCreator.name,
          team.name,
          phone,
          "cloneTeam",
          "/v7/team/clone",
          role.name
        );
      }
      if (role.status == "Accepted" && role.profileId !== undefined) {
        autoAcceptedProfiles.push(role.profileId);
      }
    }

    autoAcceptedProfiles = autoAcceptedProfiles.map(id => new mongoose.Types.ObjectId(id));


    let allAccounts = await ProfileModel.aggregate([
      //Made DB call outside the loop
      {
        $match: {
          _id: { $in: autoAcceptedProfiles },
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
                fcmToken: { $exists: true, $ne: "" },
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
                preferenceSetting: {$ifNull: ["$setting.preferenceSetting", []]}
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$accountData",
        },
      },
      {
        $project: {
          fcmToken: "$accountData.fcmToken",
          profileId: "$_id",
          preferenceSetting: "$accountData.preferenceSetting",
        },
      },
    ]);

    let notificationSendedTokens: string[] = [];
    for (let account of allAccounts) {
      if (
        (!notificationSendedTokens.includes(account.fcmToken) &&
        account.preferenceSetting.length < 1) ||
        (!notificationSendedTokens.includes(account.fcmToken) &&
        account.preferenceSetting.length > 0 &&
        account.preferenceSetting[0].isActive)
      ) {
        const text = `${capitalizeFirstLetter(teamCreator.firstName)} ${capitalizeFirstLetter(teamCreator.lastName)} has added you to the new Team ${capitalizeFirstLetter(team.name)}.`;
        FcmNotification(text, [account.fcmToken], {
          url: `allball://clonedTeam/${team._id}/${account.profileId}`,
          clonedUserId: account.profileId.toString(),
          clonedTeamId: team._id.toString(),
          teamId: team._id.toString(),
          pnType: "clonedTeam",
        });
        notificationSendedTokens.push(account.fcmToken);
      }
    }

    if (shouldCloneLibrary) {
        cloneLibrary(oldTeamId, team._id)
    }

    return true
}

export const cloneLibrary = async (oldTeamId:  mongoose.Types.ObjectId, newTeamId:  mongoose.Types.ObjectId) => {
    const oldTeamLibraries = await TeamLibraryModel.find({ teamIds: oldTeamId })
    const newTeamLibraries = oldTeamLibraries.map(library => ({
        name: library.name,
        libraryId: library.libraryId,
        teamIds: [newTeamId]
    }))
    await TeamLibraryModel.insertMany(newTeamLibraries)
}