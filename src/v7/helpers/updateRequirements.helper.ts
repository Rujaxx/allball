import mongoose, { LeanDocument, ObjectId } from "mongoose";
import TeamRoleModel from "../modules/teams/teamRole.model";
import RequirementModel from "../modules/userDocument/requirement.model";
import EventRegistration from "../modules/eventRegistration/eventRegistration.model";
import RequirementSetupModel from "../modules/userDocument/requirementType.model";
import ProfileModel from "../modules/profile/profile.modal";
import logger from "../utils/winston.util";
import _ from "lodash";

/**
 * Updates requirements based on the provided ID.
 * @param {string} id - The ID can be team role id or profile id.
 * @returns {Promise<void>} A Promise that resolves once requirements are updated.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function updateRequirements(id: string) {
  try {
    if (!id) {
      return;
    }
    let fetchAllTeamRoles = await TeamRoleModel.aggregate([
      {
        $match: {
          $or: [
            { _id: new mongoose.Types.ObjectId(id) },
            { profileId: new mongoose.Types.ObjectId(id) },
          ],
          isDeleted: false,
          status: { $ne: "Declined" },
        },
      },
      {
        $group: {
          _id: { $ifNull: ["$profileId", "$_id"] },
          roles: {
            $addToSet: "$role",
          },
          teamId: {
            $addToSet: "$teamId",
          },
          id: {
            $addToSet: "$id"
          }
        },
      },
    ]);
    // use these fetchTeamroles
    let findRequirements: any[] = [];
    let findEvents = [];
    if (fetchAllTeamRoles.length > 0) {
      findRequirements = await RequirementModel.find({
        $or: [
          { profileId: fetchAllTeamRoles[0]._id },
          { teamRoleId: fetchAllTeamRoles[0].id },
        ],
      }).lean();
      findEvents = await EventRegistration.aggregate([
        {
          $match: {
            team: { $in: fetchAllTeamRoles[0].teamId },
            isDeleted: false,
          },
        },
        {
          $lookup: {
            from: "teamroles",
            localField: "team",
            foreignField: "teamId",
            as: "teamresult",
            pipeline: [
              {
                $match: {
                  $or: [
                    { _id: new mongoose.Types.ObjectId(id) },
                    { profileId: new mongoose.Types.ObjectId(id) },
                  ],
                  status: {
                    $ne: "Declined",
                  },
                  isDeleted: false,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$teamresult",
          },
        },
        {
          $lookup: {
            from: "events",
            localField: "event",
            foreignField: "_id",
            as: "result",
            let: {
              inputRole: "$teamresult.role",
            },
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                  requirements: {
                    $ne: [],
                  },
                  status: "active",
                  endDate: {
                    $gte: new Date(
                      new Date().getTime() - 15 * 24 * 60 * 60 * 1000
                    ),
                  },
                },
              },
              {
                $project: {
                  role: "$teamresult.role",
                  requirement: {
                    $filter: {
                      input: "$requirement",
                      as: "reply",
                      cond: {
                        $eq: ["$$reply.role", "$$inputRole"],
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
            path: "$result",
          },
        },
        {
          $project: {
            result: 1,
          },
        },
        {
          $unwind: {
            path: "$result.requirement",
          },
        },
        {
          $group: {
            _id: {
              requirementSetupId: "$result.requirement.requirementSetupId",
              role: "$result.requirement.role",
            },
          },
        },
      ]);
    }

    if (findEvents.length < 1) {
      return await RequirementModel.deleteMany({
        $or: [{ profileId: id }, { teamRoleId: id }],
        status: { $ne: "submitted" },
      });
    }
    const requirementTypeFromRequirementsSet = new Set<string>();
    const deleteRequirements:string[] = [];
    // if less then create more requirements
    findRequirements.forEach((obj) =>{
      const requirementTypeId = obj.requirementTypeId.toString()
      if(!requirementTypeFromRequirementsSet.has(requirementTypeId)){
        requirementTypeFromRequirementsSet.add(requirementTypeId)
      }else{
        deleteRequirements.push(obj.requirementTypeId.toString())
      }
    }
    );

    // to delete manually added extra documents that are not submitted yet.
    await RequirementModel.deleteMany({
      $or: [
        { profileId: fetchAllTeamRoles[0]._id },
        { teamRoleId: fetchAllTeamRoles[0]._id },
      ],
      requirementTypeId: { $in: deleteRequirements },
      status: { $ne: "submitted" },
    }); 

    let requirementTypeFromEvents = findEvents.map((obj) =>
      obj._id.requirementSetupId.toString()
    );
    const requirementTypeFromEventsSet = new Set(requirementTypeFromEvents);

    //update birth and grade from profile
    let checkProfileExists = await ProfileModel.findById(
      fetchAllTeamRoles[0]._id
    ).lean();
    if (checkProfileExists) {
      // in case birth and grade is added from profile in v6
      await syncRequirementsWithProfile(fetchAllTeamRoles[0]._id);
    }

    if (requirementTypeFromRequirementsSet.size < requirementTypeFromEventsSet.size) {
      const difference = new Set();
      requirementTypeFromEventsSet.forEach((element) => {
        if (!requirementTypeFromRequirementsSet.has(element)) {
          difference.add(element);
        }
      });
      for (let x of difference) {
        if (checkProfileExists) {
          await createRequirement({
            id: fetchAllTeamRoles[0]._id,
            requirementTypeId: x as string,
            requirementBody: "",
            status: "required",
            isTeamRole: false,
          });
        } else {
          let checkTeamRole = await TeamRoleModel.findById(
            fetchAllTeamRoles[0]._id
          ).lean();
          if (checkTeamRole) {
            await createRequirement({
              id: fetchAllTeamRoles[0]._id,
              requirementTypeId: x as string,
              requirementBody: "",
              status: "required",
              isTeamRole: true,
            });
          }
        }
      }
    }

    // if more then find difference then delete that requirements
    if (requirementTypeFromRequirementsSet.size > requirementTypeFromEventsSet.size) {
      let mainArray = findRequirements.map((x) => {
        if (x.requirementTypeId) {
          return JSON.parse(JSON.stringify(x.requirementTypeId));
        }
      });
      let values = findEvents.map((x) => {
        if (x._id.requirementSetupId) {
          return JSON.parse(JSON.stringify(x._id.requirementSetupId));
        }
      });
      let newArray = _.difference(mainArray, values);
      await RequirementModel.deleteMany({
        $or: [
          { profileId: fetchAllTeamRoles[0]._id },
          { teamRoleId: fetchAllTeamRoles[0]._id },
        ],
        requirementTypeId: { $in: newArray },
        status: { $ne: "submitted" },
      });
    }

    // edge case - when number of requirement from events and requirement table are equal or when number of requirements from events is less than requirements  but still all requirement of event is not present in requirements table (example : while updating waiver or when requirements are more as we can't delete submitted requirements)
    if (
      ![...requirementTypeFromRequirementsSet].every((value) =>
      requirementTypeFromEventsSet.has(value)
      )
    ) {
      let eventArrayRequirement = Array.from(requirementTypeFromEventsSet);
      let requirementFromRequirementTable = Array.from(
        requirementTypeFromRequirementsSet
      );
      let toBeDeleted = await findRequirementWhichIsNotPresentInEvent(
        eventArrayRequirement,
        requirementFromRequirementTable
      );
      let requirementWhichWillBeRemoved = await RequirementModel.findOne({
        $and: [
          { requirementTypeId: toBeDeleted },
          { $or: [{ profileId: id }, { teamRoleId: id }] },
          { status: { $ne: "submitted" } },
        ],
      }).lean();

      if (requirementWhichWillBeRemoved) {
        await RequirementModel.deleteOne({
          _id: requirementWhichWillBeRemoved._id,
        });
      }

      let toBeAdded = await findRequirementWhichIsNotPresentInRequirementTable(
        eventArrayRequirement,
        requirementFromRequirementTable
      );

      if (toBeAdded) {
        let profile = await ProfileModel.findOne({ _id: id }).lean();
        if (profile) {
          await createRequirement({
            id: profile,
            requirementTypeId: toBeAdded,
            requirementBody: "",
            status: "required",
            isTeamRole: false,
          });
        } else {
          let teamRole = await TeamRoleModel.findOne({ _id: id }).lean();

          await createRequirement({
            id: teamRole,
            requirementTypeId: toBeAdded,
            requirementBody: "",
            status: "required",
            isTeamRole: true,
          });
        }
      }
      return;
    }
  } catch (err: any) {
    throw new Error(err);
  }
}

/**
 * Finds a requirement which is not present in the events table, only when both arrays(from requirement and events table) are equal.
 * @param {string[]} eventArrayRequirement - Array of requirement IDs from events table.
 * @param {string[]} requirementFromRequirementTable - Array of requirement IDs from requirements table.
 * @returns {Promise<string>} The ID of the requirement which is not present in event.
 */
export async function findRequirementWhichIsNotPresentInEvent(
  eventArrayRequirement: string[],
  requirementFromRequirementTable: string[]
) {
  for (let requirement of requirementFromRequirementTable) {
    if (!eventArrayRequirement.includes(requirement)) return requirement;
  }
}

/**
 * Finds a requirement which is not present in the requirement table.
 * @param {string[]} eventArrayRequirement - Array of requirement IDs from events table.
 * @param {string[]} requirementFromRequirementTable - Array of requirement IDs from requirements table.
 * @returns {Promise<string>} The ID of the requirement to be added..
 */
export async function findRequirementWhichIsNotPresentInRequirementTable(
  eventArrayRequirement: string[],
  requirementFromRequirementTable: string[]
) {
  for (let req of eventArrayRequirement) {
    if (!requirementFromRequirementTable.includes(req)) return req;
  }
}

/**
 * Synchronizes requirements with the profile data.
 * @param {string} id - The ID of the profile to sync requirements with.
 * @returns {Promise<void>} A Promise that resolves once requirements are synchronized.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function syncRequirementsWithProfile(id: string) {
  try {
    let profile = await ProfileModel.findById(id)
      .select("birthdate classOf")
      .lean();
    let birthdate = profile?.birthdate ? profile?.birthdate : "";
    let classOf = profile?.classOf ? profile?.classOf : "";
    let UTCbirthdate = "";
    if (birthdate) {
      let birthRequirementType = await getBirthRequirementType();
      UTCbirthdate = new Date(birthdate).toISOString();
      await RequirementModel.updateOne(
        {
          profileId: profile._id,
          requirementTypeId: birthRequirementType,
          status: { $ne: "submitted" },
        },
        {
          $set: {
            requirementBody: UTCbirthdate,
          },
        }
      );
    }

    if (classOf) {
      // check if submitted grade exists - if yes no changes
      //if only one grade exists in non submitted state then update
      let gradeRequirementType = await getGradeRequirementType();
      let gradeRequirements = await RequirementModel.find({
        profileId: profile._id,
        requirementTypeId: gradeRequirementType,
      });

      if (gradeRequirements.length != 1) {
        return 0;
      }
      let gradeRequirement = gradeRequirements[0];
      if (gradeRequirement.status == "submitted") {
        return 0;
      }
      await RequirementModel.updateOne(
        {
          profileId: profile._id,
          requirementTypeId: gradeRequirementType,
        },
        {
          $set: {
            requirementBody: classOf,
          },
        }
      );
    }
  } catch (err: any) {
    throw new Error(err);
  }
}

/**
 * Retrieves the most recent AAU requirement for a user.
 * @param {string} userId - The ID of the user.
 * @returns {Promise<object|number>} The most recent AAU requirement if found, otherwise 0.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function getMostRecentAAU(userId: string) {
  try {
    let getDefaultAAU = await getAAURequirementType();

    let checkIfRequirementCreatedForDefaultAAU = await RequirementModel.find({
      $and: [
        { requirementTypeId: getDefaultAAU },
        {
          $or: [
            {
              teamRoleId: userId,
            },
            {
              profileId: userId,
            },
          ],
        },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    if (checkIfRequirementCreatedForDefaultAAU.length < 1) {
      return 0;
    }

    return checkIfRequirementCreatedForDefaultAAU[0];
  } catch (error: any) {
    throw new Error(error);
  }
}

/**
 * Retrieves the most recent grade verification requirement for a user.
 * @param {string} userId - The ID of the user.
 * @returns {Promise<object|number>} The most recent grade verification requirement if found, otherwise 0.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function getMostRecentGradeVerification(userId: string) {
  try {
    let gradeVerificationRequirementType = await getGradeRequirementType();

    let checkIfRequirementCreatedForGradeVerification =
      await RequirementModel.find({
        $or: [
          {
            teamRoleId: userId,
            requirementTypeId: gradeVerificationRequirementType,
          },
          {
            profileId: userId,
            requirementTypeId: gradeVerificationRequirementType,
          },
        ],
        status: "submitted",
      })
        .sort({ createdAt: -1 })
        .lean();

    if (checkIfRequirementCreatedForGradeVerification.length < 1) {
      return 0;
    }

    return checkIfRequirementCreatedForGradeVerification[0];
  } catch (error: any) {
    throw new Error(error);
  }
}

/**
 * Creates a new requirement.
 * @param {object} params - Parameters for creating the requirement.
 * @param {string} params.id - The ID of the profile or team role.
 * @param {string} params.requirementTypeId - The ID of the requirement type.
 * @param {string} params.requirementBody - The body/content of the requirement.
 * @param {string} params.status - The status of the requirement.
 * @param {boolean} [params.isTeamRole=false] - Specifies whether the ID corresponds to a team role.
 * @returns {Promise<void|number>} A Promise that resolves once the requirement is created, otherwise 0.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function createRequirement({
  id,
  requirementTypeId,
  requirementBody,
  status,
  isTeamRole = false,
}: { id: string, requirementTypeId: string, requirementBody: string, status: string, isTeamRole?: boolean}) {
  try {
    let checkRequirementAlreadyExists = await RequirementModel.findOne({
      $or: [
        {
          teamRoleId: id,
          requirementTypeId: requirementTypeId,
          requirementBody: requirementBody,
          status: status,
        },
        {
          profileId: id,
          requirementTypeId: requirementTypeId,
          requirementBody: requirementBody,
          status: status,
        },
      ],
    });

    if (checkRequirementAlreadyExists) {
      return 0;
    }

    if (isTeamRole) {
      await RequirementModel.create({
        teamRoleId: id,
        requirementTypeId: requirementTypeId,
        requirementBody: requirementBody,
        status: status,
      });
    } else {
      let profile = await ProfileModel.findById(id)
        .select("birthdate classOf")
        .lean();
      if (!profile) {
        throw new Error("Profile not found!");
      }
      let birthdate = profile?.birthdate ? profile?.birthdate : "";
      let classOf = profile?.classOf ? profile?.classOf : "";
      let UTCbirthdate = "";
      if (birthdate) {
        UTCbirthdate = new Date(birthdate).toISOString();
      }

      let requirementType = await RequirementSetupModel.findById(
        requirementTypeId
      ).lean();
      let aauCardNumber = "";
      let mostRecentAAU = await getMostRecentAAU(id);
      // check to ensure same AAU document is not created from update user details
      if (requirementType.name == "AAU Number" && mostRecentAAU) {
        aauCardNumber = (mostRecentAAU as LeanDocument<any>).requirementBody;
        if (aauCardNumber == requirementBody || aauCardNumber == "") {
          return 0;
        }
      }

      // extra check to ensure only one birth requirement is created
      if (requirementType.name == "Birth Certificate") {
        let checkIfBirthCertificatePresent = await RequirementModel.findOne({
          requirementTypeId: requirementTypeId,
          profileId: id,
        })
          .select("_id")
          .lean();
        if (checkIfBirthCertificatePresent) {
          await RequirementModel.updateOne(
            {
              profileId: id,
              requirementTypeId: requirementTypeId,
              requirementBody: "",
            },
            {
              $set: {
                requirementBody: UTCbirthdate,
              },
            }
          );
          return 0;
        }

        await RequirementModel.create({
          profileId: id,
          requirementTypeId: requirementTypeId,
          requirementBody: requirementBody ? requirementBody : UTCbirthdate,
          status: status,
        });

        return 0;
      }

      if (requirementType.name == "Grade Verification") {
        let checkIfFirstGradeVerificationDocument =
          await RequirementModel.findOne({
            requirementTypeId: requirementTypeId,
            profileId: id,
          })
            .select("_id")
            .lean();
        //first grade verification document value will be taken from profile table
        if (checkIfFirstGradeVerificationDocument) {
          await RequirementModel.create({
            profileId: id,
            requirementTypeId: requirementTypeId,
            requirementBody: requirementBody,
            status: status,
          });
        } else {
          await RequirementModel.create({
            profileId: id,
            requirementTypeId: requirementTypeId,
            requirementBody: requirementBody ? requirementBody : classOf,
            status: status,
          });
        }
        return 0;
      }

      await RequirementModel.create({
        profileId: id,
        requirementTypeId: requirementTypeId,
        requirementBody: requirementBody,
        status: status,
      });

      return 0;
    }
  } catch (err) {
    logger.error(err);
  }
}

/**
 * Creates or updates the most recent AAU requirement for a user.
 * @param {object} options - Options for creating/updating the AAU requirement.
 * @param {string} options.userId - The ID of the user.
 * @param {string} options.newAAU - The new AAU number to be added or updated.
 * @returns {Promise<void>} A Promise that resolves once the AAU requirement is created or updated.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function createOrupdatemostRecentAAU({ userId, newAAU }: {userId: string, newAAU: string}) {
  try {
    let checkIfTeamRole = await TeamRoleModel.findById(userId)
      .select("_id")
      .lean();
    let checkIfProfile = await ProfileModel.findById(userId)
      .select("_id")
      .lean();
    if (!checkIfProfile && !checkIfTeamRole) {
      throw new Error("Incorrect user id.");
    }
    let isTeamRole = false;
    if (checkIfTeamRole) {
      isTeamRole = true;
    }
    let getDefaultAAU = await getAAURequirementType();
    let mostRecentAAU = await getMostRecentAAU(userId);
    if (mostRecentAAU) {
      // allow editing only if attachment is empty
      if ((mostRecentAAU as LeanDocument<any>)?.attachment?.length < 1) {
        if (newAAU) {
          await RequirementModel.updateOne(
            { _id: (mostRecentAAU as LeanDocument<any>)._id },
            {
              $set: {
                requirementBody: newAAU,
                status: "submitted",
              },
            }
          );
        }

        // just in case someone filled AAU earlier than removed it
        else {
          await RequirementModel.updateOne(
            { _id: (mostRecentAAU as LeanDocument<any>)._id },
            {
              $set: {
                requirementBody: "",
                status: "required",
              },
            }
          );
        }
      }

      // if attachment present than create new
      else {
        await createRequirement({
          id: userId,
          requirementTypeId: getDefaultAAU,
          requirementBody: newAAU,
          status: "submitted",
          isTeamRole,
        });
      }
    }

    if (!mostRecentAAU && newAAU) {
      await createRequirement({
        id: userId,
        requirementTypeId: getDefaultAAU,
        requirementBody: newAAU,
        status: "submitted",
        isTeamRole,
      });
    }
  } catch (error: any) {
    throw new Error(error);
  }
}

/**
 * Retrieves the ID of the AAU requirement type.
 * @returns {Promise<string>} The ID of the AAU requirement type.
 * @throws {Error} Throws an error if the AAU requirement type is not found.
 */
export async function getAAURequirementType() {
  let AAURequirementType = await RequirementSetupModel.findOne({
    name: "AAU Number",
  })
    .select("_id")
    .lean();

  if (!AAURequirementType) {
    throw new Error("AAU requirement type not found in database!");
  }

  return AAURequirementType._id;
}

/**
 * Retrieves the ID of the birth certificate requirement type.
 * @returns {Promise<string>} The ID of the birth certificate requirement type.
 * @throws {Error} Throws an error if the birth certificate requirement type is not found.
 */
export async function getBirthRequirementType() {
  let birthRequirementType = await RequirementSetupModel.findOne({
    name: "Birth Certificate",
  })
    .select("_id")
    .lean();

  if (!birthRequirementType) {
    throw new Error("Birth requirement type not found in database!");
  }
  return birthRequirementType._id;
}

/**
 * Retrieves the ID of the grade verification requirement type.
 * @returns {Promise<string>} The ID of the grade verification requirement type.
 * @throws {Error} Throws an error if the grade verification requirement type is not found.
 */
export async function getGradeRequirementType() {
  let gradeVerificationRequirementType = await RequirementSetupModel.findOne({
    name: "Grade Verification",
  })
    .select("_id")
    .lean();

  if (!gradeVerificationRequirementType) {
    throw new Error("Grade requirement type not found in database!");
  }
  return gradeVerificationRequirementType._id;
}

/**
 * Updates requirements of a team.
 * @param {string} teamId - The ID of the team.
 * @returns {Promise<void>} A Promise that resolves once requirements are updated for the team.
 * @throws {Error} Throws an error if any error occurs during the process.
 */
export async function updateRequirementsOfATeam(teamId: string) {
  try {
    let teams = await TeamRoleModel.aggregate([
      {
        $match: {
          teamId: new mongoose.Types.ObjectId(teamId),
          status: { $ne: "Declined" },
          isDeleted: false,
        },
      },
      {
        $project: {
          _id: { $ifNull: ["$profileId", "$_id"] },
        },
      },
      {
        $group: {
          _id: "$_id",
        },
      },
    ]);

    let profileOrTeamRoleArray = [];

    if (teams.length > 0) {
      for (let teamRole of teams) {
        profileOrTeamRoleArray.push(await updateRequirements(teamRole._id));
      }
    }

    Promise.allSettled(profileOrTeamRoleArray).then();
  } catch (error: any) {
    throw new Error(error);
  }
}

/*
 * If a player has an AAU record created before they accept
 * then we check if the accepting profile also has that record
 * If it has that record and the record is newer than 10 months old
 * we use the existing record
 * otherwise we us the record attached to the team role if it is
 * also newer than 10 months old
 */
export async function updateProfileOnTeamInviteRequirements(profileId: ObjectId, teamRoleId: ObjectId) {
  if (!profileId || !teamRoleId) {
    return;
  }
  let AAURequirementTypeId = await getAAURequirementType();
  let tenMonthsAgo = new Date();
  tenMonthsAgo.setMonth(tenMonthsAgo.getMonth() - 10);
  const teamRoleRequirements = await RequirementModel.findOne({
    requirementTypeId: AAURequirementTypeId,
    teamRoleId,
    submittedAt: { $gte: tenMonthsAgo }
  })
  if (teamRoleRequirements) {
    const profileRequirements = await RequirementModel.findOne({
      requirementTypeId: AAURequirementTypeId,
      profileId
    })
    if (profileRequirements) {
      const profileRequirementsSubmittedAt = new Date(profileRequirements.submittedAt)
      if (!(profileRequirements.submittedAt && profileRequirementsSubmittedAt > tenMonthsAgo)) {
        await RequirementModel.updateOne({
          _id: profileRequirements._id
        }, {
          $set: {
            requirementBody: teamRoleRequirements.requirementBody,
            submittedAt: teamRoleRequirements.submittedAt
          }
        })
      }
      await RequirementModel.deleteOne({
        _id: teamRoleRequirements._id
      })
    }
  }
}
