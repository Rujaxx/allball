const UserModel = require("../userAuth/user.model");
const TeamModel = require("../teams/team.model").default;
const ProfileModel = require("../profile/profile.modal");
const TeamRoleModel = require("../teams/teamRole.model").default;
const { sendResponse } = require("../../helpers/requestHandler.helper");
const USER_DOCUMENTS = require("../../seeder/userDocuments.seeder");
const USER_POSITIONS = require("../../seeder/userPositions.seeder");
const {
  USER_DOCUMENT_TYPES,
  STATIC_TEAM_HOOP_DATA,
  PERMISSIONS_ORDER,
} = require("../../config/constants");
const coachEvent = require("../coachEvent/coachEvent.model").default;
const coachEventInvite = require("../coachEvent/coachEventInvitation.model").default;
const GameInvite = require("../coachEvent/gameEventInvitation.model").default;
const mongoose = require("mongoose");
const ScheduleGameRSVP = require("../staff/scheduleGameStaffRSVP");
const ScheduleGameModel = require("../schedulegames/schedulegames.model").default;
const StaffInvite = require("../staff/staffInvite.model");
const EventInvite = require("../staff/eventInvite.model");
const EventModel = require("../event/event.model").default;
const StaffPayModel = require("../staff/staffPay.model");
const PhoneUpdateModel = require("../userDetails/phoneUpdate.model");
const DocumentModel = require("../userDocument/requirement.model");
const DocumentTypeModel = require("../userDocument/requirementType.model");
const relatedProfilesHelper = require("../../helpers/relatedProfiles");
const RequirementSetupModel = require("../userDocument/requirementType.model");
const RequirementModel = require("../userDocument/requirement.model");
const StaffShiftModel = require("../staff/staffShift.model").default;
const { sendSms } = require("../../utils/twilio.util");
const {
  updateRequirements,
  createOrupdatemostRecentAAU,
  getMostRecentGradeVerification,
  syncRequirementsWithProfile,
} = require("../../helpers/updateRequirements.helper");
const moment = require("moment");
const logger = require("../../../../app-config/utills/winston.util");
const profile = require("../profile/profile.modal");
const { getRequirementInfo } = require("../../helpers/getRequirementInfo");
const { sendTeamInviteMsg } = require("../../helpers/sendTeamInvite.helper");
const { utcToZonedTime } = require("date-fns-tz");
const {
  getUserProject,
  getGroupStage,
  userProfileProjectStage,
  relatedProfileTeamRolesFilterStage,
  getUserRatingLookup,
  getUserAllBallGameCondition,
} = require("../../../common/modules/userDetails/userDetails-helper");
/**
 * @method getStaticDocumentsData
 * @description Get Documents into application
 * @returns {Object}
 */

exports.getStaticPositions = async (req, res) => {
  try {
    return sendResponse(
      res,
      true,
      200,
      "User positions fetch successfully.",
      USER_POSITIONS
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

exports.getUserMissingProfile = async (req, res, next) => {
  try {
    await updateRequirements(req.user.id);
    let profileMissing = false;

    const checkPlayerRoleExistsInTeams = await TeamRoleModel.find({
      profileId: req.user.id,
      status: "Accepted",
      isDeleted: false,
      role: "player",
    }).lean();

    const profileData = await profile
      .findOne({ _id: req.user.id })
      .lean()
      .select(["classOf", "birthdate", "_id", "selectedTeam"]);

    let requirementStatus = await getRequirementInfo(
      profileData.selectedTeam,
      profileData._id
    );

    let allRequirementStatus = false;
    const requirementPending = await RequirementModel.find({
      profileId: req.user.id,
      status: "required",
    });
    if (requirementPending.length > 0) {
      allRequirementStatus = true;
    }

    if (checkPlayerRoleExistsInTeams.length > 0) {
      // check team jersey no
      if (!profileMissing) {
        const getEmptyJerseyNo = await TeamRoleModel.find({
          profileId: req.user.id,
          status: "Accepted",
          isDeleted: false,
          jersey: "",
          role: "player",
        })
          .lean()
          .select(["_id"]);

        if (getEmptyJerseyNo.length > 0) {
          profileMissing = true;
        }
      }

      return sendResponse(
        res,
        true,
        200,
        "User missing profile parameter fetch successfully.",
        {
          profileMissing: profileMissing,
          requirementStatus: allRequirementStatus,
          teamRequirementStatus: requirementStatus.coachPendingRequirement,
        }
      );
    }

    return sendResponse(
      res,
      true,
      200,
      "User missing profile parameter fetch successfully.",
      {
        profileMissing: profileMissing,
        requirementStatus: allRequirementStatus,
        teamRequirementStatus: requirementStatus.coachPendingRequirement,
      }
    );
  } catch (error) {
    logger.error(
      `userDetails.controller.getUserMissingProfile: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

const getParentDataPipeline = (userId) => {
  return [
    {
      $match: {
        _id: mongoose.Types.ObjectId(userId),
      },
    },
    relatedProfileTeamRolesFilterStage({
      $eq: ["$$profile.relationship", "Guardian"],
    }),
    {
      $lookup: {
        from: "teamroles",
        localField: "relatedTeamRoles._id",
        foreignField: "_id",
        as: "parentData",
        pipeline: [
          {
            $match: {
              isDeleted: false
            }
          },
          {
            $lookup: {
              from: "teams",
              localField: "teamId",
              foreignField: "_id",
              as: "teamData",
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
                userProfileProjectStage("relatedTeamRoles"),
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
              from: "teamroles",
              localField: "profileData._id",
              foreignField: "profileId",
              as: "teamRolesCount",
              pipeline: [
                {
                  $match: {
                    profileId: { $exists: true },
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$teamData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              name: { $toLower: { $ifNull: ["$profileData.name", "$name"] } },
              lastName: { $ifNull: ["$profileData.lastName", ""] },
              firstName: { $ifNull: ["$profileData.firstName", "$name"] },
              _id: { $ifNull: ["$profileData._id", "$_id"] },
              profileId: { $ifNull: ["$profileData._id", ""] },
              teamRoleId: "$_id",
              teamData: "$teamData",
              teamRolesCount: { $size: "$teamRolesCount" },
              profileImage: { $ifNull: ["$profileData.profileImage", ""] },
              email: { $ifNull: ["$profileData.email", ""] },
              phone: {
                $ifNull: ["$profileData.accountData.phone", "$mobileNumber"],
              },
              countryCode: {
                $ifNull: [
                  "$profileData.accountData.countryCode",
                  "$countryCode",
                ],
              },
            },
          },
          getGroupStage(),
          getUserProject(),
          {
            $sort: {
              name: 1,
            },
          },
        ],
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
            $lookup: {
              from: "teamroles",
              localField: "_id",
              foreignField: "profileId",
              as: "teamRolesCount",
              pipeline: [
                {
                  $match: {
                    profileId: { $exists: true },
                    status: "Accepted",
                    isDeleted: false,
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
          userProfileProjectStage("relatedProfiles"),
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
              teamRolesCount: 1,
            },
          },
          getGroupStage(),
          getUserProject(),
          {
            $sort: {
              name: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        data: {
          $concatArrays: ["$parentData", "$profileDataTwo"],
        },
      },
    },
  ];
};

const getKidDataPipeline = (userId) => {
  return [
    {
      $match: {
        _id: mongoose.Types.ObjectId(userId),
      },
    },
    relatedProfileTeamRolesFilterStage({
      $ne: ["$$profile.relationship", "Guardian"],
    }),
    {
      $lookup: {
        from: "teamroles",
        localField: "relatedTeamRoles._id",
        foreignField: "_id",
        as: "kidData",
        pipeline: [
          {
            $match: {
              isDeleted: false,
            }
          },
          {
            $lookup: {
              from: "teams",
              localField: "teamId",
              foreignField: "_id",
              as: "teamData",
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
                userProfileProjectStage("relatedTeamRoles"),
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
              from: "teamroles",
              localField: "profileData._id",
              foreignField: "profileId",
              as: "teamRolesCount",
              pipeline: [
                {
                  $match: {
                    profileId: { $exists: true },
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$teamData",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $project: {
              name: {
                $toLower: { $ifNull: ["$profileData.name", "$name"] },
              },
              lastName: { $ifNull: ["$profileData.lastName", ""] },
              firstName: { $ifNull: ["$profileData.firstName", "$name"] },
              _id: { $ifNull: ["$profileData._id", "$_id"] },
              profileId: { $ifNull: ["$profileData._id", ""] },
              teamRoleId: "$_id",
              teamData: "$teamData",
              teamRolesCount: { $size: "$teamRolesCount" },
              profileImage: { $ifNull: ["$profileData.profileImage", ""] },
              email: { $ifNull: ["$profileData.email", ""] },
              phone: {
                $ifNull: ["$profileData.accountData.phone", "$mobileNumber"],
              },
              countryCode: {
                $ifNull: [
                  "$profileData.accountData.countryCode",
                  "$countryCode",
                ],
              },
            },
          },
          getGroupStage(),
          getUserProject(),
          {
            $sort: {
              name: 1,
            },
          },
        ],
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
            $lookup: {
              from: "teamroles",
              localField: "_id",
              foreignField: "profileId",
              as: "teamRolesCount",
              pipeline: [
                {
                  $match: {
                    profileId: { $exists: true },
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          userProfileProjectStage("relatedProfiles"),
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
              teamRolesCount: {
                $ifNull: ["$teamRolesCount", 0],
              },
            },
          },
          getGroupStage(),
          getUserProject(),
          {
            $sort: {
              name: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        data: {
          $concatArrays: ["$kidData", "$kidDataTwo"],
        },
      },
    },
  ];
};

const filterData = async (relationDetails, next, userId) => {
  try {
    let relationIDS = [];
    let relationData = [];
    if (relationDetails[0].data.length > 0) {
      for (let data of relationDetails[0].data) {
        if (data.profileId == "") {
          relationData.push(data);
        } else {
          if (relationData.length < 1) {
            relationData.push(data);
            relationIDS.push(data.profileId.toString());
          }
          if (
            !relationIDS.includes(data.profileId.toString()) &&
            data.profileId.toString() != userId.toString()
          ) {
            relationData.push(data);
            relationIDS.push(data.profileId.toString());
          }
        }
      }
    }
    return relationData;
  } catch (err) {
    logger.error(`userDetails.controller.filterData: internal error`, {
      err,
    });
    next(err);
  }
};

/**
 * @method getUserDetail
 * @description             Get User Details By id from application
 * @returns {Object}
 */

exports.getUserDetail = async (req, res, next) => {
  try {
    let userId;
    if (req.query.userId) userId = req.query.userId;
    else userId = req.user.id;

    let getUser = await ProfileModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(userId),
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "accountId",
          foreignField: "_id",
          as: "acountDetail",
        },
      },
      { $unwind: { path: "$acountDetail", preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          funcFactSize: {
            $size: { $ifNull: ["$funFacts", []] },
          },
          jerseyPerferencesSize: {
            $size: { $ifNull: ["$jerseyPerferences", []] },
          },
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "preferredPartner",
          foreignField: "_id",
          as: "preferredPartner",
          pipeline: [
            {
              $project: {
                profileImage: 1,
                name: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$preferredPartner",
          preserveNullAndEmptyArrays: true,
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
              $match: {
                requirementBody: { $ne: "" },
              },
            },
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
        $lookup: {
          from: "requirements",
          localField: "_id",
          foreignField: "profileId",
          as: "birthDateData",
          pipeline: [
            {
              $match: {
                requirementBody: { $ne: "" },
              },
            },
            {
              $lookup: {
                from: "requirementsetups",
                localField: "requirementTypeId",
                foreignField: "_id",
                as: "birthDateRequirementSetup",
                pipeline: [
                  {
                    $match: {
                      name: "Birth Certificate",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$birthDateRequirementSetup",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $sort: {
                updatedAt: -1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "requirements",
          localField: "_id",
          foreignField: "profileId",
          as: "gradeData",
          pipeline: [
            {
              $match: {
                requirementBody: { $ne: "" },
              },
            },
            {
              $lookup: {
                from: "requirementsetups",
                localField: "requirementTypeId",
                foreignField: "_id",
                as: "gradeRequirementSetup",
                pipeline: [
                  {
                    $match: {
                      name: "Grade Verification",
                    },
                  },
                ],
              },
            },
            {
              $unwind: {
                path: "$gradeRequirementSetup",
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $sort: {
                updatedAt: -1,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          requirementData: {
            $first: "$requirementData",
          },
          birthDateData: {
            $first: "$birthDateData",
          },
          gradeData: {
            $first: "$gradeData",
          },
        },
      },
      {
        $project: {
          name: 1,
          firstName: 1,
          lastName: 1,
          "preferredPartner._id": { $ifNull: ["$preferredPartner._id", ""] },
          "preferredPartner.name": { $ifNull: ["$preferredPartner.name", ""] },
          "preferredPartner.profileImage": {
            $ifNull: ["$preferredPartner.profileImage", ""],
          },
          profileImage: 1,
          email: 1,
          phone: "$acountDetail.phone",
          isAdmin: "$acountDetail.isAdmin",
          gender: 1,
          birthdate: {
            $ifNull: ["$birthDateData.requirementBody", "$birthdate"],
          },
          createdAt: 1,
          calendarSyncUrl: 1,
          location: 1,
          height: 1,
          mailingAddress: 1,
          positionPlayed: 1,
          funFacts: {
            $cond: {
              if: {
                $eq: ["$funcFactSize", 0],
              },
              then: [
                {
                  favCollegeTeam: "",
                  favProfessionalTeam: "",
                  favActivePlayer: "",
                  favAllTimePlayer: "",
                },
              ],
              else: "$funFacts",
            },
          },
          jerseyPerferences: {
            $cond: {
              if: {
                $eq: ["$jerseyPerferencesSize", 0],
              },
              then: [
                {
                  jerseyNumberPerferences: [],
                  shirtSize: "",
                  waistSize: "",
                  gender: "",
                },
              ],
              else: "$jerseyPerferences",
            },
          },
          classOf: { $ifNull: ["$gradeData.requirementBody", "$classOf"] },
          auuCardNumber: {
            $ifNull: ["$requirementData.requirementBody", ""],
          },
          aauAttachments: {
            $ifNull: ["$requirementData.attachment", []],
          },
          grade: 1,
          zip: "$mailingAddress.zip",
          refereeWithPartner: 1,
          refereeingExperience: { $ifNull: ["$refereeingExperience", ""] },
          teamAgePreference: { $ifNull: ["$teamAgePreference", ""] },
          aboutExperience: { $ifNull: ["$aboutExperience", ""] },
          isPending: { $ifNull: ["$isPending", false] },
          countryCode: { $ifNull: ["$acountDetail.countryCode", ""] },
        },
      },
    ]);
    if (getUser.length < 1) {
      //check for team role
      let getUser = await TeamRoleModel.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(userId),
          },
        },
        {
          $lookup: {
            from: "users",
            localField: "accountId",
            foreignField: "_id",
            as: "acountDetail",
          },
        },
        {
          $unwind: {
            path: "$acountDetail",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            funcFactSize: {
              $size: { $ifNull: ["$funcFactSize", []] },
            },
            jerseyPerferencesSize: {
              $size: { $ifNull: ["$jerseyPerferencesSize", []] },
            },
          },
        },
        {
          $lookup: {
            from: "profiles",
            localField: "preferredPartner",
            foreignField: "_id",
            as: "preferredPartner",
            pipeline: [
              {
                $project: {
                  profileImage: 1,
                  name: 1,
                },
              },
            ],
          },
        },
        {
          $unwind: {
            path: "$preferredPartner",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            userName: {
              $split: ["$name", " "],
            },
          },
        },
        {
          $addFields: {
            fName: {
              $first: "$userName",
            },
            lName: {
              $last: "$userName",
            },
          },
        },
        {
          $lookup: {
            from: "requirements",
            localField: "_id",
            foreignField: "teamRoleId",
            as: "requirementData",
            pipeline: [
              {
                $match: {
                  requirementBody: { $ne: "" },
                },
              },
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
                  updatedAt: -1,
                },
              },
            ],
          },
        },
        {
          $addFields: {
            requirementData: {
              $first: "$requirementData",
            },
          },
        },
        {
          $project: {
            name: "$name",
            firstName: { $ifNull: ["$fName", ""] },
            lastName: {
              $cond: {
                if: {
                  $eq: ["$fName", "$lName"],
                },
                then: "",
                else: "$lName",
              },
            },
            "preferredPartner._id": {
              $ifNull: ["$preferredPartner._id", ""],
            },
            "preferredPartner.name": {
              $ifNull: ["$preferredPartner.name", ""],
            },
            "preferredPartner.profileImage": {
              $ifNull: ["$preferredPartner.profileImage", ""],
            },
            profileImage: { $ifNull: ["$profileImage", ""] },
            email: { $ifNull: ["$email", ""] },
            phone: { $ifNull: ["$mobileNumber", ""] },
            countryCode: { $ifNull: ["$countryCode", ""] },
            isAdmin: { $ifNull: ["$isAdmin", false] },
            gender: { $ifNull: ["$gender", ""] },
            birthdate: { $ifNull: ["$birthdate", ""] },
            createdAt: 1,
            location: { $ifNull: ["$location", {}] },
            height: { $ifNull: ["$height", ""] },
            mailingAddress: { $ifNull: ["$mailingAddress", {}] },
            positionPlayed: { $ifNull: ["$positionPlayed", []] },
            funFacts: {
              $cond: {
                if: {
                  $eq: ["$funcFactSize", 0],
                },
                then: [
                  {
                    favCollegeTeam: "",
                    favProfessionalTeam: "",
                    favActivePlayer: "",
                    favAllTimePlayer: "",
                  },
                ],
                else: "$funFacts",
              },
            },
            jerseyPerferences: {
              $cond: {
                if: {
                  $eq: ["$jerseyPerferencesSize", 0],
                },
                then: [
                  {
                    jerseyNumberPerferences: [],
                    shirtSize: "",
                    waistSize: "",
                    gender: "",
                  },
                ],
                else: "$jerseyPerferences",
              },
            },
            classOf: "",
            auuCardNumber: {
              $ifNull: ["$requirementData.requirementBody", ""],
            },
            grade: "",
            zip: "",
            refereeWithPartner: { $ifNull: ["$refereeWithPartner", false] },
            refereeingExperience: { $ifNull: ["$refereeingExperience", ""] },
            teamAgePreference: { $ifNull: ["$teamAgePreference", ""] },
            aboutExperience: { $ifNull: ["$aboutExperience", ""] },
            isFullAccess: { $ifNull: ["$isFullAccess", false] },
            isPending: { $ifNull: ["$isPending", true] },
          },
        },
      ]);

      if (getUser.length < 1) {
        return sendResponse(res, false, 404, "Profile not found.");
      }

      getUser = getUser[0];
      getUser.teamDetails = [];
      let pipeline = getParentDataPipeline(userId);
      let parentDetail = await TeamRoleModel.aggregate(pipeline);
      getUser.parentDetail = await filterData(parentDetail, next, userId);
      // giving kid detail
      let KidPipeline = getKidDataPipeline(userId);
      let kidDetail = await TeamRoleModel.aggregate(KidPipeline);
      getUser.kidDetail = await filterData(kidDetail, next, userId);

      //Added for temporary basis to check offline API chaining performance
      if (
        req.route.path == "/getOfflineData/bucket1" ||
        req.route.path == "/getOfflineData/bucket3"
      ) {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "User details fetch successfully.",
          totalRecords: 0,
          data: getUser,
        };
      }

      //Added for temporary basis to check offline API chaining performance
      if (
        req.route.path == "/getOfflineData/bucket1" ||
        req.route.path == "/getOfflineData/bucket3"
      ) {
        return {
          status: true,
          statusCode: 200,
          statusMessage: "User details fetch successfully.",
          totalRecords: 0,
          data: getUser,
        };
      }

      return sendResponse(
        res,
        true,
        200,
        "User details fetch successfully.",
        getUser
      );
    }
    getUser = getUser[0];
    let teamConditions = {
      profileId: mongoose.Types.ObjectId(userId),
      status: "Accepted",
      isDeleted: false,
    };

    const getTeamDetails = await TeamRoleModel.aggregate([
      {
        $match: { ...teamConditions },
      },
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
                as: "coachDetail",
                pipeline: [
                  {
                    $match: {
                      role: "coach",
                      isDeleted: false,
                      status: "Accepted",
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
                          $project: {
                            firstName: 1,
                            lastName: 1,
                          },
                        },
                      ],
                    },
                  },
                  { $unwind: { path: "$userData" } },
                  {
                    $project: {
                      _id: { $ifNull: ["$userData._id", ""] },
                      firstName: { $ifNull: ["$userData.firstName", ""] },
                      lastName: { $ifNull: ["$userData.lastName", ""] },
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
                as: "leadershipDetails",
                pipeline: [
                  {
                    $match: {
                      role: {
                        $in: ["coach", "assistantCoach", "programManager"],
                      },
                      isDeleted: false,
                      status: "Accepted",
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
                          $project: {
                            firstName: 1,
                            lastName: 1,
                          },
                        },
                      ],
                    },
                  },
                  { $unwind: { path: "$userData" } },
                  {
                    $project: {
                      _id: { $ifNull: ["$userData._id", ""] },
                      firstName: { $ifNull: ["$userData.firstName", ""] },
                      lastName: { $ifNull: ["$userData.lastName", ""] },
                      role: 1,
                    },
                  },
                ],
              },
            },
            {
              $project: {
                name: 1,
                logo: 1,
                organizationAdded: 1,
                coachDetail: 1,
                leadershipDetails: 1,
                deactivatedAt: { $ifNull: ["$deactivatedAt", ""] },
              },
            },
          ],
        },
      },
      { $unwind: { path: "$teamId" } },
      {
        $project: {
          _id: 1,
          teamId: 1,
          position: 1,
          previousPosition: "$position",
          previousJerseyNo: "$jersey",
          role: 1,
          previousRole: "$role", //sent this for check in APP end if updated? if not then not updates in update API
          status: 1,
          jersey: 1,
        },
      },
    ]);
    getUser.teamDetails = getTeamDetails.length > 0 ? getTeamDetails : [];
    // giving parent detail
    let pipeline = getParentDataPipeline(userId);
    let parentDetail = await ProfileModel.aggregate(pipeline);
    getUser.parentDetail = await filterData(parentDetail, next, userId);

    // giving kid detail
    let KidPipeline = getKidDataPipeline(userId);
    let kidDetail = await ProfileModel.aggregate(KidPipeline);
    getUser.kidDetail = await filterData(kidDetail, next, userId);
    //check if selected team is organization virtual team then give game staff detail
    const user = await ProfileModel.findById(userId).select([
      "selectedTeam",
      "createdBy",
      "professionalismAvgRating",
    ]);
    //if child has no phone then giving rootUser phone and emai
    let rootUser;
    if (user.accountId) {
      rootUser = await UserModel.findById(user.accountId).select([
        "phone",
        "email",
      ]);
    }

    //added this becouse email is optional
    let email = "";
    let phone = "";
    if (rootUser) {
      email = rootUser.email ? rootUser.email : "";
      phone = rootUser.phone ? rootUser.phone : "";
    }
    if (!getUser) return sendResponse(res, false, 404, "User not found.");
    getUser.email = getUser.email ? getUser.email : email;
    getUser.phone = getUser.phone ? getUser.phone : phone;
    let checkSelectedTeam = await TeamModel.findById(user.selectedTeam);

    //added to check self role in team and give access to logged in user if it is allowed to see full profile of user

    getUser.isFullAccess = false;
    if (req.user.id.toString() == userId.toString()) {
      getUser.isFullAccess = true;
    } else {
      let loggedInUser = await ProfileModel.findById(req.user.id).select([
        "selectedTeam",
      ]);

      //get current team role
      let Team = await TeamRoleModel.findOne({
        teamId: loggedInUser.selectedTeam,
        profileId: req.user.id,
        status: "Accepted",
        $or: [
          {
            role: "coach",
          },
          {
            role: "programManager",
          },
          {
            role: "assistantCoach",
          },
        ],
        isDeleted: false,
      });

      if (Team) {
        getUser.isFullAccess = true;
      } else {
        let checkIfGuardian = await ProfileModel.findOne({
          _id: req.user.id,
          $or: [
            {
              "relatedProfile._id": userId,
              "relatedProfile.relationship": "player",
            },
            {
              "relatedTeamRole._id": userId,
              "relatedTeamRole.relationship": "player",
            },
          ],
        });

        if (checkIfGuardian) {
          getUser.isFullAccess = true;
        }
      }
    }
    if (req.user.id.toString() != userId.toString()) {
      let loggedInUser = await ProfileModel.findById(req.user.id).select([
        "selectedTeam",
      ]);
      let Team = await TeamRoleModel.findOne({
        teamId: loggedInUser.selectedTeam,
        profileId: userId,
        $or: [
          {
            status: "Pending",
          },
          {
            status: "Declined",
          },
        ],
        isDeleted: false,
      });
      if (Team) {
        //check if their is another team role exist with accepted team role, this fail if 1st decliend and then accept, it always return decliend one
        let anyAcceptedRole = await TeamRoleModel.findOne({
          teamId: loggedInUser.selectedTeam,
          profileId: userId,
          status: "Accepted",
          isDeleted: false,
        });
        if (anyAcceptedRole) {
          // eslint-disable-next-line no-self-assign
          getUser.isFullAccess = getUser.isFullAccess;
        } else {
          getUser.isFullAccess = false;
        }
      }
    }

    if (checkSelectedTeam && checkSelectedTeam.organizationAdded == true) {
      // get games count for loggedin user
      let totalMyGames = [];
      let totalHoopGameData = [];
      if (req.query.withNewShiftFlow || req.query.withNewShiftFlow == "true") {
        const pipeline = [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: [
                      "$assignedStaffId",
                      new mongoose.Types.ObjectId(req.user.id),
                    ],
                  },
                  {
                    $eq: ["$isDeleted", false],
                  },
                  {
                    $gte: [
                      "$startDateTime",
                      new Date(
                        utcToZonedTime(new Date(), req.headers.timezone)
                      ),
                    ],
                  },
                ],
              },
            },
          },
          {
            $lookup: {
              from: "staffshiftrsvps",
              localField: "_id",
              foreignField: "staffShiftId",
              as: "shiftRSVP",
              pipeline: [
                {
                  $match: {
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
                {
                  $project: {
                    status: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$shiftRSVP",
            },
          },
        ];
        totalHoopGameData = await StaffShiftModel.aggregate(pipeline);
        pipeline.push(
          {
            $lookup: {
              from: "events",
              localField: "eventId",
              foreignField: "_id",
              as: "eventData",
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $eq: [
                        "$organizationid",
                        new mongoose.Types.ObjectId(
                          checkSelectedTeam.organizationid
                        ),
                      ],
                    },
                  },
                },
                {
                  $project: {
                    name: 1,
                    logo: 1,
                    eventType: 1,
                  },
                },
              ],
            },
          },
          {
            $unwind: {
              path: "$eventData",
            },
          }
        );
        totalMyGames = await StaffShiftModel.aggregate(pipeline);
      } else {
        totalHoopGameData = await ScheduleGameRSVP.aggregate([
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$staffId", mongoose.Types.ObjectId(userId)],
                  },
                  {
                    $eq: ["$gameStatus", "published"],
                  },
                  {
                    $eq: ["$status", "Going"],
                  },
                ],
              },
            },
          },
          ...getUserAllBallGameCondition(),
        ]);

        totalMyGames = await ScheduleGameRSVP.aggregate([
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$staffId", mongoose.Types.ObjectId(userId)],
                  },
                  {
                    $eq: ["$gameStatus", "published"],
                  },
                  {
                    $eq: ["$status", "Going"],
                  },
                ],
              },
            },
          },
          {
            $lookup: {
              from: "schedulegames",
              let: {
                scheduleDate: "$scheduleDate",
                eventId: "$eventid",
                staffRequirementId: "$staffRequirementId",
              },
              as: "gameData",
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $eq: ["$date", "$$scheduleDate"],
                        },
                        {
                          $eq: ["$eventid", "$$eventId"],
                        },
                        {
                          $eq: ["$status", "published"],
                        },
                        {
                          $eq: [
                            "$staffRequirementdetail",
                            "$$staffRequirementId",
                          ],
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
              path: "$gameData",
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $lookup: {
              from: "events",
              localField: "eventid",
              foreignField: "_id",
              as: "eventData",
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $eq: [
                        "$organizationid",
                        mongoose.Types.ObjectId(
                          checkSelectedTeam.organizationid
                        ),
                      ],
                    },
                  },
                },
              ],
            },
          },
          { $match: { eventData: { $ne: [] } } },
        ]);
      }

      let userRating = await ProfileModel.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(userId),
          },
        },
        ...getUserRatingLookup(),
        {
          $project: {
            rating: {
              $round: [
                {
                  $divide: [
                    {
                      $sum: ["$callQuantity", "$professionalism"],
                    },
                    2,
                  ],
                },
                2,
              ],
            },
          },
        },
      ]);

      getUser.totalGames = totalMyGames.length;
      getUser.totalHoopGames = totalHoopGameData.length;
      getUser.rating = userRating[0].rating ? userRating[0].rating : 0;
    } else {
      const getUserDetails = await ProfileModel.findOne({
        _id: userId,
      })
        .lean()
        .populate({
          path: "preferredPartner",
          select: ["name", "profileImage"],
          skipInvalidIds: true,
        });

      getUserDetails.jerseyPerferences = getUserDetails.jerseyPerferences
        ? getUserDetails.jerseyPerferences
        : [];
      if (getUserDetails && getUserDetails.jerseyPerferences.length > 0)
        getUserDetails.jerseyPerferences[0].gender = "";
    }

    // adding attachment key for latest grade verification
    let gradeRequirements = await getMostRecentGradeVerification(
      req.query.userId
    );
    if (gradeRequirements) {
      getUser.classAttachments = gradeRequirements.attachment;
    } else {
      getUser.classAttachments = [];
    }

    // updating attachment key for birthrequirement
    let birthDateRequirementType = await RequirementSetupModel.findOne({
      name: "Birth Certificate",
    }).lean();

    let birthRequirements = await RequirementModel.find({
      $and: [
        { requirementBody: { $ne: "" } },
        { requirementTypeId: birthDateRequirementType._id },
        {
          $or: [
            { profileId: req.query.userId },
            { teamRoleId: req.query.userId },
          ],
        },
      ],
    })
      .sort({ createdAt: 1 })
      .select("requirementBody requirementTypeId attachment")
      .lean();
    if (birthRequirements && birthRequirements.length > 0) {
      getUser.birthAttachments = birthRequirements[0].attachment;
    } else {
      getUser.birthAttachments = [];
    }
    //Added for temporary basis to check offline API chaining performance
    if (
      req.route.path == "/getOfflineData/bucket1" ||
      req.route.path == "/getOfflineData/bucket3"
    ) {
      return {
        status: true,
        statusCode: 200,
        statusMessage: "User details fetch successfully.",
        totalRecords: 0,
        data: getUser,
      };
    }
    return sendResponse(
      res,
      true,
      200,
      "User details fetch successfully.",
      getUser
    );
  } catch (error) {
    logger.error(`userDetails.controller.getUserDetail: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method updateUserDetail
 * @description             Update User By Id from application
 * @returns {Object}
 */
exports.updateUserDetail = async (req, res, next) => {
  try {
    let userId,
      userData,
      failedJerseyNumbers = [];

    if (req.query.userId) userId = req.query.userId;
    else userId = req.user.id;
    const profileData = await profile.findOne({ _id: userId });

    if (req.body.phone) { // Check if phone number has valid format
      const isValid = /^\+(\d{2}|\d{1}|\d{3})?\d{10}$/.test(req.body.phone);
      if (!isValid) {
        throw new Error(`Invalid phone number format: ${req.body.phone}.`);
      }
    }

    if (!profileData) {
      //find in team role, if user not registered
      let checkTeamRole = await TeamRoleModel.findById(userId);
      if (checkTeamRole) {
        if (
          req.body.updatedPhone &&
          req.body.updatedPhone != "" &&
          req.body.updatedPhone != null
        ) {
          let reg = /^\+(\d{2}|\d{1}|\d{3})?\d{10}$/.test(
            req.body.updatedPhone
          );
          if (!reg) {
            return sendResponse(res, false, 422, "Invalid phone number.");
          }

          if (checkTeamRole.createdBy) {
            let teamRoleCreatedBy = await ProfileModel.findById(
              checkTeamRole.createdBy
            );
            let team = await TeamModel.findById(checkTeamRole.teamId);
            if (teamRoleCreatedBy) {
              await sendTeamInviteMsg(
                teamRoleCreatedBy.firstName + " " + teamRoleCreatedBy.lastName,
                team.name,
                req.body.updatedPhone,
                "Invite team module, when invitation is pending and again invite come to join same team",
                req.route.path,
                checkTeamRole.name
              );
            }

            await TeamRoleModel.findByIdAndUpdate(userId, {
              $set: {
                inviteToAllBall: true,
              },
            });
          }
          req.body.phone = req.body.updatedPhone;
          req.body.countryCode = req.body.updatedCountryCode;
        }

        let profileName = `${req.body.firstName.trim()} ${req.body.lastName.trim()}`;

        let obj = {
          name: profileName,
          AAUnumber: req.body.auuCardNumber,
          mobileNumber: req.body.phone,
          countryCode: req.body.countryCode,
        };

        if (req.body.phone == "") {
          obj.inviteToAllBall = false;
        }
        await TeamRoleModel.updateOne(
          { _id: userId },
          {
            $set: obj,
          }
        );

        //get default requirement setup for AAU
        let getDefaultAAU = await RequirementSetupModel.findOne({
          name: "AAU Number",
        });

        let checkIfRequirementCreatedForDefaultAAU =
          await RequirementModel.findOne({
            teamRoleId: userId,
            requirementTypeId: getDefaultAAU._id,
          });

        if (checkIfRequirementCreatedForDefaultAAU) {
          await RequirementModel.findByIdAndUpdate(
            checkIfRequirementCreatedForDefaultAAU._id,
            {
              $set: {
                requirementBody: req.body.auuCardNumber,
                status: "submitted",
              },
            }
          );

          if (req.body.auuCardNumber == "") {
            await RequirementModel.findByIdAndUpdate(
              checkIfRequirementCreatedForDefaultAAU._id,
              {
                $set: {
                  status: "required",
                },
              }
            );
          }
        } else {
          if (req.body.auuCardNumber != "") {
            await RequirementModel.create({
              teamRoleId: userId,
              requirementTypeId: getDefaultAAU._id,
              requirementBody: req.body.auuCardNumber,
              status: "submitted",
            });
          }
        }

        return sendResponse(
          res,
          true,
          200,
          "User details updated successfully.",
          {
            failedJerseyNumbers: failedJerseyNumbers,
          }
        );
      } else {
        return sendResponse(res, false, 404, "User not found.");
      }
    }

    if (
      req.body.updatedPhone &&
      req.body.updatedPhone != "" &&
      req.body.updatedPhone != null &&
      req.body.updatedPhone != req.body.phone
    ) {
      let reg = /^\+(\d{2}|\d{1}|\d{3})?\d{10}$/.test(req.body.updatedPhone);
      if (!reg) {
        return sendResponse(res, false, 422, "Invalid phone number.");
      }

      let updatePhoneEntry = await PhoneUpdateModel.create({
        updatePhoneForAllProfiles: req.body.updatePhoneForAllProfiles,
        updatePhoneProfileIds: req.body.profilesForUpdatedPhone,
        updateCountryCode: req.body.updatedCountryCode,
        updatePhone: req.body.updatedPhone,
        phone: req.body.phone,
        updatedBy: req.user.id,
        profileId: userId,
      });

      let text;
      let checkIfAccountExistWithUpdatedPhone = await UserModel.findOne({
        phone: req.body.updatedPhone,
        isAuthorised: true,
        isDelete: false,
      });

      let profileNames = "";
      for (let profileId of req.body.profilesForUpdatedPhone) {
        let profileData = await profile
          .findById(profileId)
          .select(["firstName", "lastName"]);

        if (profileData) {
          let name = `${profileData.firstName} ${profileData.lastName}`;
          profileNames = `${profileNames} ${name},`;
        }
      }

      text = `Welcome to All Ball! The phone number for${profileNames} has been updated to ${req.body.updatedPhone}. To confirm this update and set up your All Ball account, please click here. ${process.env.AUTHORISED_TO_UPDATE_PHONE_URL}authoriseId=${updatePhoneEntry._id}&phone=${req.body.updatedPhone}`;
      if (checkIfAccountExistWithUpdatedPhone) {
        text = `Hello from All Ball! The phone number for${profileNames} has been updated to ${req.body.updatedPhone}. To confirm this update and add this profile to your account, please click here. ${process.env.AUTHORISED_TO_UPDATE_PHONE_URL}authoriseId=${updatePhoneEntry._id}&phone=${req.body.updatedPhone}`;
      }

      await sendSms(
        req.body.updatedPhone,
        text,
        "Send sms to updated phone number to authorised phone updation",
        req.route.path
      );
    }

    const getUser = await UserModel.findOne({ _id: profileData.accountId });
    req.body.email = req.body.email ? req.body.email : getUser.email;
    let firstName = req.body.firstName
      ? req.body.firstName
      : profileData.firstName;
    let lastName = req.body.lastName ? req.body.lastName : profileData.lastName;
    req.body.name = firstName + " " + lastName;
    userData = req.body;

    await UserModel.updateOne(
      { _id: getUser._id },
      {
        $set: {
          ...userData,
        },
      }
    );

    await profile.updateOne(
      { _id: userId },
      {
        $set: {
          ...userData,
        },
      },
      { upsert: true }
    );

    await createOrupdatemostRecentAAU({
      userId: userId,
      newAAU: req.body.auuCardNumber,
    });

    await syncRequirementsWithProfile(userId);
    if (req.body.teamDetails) {
      await Promise.all(
        req.body.teamDetails.map(async (team) => {
          if (team.isTeamRecordUpdated) {
            let oldMyRoleInTeam = await TeamRoleModel.findOne({
              _id: team._id,
            });

            let checkCoachRoleExist;
            if (team.role == "coach") {
              checkCoachRoleExist = await TeamRoleModel.findOne({
                teamId: mongoose.Types.ObjectId(team.teamId._id),
                profileId: { $ne: mongoose.Types.ObjectId(userId) },
                status: "Accepted",
                role: "coach",
                isDeleted: false,
              });
            }

            let role = team.role;
            if (checkCoachRoleExist) {
              role = oldMyRoleInTeam.role;
            }

            //if a player role is changed to a non-player role, and the team member already has a non-player role on the team - allow the user to save the change.
            //On the BE - determine which of the two non-player teamroles is higher priority and keep that one, but soft-delete the other teamroles record.
            if (oldMyRoleInTeam.role == "player" && role != "player") {
              let checkIfNonPlayerExist = await TeamRoleModel.findOne({
                teamId: mongoose.Types.ObjectId(team.teamId._id),
                profileId: userId,
                status: "Accepted",
                role: { $ne: "player" },
                isDeleted: false,
              });

              if (checkIfNonPlayerExist) {
                //if existing team role has low priority than new
                if (
                  PERMISSIONS_ORDER.indexOf(checkIfNonPlayerExist.role) >
                  PERMISSIONS_ORDER.indexOf(role)
                ) {
                  await TeamRoleModel.findByIdAndUpdate(
                    checkIfNonPlayerExist._id,
                    { $set: { isDeleted: true } }
                  );
                } else {
                  await TeamRoleModel.findByIdAndUpdate(oldMyRoleInTeam._id, {
                    $set: { isDeleted: true },
                  });
                }
              }
            }
            await TeamRoleModel.updateOne(
              {
                _id: team._id,
                // teamId: team.teamId._id,
                // profileId: userId,
                // isDeleted: false,
              },
              {
                $set: {
                  role: role,
                  position: team.position,
                  jersey: team.jersey,
                },
              },
              {
                new: true,
              }
            );

            if (!checkCoachRoleExist) {
              if (team.role != oldMyRoleInTeam.role) {
                let allEventsCreated = await coachEvent.find({
                  $or: [
                    {
                      myTeam: team.teamId._id,
                      isDeleted: false,
                    },
                    {
                      opponentTeamId: team.teamId._id,
                      isDeleted: false,
                    },
                  ],
                });

                for (let event of allEventsCreated) {
                  await coachEventInvite.updateOne(
                    {
                      coachEvent: event._id,
                      recipient: userId,
                      isDeleted: false,
                    },
                    {
                      $set: {
                        role: team.role,
                      },
                    }
                  );
                }

                await GameInvite.updateMany(
                  {
                    teamId: team.teamId._id,
                    recipient: userId,
                    isDeleted: false,
                  },
                  {
                    $set: {
                      role: team.role,
                    },
                  }
                );
              }
            }
          }
          // }
        })
      );
    }

    return sendResponse(res, true, 200, "User details updated successfully.", {
      failedJerseyNumbers: failedJerseyNumbers,
    });
  } catch (error) {
    logger.error(`userDetails.controller.updateUserDetail: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method updatePhoneOnAuthorize
 * @description             Update profiles phone number after authorization
 * @returns {Object}
 */

exports.updatePhoneOnAuthorize = async (req, res, next) => {
  try {
    if (!req.query.authoriseId) {
      return sendResponse(res, false, 422, "Authorize Id required.");
    }

    let authorisedData = await PhoneUpdateModel.findOne({
      _id: req.query.authoriseId,
    });

    if (authorisedData?.isAuthorised == true) {
      return sendResponse(res, false, 422, "Already confirmation given");
    }

    if (authorisedData) {
      let profileData = await profile.findById(authorisedData.profileId);
      let oldAccount = await UserModel.findById(profileData.accountId);
      if (
        authorisedData?.updatePhone != null &&
        authorisedData?.updatePhone != ""
      ) {
        if (authorisedData.updatePhoneForAllProfiles == true) {
          if (oldAccount && oldAccount.phone != "") {
            let checkIfAccountExist = await UserModel.findOne({
              phone: authorisedData.updatePhone,
              isDelete: false,
            });

            if (checkIfAccountExist) {
              //update accountId in all profiles
              await profile.updateMany(
                {
                  _id: { $in: authorisedData.updatePhoneProfileIds },
                },
                {
                  $set: {
                    accountId: checkIfAccountExist._id,
                  },
                }
              );

              //delete old account
              await UserModel.findByIdAndUpdate(oldAccount._id, {
                $set: {
                  phone: oldAccount._id,
                },
              });
            } else {
              await UserModel.findByIdAndUpdate(oldAccount._id, {
                $set: {
                  phone: authorisedData.updatePhone,
                  countryCode: authorisedData.updateCountryCode,
                },
              });
            }
            //if changing main account phone number update phone number in all team roles, bcs when user register with old number no team role found and acts as a new fresh user
            await TeamRoleModel.updateMany(
              {
                mobileNumber: oldAccount.phone,
                isDeleted: false,
              },
              {
                $set: {
                  mobileNumber: authorisedData.updatePhone,
                },
              }
            );
          }
        } else {
          let checkIfAccountExist = await UserModel.findOne({
            phone: authorisedData.updatePhone,
            isDelete: false,
          });

          //check if default profile moved?. if yes then set another oldest profile as a default profileId
          if (
            authorisedData.updatePhoneProfileIds.includes(
              oldAccount?.defaultProfileId?.toString()
            )
          ) {
            //get oldest profile from old account
            let allProfiles = await profile
              .find({
                accountId: oldAccount._id,
                _id: { $ne: oldAccount?.defaultProfileId },
              })
              .select(["_id", "createdAt"])
              .sort({ createdAt: 1 });

            if (allProfiles.length > 0) {
              await UserModel.findByIdAndUpdate(oldAccount._id, {
                $set: {
                  defaultProfileId: allProfiles[0]._id,
                },
              });
              //if no another profiles created.
            } else {
              await UserModel.findByIdAndUpdate(oldAccount._id, {
                $set: {
                  phone: oldAccount._id,
                },
              });
            }
          }

          if (!checkIfAccountExist) {
            checkIfAccountExist = await UserModel.create({
              defaultProfileId: authorisedData.updatePhoneProfileIds[0],
              profiles: authorisedData.updatePhoneProfileIds,
              isAuthorised: true,
              phone: authorisedData.updatePhone,
            });
          }
          // push all profile ids into profiles array of updated phone account
          if (
            authorisedData.updatePhoneProfileIds &&
            authorisedData.updatePhoneProfileIds?.length > 0
          ) {
            for (let profileId of authorisedData.updatePhoneProfileIds) {
              await UserModel.findByIdAndUpdate(checkIfAccountExist._id, {
                $addToSet: { profiles: profileId },
              });
            }
            //update accountId in all profiles
            await profile.updateMany(
              {
                _id: { $in: authorisedData.updatePhoneProfileIds },
              },
              {
                $set: {
                  accountId: checkIfAccountExist._id,
                },
              }
            );

            await TeamRoleModel.updateMany(
              {
                profileId: { $in: authorisedData.updatePhoneProfileIds },
                isDeleted: false,
              },
              {
                $set: {
                  mobileNumber: authorisedData.updatePhone,
                },
              }
            );
          }
        }
      }
      //reset all update phone data
      await PhoneUpdateModel.findByIdAndUpdate(req.query.authoriseId, {
        $set: {
          updatePhoneForAllProfiles: false,
          updatePhoneProfileIds: [],
          updateCountryCode: "",
          updatePhone: "",
          isAuthorised: true,
        },
      });
    }
    return sendResponse(res, true, 200, "Phone number updated successfully.");
  } catch (error) {
    logger.error(
      `userDetails.controller.updatePhoneOnAuthorize: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method leaveTeam
 * @description             Leave Team of user from application
 * @returns {Object}
 */

exports.leaveTeam = async (req, res, next) => {
  try {
    let userId;
    if (req.body.userId) userId = req.body.userId;
    if (req.body.invitationId) {
      const getTeamRole = await TeamRoleModel.findById(
        req.body.invitationId
      ).lean();

      if (!getTeamRole) {
        return sendResponse(res, false, 404, "Team role not found.");
      }

      let teamRole = await TeamRoleModel.findOneAndUpdate(
        { _id: req.body.invitationId, isDeleted: false }, //leave team bug fixed
        {
          $set: {
            isDeleted: true,
          },
        }
      );

      await TeamModel.updateOne(
        { _id: teamRole.teamId },
        {
          $pull: {
            teamMembers: teamRole._id,
          },
        }
      );

      await coachEventInvite.deleteMany({
        teamInvite: teamRole._id,
      });

      //remove from rsvp
      await coachEvent.updateMany(
        { myTeam: getTeamRole.teamId },
        {
          $pull: {
            notGoing: userId,
            going: userId,
          },
        }
      );

      await GameInvite.deleteMany({
        teamInvite: teamRole._id,
      });

      const getTeam = await TeamModel.findById(getTeamRole.teamId).lean();

      if (getTeam.organizationAdded) {
        //updating all future data from team leave date to reject
        let allEventInvite = await EventInvite.find({ staffId: userId });
        for (let invite of allEventInvite) {
          let checkIfSameOrg = await EventModel.findOne({
            _id: invite.eventId,
            organizationid: getTeam.organizationid,
          });
          if (checkIfSameOrg) {
            await EventInvite.updateOne(
              { _id: invite._id },
              {
                $set: {
                  rsvp: "rejected",
                },
              }
            );
          }
        }

        await StaffInvite.updateOne(
          {
            phone: req.user.phone,
            invitedOrganizationId: getTeam.organizationid,
            isDeleted: false,
          },
          {
            $set: {
              isDeleted: true,
            },
          }
        );
        let date = new Date();
        let updatedDate = moment(date).format("YYYY-MM-DD");
        updatedDate = new Date(updatedDate);
        await ScheduleGameRSVP.updateMany(
          {
            staffId: userId,
            organizationid: getTeam.organizationid,
            scheduleDate: {
              $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
            },
          },
          {
            $set: {
              status: "Not Going",
            },
          }
        );
        await StaffPayModel.deleteMany({
          organizationid: getTeam.organizationid,
          staffId: userId,
          scheduleDate: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
          },
        });
      }

      //check if user has selected the same team
      let checkIfSameTeamSelected = await ProfileModel.findById(userId).select([
        "selectedTeam",
      ]);

      //added check on selectedTeam exist on profile or not. if not updating default team ALL Ball
      if (
        checkIfSameTeamSelected?.selectedTeam.toString() ==
          getTeam._id.toString() ||
        !checkIfSameTeamSelected?.selectedTeam
      ) {
        //update profile selected team to all ball team
        await ProfileModel.findByIdAndUpdate(userId, {
          $set: {
            selectedTeam: STATIC_TEAM_HOOP_DATA.teamId._id,
          },
        });
      }
      return sendResponse(
        res,
        true,
        200,
        "User has left the team successfully."
      );
    }
    const teamId = req.body.teamId;
    const getTeam = await TeamModel.findById(teamId).lean();

    if (!getTeam) return sendResponse(res, false, 404, "Team not found.");
    let teamRole = await TeamRoleModel.findOneAndUpdate(
      { teamId: teamId, profileId: userId, isDeleted: false }, //leave team bug fixed
      {
        $set: {
          isDeleted: true,
        },
      }
    );

    if (getTeam.organizationAdded) {
      //updating all future data from team leave date to reject
      let allEventInvite = await EventInvite.find({ staffId: userId });
      for (let invite of allEventInvite) {
        let checkIfSameOrg = await EventModel.findOne({
          _id: invite.eventId,
          organizationid: getTeam.organizationid,
        });
        if (checkIfSameOrg) {
          await EventInvite.updateOne(
            { _id: invite._id },
            {
              $set: {
                rsvp: "rejected",
              },
            }
          );
        }
      }
      await TeamRoleModel.updateOne(
        {
          teamId: teamId,
          profileId: userId,
          isDeleted: true,
        },
        {
          $set: {
            status: "Declined",
          },
        }
      );
      await StaffInvite.updateOne(
        {
          phone: req.user.phone,
          invitedOrganizationId: getTeam.organizationid,
          isDeleted: false,
        },
        {
          $set: {
            isDeleted: true,
          },
        }
      );
      let date = new Date();
      let updatedDate = moment(date).format("YYYY-MM-DD");
      updatedDate = new Date(updatedDate);
      await ScheduleGameRSVP.updateMany(
        {
          staffId: userId,
          organizationid: getTeam.organizationid,
          scheduleDate: {
            $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
          },
        },
        {
          $set: {
            status: "Not Going",
          },
        }
      );
      await StaffPayModel.deleteMany({
        organizationid: getTeam.organizationid,
        staffId: userId,
        scheduleDate: {
          $gte: new Date(updatedDate.toISOString().split("T")[0] + "z"),
        },
      });
    }

    const deleteTeam = await TeamModel.updateOne(
      { _id: teamId },
      {
        $pull: {
          teamMembers: teamRole._id,
        },
      }
    );
    if (!deleteTeam.modifiedCount == 1)
      return sendResponse(
        res,
        true,
        200,
        "Leave team not deleted successfully."
      );

    //remove from rsvp
    await coachEvent.updateMany(
      { myTeam: teamId },
      {
        $pull: {
          notGoing: userId,
          going: userId,
        },
      }
    );

    //get coach event data
    const getCoachData = await coachEvent.find({ myTeam: teamId });

    if (getCoachData.length > 0) {
      let coachEventIds = [];
      for (let uno of getCoachData) {
        coachEventIds.push(uno._id);
      }
      await coachEventInvite.deleteMany({
        coachEvent: { $in: coachEventIds },
        recipient: userId,
      });
    }
    let updatedDate = new Date();
    let currentDate = new Date(updatedDate.toISOString().split("T")[0] + "z");

    let getEvents = await ScheduleGameModel.find({
      "teams.teamid": { $in: [teamId] },
      date: { $gte: currentDate.toISOString() },
    }).lean();

    if (getEvents.length > 0) {
      for (let single of getEvents) {
        await GameInvite.deleteOne({
          recipient: userId,
          calendarEventId: single._id,
        });
      }
    }

    //check if user has selected the same team
    let checkIfSameTeamSelected = await ProfileModel.findById(userId).select([
      "selectedTeam",
    ]);

    //added check on selectedTeam exist on profile or not. if not updating default team ALL Ball
    if (
      checkIfSameTeamSelected?.selectedTeam?.toString() ==
        getTeam._id.toString() ||
      !checkIfSameTeamSelected?.selectedTeam
    ) {
      //update profile selected team to all ball team
      await ProfileModel.findByIdAndUpdate(userId, {
        $set: {
          selectedTeam: STATIC_TEAM_HOOP_DATA.teamId._id,
        },
      });
    }
    return sendResponse(res, true, 200, "User has left the team successfully.");
  } catch (error) {
    logger.error(`userDetails.controller.leaveTeam: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method deleteDocument
 * @description             Delete document of user from application
 * @returns {Object}
 */

exports.deleteDocument = async (req, res, next) => {
  try {
    if (!req.body.documentId)
      return sendResponse(res, false, 422, "Invalid document id.");
    await DocumentModel.deleteOne({
      _id: req.body.documentId,
    });

    return sendResponse(res, true, 200, "Document deleted successfully.");
  } catch (error) {
    logger.error(`userDetails.controller.deleteDocument: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method getStaticDocumentsData
 * @description Get Documents into application
 * @returns {Object}
 */

exports.getStaticDocumentsData = async (req, res, next) => {
  try {
    const getUserDocuments = await DocumentModel.aggregate([
      {
        $match: {
          profileId: mongoose.Types.ObjectId(req.user.id),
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
        $project: {
          url: { $ifNull: ["$requirementBody", ""] },
          key: { $ifNull: ["$documentType.name", ""] },
          name: {
            $cond: {
              if: {
                $eq: ["$documentType.name", "gradeVerfication"],
              },
              then: "Grade Verification",
              else: {
                $cond: {
                  if: {
                    $eq: ["$documentType.name", "birthCertificate"],
                  },
                  then: "Birth Certificate",
                  else: {
                    $cond: {
                      if: {
                        $eq: ["$documentType.name", "permissionSlip"],
                      },
                      then: "Permission Slip",
                      else: {
                        $cond: {
                          if: {
                            $eq: ["$documentType.name", "auuCard"],
                          },
                          then: "AAU Card",
                          else: "Waiver",
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ]);
    return sendResponse(res, true, 200, "Documents fetch successfully.", {
      staticDocuments: USER_DOCUMENTS,
      userDocuments: getUserDocuments,
    });
  } catch (error) {
    logger.error(
      `userDetails.controller.getStaticDocumentsData: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

/**
 * @method updateDocument
 * @description             Update document of user from application
 * @returns {Object}
 */

exports.updateDocument = async (req, res, next) => {
  try {
    if (!USER_DOCUMENT_TYPES.includes(req.body.documentType))
      return sendResponse(res, false, 422, "Invalid document type.");

    let updateValue = {
      requirementBody: req.body.documentValue,
      submittedAt: new Date(),
    };

    let savedDocumentType = await DocumentTypeModel.findOne({
      name: req.body.documentType,
    });
    if (!savedDocumentType) {
      savedDocumentType = await DocumentTypeModel.create({
        name: req.body.documentType,
      });
    }

    const UpdateDocument = await DocumentModel.updateOne(
      { profileId: req.user.id, requirementTypeId: savedDocumentType._id },
      {
        $set: {
          ...updateValue,
        },
      },
      { upsert: true }
    );
    if (UpdateDocument.modifiedCount == 0 && UpdateDocument.upsertedCount == 0)
      return sendResponse(res, true, 200, "Document not updated.");

    return sendResponse(res, true, 200, "Document updated successfully.");
  } catch (error) {
    logger.error(`userDetails.controller.updateDocument: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * @method pairPlayerWithGuardian
 * @description             Guardian player relation API and vise versa
 * @returns {Object}
 */

exports.pairPlayerWithGuardian = async (req, res, next) => {
  try {
    if (req.body.userInvitationId == "") {
      //if selected profile is pending profile
      let checkIfTeamRole = await TeamRoleModel.findById(
        req.body.selectedProfileId
      );
      if (checkIfTeamRole) {
        req.body.userInvitationId = req.body.selectedProfileId;
      }
    }
    let teamrole = await TeamRoleModel.findById(req.body.userInvitationId);
    await relatedProfilesHelper.relatedProfiles(req, teamrole);
    return sendResponse(res, true, 200, "Relation created successfully.");
  } catch (error) {
    logger.error(
      `userDetails.controller.pairPlayerWithGuardian: internal error`,
      {
        error,
      }
    );
    next(error);
  }
};

exports.getPlayerDocuments = async (req, res, next) => {
  try {
    const aggregationResult = await EventModel.aggregate([
      { $match: { userId: mongoose.Types.ObjectId(req.user.id) } },
      { $unwind: "$requirement" }, // Unwind the requirements array
      {
        $group: {
          _id: null,
          requirementSetupIds: {
            $push: "$requirement.requirementSetupId",
          },
        },
      },
      {
        $project: {
          _id: 0,
          requirementSetupIds: 1,
        },
      },
    ]);

    const requirementSetupIds = aggregationResult[0].requirementSetupIds;
    const result = [];
    for (let id of requirementSetupIds) {
      const record = await DocumentTypeModel.findOne({ _id: id });
      result.push(record);
    }
    return sendResponse(
      res,
      true,
      200,
      "Player document fetched succesfully",
      result,
      result.length
    );
  } catch (error) {
    logger.error(`team.controller.getPlayerDocuments: internal error`, {
      error,
    });
    next(error);
  }
};
