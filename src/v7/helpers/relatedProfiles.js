const ProfileModel = require("../modules/profile/profile.modal");
const { validateMongoObjectId } = require("../validationSchema/rules");
const TeamRoleModel = require("../modules/teams/teamRole.model").default;
const TeamModel = require("../modules/teams/team.model").default;

const {
  createAllInvitationsForTeamInvite,
} = require("../helpers/createGameInvitations");

async function updateTeamRole(teamId, profileId, teamRoleId) {
  try {
    await TeamModel.findByIdAndUpdate(teamId, {
      $addToSet: { teamMembers: teamRoleId },
    });

    await ProfileModel.findByIdAndUpdate(profileId, {
      $addToSet: {
        teamRoles: teamRoleId,
      },
    });
  } catch (err) {
    throw new Error(err);
  }
}
async function createInvitationsFromRelation(
  profileId,
  teamRoleId,
  aceptedInvitaion,
  type,
  inviteRole,
  req,
  role
) {
  try {
    if (type == "profile") {
      let profileData = await ProfileModel.findById(profileId).populate([
        { path: "accountId", select: ["phone"] },
      ]);
      if (profileData) {
        let checkIfTeamRoleExist = await TeamRoleModel.findOne({
          profileId: profileId,
          teamId: aceptedInvitaion.teamId,
          mobileNumber: profileData.accountId.phone,
          isDeleted: false,
          // role: inviteRole, commented because if profile already on team, we don't have to create new one
          status: { $in: ["Accepted", "Pending"] },
        });

        if (checkIfTeamRoleExist) {
          if (checkIfTeamRoleExist.status == "Pending") {
            await TeamRoleModel.findByIdAndUpdate(checkIfTeamRoleExist._id, {
              $set: {
                status: "Accepted",
              },
            });
          }
          return checkIfTeamRoleExist;
        }

        if (!checkIfTeamRoleExist) {
          let checkIfTeamRoleExistWithDeclined = await TeamRoleModel.findOne({
            profileId: profileId,
            teamId: aceptedInvitaion.teamId,
            mobileNumber: profileData.accountId.phone,
            isDeleted: false,
            // role: inviteRole, //commented because if profile already on team, we don't have to create new one
            status: "Declined",
          });

          if (checkIfTeamRoleExistWithDeclined) {
            await TeamRoleModel.findByIdAndUpdate(
              checkIfTeamRoleExistWithDeclined._id,
              {
                $set: {
                  status: "Accepted",
                },
              }
            );
            // update team role id in team and profile
            await updateTeamRole(
              aceptedInvitaion.teamId,
              profileId,
              checkIfTeamRoleExistWithDeclined._id
            );
            return checkIfTeamRoleExistWithDeclined;
          } else {
            let invite = await TeamRoleModel.create({
              profileId: profileId,
              name: `${profileData.firstName}  ${profileData.lastName}`,
              teamId: aceptedInvitaion.teamId,
              mobileNumber: profileData.accountId.phone,
              role: role ? role : inviteRole,
              status: "Accepted",
              createdBy: req.user.id,
            });

            // update team role id in team and profile
            await updateTeamRole(
              aceptedInvitaion.teamId,
              profileId,
              invite._id
            );

            req.body.teamID = aceptedInvitaion.teamId;
            await createAllInvitationsForTeamInvite(req, req.body.teamID, [
              {
                profileId: profileId,
                role: role ? role : inviteRole,
                teamInvite: invite._id,
              },
            ]);

            return invite;
          }
        }
      }
    } else {
      let teamRole = await TeamRoleModel.findById(teamRoleId);
      if (teamRole && teamRole?.teamId?.toString() != teamRoleId?.toString()) {
        let checkIfTeamRoleAlreadyExist = await TeamRoleModel.findOne({
          teamId: aceptedInvitaion.teamId,
          mobileNumber: teamRole.mobileNumber,
          name: teamRole.name,
          role: inviteRole,
          isDeleted: false,
          $or: [
            {
              status: "Accepted",
            },
            {
              status: "Pending",
            },
          ],
        });

        if (!checkIfTeamRoleAlreadyExist) {
          await TeamRoleModel.create({
            teamId: aceptedInvitaion.teamId,
            mobileNumber: teamRole.mobileNumber,
            name: teamRole.name,
            role: inviteRole,
            createdBy: req.user.id,
          });
        }
      }
    }
  } catch (err) {
    throw new Error(err);
  }
}
exports.relatedProfiles = async (req, aceptedInvitaion) => {
  try {
    //Non-player case
    if (req.body.role != "player" && req.body.role != "") {
      if (req.body.relatedProfiles) {
        for (let profile of req.body.relatedProfiles) {
          if (profile.profileId && profile.profileId != "") {
            await validateMongoObjectId(profile.profileId);

            if (
              profile.profileId.toString() !=
              req.body.selectedProfileId.toString()
            ) {
              let newInvitation = await createInvitationsFromRelation(
                profile.profileId,
                profile.teamRoleId,
                aceptedInvitaion,
                "profile",
                "player",
                req,
                profile.role,
              );
              let playerObj = {
                _id: profile.profileId,
                relationship: "player",
              };
              // check if already relation exist
              let playerCheck = await ProfileModel.findOne({
                _id: req.body.selectedProfileId,
                relatedProfile: { $elemMatch: { _id: profile.profileId } },
              });

              if (!playerCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: req.body.selectedProfileId,
                  },
                  {
                    $push: {
                      relatedProfile: playerObj,
                    },
                  }
                );
              }

              //update related team role

              if (profile.teamRoleId == "") {
                //selected from kid/guardian, thats why they are not in team
                profile.teamRoleId = newInvitation._id;
              }
              let teamRoleObj = {
                _id: profile.teamRoleId,
                relationship: "player",
              };
              // check if already relation exist
              let teamRoleCheck = await ProfileModel.findOne({
                _id: req.body.selectedProfileId,
                relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
              });

              if (!teamRoleCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: req.body.selectedProfileId,
                  },
                  {
                    $push: {
                      relatedTeamRole: teamRoleObj,
                    },
                  }
                );
              }

              let checkTeamRole_RelatedProfile = await TeamRoleModel.findOne({
                _id: aceptedInvitaion._id,
                relatedProfile: { $elemMatch: { _id: profile.profileId } },
              });

              if (!checkTeamRole_RelatedProfile) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: aceptedInvitaion._id,
                  },
                  {
                    $push: {
                      relatedProfile: playerObj,
                    },
                  }
                );
              }

              let checkTeamRole_RelatedTeamRole = await TeamRoleModel.findOne({
                _id: aceptedInvitaion._id,
                relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
              });

              if (!checkTeamRole_RelatedTeamRole) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: aceptedInvitaion._id,
                  },
                  {
                    $push: {
                      relatedProfile: teamRoleObj,
                    },
                  }
                );
              }

              //update guardian in kid profile also
              let guardianObj = {
                _id: req.body.selectedProfileId,
                relationship: "Guardian",
              };
              // check if already relation exist
              let guardianCheck = await ProfileModel.findOne({
                _id: profile.profileId,
                relatedProfile: {
                  $elemMatch: { _id: req.body.selectedProfileId },
                },
              });

              if (!guardianCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: profile.profileId,
                  },
                  {
                    $push: {
                      relatedProfile: guardianObj,
                    },
                  }
                );
              }

              let guardianTeamRoleObj = {
                _id: aceptedInvitaion._id,
                relationship: "Guardian",
              };
              // check if already relation exist
              let guardianTeamRoleCheck = await ProfileModel.findOne({
                _id: profile.profileId,
                relatedTeamRole: { $elemMatch: { _id: aceptedInvitaion._id } },
              });

              if (!guardianTeamRoleCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: profile.profileId,
                  },
                  {
                    $push: {
                      relatedTeamRole: guardianTeamRoleObj,
                    },
                  }
                );
              }

              let checkSelectedTeamRole_RelatedProfile =
                await TeamRoleModel.findOne({
                  _id: profile.teamRoleId,
                  relatedProfile: {
                    $elemMatch: { _id: req.body.selectedProfileId },
                  },
                });

              if (!checkSelectedTeamRole_RelatedProfile) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: profile.teamRoleId,
                  },
                  {
                    $push: {
                      relatedProfile: guardianObj,
                    },
                  }
                );
              }

              let checkSelectedTeamRole_RelatedTeamRole =
                await TeamRoleModel.findOne({
                  _id: profile.teamRoleId,
                  relatedTeamRole: {
                    $elemMatch: { _id: aceptedInvitaion._id },
                  },
                });

              if (!checkSelectedTeamRole_RelatedTeamRole) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: profile.teamRoleId,
                  },
                  {
                    $push: {
                      relatedTeamRole: guardianTeamRoleObj,
                    },
                  }
                );
              }
            }
          } else {
            await validateMongoObjectId(profile.teamRoleId);
            if (
              profile.teamRoleId.toString() != aceptedInvitaion._id.toString()
            ) {
              //check if selectedProfile is team role id
              let checkTeamRole = await TeamRoleModel.findById(
                req.body.selectedProfileId
              ).select(["_id"]);

              if (checkTeamRole) {
                let teamRoleObj = {
                  _id: profile.teamRoleId,
                  relationship: "player",
                };
                // check if already relation exist
                let teamRoleCheck = await TeamRoleModel.findOne({
                  _id: req.body.selectedProfileId,
                  relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
                });

                if (!teamRoleCheck) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: req.body.selectedProfileId,
                    },
                    {
                      $push: {
                        relatedTeamRole: teamRoleObj,
                      },
                    }
                  );
                }

                let profileObj = {
                  _id: req.body.selectedProfileId,
                  relationship: "Guardian",
                };

                let checkProfileExist_relatedProfiles =
                  await TeamRoleModel.findOne({
                    _id: profile.teamRoleId,
                    relatedTeamRole: {
                      $elemMatch: { _id: req.body.selectedProfileId },
                    },
                  });

                if (!checkProfileExist_relatedProfiles) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: profile.teamRoleId,
                    },
                    {
                      $push: {
                        relatedTeamRole: profileObj,
                      },
                    }
                  );
                }
              } else {
                let teamRoleObj = {
                  _id: profile.teamRoleId,
                  relationship: "player",
                };
                // check if already relation exist
                let teamRoleCheck = await ProfileModel.findOne({
                  _id: req.body.selectedProfileId,
                  relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
                });

                if (!teamRoleCheck) {
                  await ProfileModel.findOneAndUpdate(
                    {
                      _id: req.body.selectedProfileId,
                    },
                    {
                      $push: {
                        relatedTeamRole: teamRoleObj,
                      },
                    }
                  );
                }
                let profileObj = {
                  _id: req.body.selectedProfileId,
                  relationship: "Guardian",
                };

                let checkProfileExist_relatedProfiles =
                  await TeamRoleModel.findOne({
                    _id: profile.teamRoleId,
                    relatedProfile: {
                      $elemMatch: { _id: req.body.selectedProfileId },
                    },
                  });

                if (!checkProfileExist_relatedProfiles) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: profile.teamRoleId,
                    },
                    {
                      $push: {
                        relatedProfile: profileObj,
                      },
                    }
                  );
                }
              }
            }
          }
        }
      }
    }

    //Player case
    if (req.body.role == "player") {
      // If player case then getting parents id's in kidId array
      if (req.body.relatedProfiles) {
        for (let profile of req.body.relatedProfiles) {
          if (profile.profileId && profile.profileId != "") {
            await validateMongoObjectId(profile.profileId);
            if (
              profile.profileId.toString() !=
              req.body.selectedProfileId.toString()
            ) {
              let newInvitation = await createInvitationsFromRelation(
                profile.profileId,
                profile.teamRoleId,
                aceptedInvitaion,
                "profile",
                "guardian",
                req,
                profile.role
              );
              //update guardian in kid profile
              let guardianObj = {
                _id: profile.profileId,
                relationship: "Guardian",
              };
              // check if already relation exist
              let guardianCheck = await ProfileModel.findOne({
                _id: req.body.selectedProfileId,
                relatedProfile: { $elemMatch: { _id: profile.profileId } },
              });

              if (!guardianCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: req.body.selectedProfileId,
                  },
                  {
                    $push: {
                      relatedProfile: guardianObj,
                    },
                  }
                );
              }

              if (profile.teamRoleId == "") {
                //selected from kid/guardian, thats why they are not in team
                profile.teamRoleId = newInvitation._id;
              }

              //update related team role
              let teamRoleObj = {
                _id: profile.teamRoleId,
                relationship: "Guardian",
              };
              // check if already relation exist
              let teamRoleCheck = await ProfileModel.findOne({
                _id: req.body.selectedProfileId,
                relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
              });

              if (!teamRoleCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: req.body.selectedProfileId,
                  },
                  {
                    $push: {
                      relatedTeamRole: teamRoleObj,
                    },
                  }
                );
              }

              let checkTeamRole_RelatedProfile = await TeamRoleModel.findOne({
                _id: aceptedInvitaion._id,
                relatedProfile: { $elemMatch: { _id: profile.profileId } },
              });

              if (!checkTeamRole_RelatedProfile) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: aceptedInvitaion._id,
                  },
                  {
                    $push: {
                      relatedProfile: guardianObj,
                    },
                  }
                );
              }

              let checkTeamRole_RelatedTeamRole = await TeamRoleModel.findOne({
                _id: aceptedInvitaion._id,
                relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
              });

              if (!checkTeamRole_RelatedTeamRole) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: aceptedInvitaion._id,
                  },
                  {
                    $push: {
                      relatedProfile: teamRoleObj,
                    },
                  }
                );
              }

              //update player in guardian profile also
              let playerObj = {
                _id: req.body.selectedProfileId,
                relationship: "player",
              };
              // check if already relation exist
              let playerCheck = await ProfileModel.findOne({
                _id: profile.profileId,
                relatedProfile: {
                  $elemMatch: { _id: req.body.selectedProfileId },
                },
              });

              if (!playerCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: profile.profileId,
                  },
                  {
                    $push: {
                      relatedProfile: playerObj,
                    },
                  }
                );
              }
              //update related team role
              let playerTeamRoleObj = {
                _id: aceptedInvitaion._id,
                relationship: "player",
              };
              // check if already relation exist
              let playerTeamRoleCheck = await ProfileModel.findOne({
                _id: profile.profileId,
                relatedTeamRole: { $elemMatch: { _id: aceptedInvitaion._id } },
              });

              if (!playerTeamRoleCheck) {
                await ProfileModel.findOneAndUpdate(
                  {
                    _id: profile.profileId,
                  },
                  {
                    $push: {
                      relatedTeamRole: playerTeamRoleObj,
                    },
                  }
                );
              }

              let checkSelectedTeamRole_RelatedProfile =
                await TeamRoleModel.findOne({
                  _id: profile.teamRoleId,
                  relatedProfile: {
                    $elemMatch: { _id: req.body.selectedProfileId },
                  },
                });

              if (!checkSelectedTeamRole_RelatedProfile) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: profile.teamRoleId,
                  },
                  {
                    $push: {
                      relatedProfile: playerObj,
                    },
                  }
                );
              }

              let checkSelectedTeamRole_RelatedTeamRole =
                await TeamRoleModel.findOne({
                  _id: profile.teamRoleId,
                  relatedTeamRole: {
                    $elemMatch: { _id: aceptedInvitaion._id },
                  },
                });

              if (!checkSelectedTeamRole_RelatedTeamRole) {
                await TeamRoleModel.findOneAndUpdate(
                  {
                    _id: profile.teamRoleId,
                  },
                  {
                    $push: {
                      relatedTeamRole: playerTeamRoleObj,
                    },
                  }
                );
              }
            }
          } else {
            await validateMongoObjectId(profile.teamRoleId);
            if (
              profile.teamRoleId.toString() != aceptedInvitaion._id.toString()
            ) {
              let teamRoleObj = {
                _id: profile.teamRoleId,
                relationship: "Guardian",
              };

              //check if selectedProfile is team role id
              let checkTeamRole = await TeamRoleModel.findById(
                req.body.selectedProfileId
              ).select(["_id"]);

              if (checkTeamRole) {
                // check if already relation exist
                let teamRoleCheck = await TeamRoleModel.findOne({
                  _id: req.body.selectedProfileId,
                  relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
                });

                if (!teamRoleCheck) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: req.body.selectedProfileId,
                    },
                    {
                      $push: {
                        relatedTeamRole: teamRoleObj,
                      },
                    }
                  );
                }

                let profileObj = {
                  _id: req.body.selectedProfileId,
                  relationship: "player",
                };

                let checkProfileExist_relatedProfiles =
                  await TeamRoleModel.findOne({
                    _id: profile.teamRoleId,
                    relatedTeamRole: {
                      $elemMatch: { _id: req.body.selectedProfileId },
                    },
                  });

                if (!checkProfileExist_relatedProfiles) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: profile.teamRoleId,
                    },
                    {
                      $push: {
                        relatedTeamRole: profileObj,
                      },
                    }
                  );
                }
              } else {
                // check if already relation exist
                let teamRoleCheck = await ProfileModel.findOne({
                  _id: req.body.selectedProfileId,
                  relatedTeamRole: { $elemMatch: { _id: profile.teamRoleId } },
                });

                if (!teamRoleCheck) {
                  await ProfileModel.findOneAndUpdate(
                    {
                      _id: req.body.selectedProfileId,
                    },
                    {
                      $push: {
                        relatedTeamRole: teamRoleObj,
                      },
                    }
                  );
                }

                let profileObj = {
                  _id: req.body.selectedProfileId,
                  relationship: "player",
                };

                let checkProfileExist_relatedProfiles =
                  await TeamRoleModel.findOne({
                    _id: profile.teamRoleId,
                    relatedProfile: {
                      $elemMatch: { _id: req.body.selectedProfileId },
                    },
                  });

                if (!checkProfileExist_relatedProfiles) {
                  await TeamRoleModel.findOneAndUpdate(
                    {
                      _id: profile.teamRoleId,
                    },
                    {
                      $push: {
                        relatedProfile: profileObj,
                      },
                    }
                  );
                }
              }
            }
          }
        }
      }
    }
    return true;
  } catch (err) {
    throw new Error(err);
  }
};
