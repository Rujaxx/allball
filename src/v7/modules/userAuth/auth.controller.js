const { sendResponse } = require("../../helpers/requestHandler.helper");
const AccountModel = require("./user.model");
const MobileAdmin = require("./mobileAdmin.model");
const ProfileModel = require("../profile/profile.modal");
const Notification = require("../notification/notification.model");
const NotificationTemplate = require("../notification/notificationTemplate");
const StaffInvite = require("../staff/staffInvite.model");
const EventInvite = require("../staff/eventInvite.model");
const TeamModel = require("../teams/team.model").default;
const TeamRoleModel = require("../teams/teamRole.model").default;
const {
  getEnabledFeatures,
} = require("../../../common/organizations/feature-flags");
const { hashValue, verifyHash } = require("../../helpers/hash.helper");
const { generateJwt } = require("../../helpers/jwt.helper");
const { welcomeEmail } = require("../../helpers/mail.helper");
const { sendMailGmail } = require("../../utils/mail.util");
const { v4: uuidV4 } = require("uuid");
const moment = require("moment");
const crypto = require("crypto");
const mongoose = require("mongoose");
const {
  GAURDIAN_MSG,
  CHILD_REMINDER_MSG,
  CHILDREN_APPROVED_MSG,
  GAURDIAN_INVITATION_MSG,
  NOTIFICATIONTEMPLATE,
} = require("../../config/constants");
const { makeid } = require("../../helpers/makeId");
const {
  JWT_EXPIRE_TIME_UNIT,
  JWT_EXPIRE_TIME,
  JWT_REFRESH_TOKEN_EXPIRE_TIME,
  JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT,
} = require("../../config/jwt.config");
const { FRONTEND_APP_URL } = require("../../config/app.config");
const {
  verifyPhone,
  confirmPhone,
  sendSms,
} = require("../../utils/twilio.util");
const logger = require("../../../../app-config/utills/winston.util");
const USERS_DATA = require("../../seeder/users.sedder");
const OrganizationModel = require("../organization/organization.model").default;
const UserOrganizationModel =
  require("../organization/userOrganization.model").default;

const {
  relatedProfileTeamRolesFilterStage,
  getSwapProfilesPipelineFromProfileIds,
} = require("../../../common/modules/userDetails/userDetails-helper");
/**
 * @method seederSaveUserData
 * @description Save user into application
 * @returns {}
 */

exports.seederSaveUserData = async () => {
  try {
    const userData = await AccountModel.countDocuments();
    if (userData == 0) {
      await AccountModel.create(USERS_DATA);
    }
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

/**
 * @method seederSaveNotificationTemplates
 * @description Save user into application
 * @returns {}
 */

exports.seederSaveNotificationTemplates = async () => {
  try {
    const notificationTemplates = await NotificationTemplate.countDocuments();
    if (notificationTemplates == 0) {
      await NotificationTemplate.create(NOTIFICATIONTEMPLATE);
    }
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};
/**
 * Description: Login user into the application
 * @param { email, password, loginType, facebookId, appleId, twitterId, name } req
 * @param {*} res
 * @param {*} next
 */
exports.login = async (req, res, next) => {
  try {
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();
    const { loginType } = req.validated;
    let result = await AccountModel.findOne({
      email: req.validated.email,
      isDelete: false,
      $or: [{ loginType: "email" }, { loginType: "google" }],
    })
      .select("+password")
      .lean();

    if (result === null) {
      if (loginType === "email") {
        return sendResponse(
          res,
          false,
          404,
          "User does not exist. Please register."
        );
      }
      if (loginType === "google") {
        result = await AccountModel.create(req.validated);
        let saveProfile = await ProfileModel.create({
          accountId: result._id,
          ...req.validated,
        });
        result = await AccountModel.findByIdAndUpdate(result._id, {
          $set: {
            defaultProfileId: saveProfile._id,
          },
        });
        result = await AccountModel.findByIdAndUpdate(
          result._id,
          {
            $addToSet: {
              profiles: saveProfile._id,
            },
          },
          { new: true }
        );
      }
    }

    if (result) {
      if (result.loginType === "phone") {
        if (!result.phone) {
          result.loginType === "email";
        }
      }
      if (result.loginType !== loginType) {
        return sendResponse(
          res,
          false,
          401,
          `This account can only be logged into with ${result.loginType}.`
        );
      }

      if (result?.status != "active") {
        return sendResponse(
          res,
          false,
          400,
          "User status is not active. Please contact to admin."
        );
      }

      if (result?.isDelete) {
        return sendResponse(
          res,
          false,
          400,
          "User is deleted. Please contact to admin."
        );
      }

      if (loginType === "email") {
        // for webapp added user without password
        if (!result.password) {
          return sendResponse(
            res,
            false,
            401,
            "Please check your mail box and create a password first."
          );
        }
        if (!(await verifyHash(req.validated.password, result.password))) {
          return sendResponse(res, false, 401, "Incorrect email or password.");
        }
      }

      if (loginType === "google") {
        if (result.googleId !== req.validated.googleId) {
          return sendResponse(res, false, 401, "Invalid googleId.");
        }
      }
    }

    const getProfile = await ProfileModel.findOne({ accountId: result._id });

    let jwtPayload = {
      id: result._id,
      name: getProfile?.name ? result.name : result.name,
      email: result.email,
      role: result.role,
      phone: result.phone,
    };

    let userUpdateObj = {
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    };
    // set encrypted iv of reset password if 6 digit value is stored in user model
    // eslint-disable-next-line no-prototype-builtins
    if (result.hasOwnProperty("resetpass") && result.resetpass) {
      jwtPayload["seckey"] = result.resetpass;
    }
    const user = await AccountModel.findByIdAndUpdate(
      result._id,
      userUpdateObj,
      {
        new: true,
      }
    ).select(
      "name email role phone phoneVerified firstName lastName accessPermissions"
    );

    const token = await generateJwt(jwtPayload);

    if (token === undefined) {
      return sendResponse(
        res,
        false,
        400,
        "Something went wrong please try again."
      );
    }

    return sendResponse(res, true, 200, "Login successfully.", {
      user,
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(`auth.controller.login: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Register a new user into application WEB APP
 * @param {name, email, password,birthday,address,role,} req
 * @param {*} res
 * @param {*} next
 */
exports.register = async (req, res, next) => {
  try {
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();
    // check whether phone is verified
    if (!req.validated.phoneVerified) {
      return sendResponse(res, true, 400, "Phone is not verified.");
    }
    const hash = await hashValue(req.validated.password);
    req.validated.password = hash;

    req.validated["accessPermissions"] = [
      "events",
      "staffing",
      "venues",
      "teams",
      "users",
    ];
    // Dont Change sequence
    req.validated.loginType == "email";

    let result = await AccountModel.create(req.validated);
    //ceate a record in profile table
    const saveProfile = await ProfileModel.create({
      accountId: result._id,
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
      profileImage: req.body.profileImage,
      address: req.body.address,
      gender: req.body.gender,
      birthdate: req.body.birthdate,
      mailingAddress: {
        zip: req.body.zip,
      },
    });

    await AccountModel.updateOne(
      { _id: result._id },
      {
        $set: {
          defaultProfileId: saveProfile._id,
        },
        $push: { profiles: saveProfile._id },
      }
    );

    if (!result._id) {
      return sendResponse(
        res,
        true,
        400,
        "Something went wrong. Please try again."
      );
    }

    const user = await AccountModel.findByIdAndUpdate(
      result._id,
      {
        $set: {
          refreshToken: uid,
          refreshTokenExpireAt: refreshTokenExpTime,
          defaultProfileId: saveProfile._id,
        },
      },
      { new: true }
    ).select(
      "name email role phone phoneVerified firstName lastName accessPermissions"
    );

    const token = await generateJwt({
      id: result._id,
      name: saveProfile.name,
      email: result.email,
      role: result.role,
      phone: result.phone,
    });

    if (token === undefined) {
      return sendResponse(
        res,
        false,
        400,
        "Something went wrong please try again."
      );
    }

    await welcomeEmail({
      name: saveProfile.name,
      email: req.validated.email,
    });

    return sendResponse(res, true, 200, "Registered successfully.", {
      user: {
        ...user._doc,
        firstName: saveProfile.firstName,
        lastName: saveProfile.lastName,
        name: saveProfile.name,
        id: user._doc._id,
      },
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(`auth.controller.register: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Register a new user into application Mobile APP
 * @param {firstname,lastname,emailphone} req
 * @param {*} res
 * @param {*} next
 */
exports.registerMobileApp = async (req, res, next) => {
  try {
    //parent kid pending
    let token, saveUser, check, saveProfile;
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();

    check = await AccountModel.findOne({
      phone: req.body.phone,
      isDelete: false,
    });

    if (check) {
      // create a record in profile table
      if (check.profiles.length == 0) {
        saveProfile = await ProfileModel.findByIdAndUpdate(
          check.defaultProfileId,
          {
            $set: {
              ...req.body,
            },
          }
        );

        await AccountModel.findByIdAndUpdate(check._id, {
          $set: {
            isAuthorised: true,
          },
          $push: {
            profiles: saveProfile._id,
          },
        });
      } else {
        saveProfile = await ProfileModel.create({
          accountId: check._id,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          email: req.body.email,
          location: req.body.location,
          "mailingAddress.zip": req.body.zip,
        });
        await AccountModel.updateOne(
          { _id: check._id },
          {
            $push: { profiles: saveProfile._id },
          }
        );
        let checkStaffInvites = await StaffInvite.find({
          phone: req.body.phone,
          isDeleted: false,
        }).lean();
        if (checkStaffInvites.length > 0) {
          for (let i of checkStaffInvites) {
            let organizer = await AccountModel.findOne({
              _id: i.invitedBy,
              isDelete: false,
            });
            //find team invite of this organization
            if (organizer) {
              let organizationTeam = await TeamModel.findOne({
                organizationid: organizer.organizationid,
              });
              await TeamRoleModel.updateMany(
                { teamId: organizationTeam._id, phone: req.body.phone },
                { $set: { name: check.name } }
              );
            }
          }
        }
      }
    } else {
      saveUser = await AccountModel.create({
        ...req.body,
      });

      req.body.accountId = saveUser._id;
      saveProfile = await ProfileModel.create({
        ...req.body,
      });
      // }
      await AccountModel.updateOne(
        { _id: saveUser._id },
        {
          $set: {
            defaultProfileId: saveProfile._id,
          },
          $push: { profiles: saveProfile._id },
        }
      );
    }

    //to update all event invite which was exist with registered phone number, with registered profile id
    await EventInvite.updateMany(
      {
        staffId: null,
        phone: req.body.phone,
      },
      {
        $set: {
          staffId: saveProfile._id,
        },
      }
    );

    //check for organization virtual team invites
    let allVirtualTeamInvites = await TeamRoleModel.aggregate([
      {
        $match: {
          profileId: null,
          mobileNumber: req.body.phone,
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "teams",
          localField: "teamId",
          foreignField: "_id",
          as: "virtualTeam",
          pipeline: [
            {
              $match: {
                organizationAdded: true,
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
          path: "$virtualTeam",
          preserveNullAndEmptyArrays: false,
        },
      },
    ]);

    //update registere profileId in all virtual team invites
    for (let invite of allVirtualTeamInvites) {
      await TeamRoleModel.findByIdAndUpdate(invite._id, {
        $set: {
          profileId: saveProfile._id,
        },
      });
    }

    token = await generateJwt({
      id: saveProfile._id,
      phone: check ? check.phone : saveUser.phone,
    });

    let user = check ? check : saveUser;
    return sendResponse(res, true, 200, "Registered successfully.", {
      user: {
        ...saveProfile._doc,
        firstName: saveProfile.firstName,
        lastName: saveProfile.lastName,
        profileImage: saveProfile.profileImage,
        zip: saveProfile.mailingAddress.zip,
        gender: saveProfile.gender,
        mailingAddress: saveProfile.mailingAddress,
        organizationAdded: user.organizationAdded,
        height: saveProfile.height,
        name: saveProfile.name,
        email: saveProfile.email,
      },
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(`auth.controller.registerMobileApp: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: add a new profile into application
 * @param {fname lname,birthday,address,role} req
 * @param {*} res
 * @param {*} next
 */

exports.addNewProfile = async (req, res, next) => {
  try {
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();
    let profileData,
      rootUser,
      isNewAccountCreated = false;

    if (req.body.isChildProfile && req.body.childPhone) {
      rootUser = await AccountModel.findOne({
        phone: req.body.childPhone,
        isDelete: false,
      });
      if (!rootUser) {
        isNewAccountCreated = true;
        rootUser = await AccountModel.create({
          phone: req.body.childPhone,
        });
      }
    } else {
      profileData = await ProfileModel.findOne({
        _id: req.user.id,
        isDelete: false,
      });
      if (!profileData) {
        return sendResponse(res, false, 404, "Profile not found.");
      }
      rootUser = await AccountModel.findOne({
        _id: profileData.accountId,
        isDelete: false,
      });
    }

    if (!rootUser) {
      return sendResponse(res, false, 404, "User not found.");
    }
    if (!rootUser.phone || rootUser.phone === "")
      req.body.createdBy = rootUser.createdBy;
    else req.body.createdBy = req.user.id;

    const saveProfile = await ProfileModel.create({
      accountId: rootUser._id,
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
      profileImage: req.body.profileImage,
      location: req.body.location,
      "mailingAddress.zip": req.body.zip,
    });

    if (!saveProfile._id) {
      return sendResponse(
        res,
        true,
        400,
        "Something went wrong. Please try again."
      );
    }

    let accountUpdateBody = {
      $push: { profiles: saveProfile._id },
    };
    if (isNewAccountCreated) {
      accountUpdateBody = {
        $push: { profiles: saveProfile._id },
        $set: {
          defaultProfileId: saveProfile._id,
        },
      };
    }

    await AccountModel.updateOne({ _id: rootUser._id }, accountUpdateBody);

    if (req.body.isChildProfile) {
      //create relation with child profile
      let childRelation = {
        _id: saveProfile._id,
        relationship: "player",
      };

      // check if already relation exist
      let childCheck = await ProfileModel.findOne({
        _id: req.user.id,
        relatedProfile: {
          $elemMatch: { _id: saveProfile._id },
        },
      });

      if (!childCheck) {
        await ProfileModel.findOneAndUpdate(
          {
            _id: req.user.id,
          },
          {
            $push: {
              relatedProfile: childRelation,
            },
          }
        );
      }

      //add guardian wise versa
      let guardianObj = {
        _id: req.user.id,
        relationship: "Guardian",
      };

      await ProfileModel.findOneAndUpdate(
        {
          _id: saveProfile._id,
        },
        {
          $push: {
            relatedProfile: guardianObj,
          },
        }
      );
    }

    const user = await ProfileModel.findByIdAndUpdate(
      saveProfile._id,
      {
        refreshToken: uid,
        refreshTokenExpireAt: refreshTokenExpTime,
      },
      { new: true }
    ).select(["name", "role", "firstName", "lastName", "phone", "zip"]);
    user.phone = req.user.phone;
    user.phoneVerified = rootUser.phoneVerified;

    const token = await generateJwt({
      id: saveProfile._id,
      name: saveProfile.name,
      email: req.user.email,
      phone: req.user.phone,
    });

    //Note when in any team select staff then we have to create entry
    // if (user.role === "gameStaff") {
    //   const staff = await StaffModel.create({ user: result._id });
    // }

    if (token === undefined) {
      return sendResponse(
        res,
        false,
        400,
        "Something went wrong please try again."
      );
    }
    return sendResponse(res, true, 200, "New profile added successfully.", {
      user: {
        ...user._doc,
        firstName: saveProfile.firstName,
        lastName: saveProfile.lastName,
        zip: saveProfile.mailingAddress.zip,
        name: saveProfile.name,
        id: user._doc._id,
      },
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(`auth.controller.addNewProfile: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: add a new profile into application
 * @param {firstName lastName,name,address,phone} req
 * @param {*} res
 * @param {*} next
 */

exports.addProfileUsingPhone = async (req, res, next) => {
  try {
    const uid = uuidV4();
    const refreshTokenExpTime = moment()
      .add(JWT_REFRESH_TOKEN_EXPIRE_TIME, JWT_REFRESH_TOKEN_EXPIRE_TIME_UNIT)
      .unix();

    if (!req.body.phone) {
      return sendResponse(res, true, 404, "Phone number required.");
    }
    let rootUser = await AccountModel.findOne({
      phone: req.body.phone,
      isDelete: false,
    });
    if (!rootUser) {
      return sendResponse(res, true, 404, "User not found.");
    }
    req.body.createdBy = rootUser.createdBy;

    req.body.accountId = rootUser._id;
    const saveProfile = await ProfileModel.create({
      ...req.body,
    });

    await AccountModel.updateOne(
      { _id: rootUser._id },
      {
        $push: { profiles: saveProfile._id },
      }
    );

    if (!saveProfile._id) {
      return sendResponse(
        res,
        true,
        400,
        "Something went wrong. Please try again."
      );
    }

    const user = await ProfileModel.findByIdAndUpdate(
      saveProfile._id,
      {
        refreshToken: uid,
        refreshTokenExpireAt: refreshTokenExpTime,
      },
      { new: true }
    ).select(["name", "role", "firstName", "lastName", "phone", "zip"]);
    user.phone = rootUser.phone;
    user.phoneVerified = rootUser.phoneVerified;

    const token = await generateJwt({
      id: saveProfile._id,
      name: saveProfile.name,
      email: saveProfile.email,
      phone: rootUser.phone,
    });

    //Note when in any team select staff then we have to create entry
    // if (user.role === "gameStaff") {
    //   const staff = await StaffModel.create({ user: result._id });
    // }

    if (token === undefined) {
      return sendResponse(
        res,
        false,
        400,
        "Something went wrong please try again."
      );
    }
    return sendResponse(res, true, 200, "New profile added successfully.", {
      user: {
        ...user._doc,
        firstName: saveProfile.firstName,
        lastName: saveProfile.lastName,
        zip: saveProfile.mailingAddress.zip,
        name: saveProfile.name,
        id: user._doc._id,
      },
      token,
      tokenExpireAt: moment().add(JWT_EXPIRE_TIME, JWT_EXPIRE_TIME_UNIT).unix(),
      refreshToken: uid,
      refreshTokenExpireAt: refreshTokenExpTime,
    });
  } catch (error) {
    logger.error(`auth.controller.addProfileUsingPhone: internal error`, {
      error,
    });
    next(error);
  }
};

/*
 * Description: Refresh the access token
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
// not being used on frontend
exports.refreshToken = async (req, res, next) => {
  try {
    const checkToken = await AccountModel.findOne({
      refreshToken: req.validated.token,
    });

    if (checkToken?._id) {
      if (moment().unix() < checkToken.refreshTokenExpireAt) {
        const token = await generateJwt({
          id: checkToken._id,
          name: checkToken.name,
          email: checkToken.email,
          role: checkToken.role,
        });

        return sendResponse(
          res,
          true,
          200,
          "Access token retrived successfully.",
          { token }
        );
      }
      return sendResponse(res, true, 401, "Token expired.");
    } else {
      return sendResponse(res, true, 400, "Invalid token.");
    }
  } catch (error) {
    logger.error(`auth.controller.refreshToken: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Change user Password
 * @param {email} req
 * @param {*} res
 * @param {*} next
 */
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.validated;
    const user = await AccountModel.findOne({
      email: email,
      isDelete: false,
    });

    if (user === null) {
      return sendResponse(res, false, 404, "User not found.");
    }

    // get Reset token
    const resetToken = user.getResetPasswordToken();
    await user.save({ validateBeforeSave: false });

    const text = `<p>Click on the link to reset your password. <br/> ${FRONTEND_APP_URL}/reset/${resetToken}</p>`;

    await sendMailGmail(email, "All Ball App password reset", text);
    return sendResponse(
      res,
      true,
      200,
      "Password reset link sent to your mail, please check."
    );
  } catch (error) {
    logger.error(`auth.controller.forgotPassword: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Reset user Password
 * @param {newPassword} req
 * @param {*} res
 * @param {*} next
 */
exports.resetPassword = async (req, res, next) => {
  try {
    const resetPasswordToken = crypto
      .createHash("sha256")
      .update(req.params.token)
      .digest("hex");

    const user = await AccountModel.findOne({
      resetPasswordToken,
      $or: [
        { resetPasswordExpire: { $gt: Date.now() } },
        { resetPasswordExpire: null },
      ],
      isDelete: false,
    }).lean();

    if (!user) {
      return sendResponse(
        res,
        true,
        400,
        "Invalid token or password link expired."
      );
    }
    const hash = await hashValue(req.validated.newPassword);
    await AccountModel.findByIdAndUpdate(user._id, {
      password: hash,
      loginType: "email",
      resetPasswordToken: null,
      resetPasswordExpire: null,
      resetpass: makeid(50),
    }).lean();

    return sendResponse(res, true, 200, "Password updated successfully.");
  } catch (error) {
    logger.error(`auth.controller.resetPassword: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Change user Password
 * @param {oldPassword, newPassword} req
 * @param {*} res
 * @param {*} next
 */
exports.changePassword = async (req, res, next) => {
  try {
    const { id } = req.user;
    const { oldPassword, newPassword } = req.validated;
    // find the user by its id
    const user = await AccountModel.findOne({
      defaultProfileId: id,
      isDelete: false,
    }).select("+password");

    if (user === null || !(await verifyHash(oldPassword, user.password))) {
      return sendResponse(res, false, 401, "Invalid credentials.");
    }
    const hash = await hashValue(newPassword);
    await AccountModel.findByIdAndUpdate(user._id, { password: hash });
    return sendResponse(res, true, 200, "Password updated successfully.");
  } catch (error) {
    logger.error(`auth.controller.changePassword: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Get gaurdian details
 * @param {phone} req
 * @param {*} res
 * @param {*} next
 */
exports.getGuardianChildDetails = async (req, res, next) => {
  try {
    let parentChildDetails = {};
    const profileData = await ProfileModel.findOne({
      _id: req.query.childId,
      isDelete: false,
    });
    if (!profileData)
      return sendResponse(res, false, 404, "Profile not found.");
    let getChild = await AccountModel.findOne({
      _id: profileData.accountId,
      isDelete: false,
    })
      .lean()
      .select(["isAuthorised", "phone", "createdBy", "firstName"]);
    if (!getChild) return sendResponse(res, false, 404, "Child not found.");

    if (profileData.relatedProfile[0]._id) {
      let getParent = await ProfileModel.findOne({
        _id: profileData.relatedProfile[0]._id,
        isDelete: false,
      })
        .select(["name", "accountId"])
        .lean();

      let parentAccount = await AccountModel.findOne({
        _id: getParent.accountId,
        isDelete: false,
      }).select(["phone"]);

      parentChildDetails.parentPhone = parentAccount.phone;
      parentChildDetails.parentName = getParent.name ? getParent.name : "";
    }
    parentChildDetails.childName = profileData.firstName
      ? profileData.firstName
      : "";
    parentChildDetails.childPhone = getChild.phone;
    parentChildDetails.isAuthorised = getChild.isAuthorised;

    return sendResponse(
      res,
      true,
      200,
      "Gaurdian Children details fetched successfully.",
      parentChildDetails
    );
  } catch (error) {
    logger.error(`auth.controller.getGuardianChildDetails: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Send sms to guardian to authorise children
 * @param {phone} req
 * @param {*} res
 * @param {*} next
 */
exports.sendSmsToGuardian = async (req, res, next) => {
  try {
    let saveChild, childData, childProfile, gaurdianSms;
    let guardianId, guardianName;
    let relatedProfileEntry;
    childData = {
      phone: req.body.childPhone,
      countryCode: req.body.childCountryCode,
      isAuthorised: false,
    };
    let childAccount = await AccountModel.findOne({
      phone: req.body.childPhone,
      isDelete: false,
    }).lean();

    const getGaurdian = await AccountModel.findOne({
      phone: req.body.guardianPhone,
      isDelete: false,
    }).lean();
    gaurdianSms = getGaurdian ? GAURDIAN_MSG : GAURDIAN_INVITATION_MSG;
    if (!getGaurdian) {
      const createParent = await AccountModel.create({
        phone: req.body.guardianPhone,
        countryCode: req.body.guardianCountryCode,
        isAuthorised: false,
      });

      const parentProfile = await ProfileModel.create({
        accountId: createParent._id,
      });
      guardianId = parentProfile._id;
      guardianName = req.body.guardianPhone;
      //update default profile in account entry of parent
      await AccountModel.findByIdAndUpdate(createParent._id, {
        $set: {
          defaultProfileId: parentProfile._id,
        },
      });
      relatedProfileEntry = {
        _id: parentProfile._id,
        relationship: "Guardian",
      };
    } else {
      let guardianProfile = await ProfileModel.findById(
        getGaurdian.defaultProfileId
      );
      guardianName = guardianProfile.firstName + " " + guardianProfile.lastName;
      guardianId = getGaurdian.defaultProfileId;
      relatedProfileEntry = {
        _id: getGaurdian.defaultProfileId,
        relationship: "Guardian",
      };
    }

    if (!childAccount) {
      saveChild = await AccountModel.create({ ...childData });
      // childData = saveChild;

      //create profile for child
      childProfile = await ProfileModel.create({
        accountId: saveChild._id,
      });

      //update default profile in account entry of parent
      await AccountModel.findByIdAndUpdate(saveChild._id, {
        $set: {
          defaultProfileId: childProfile._id,
        },
      });

      //push related profiles
      await ProfileModel.findByIdAndUpdate(childProfile._id, {
        $push: {
          relatedProfile: relatedProfileEntry,
        },
      });
      // for play store number isAuthorised true
      if (
        (req.body.childPhone == "+917015553408" &&
          req.body.guardianPhone == "+917015553409") ||
        (req.body.childPhone == "+917015553508" &&
          req.body.guardianPhone == "+917015553509")
      )
        await AccountModel.updateOne(
          { _id: saveChild._id },
          {
            $set: {
              isAuthorised: true,
              firstName: req.body.childName ? req.body.childName : "",
            },
          }
        );
    } else {
      // check if already relation exist
      let parentCheck = await ProfileModel.findOne({
        _id: childAccount.defaultProfileId,
        relatedProfile: { $elemMatch: { _id: relatedProfileEntry._id } },
      });

      childProfile = await ProfileModel.findOne({
        _id: childAccount.defaultProfileId,
      });

      if (!parentCheck) {
        childProfile = await ProfileModel.findOneAndUpdate(
          {
            _id: childAccount.defaultProfileId,
          },
          {
            $push: {
              relatedProfile: relatedProfileEntry,
            },
          }
        );
      }
    }

    // child entry in guardian profile
    // check if already relation exist
    let childCheck = await ProfileModel.findOne({
      _id: guardianId,
      relatedProfile: { $elemMatch: { _id: childProfile._id } },
    });

    if (!childCheck) {
      let childProfileEntry = {
        _id: childProfile._id,
        relationship: "player",
      };
      await ProfileModel.findOneAndUpdate(
        {
          _id: guardianId,
        },
        {
          $push: {
            relatedProfile: childProfileEntry,
          },
        }
      );
    }

    const getChildTeamInvites = await TeamRoleModel.find({
      mobileNumber: req.body.childPhone,
    }).lean();

    if (getChildTeamInvites.length > 0) {
      let guardianInvites = [];
      for (let invite of getChildTeamInvites) {
        let obj = {
          mobileNumber: req.body.guardianPhone,
          profileId: guardianId,
          name: guardianName,
          role: "guardian",
          createdBy: invite.createdBy,
          teamId: invite.teamId,
          status: invite.status,
          position: invite.position,
          jersey: invite.jersey,
        };
        guardianInvites.push(obj);
      }
      await TeamRoleModel.create(guardianInvites);
      // console.log("gaurdianSms",gaurdianSms)
      await sendSms(
        req.body.guardianPhone,
        gaurdianSms + " " + process.env.AUTHORISED_URL + childProfile._id,
        "Send sms to guardian (Invitation forwarded to guardian.) module",
        req.route.path
      );
      return sendResponse(res, true, 200, "Invitation forwarded to guardian.");
    } else {
      let gaurdianBody =
        gaurdianSms + " " + process.env.AUTHORISED_URL + childProfile._id;
      // CHILD_REMINDER_MSG;

      // console.log("gaurdianSms",gaurdianBody)
      await sendSms(
        req.body.childPhone,
        CHILD_REMINDER_MSG,
        "Send sms to child (Link sent successfully to child.) module",
        req.route.path
      );

      await sendSms(
        req.body.guardianPhone,
        gaurdianBody,
        "Send sms to guardian (Link sent successfully to guardian.) module",
        req.route.path
      );
      return sendResponse(
        res,
        true,
        200,
        "We sent a message to your guardian inviting them to approve your request to join All Ball. Please remind them that you can't start until they approve your account!"
      );
    }
  } catch (error) {
    logger.error(`auth.controller.sendSmsToGuardian: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: authorize user
 * @param {phone} req
 * @param {*} res
 * @param {*} next
 */
exports.updateAuthorizeForUser = async (req, res, next) => {
  try {
    const getChild = await ProfileModel.findOne({
      _id: req.body.childId,
      isDelete: false,
    });
    if (!getChild) return sendResponse(res, false, 404, "Child not found.");

    await AccountModel.updateOne(
      { _id: getChild.accountId, isDelete: false },
      {
        $set: {
          isAuthorised: true,
        },
      }
    );
    await ProfileModel.findByIdAndUpdate(getChild._id, {
      $set: {
        firstName: req.body.childName ? req.body.childName : "",
      },
    });
    //sending to acount from which child acount created
    let accountDetail = await AccountModel.findOne({
      _id: getChild.accountId,
      isDelete: false,
    });
    //play store link pending
    await sendSms(
      accountDetail.phone,
      CHILDREN_APPROVED_MSG,
      "Update authorise for user (Child authorized) module",
      req.route.path
    );
    return sendResponse(res, true, 200, "Child authorized successfully.");
  } catch (error) {
    logger.error(`auth.controller.updateAuthorizeForUser: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Verify Phone
 * @param {phone} req
 * @param {*} res
 * @param {*} next
 */
exports.verifyPhone = async (req, res, next) => {
  try {
    //OTP bypass
    if (
      req.validated.phone == "+18014203947" ||
      req.validated.phone == "+12222222222" ||
      req.validated.phone == "+18055443322"
    ) {
      return sendResponse(res, true, 200, "OTP Sent");
    }
    const result = await verifyPhone(
      req.validated.phone,
      "Verifiy phone at time to login or registration module",
      req.route.path
    );
    if (result.status != 400) {
      return sendResponse(res, true, 200, "OTP Sent");
    }
    return sendResponse(res, false, 400, "Otp not sent. Please check number");

    //bypass otp
    // return sendResponse(res, true, 200, "OTP Sent");
  } catch (error) {
    logger.error(`auth.controller.verifyPhone: internal error`, {
      error,
    });
    next(error);
  }
};

const getRootUserPipeline = (
  phone,
  hasTeamInvitesCondition = {
    $gt: ["$pendingInviteCount", 0],
  }
) => {
  return [
    {
      $match: {
        phone: phone,
        isDelete: false,
        isAuthorised: true,
        profiles: { $ne: [] },
      },
    },
    {
      $lookup: {
        from: "profiles",
        let: {
          accountId: "$_id",
          defaultProfileId: "$defaultProfileId",
          phone: "$phone",
        },
        as: "profiles",
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$accountId", "$$accountId"],
              },
              isDelete: false,
            },
          },
          {
            $addFields: {
              phone: "$$phone",
              relatedTeamRoles: {
                $filter: {
                  input: "$relatedTeamRole",
                  as: "profile",
                  cond: {
                    $ne: ["$$profile.relationship", "Guardian"],
                  },
                },
              },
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
              localField: "allKidsData.phone",
              foreignField: "mobileNumber",
              as: "kidPendingInvite",
              pipeline: [
                {
                  $match: {
                    mobileNumber: { $exists: true, $ne: "" },
                    status: "Pending",
                    isDeleted: false,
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
                    status: "Pending",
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
          {
            $lookup: {
              from: "teamroles",
              localField: "phone",
              foreignField: "mobileNumber",
              as: "pendingInvite",
              pipeline: [
                {
                  $match: {
                    status: "Pending",
                    isDeleted: false,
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
              as: "myTeam",
              pipeline: [
                {
                  $match: {
                    status: "Accepted",
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $addFields: {
              pendingInviteCount: {
                $size: { $ifNull: ["$pendingInvite", []] },
              },
              kidPendingInviteCount: {
                $size: { $ifNull: ["$kidPendingInvite", []] },
              },
              allPendingTeamRoleKidsDataCount: {
                $size: { $ifNull: ["$allPendingKidsData", []] },
              },
              myTeamCount: {
                $size: { $ifNull: ["$myTeam", []] },
              },
            },
          },
          {
            $project: {
              firstName: 1,
              hasPendingInvites: {
                $cond: {
                  if: {
                    $or: hasTeamInvitesCondition,
                  },
                  then: true,
                  else: false,
                },
              },
              hasTeams: {
                $cond: {
                  if: {
                    $gt: ["$myTeamCount", 0],
                  },
                  then: true,
                  else: false,
                },
              },
              phone: {
                $cond: {
                  if: {
                    $eq: ["$_id", "$$defaultProfileId"],
                  },
                  then: "$$phone",
                  else: "",
                },
              },
              lastName: 1,
              profileImage: 1,
              status: 1,
              createdBy: "$$accountId",
            },
          },
          {
            $sort: {
              phone: -1,
            },
          },
        ],
      },
    },
    {
      $project: {
        profiles: 1,
        isAuthorised: 1,
      },
    },
  ];
};

/**
 * Description: Confirm Phone
 * @param {phone,otp} req
 * @param {*} res
 * @param {*} next
 */
exports.confirmPhone = async (req, res, next) => {
  try {
    //for kelly account
    if (req.body.phone == "+18014203947") {
      await AccountModel.updateOne(
        {
          phone: req.body.phone,
        },
        {
          $set: {
            isAdmin: true,
          },
        }
      );
    }

    let hasTeamInvitesCondition = [
      {
        $gt: ["$pendingInviteCount", 0],
      },
    ];

    if (req.body.checkChildInvites) {
      hasTeamInvitesCondition.push(
        {
          $gt: ["$kidPendingInviteCount", 0],
        },
        {
          $gt: ["$allPendingTeamRoleKidsDataCount", 0],
        }
      );
    }
    let pipeline = getRootUserPipeline(req.body.phone, hasTeamInvitesCondition);
    const getRootUser = await AccountModel.aggregate(pipeline);

    let account = await AccountModel.findOne({
      phone: req.body.phone,
      isDelete: false,
    }).select(["isAuthorised"]);

    //update user timezone
    if (req.headers.timezone && req.headers.offset && account) {
      AccountModel.findOneAndUpdate(
        { _id: account._id },
        {
          $set: {
            timezone: {
              value: req.headers.timezone,
              offset: req.headers.offset,
            },
          },
        }
      );
    }

    //OTP bypass
    if (
      req.body.phone == "+18014203947" ||
      req.body.phone == "+12222222222" ||
      req.body.phone == "+18055443322"
    ) {
      return sendResponse(res, true, 200, "Confirmed Successfully", {
        profiles: getRootUser.length > 0 ? getRootUser[0].profiles : [],
        isAuthorised: account ? account.isAuthorised : false,
      });
    }
    const result = await confirmPhone(req.validated.phone, req.validated.otp);
    if (result.status === "approved") {
      return sendResponse(res, true, 200, "Confirmed Successfully", {
        profiles: getRootUser.length > 0 ? getRootUser[0].profiles : [],
        isAuthorised: account ? account.isAuthorised : false,
      });
    }
    return sendResponse(res, false, 400, "Incorrect OTP or OTP expired");
  } catch (error) {
    logger.error(`auth.controller.confirmPhone: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User Profile Data
 * @method getUserProfile
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */

exports.getUserProfile = async (req, res, next) => {
  try {
    const id = req.user.id;
    await checkDeletedOrganization(id);
    let getUser = await ProfileModel.aggregate([
      {
        $match: {
          $or: [
            { _id: mongoose.Types.ObjectId(id) },
            { accountId: mongoose.Types.ObjectId(id) },
          ],
          isDelete: false,
        },
      },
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
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "accountData.phone",
          foreignField: "mobileNumber",
          as: "pendingInvite",
          pipeline: [
            {
              $match: {
                status: "Pending",
                isDeleted: false,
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
          as: "myTeam",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                isDeleted: false,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          pendingInviteCount: {
            $size: { $ifNull: ["$pendingInvite", []] },
          },
          myTeamCount: {
            $size: { $ifNull: ["$myTeam", []] },
          },
        },
      },
      {
        $lookup: {
          from: "organizations",
          localField: "accountData.organizationid",
          foreignField: "_id",
          as: "organizationid",
        },
      },
      {
        $addFields: {
          organizationAdded: {
            $cond: {
              if: {
                $lt: [{ $size: "$organizationid" }, 1],
              },
              then: false,
              else: true,
            },
          },
        },
      },
      {
        $unwind: {
          path: "$organizationid",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          organizationid: 1,
          organizationAdded: 1,
          _id: 1,
          accountId: 1,
          firstName: 1,
          lastName: 1,
          profileImage: 1,
          email: 1,
          hasPendingInvites: {
            $cond: {
              if: {
                $gt: ["$pendingInviteCount", 0],
              },
              then: true,
              else: false,
            },
          },
          hasTeams: {
            $cond: {
              if: {
                $gt: ["$myTeamCount", 0],
              },
              then: true,
              else: false,
            },
          },
          birthdate: { $ifNull: ["$birthdate", ""] },
          address: 1,
          city: "$mailingAddress.city",
          zip: "$mailingAddress.zip",
          loginType: "$accountData.loginType",
          phone: "$accountData.phone",
          countryCode: "$accountData.countryCode",
          otp: "$accountData.otp",
          phoneVerified: "$accountData.phoneVerified",
          isAuthorised: "$accountData.isAuthorised",
          status: "$accountData.status",
          isDelete: "$accountData.isDelete",
          accessPermissions: "$accountData.accessPermissions",
          isAdmin: "$accountData.isAdmin",
          gender: 1,
          location: 1,
          mailingAddress: 1,
          // organizationAdded: "$accountData.organizationAdded",
          name: 1,
          createdAt: 1,
          updatedAt: 1,
          selectedTeam: 1,
        },
      },
    ]);
    if (getUser.length == 0) {
      return sendResponse(res, false, 404, "User not found.");
    }
    getUser = getUser[0];
    if (getUser.organizationAdded) {
      getUser.role = "programStaff";
      if (getUser.accessPermissions.length < 1) {
        let organizationData = await UserOrganizationModel.findOne({
          userid: getUser.accountId,
          organizationid: getUser?.organizationid?._id,
        });
        if (organizationData) {
          getUser.accessPermissions = organizationData.accessPermissions;
          await AccountModel.findByIdAndUpdate(getUser._id, {
            $set: { accessPermissions: organizationData.accessPermissions },
          });
        }
      }
    }
    getUser.phone = getUser.phone || req.user.phone;

    if (getUser.organizationid) {
      getUser.enabledFeatures = getEnabledFeatures(
        getUser.organizationid.featureFlags,
        getUser.organizationid._id
      );
    }

    return sendResponse(
      res,
      true,
      200,
      "User profile fetch successfully.",
      getUser
    );
  } catch (error) {
    logger.error(`auth.controller.getUserProfile: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User Profile Data
 * @method getUserProfile
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */

exports.getUserProfileById = async (req, res, next) => {
  try {
    const id = req.params.id;
    let getUser = await ProfileModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(id),
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "accountId",
          foreignField: "_id",
          as: "accountDetail",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$accountDetail",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: 1,
          firstName: 1,
          lastName: 1,
          profileImage: 1,
          email: 1,
          birthdate: 1,
          address: "$mailingAddress.state",
          city: "$mailingAddress.city",
          zip: "$mailingAddress.zip",
          loginType: "$accountDetail.loginType",
          phone: "$accountDetail.phone",
          otp: "$accountDetail.otp",
          phoneVerified: "$accountDetail.phoneVerified",
          isAuthorised: "$accountDetail.isAuthorised",
          status: 1,
          isDelete: 1,
          accessPermissions: "$accountDetail.accessPermissions",
          gender: 1,
          location: 1,
          mailingAddress: 1,
          organizationAdded: 1,
          name: 1,
          createdAt: 1,
          updatedAt: 1,
          selectedTeam: 1,
        },
      },
    ]);
    getUser = getUser[0];
    if (getUser) {
      return sendResponse(
        res,
        true,
        200,
        "User profile fetch successfully.",
        getUser
      );
    } else return sendResponse(res, false, 404, "User not found.");
  } catch (error) {
    logger.error(`auth.controller.getUserProfileById: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User Delete Account
 * @method deleteUser
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.deleteUser = async (req, res, next) => {
  try {
    const id = req.query.id;
    const validation = await AccountModel.findById(req.user.id).lean();
    const getUser = await AccountModel.findById(id).lean();
    if (!getUser) {
      return sendResponse(res, false, 404, "User not found.");
    }
    if (!validation) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let organization = await OrganizationModel.findById(
      validation.organizationid
    );

    if (organization.createdBy.toString() == req.query.id) {
      return sendResponse(
        res,
        false,
        403,
        "Cannot delete organization creator."
      );
    }

    if (
      !validation.accessPermissions.includes("users") &&
      organization.createdBy.toString() !== req.user.id
    ) {
      return sendResponse(res, false, 403, "Not authorized to delete user.");
    }
    await UserOrganizationModel.deleteOne({
      userid: id,
      organizationid: validation.organizationid,
    });
    const getOrganizations = await UserOrganizationModel.find({
      userid: id,
    }).lean();
    if (getUser && getOrganizations.length < 1) {
      const deleteUser = await AccountModel.updateOne(
        { _id: id },
        {
          $set: {
            isDelete: true,
            email: getUser.email + getUser._id,
            phone: getUser.phone + getUser._id,
            status: "inactive",
          },
        }
      );
      if (deleteUser.modifiedCount == 1 && deleteUser.matchedCount == 1)
        return sendResponse(res, true, 200, "User deleted successfully.");
      else return sendResponse(res, false, 204, "User not deleted.");
    } else {
      await AccountModel.updateOne(
        { _id: id },
        {
          $set: {
            organizationid: getOrganizations[0].organizationid,
            status: getOrganizations[0].status,
            accessPermissions: getOrganizations[0].getOrganizations,
          },
        }
      );
      return sendResponse(res, true, 200, "User deleted successfully.");
    }
  } catch (error) {
    logger.error(`auth.controller.deleteUser: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User Profile Update
 * @method updateUserProfile
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.updateUserProfile = async (req, res, next) => {
  try {
    let id = req.user.id;

    if (req.body.userId) {
      id = req.body.userId;
    }

    if (req.body.role !== "programStaff") {
      if (!req.body?.firstName) {
        delete req.body.firstName;
      }
      if (!req.body?.lastName) {
        delete req.body.lastName;
      }
      let getUser = await ProfileModel.findOne({
        _id: id,
        isDelete: false,
      }).lean();
      if (getUser) {
        let condition = { _id: getUser?._id };
        let defaultProfile = await ProfileModel.findOneAndUpdate(
          { _id: id, isDelete: false },
          {
            $set: {
              ...req.body,
            },
          },
          { new: true }
        );
        let name = defaultProfile?.name ? defaultProfile?.name : getUser.name;
        let jwtPayload = {
          id: condition._id,
          name: name,
          email: req.user.email,
          phone: req.user.phone,
        };
        let token = await generateJwt(jwtPayload);
        if (defaultProfile) {
          return sendResponse(
            res,
            true,
            200,
            "User profile updated successfully.",
            {
              defaultProfile,
              token,
            }
          );
        }
      }
    }
    const updateUser = await AccountModel.findOneAndUpdate(
      {
        _id: req.user.id,
        isDelete: false,
      },
      {
        $set: {
          phoneVerified: req.body.phoneVerified,
        },
      },
      { new: true }
    );
    let updateProfile = await ProfileModel.findOne({
      _id: updateUser.defaultProfileId,
    });
    if (req.body?.loginType === "google") {
      updateProfile = await ProfileModel.findOneAndUpdate(
        { _id: updateUser.defaultProfile._id },
        {
          $set: {
            firstName: req.body?.firstName ? req.body?.firstName : "",
            lastName: req.body?.lastName ? req.body?.lastName : "",
          },
        },
        { new: true }
      );
    }
    if (!updateUser) {
      return sendResponse(res, false, 404, "User not found.");
    }
    let name = updateUser.name ? updateUser.name : updateProfile?.name;
    let jwtPayload = {
      id: updateUser._id,
      name: name,
      email: req.user.email,
      phone: req.user.phone,
    };
    if (updateUser.resetpass) {
      jwtPayload["seckey"] = updateUser.resetpass;
    }
    let token = await generateJwt(jwtPayload);
    if (updateUser) {
      return sendResponse(
        res,
        true,
        200,
        "User profile updated successfully.",
        {
          updateUser,
          token,
        }
      );
    }
    return sendResponse(res, false, 404, "User not found.");
  } catch (error) {
    logger.error(`auth.controller.updateUserProfile: internal error`, {
      error,
    });
    next(error);
  }
};
/**
 * Description: Save a new user into application
 * @param {name, email, password,status,accessPermissions} req
 * @param {*} res
 * @param {*} next
 */

exports.addUserWithPermissions = async (req, res, next) => {
  try {
    if (!req.body.accessPermissions.length > 0)
      return sendResponse(
        res,
        false,
        422,
        "Access permissions cannot be empty."
      );

    const constant = ["events", "staffing", "venues", "teams", "users"];
    const update = req.body.accessPermissions;
    const permissionsSequence = [];
    constant.forEach((item) => {
      update.includes(item) && permissionsSequence.push(item);
    });
    req.body.accessPermissions = permissionsSequence;
    const validation = await AccountModel.findOne({
      _id: req.user.id,
      isDelete: false,
    }).lean();
    if (!validation) {
      return sendResponse(res, false, 404, "User not found.");
    }
    const organization = await OrganizationModel.findOne({
      _id: validation.organizationid,
      isDeleted: false,
    });
    if (!organization) {
      return sendResponse(res, false, 404, "Organization not found.");
    }

    if (!validation.accessPermissions.includes("users")) {
      return sendResponse(res, false, 403, "Not authorized to add user.");
    }

    const existing = await AccountModel.findOne({
      email: req.body.email,
      isDelete: false,
    }).populate("defaultProfileId");
    if (existing) {
      const findUserOrganization = await UserOrganizationModel.findOne({
        userid: existing._id,
        organizationid: validation.organizationid,
      });
      if (findUserOrganization) {
        return sendResponse(
          res,
          false,
          400,
          "User already added for organization."
        );
      }
      await UserOrganizationModel.findOneAndUpdate(
        {
          userid: existing._id,
          organizationid: validation.organizationid,
        },
        {
          $set: {
            userid: existing._id,
            organizationid: validation.organizationid,
            accessPermissions: req.body.accessPermissions,
            status: "active",
          },
        },
        {
          upsert: true,
        }
      );
      if (!existing.organizationid) {
        await AccountModel.findOneAndUpdate(
          { _id: existing._id },
          {
            $set: {
              organizationid: validation.organizationid,
              accessPermissions: req.body.accessPermissions,
            },
          }
        );
      }

      existing.firstName = existing.defaultProfileId?.firstName
        ? existing.defaultProfileId?.firstName
        : req.body.firstName;
      let text = `<p>Hello ${existing.firstName.toUpperCase()}. You've been added to the All Ball Organization: ${organization.nameOfOrganization.toUpperCase()}. Visit ${
        process.env.FRONTEND_APP_URL
      }/sign-in to log in. To switch between different organizations, click on your profile in the top right. Under 'Switch Organizations', ${organization.nameOfOrganization.toUpperCase()} will now be available.`;
      await sendMailGmail(
        req.body.email,
        "All Ball League Admin Invitation",
        text
      );
      return sendResponse(res, true, 200, "User added successfully.", existing);
    }
    const newUser = new AccountModel({
      ...req.body,
      loginType: "email",
      organizationid: validation.organizationid,
    });
    const saveUser = await newUser.save();

    const saveProfile = await ProfileModel.create({
      accountId: saveUser._id,
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
    });

    const createdUser = await AccountModel.findOneAndUpdate(
      { _id: saveUser._id },
      {
        $set: {
          defaultProfileId: saveProfile._id,
        },
        $push: { profiles: saveProfile._id },
      },
      { new: true }
    );

    await UserOrganizationModel.findOneAndUpdate(
      {
        userid: createdUser._id,
        organizationid: validation.organizationid,
      },
      {
        $set: {
          userid: createdUser._id,
          organizationid: validation.organizationid,
          accessPermissions: req.body.accessPermissions,
          status: req.body.status,
        },
      },
      {
        upsert: true,
      }
    );
    // get Reset token
    let invitation = true;
    const resetToken = createdUser.getResetPasswordToken(invitation);
    await createdUser.save({ validateBeforeSave: false });

    const text = `<p>Hello ${req.body.firstName.toUpperCase()}. You've been invited to Organization ${organization.nameOfOrganization.toUpperCase()}. Click on the link to set your password. <br/> ${FRONTEND_APP_URL}/accept-web-invitations/${resetToken}</p>`;

    await sendMailGmail(
      req.body.email,
      "All Ball League Admin Invitation",
      text
    );

    return sendResponse(res, true, 200, "User added successfully.", saveUser);
  } catch (error) {
    logger.error(`auth.controller.addUserWithPermissions: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Get users from application depreceated api
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
exports.getUsersWithPermissions = async (req, res, next) => {
  try {
    let profileData = await ProfileModel.findOne({
      _id: req.user.id,
      isDelete: false,
    });
    let conditonId = profileData?.accountId;
    if (!profileData) {
      profileData = await AccountModel.findOne({
        _id: req.user.id,
        isDelete: false,
      });
      conditonId = profileData._id;
    }
    let user = await AccountModel.findOne({ _id: conditonId }).lean();
    let organizations = await UserOrganizationModel.find({
      organizationid: user.organizationid,
    });
    let userArr = [];
    for (let x of organizations) {
      if (user._id.toString() !== x.userid.toString()) {
        userArr.push(mongoose.Types.ObjectId(x.userid));
      }
    }

    const getUsers = await AccountModel.aggregate([
      {
        $match: {
          _id: { $in: userArr },
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "userorganizations",
          foreignField: "userid",
          localField: "_id",
          as: "result",
          pipeline: [
            {
              $match: {
                organizationid: user.organizationid,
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
        $lookup: {
          from: "profiles",
          localField: "defaultProfileId",
          foreignField: "_id",
          as: "profileData",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            {
              $project: {
                firstName: 1,
                lastName: 1,
                name: 1,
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
          firstName: {
            $ifNull: ["$profileData.firstName", "$firstName"],
          },
          lastName: {
            $ifNull: ["$profileData.lastName", "$lastName"],
          },
          name: {
            $ifNull: ["$profileData.name", "$name"],
          },
          email: 1,
          accessPermissions: "$result.accessPermissions",
          status: "$result.status",
          phone: 1,
        },
      },
    ]);
    if (getUsers) {
      return sendResponse(
        res,
        true,
        200,
        "Users fetch successfully.",
        getUsers
      );
    } else return sendResponse(res, false, 404, "User not found.");
  } catch (error) {
    logger.error(`auth.controller.getUsersWithPermissions: internal error`, {
      error,
    });
    next(error);
  }
};

exports.getMobAdmins = async (req, res, next) => {
  try {
    let user = await ProfileModel.findOne({
      $or: [{ _id: req.user.id }, { accountId: req.user.id }],
      isDelete: false,
    })
      .populate("accountId")
      .lean();
    let organizationid = user?.accountId.organizationid;
    let mobileAdmins = await MobileAdmin.aggregate([
      {
        $match: {
          organizationId: mongoose.Types.ObjectId(organizationid),
          isDeleted: false,
        },
      },
      // {
      //   $lookup: {
      //     from: "profiles",
      //     foreignField: "accountId",
      //     localField: "accountId",
      //     as: "profileData",
      //   },
      // },
      // {
      //   $unwind: {
      //     path: "$profileData",
      //   },
      // },
      // {
      //   $lookup: {
      //     from: "users",
      //     localField: "profileData.accountId",
      //     foreignField: "_id",
      //     as: "accountDetails",
      //   },
      // },
      {
        $project: {
          firstName: 1,
          lastName: 1,
          phone: 1,
        },
      },
    ]);
    if (mobileAdmins) {
      return sendResponse(
        res,
        true,
        200,
        "mobile admin fetch successfully.",
        mobileAdmins
      );
    } else return sendResponse(res, false, 404, "User not found.");
  } catch (error) {
    logger.error(`auth.controller.getMobAdmins: internal error`, {
      error,
    });
    next(error);
  }
};

exports.deleteMobAdmins = async (req, res, next) => {
  try {
    let { id } = req.params;
    let mobileAdmin = MobileAdmin.findOne({
      _id: id,
      isDeleted: false,
    });
    if (mobileAdmin) {
      await MobileAdmin.findOneAndUpdate({ _id: id }, { isDeleted: true });
      return sendResponse(res, true, 200, "mobile admin deleted successfully.");
    }
    return sendResponse(res, true, 404, "mobile admin not found.");
  } catch (error) {
    logger.error(`auth.controller.deleteMobAdmins: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User FCM token Update
 * @method updateFcmToken
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.updateFcmToken = async (req, res, next) => {
  try {
    const id = req.user.id; //
    const getUser = await ProfileModel.findOne({
      _id: id,
      isDelete: false,
    }).lean();

    if (getUser) {
      let fcmToken = req.body.fcmToken;
      if (fcmToken) {
        // added to remove multiple dublicate fcm token's
        await AccountModel.updateMany(
          { fcmToken: fcmToken },
          { $set: { fcmToken: "" } }
        );
      }

      let setParam = {
        fcmToken: fcmToken,
      };
      if (!req.body.loggedInAsRootUser) {
        setParam.deviceInfo = req.body.deviceInfo ? req.body.deviceInfo : {};
      }
      const updateUser = await AccountModel.updateOne(
        { _id: getUser.accountId, isDelete: false },
        {
          $set: setParam,
        }
      );
      if (updateUser.modifiedCount == 1 && updateUser.matchedCount == 1) {
        return sendResponse(
          res,
          true,
          200,
          "User fcm token updated successfully."
        );
      } else
        return sendResponse(res, false, 204, "User fcm token not updated.");
    } else return sendResponse(res, false, 404, "User id not found.");
  } catch (error) {
    logger.error(`auth.controller.updateFcmToken: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User timezone Update
 * @method updateUserTimezone
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.updateUserTimezone = async (req, res, next) => {
  try {
    let profile = await ProfileModel.findOne({
      _id: req.user.id,
      isDelete: false,
    }).select(["accountId"]);
    const getUser = await AccountModel.findOne({
      _id: profile.accountId,
      isDelete: false,
    }).lean();

    if (getUser) {
      const updateUser = await AccountModel.updateOne(
        { _id: profile.accountId },
        {
          $set: {
            timezone: req.body.timezone,
          },
        }
      );
      if (updateUser.modifiedCount == 1 && updateUser.matchedCount == 1) {
        return sendResponse(
          res,
          true,
          200,
          "User timezone updated successfully."
        );
      } else return sendResponse(res, false, 204, "User timezone not updated.");
    } else return sendResponse(res, false, 404, "User not found.");
  } catch (error) {
    logger.error(`auth.controller.updateUserTimezone: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Get Swap Profiles List
 * @method swapProfileList
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.swapProfileList = async (req, res, next) => {
  try {
    let getRootUser;
    if (req.query.requestFrom == "updateProfile") {
      if (req.query.invitationId && req.query.invitationId != "") {
        let getRootUser;
        getRootUser = await TeamRoleModel.aggregate([
          {
            $match: {
              _id: mongoose.Types.ObjectId(req.query.invitationId),
            },
          },
          {
            $lookup: {
              from: "teamroles",
              localField: "mobileNumber",
              foreignField: "mobileNumber",
              as: "pendingInvite",
              pipeline: [
                {
                  $match: {
                    status: "Pending",
                    isDeleted: false,
                  },
                },
              ],
            },
          },
          {
            $addFields: {
              pendingInviteCount: {
                $size: { $ifNull: ["$pendingInvite", []] },
              },
            },
          },
          {
            $project: {
              firstName: "$name",
              hasPendingInvites: {
                $cond: {
                  if: {
                    $gt: ["$pendingInviteCount", 0],
                  },
                  then: true,
                  else: false,
                },
              },
              phone: { $ifNull: ["$mobileNumber", ""] },
              lastName: { $ifNull: ["$lastName", ""] },
              profileImage: { $ifNull: ["$profileImage", ""] },
              name: "$name",
              hasTeams: { $ifNull: ["$hasTeams", false] },
              status: { $ifNull: ["$status", "active"] },
            },
          },
          {
            $sort: {
              phone: -1,
            },
          },
        ]);

        return sendResponse(
          res,
          true,
          200,
          "Users profiles fetched successfully.",
          getRootUser,
          getRootUser.length
        );
      }

      let getRootUser = await ProfileModel.findById(req.query.userId).populate([
        { path: "accountId", select: ["phone", "isDelete"] },
      ]);

      if (!getRootUser) {
        return sendResponse(res, true, 404, "User not found.");
      }

      if (getRootUser?.accountId?.isDelete) {
        return sendResponse(res, true, 404, "User not found.");
      }
      req.user.phone = getRootUser.accountId.phone;
    }

    getRootUser = await AccountModel.aggregate([
      {
        $match: {
          phone: req.user.phone,
          isDelete: false,
        },
      },
      {
        $lookup: {
          from: "profiles",
          localField: "_id",
          foreignField: "accountId",
          as: "profiles",
          pipeline: [
            {
              $match: {
                isDelete: false,
              },
            },
            {
              $project: {
                _id: 1,
                name: 1,
                firstName: 1,
                lastName: 1,
                profileImage: 1,
                status: 1,
                relatedProfile: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$profiles",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "phone",
          foreignField: "mobileNumber",
          as: "pendingInvite",
          pipeline: [
            {
              $match: {
                status: "Pending",
                isDeleted: false,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "teamroles",
          localField: "profiles._id",
          foreignField: "profileId",
          as: "myTeam",
          pipeline: [
            {
              $match: {
                status: "Accepted",
                isDeleted: false,
              },
            },
          ],
        },
      },
      {
        $addFields: {
          pendingInviteCount: {
            $size: {
              $ifNull: ["$pendingInvite", []],
            },
          },
          myTeamCount: {
            $size: {
              $ifNull: ["$myTeam", []],
            },
          },
        },
      },
      {
        $setWindowFields: {
          sortBy: { phone: -1 },
          output: {
            allKidProfiles: {
              $push: "$kidsProfile._id",
            },
          },
        },
      },
      {
        $project: {
          _id: "$profiles._id",
          name: "$profiles.name",
          firstName: "$profiles.firstName",
          lastName: "$profiles.lastName",
          profileImage: "$profiles.profileImage",
          zip: "$profiles.mailingAddress.zip",
          phone: {
            $cond: {
              if: {
                $eq: ["$defaultProfileId", "$profiles._id"],
              },
              then: "$phone",
              else: "",
            },
          },
          hasPendingInvites: {
            $cond: {
              if: {
                $gt: ["$pendingInviteCount", 0],
              },
              then: true,
              else: false,
            },
          },
          hasTeams: {
            $cond: {
              if: {
                $gt: ["$myTeamCount", 0],
              },
              then: true,
              else: false,
            },
          },
          status: 1,
          countryCode: 1,
        },
      },
    ]);
    let kidProfileDetails = [];
    if (
      getRootUser.length &&
      req.query.getMyChildProfiles &&
      req.query.getMyChildProfiles == "yes"
    ) {
      let kidsProfileIds = await ProfileModel.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(req.user.id),
          },
        },
        relatedProfileTeamRolesFilterStage({
          $ne: ["$$profile.relationship", "Guardian"],
        }),
        {
          $project: {
            relatedProfiles: 1,
          },
        },
      ]);

      if (kidsProfileIds[0].relatedProfiles.length) {
        let kidProfiles = [];
        for (let profile of kidsProfileIds[0].relatedProfiles) {
          kidProfiles.push(mongoose.Types.ObjectId(profile._id));
        }
        const pipeline = await getSwapProfilesPipelineFromProfileIds(
          kidProfiles,
          req.user.phone
        );
        kidProfileDetails = await ProfileModel.aggregate(pipeline);
      }
    }
    return sendResponse(
      res,
      true,
      200,
      "Users profiles fetched successfully.",
      [...getRootUser, ...kidProfileDetails],
      getRootUser.length
    );
  } catch (error) {
    logger.error(`auth.controller.swapProfileList: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Swap profile create new token for first time mobile app
 * @method initialSwapProfileToken
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.initialSwapProfileToken = async (req, res, next) => {
  try {
    const profileData = await ProfileModel.findOne({
      _id: req.query.userId,
      isDelete: false,
    });
    if (!profileData) {
      return sendResponse(res, false, 404, "Profile not found.");
    }
    const result = await AccountModel.findOne({
      _id: profileData.accountId,
      isDelete: false,
    }).lean();
    if (!result) return sendResponse(res, false, 404, "User not found.");

    const token = await generateJwt({
      id: profileData._id,
      name: profileData.name,
      phone: result.phone,
    });

    //update user timezone
    if (req.headers.timezone && req.headers.offset) {
      AccountModel.findOneAndUpdate(
        { _id: result._id },
        {
          $set: {
            timezone: {
              value: req.headers.timezone,
              offset: req.headers.offset,
            },
          },
        }
      );
    }
    return sendResponse(res, true, 200, "User updated token.", token);
  } catch (error) {
    logger.error(`auth.controller.initialSwapProfileToken: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Swap profile create new token for mobile app
 * @method swapProfileToken
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.swapProfileToken = async (req, res, next) => {
  try {
    const profile = await ProfileModel.findOne({
      _id: req.query.userId,
      isDelete: false,
    }).lean();
    if (!profile) return sendResponse(res, false, 404, "User not found.");

    //garry jack
    //updating login user fcm token to swap profile
    let loggedInProfile = await ProfileModel.findOne({
      _id: req.user.id,
      isDelete: false,
    });
    let getExistingFcmToken = await AccountModel.findOne({
      _id: loggedInProfile.accountId,
      isDelete: false,
    }).select(["fcmToken", "email", "phone"]);

    let fcmToken = getExistingFcmToken.fcmToken
      ? getExistingFcmToken.fcmToken
      : "";
    await AccountModel.findOneAndUpdate(
      { _id: profile.accountId },
      {
        $set: { fcmToken: fcmToken },
      },
      { new: true }
    );

    //after update token to swapped profile then remove from already login user
    await AccountModel.findOneAndUpdate(
      {
        _id: loggedInProfile.accountId,
      },
      {
        $set: { fcmToken: "" },
      },
      { new: true }
    );

    if (req.user.id && req.user.id != "") {
      let oldProfileData = await ProfileModel.findOne({
        _id: req.user.id,
        isDelete: false,
      })
        .lean()
        .select(["selectedTeam"]);

      let checkIfExistsInTeam = await TeamRoleModel.findOne({
        profileId: req.query.userId,
        teamId: oldProfileData.selectedTeam,
        status: "Accepted",
        isDeleted: false,
      });
      if (checkIfExistsInTeam) {
        await ProfileModel.updateOne(
          { _id: req.query.userId, isDelete: false },
          {
            $set: { selectedTeam: oldProfileData.selectedTeam },
          }
        );
      }
    }

    const token = await generateJwt({
      id: profile._id,
      name: profile.name,
      email: getExistingFcmToken.email,
      phone: getExistingFcmToken.phone,
      role: profile.role,
    });

    return sendResponse(res, true, 200, "User updated token.", token);
  } catch (error) {
    logger.error(`auth.controller.swapProfileToken: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Swap profile create new token for mobile app
 * @method loginWithUserId
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
// not being used by FE
exports.loginWithUserId = async (req, res, next) => {
  try {
    const profile = await AccountModel.findOne({
      _id: req.body.id,
      isDelete: false,
    }).lean();
    if (!profile) return sendResponse(res, false, 404, "User not found.");

    const token = await generateJwt({
      id: profile._id,
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      role: profile.role,
    });

    return sendResponse(res, true, 200, "User updated token.", token);
  } catch (error) {
    logger.error(`auth.controller.loginWithUserId: internal error`, {
      error,
    });
    next(error);
  }
};

//not used in Frontend
exports.updatePhoneNumber = async (req, res, next) => {
  try {
    let profile = await AccountModel.findOne({
      phone: req.body.phone,
      isDelete: false,
    })
      .select("phone")
      .lean();
    if (!profile) return sendResponse(res, false, 404, "User not found.");
    let { phone, _id } = profile;
    let text = phone.substring(phone.length - 3, 0);
    let updated = await generateOTP(text, _id);
    await TeamRoleModel.updateMany(
      { mobileNumber: phone },
      { $set: { mobileNumber: updated } }
    );
    return sendResponse(res, true, 200, "User updated phone.", updated);
  } catch (error) {
    logger.error(`auth.controller.updatePhoneNumber: internal error`, {
      error,
    });
    next(error);
  }
};

async function generateOTP(text, _id) {
  // Declare a digits variable
  // which stores all digits
  var digits = "0123456789";
  let OTP = "";
  for (let i = 0; i < 3; i++) {
    OTP += digits[Math.floor(Math.random() * 10)];
  }
  let updated = text + OTP;
  let update = await AccountModel.findOneAndUpdate(
    { _id: _id, phone: { $ne: text + OTP } },
    {
      $set: { phone: updated },
    }
  );
  if (!update) {
    generateOTP(text, _id);
  }
  return updated;
}

exports.unlinkFamilyMember = async (req, res, next) => {
  try {
    if (!req.query.removedUserID) {
      return sendResponse(
        res,
        false,
        422,
        "Member id required to remove profile."
      );
    }

    if (!req.query.userID) {
      return sendResponse(res, false, 422, "Main profile id required.");
    }

    if (req.query.apiCalledFrom == "teamInvite") {
      const pendingTeamRole = await TeamRoleModel.findById(
        req.query.removedUserID
      );
      if (!pendingTeamRole) {
        return sendResponse(res, false, 422, "Team role not found.");
      }

      const getMyChild = await ProfileModel.findById(req.query.userID).lean();

      if (!getMyChild) {
        return sendResponse(res, false, 422, "Main profile not found.");
      }
      const allRealProfiles = getMyChild.relatedProfile.map((r) => {
        if (r.relationship != "Guardian") {
          return r._id;
        }
      });

      const allRealProfilesThatMatchPhone = await ProfileModel.find({
        _id: { $in: allRealProfiles },
        isDelete: false,
      })
        .populate({
          path: "accountId",
          match: { phone: pendingTeamRole.mobileNumber }, // Filter based on phone number
        })
        .exec();

      const allRealProfileIdsThatMatchPhone = allRealProfilesThatMatchPhone.map(
        (profile) => {
          if (profile.accountId && profile.accountId != null) {
            return profile._id;
          }
        }
      );

      await ProfileModel.findOneAndUpdate(
        { _id: req.query.userID },
        {
          $pull: {
            relatedTeamRole: { _id: { $in: allRealProfileIdsThatMatchPhone } },
            relatedProfile: { _id: { $in: allRealProfileIdsThatMatchPhone } },
          },
        }
      );

      await ProfileModel.findOneAndUpdate(
        { _id: { $in: allRealProfileIdsThatMatchPhone } },
        {
          $pull: {
            relatedTeamRole: { _id: req.query.userID },
            relatedProfile: { _id: req.query.userID },
          },
        }
      );

      const allTeamRoles = getMyChild.relatedTeamRole.map((r) => {
        if (r.relationship != "Guardian") {
          return r._id;
        }
      });

      const allTeamRolesThatMatchPhone = await TeamRoleModel.find({
        _id: { $in: allTeamRoles },
        mobileNumber: pendingTeamRole.mobileNumber,
        isDeleted: false,
      });

      const allTeamRolesIdsThatMatchPhone = allTeamRolesThatMatchPhone.map(
        (role) => role._id
      );
      await ProfileModel.findOneAndUpdate(
        { _id: req.query.userID },
        {
          $pull: {
            relatedTeamRole: { _id: { $in: allTeamRolesIdsThatMatchPhone } },
            relatedProfile: { _id: { $in: allTeamRolesIdsThatMatchPhone } },
          },
        }
      );

      await TeamRoleModel.updateMany(
        { _id: { $in: allTeamRolesIdsThatMatchPhone } },
        {
          $pull: {
            relatedTeamRole: { _id: req.query.userID },
            relatedProfile: { _id: req.query.userID },
          },
        }
      );
      return sendResponse(res, true, 200, "Member unlinked successfully.");
    }

    let teamRoleId, linkedProfileId;
    linkedProfileId = req.query.removedUserID; //if profile exist then we are accepting profileId in removedUserID key
    let checkTeamRole = await TeamRoleModel.findOne({
      _id: req.query.removedUserID,
    });
    if (checkTeamRole) {
      (teamRoleId = req.query.removedUserID),
        (linkedProfileId = checkTeamRole.profileId);
    }

    //check if same profile is linked with different team roles
    let allTeamRolesIdsOfRemovedProfile = [];
    if (
      checkTeamRole &&
      checkTeamRole.profileId &&
      checkTeamRole.profileId != null &&
      checkTeamRole.profileId != undefined
    ) {
      let allTeamRolesOfRemovedProfile = await TeamRoleModel.find({
        profileId: checkTeamRole.profileId,
        isDeleted: false,
      });

      allTeamRolesIdsOfRemovedProfile = allTeamRolesOfRemovedProfile.map(
        (role) => role._id
      );
    }
    allTeamRolesIdsOfRemovedProfile.push(teamRoleId);
    // check removedUserID present in relatedProfile array field
    await ProfileModel.findOneAndUpdate(
      { _id: req.query.userID },
      {
        $pull: {
          relatedTeamRole: { _id: { $in: allTeamRolesIdsOfRemovedProfile } },
          relatedProfile: { _id: linkedProfileId },
        },
      }
    );

    let checkIfTeamRole = await TeamRoleModel.findOne({
      _id: req.query.userID,
    });
    let allTeamRoles = [];
    if (checkIfTeamRole) {
      await TeamRoleModel.findOneAndUpdate(
        { _id: req.query.userID },
        {
          $pull: {
            relatedTeamRole: { _id: teamRoleId },
            relatedProfile: { _id: linkedProfileId },
          },
        }
      );

      //push req.query.userID to allTeamRoles to remove teamrole ---we are getting teamrole id in userID
      allTeamRoles.push(req.query.userID);
    }

    let loggedInUserTeamRoles = await TeamRoleModel.find({
      profileId: req.query.userID,
    });
    for (let role of loggedInUserTeamRoles) {
      allTeamRoles.push(role._id);
    }
    // check UserID in removedUserID present in relatedProfile array field
    await ProfileModel.findOneAndUpdate(
      { _id: linkedProfileId },
      {
        $pull: {
          relatedTeamRole: { _id: { $in: allTeamRoles } },
          relatedProfile: { _id: req.query.userID },
        },
      }
    );

    let checkIfTeamRole1 = await TeamRoleModel.findById(teamRoleId);
    if (checkIfTeamRole1) {
      await TeamRoleModel.findOneAndUpdate(
        { _id: teamRoleId },
        {
          $pull: {
            relatedTeamRole: { _id: { $in: allTeamRoles } },
            relatedProfile: { _id: req.query.userID },
          },
        }
      );
    }

    return sendResponse(res, true, 200, "Member unlinked successfully.");
  } catch (error) {
    logger.error(`auth.controller.unlinkFamilyMember: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: User event calender status update
 * @method updateEventCalendarStatus
 * @param {id} req
 * @param {*} res
 * @param {*} next
 */
exports.updateEventCalendarStatus = async (req, res, next) => {
  try {
    const getUser = await ProfileModel.findOne({
      _id: req.user.id,
      isDelete: false,
    })
      .lean()
      .select(["_id"]);
    if (!getUser) return sendResponse(res, false, 204, "User not found.");

    let notificationTemplate = await NotificationTemplate.findOneAndUpdate(
      {
        notificationTitle: "Event calendar reminder",
        deliveryType: "inApp",
      },
      {
        notificationTitle: "Event calendar reminder",
        deliveryType: "inApp",
      },
      { upsert: true, new: true }
    );

    let notification = await Notification.findOneAndUpdate(
      {
        profileId: req.user.id,
        notificationTemplate: notificationTemplate._id,
      },
      {
        profileId: req.user.id,
        notificationTemplate: notificationTemplate._id,
        notificationStatus: req.body.eventsCalendarStatus,
        notificationTimestamp: new Date(),
      },
      { upsert: true, new: true }
    );
    if (notification) {
      return sendResponse(
        res,
        true,
        200,
        "User calendar status updated successfully."
      );
    } else
      return sendResponse(res, false, 204, "User calendar status not updated.");
  } catch (error) {
    logger.error(`auth.controller.updateEventCalendarStatus: internal error`, {
      error,
    });
    next(error);
  }
};

exports.switchOrganization = async (req, res, next) => {
  try {
    let switchOrganization = await UserOrganizationModel.findOne({
      userid: req.user.id,
      organizationid: req.params.organizationid,
    });

    if (!switchOrganization) {
      return sendResponse(res, false, 400, "User not added in organization.");
    }

    await AccountModel.findOneAndUpdate(
      { _id: req.user.id, isDelete: false },
      {
        $set: {
          organizationid: req.params.organizationid,
          accessPermissions: switchOrganization.accessPermissions,
        },
      }
    );
    return sendResponse(res, true, 200, "User organization switched.");
  } catch (error) {
    logger.error(`auth.controller.switchOrganization: internal error`, {
      error,
    });
    next(error);
  }
};

/**
 * Description: Login root user into application (by pass OTP)
 * @param {phone} req
 * @param {*} res
 * @param {*} next
 */
exports.loginRootUserByPassOTP = async (req, res, next) => {
  try {
    if (req.user.id) {
      let profile = await ProfileModel.findOne({
        _id: req.user.id,
        isDelete: false,
      })
        .select("accountId")
        .lean();
      if (!profile) {
        return sendResponse(res, false, 204, "User not found.");
      }
      let accountId = profile?.accountId;
      if (!accountId) {
        return sendResponse(
          res,
          false,
          204,
          "Profile is not associated with any account."
        );
      }
      let account = await AccountModel.findOne({
        _id: accountId,
        isDelete: false,
      })
        .select("isAdmin")
        .lean();
      if (!account) {
        return sendResponse(res, false, 204, "Account not found.");
      }
      if (!account?.isAdmin) {
        return sendResponse(
          res,
          false,
          401,
          "You are not authorized to access this."
        );
      }
    }

    if (!req.body.phone) {
      return sendResponse(res, false, 400, "Phone no is required.");
    }

    let pipeline = getRootUserPipeline(req.body.phone, {
      $gt: ["$pendingInviteCount", 0],
    });
    const getRootUser = await AccountModel.aggregate(pipeline);

    let account = await AccountModel.findOne({
      phone: req.body.phone,
      isDelete: false,
    }).select(["isAuthorised"]);

    //OTP bypass
    return sendResponse(res, true, 200, "Profiles fetched successfully.", {
      profiles: getRootUser.length > 0 ? getRootUser[0].profiles : [],
      isAuthorised: account ? account.isAuthorised : false,
    });
  } catch (error) {
    logger.error(`auth.controller.loginRootUserByPassOTP: internal error`, {
      error,
    });
    next(error);
  }
};

exports.deleteUserProfile = async (req, res, next) => {
  try {
    const id = req.query.id;
    if (!id) {
      return sendResponse(res, false, 422, "id is required");
    }

    let checkIfTeamRole = await TeamRoleModel.findById(id).select(["_id"]);
    if (checkIfTeamRole) {
      await TeamRoleModel.findByIdAndUpdate(id, {
        $set: {
          isDeleted: true,
        },
      });

      return sendResponse(res, true, 200, "Profile deleted successfully");
    }

    let profileData = await ProfileModel.findById(id)
      .lean()
      .select("accountId");

    if (profileData == null)
      return sendResponse(res, false, 404, "User not found.");

    const userData = await AccountModel.findOne({
      _id: profileData.accountId,
    }).lean();

    if (!userData) return sendResponse(res, false, 404, "User not found.");

    //check if any teamRoles exists for that profile
    let profileRoles = await TeamRoleModel.find({ profileId: id })
      .lean()
      .select(["_id"]);

    if (profileRoles.length > 0) {
      const profileRoleIds = profileRoles.map((role) => role._id);

      await TeamRoleModel.updateMany(
        { _id: { $in: profileRoleIds } },
        {
          $set: { isDeleted: true },
        }
      );
    }

    //check if profile connected to that account has only single profile if yes, that update phone and status
    let checkProfilesForAccountId = await ProfileModel.find({
      accountId: profileData.accountId,
      isDelete: false,
    })
      .lean()
      .select(["_id"]);

    if (
      checkProfilesForAccountId.length == 1 &&
      checkProfilesForAccountId[0]._id.toString() == id.toString()
    ) {
      await AccountModel.findByIdAndUpdate(profileData.accountId, {
        $set: {
          isDelete: true,
          phone: `${userData.phone}_${userData._id}`,
          status: "inactive",
        },
      });
    }

    //update profile status
    let updatedProfile = await ProfileModel.findByIdAndUpdate(id, {
      $set: { isDelete: true },
    });

    let updatedAccount = await AccountModel.findByIdAndUpdate(userData._id, {
      $pull: {
        profiles: id,
      },
    });

    //check if deleted profile is same as default profile
    if (userData.defaultProfileId?.toString() == id?.toString()) {
      //find another profile, and make that as a default profile
      let anotherProfile = await ProfileModel.findOne({
        accountId: userData._id,
        _id: { $ne: id },
        isDelete: false,
      });
      if (anotherProfile) {
        await AccountModel.findByIdAndUpdate(userData._id, {
          $set: {
            defaultProfileId: anotherProfile._id,
          },
        });
      }
    }

    if (updatedProfile && updatedAccount) {
      return sendResponse(res, true, 200, "Profile deleted successfully");
    } else {
      return sendResponse(
        res,
        false,
        422,
        "You don't have access to remove this profile"
      );
    }
  } catch (err) {
    logger.error(`auth.controller.deleteUserProfile: internal error`, {
      err,
    });
    next(err);
  }
};

exports.isRootEnabledUserExistsInTeam = async (req, res, next) => {
  try {
    const rootUser = req.query.isRootEnabled;
    let userId = req.user.id;
    if (!rootUser) {
      return sendResponse(res, false, 422, "isRootEnabled param is required");
    }
    if (rootUser !== true) {
      let ProfileData = await ProfileModel.findOne({
        _id: userId,
        isDelete: false,
      })
        .lean()
        .select(["selectedTeam"]);

      let checkIfExistsInTeam = await TeamRoleModel.findOne({
        profileId: userId,
        teamId: ProfileData.selectedTeam,
        status: "Accepted",
        isDeleted: false,
      });
      if (!checkIfExistsInTeam) {
        await ProfileModel.updateOne(
          { _id: userId, isDelete: false },
          {
            $set: { selectedTeam: "634e48d4c5dbb6dd91d01775" },
          }
        );
        return sendResponse(
          res,
          true,
          200,
          "Selected team updated for the user"
        );
      }
    } else {
      return sendResponse(res, true, 200, "Selected team exists for the user");
    }
  } catch (err) {
    logger.error(
      `auth.controller.isRootEnabledUserExistsInTeam: internal error`,
      {
        err,
      }
    );
    next(err);
  }
};

const checkDeletedOrganization = async (id) => {
  try {
    const user = await AccountModel.findById(id).select("organizationid");
    if (!user || !user.organizationid) {
      return;
    }
    const organization = await OrganizationModel.findOne({
      _id: user?.organizationid,
      isDeleted: false,
    }).select("_id");
    if (!organization) {
      let userOrganization = await UserOrganizationModel.aggregate([
        {
          $match: {
            userid: user._id,
            organizationid: { $ne: user?.organizationid },
          },
        },
        {
          $lookup: {
            from: "organizations",
            foreignField: "_id",
            localField: "organizationid",
            as: "organizations",
            pipeline: [
              {
                $match: {
                  isDeleted: false,
                },
              },
            ],
          },
        },
        {
          $unwind: "$organizations",
        },
      ]);
      if (userOrganization.length == 0) {
        await AccountModel.findOneAndUpdate(
          { _id: id },
          { $unset: { organizationid: "" } }
        );
      } else {
        await AccountModel.findOneAndUpdate(
          { _id: id },
          { $set: { organizationid: userOrganization[0].organizationid } }
        );
      }
      return;
    }
    return;
  } catch (error) {
    logger.error(`auth.controller.checkDeletedOrganization: internal error`, {
      error,
    });
  }
};

exports.addMobAdmin = async (req, res, next) => {
  try {
    let mobAdminFind = await MobileAdmin.findOne({
      organizationId: req.body.organizationId,
      phone: req.body.phone,
      isDeleted: false,
    });
    //If mobAdmin not exist then register them
    if (!mobAdminFind) {
      await MobileAdmin.create({
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        phone: req.body.phone,
        createdBy: req.user.id,
        organizationId: req.body.organizationId,
      });
    } else {
      return sendResponse(res, true, 422, "Mobile admin already added.");
    }
    return sendResponse(res, true, 200, "Mobile admin added successfully.");
  } catch (err) {
    logger.error(`auth.controller.addMobAdmin: internal error`, {
      err,
    });
    next(err);
  }
};

exports.updateUserPreferences = async (req, res, next) => {
  try {
    let user = await AccountModel.findOne({
      phone: req.validated.phone,
      isDelete: false,
    }).select("_id");
    if (!user) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let updateObj = {
      "pushNotificationSetting.scheduledGameUpdates": req.validated
        .scheduledGameUpdates
        ? req.validated.scheduledGameUpdates
        : false,
    };
    await AccountModel.findByIdAndUpdate(user._id, {
      $set: updateObj,
    });
    return sendResponse(res, true, 200, "User setting updated successfully.");
  } catch (err) {
    logger.error(`auth.controller.updateUserPreferences: internal error`, {
      err,
    });
    next(err);
  }
};
