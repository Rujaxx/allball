import TeamRoleModel from "../teamRole.model";

export const getUserTeamRole = async (userProfiles: string[], teamId: string) => {
  try {
    return TeamRoleModel.findOne({
      teamId: teamId,
      profileId: { $in: userProfiles },
      status: "Accepted",
      isDeleted: false,
    }).lean();
  } catch (error) {
    console.error(error);
    return null
  }
}