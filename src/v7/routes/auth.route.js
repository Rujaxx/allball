const express = require("express");
const router = express.Router();
const authController = require("../modules/userAuth/auth.controller");
const {
  loginValidation,
  registerValidation,
  refreshTokenValidation,
  changePasswordValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  confirmPhoneValidation,
  phoneValidation,
  updateValidation,
  saveUserPermissionValidation,
  newProfileValidation,
  addProfileUsingPhoneValidation,
  sendSmsToGuardianValidation,
  updateAuthoriseForUserValidation,
  addMobileAdminValidation,
  deleteMobileAdminValidation,
  updateUserPreferencesValidation,
} = require("../validationSchema/auth-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.post("/register", registerValidation, authController.register);
router.post(
  "/registerMobile",

  // registerMobileValidation,
  authController.registerMobileApp
);

router.post("/login", loginValidation, authController.login);
router.post("/token", refreshTokenValidation, authController.refreshToken);
router.post(
  "/changePassword",
  changePasswordValidation,
  authenticated,
  authController.changePassword
);
router.post(
  "/forgotPassword",
  forgotPasswordValidation,
  authController.forgotPassword
);
router.post(
  "/resetPassword/:token",
  resetPasswordValidation,
  authController.resetPassword
);

router.post("/verifyPhone", phoneValidation, authController.verifyPhone);

router.post(
  "/confirmPhone",
  confirmPhoneValidation,
  authController.confirmPhone
);

router.get("/getGaurdianDetails", authController.getGuardianChildDetails);

router.post(
  "/sendSmsToGuardian",
  sendSmsToGuardianValidation,
  authController.sendSmsToGuardian
);

router.put(
  "/updateAuthoriseForUser",
  updateAuthoriseForUserValidation,
  authController.updateAuthorizeForUser
);

router.post(
  "/addUserWithPermissions",
  authenticated,
  saveUserPermissionValidation,
  authController.addUserWithPermissions
);
router.get("/getUserProfile", authenticated, authController.getUserProfile);
router.post(
  "/loginRootUserByPassOTP",
  authenticated,
  authController.loginRootUserByPassOTP
);
router.get(
  "/getUserProfileById/:id",
  authenticated,
  authController.getUserProfileById
);
router.get(
  "/getUsersWithPermissions",
  authenticated,
  authController.getUsersWithPermissions
);
router.get("/swapProfileList", authenticated, authController.swapProfileList);
router.get("/swapProfileToken", authenticated, authController.swapProfileToken);
router.get("/initialSwapProfileToken", authController.initialSwapProfileToken); // same API without token
router.put(
  "/updateUserProfile",
  authenticated,
  updateValidation,
  authController.updateUserProfile
);
router.post(
  "/addUserProfile",
  authenticated,
  newProfileValidation,
  authController.addNewProfile
);
router.post(
  "/addProfileUsingPhone",
  addProfileUsingPhoneValidation,
  authController.addProfileUsingPhone
);
router.delete("/deleteUser", authenticated, authController.deleteUser);
router.put("/updateFcmToken", authenticated, authController.updateFcmToken);
router.put(
  "/updateUserTimezone",
  authenticated,
  authController.updateUserTimezone
);
router.post("/loginwithid", authController.loginWithUserId);
router.post("/updatePhoneNumber", authController.updatePhoneNumber);

router.put("/unlinkMember", authController.unlinkFamilyMember);
router.put(
  "/updateUserEventCalenderStatus",
  authenticated,
  authController.updateEventCalendarStatus
);

router.put(
  "/switchorganization/:organizationid",
  authenticated,
  authController.switchOrganization
);

router.delete(
  "/deleteUserProfile",
  authenticated,
  authController.deleteUserProfile
);

router.put(
  "/isRootEnabled",
  authenticated,
  authController.isRootEnabledUserExistsInTeam
);

// Add Mobile Admin Section to the "Users" page
router.post(
  "/addMobileAdmin",
  authenticated,
  addMobileAdminValidation,
  authController.addMobAdmin
);

// Delete Mobile Admin Section to the "Users" page
router.delete(
  "/deleteMobileAdmin/:id",
  authenticated,
  deleteMobileAdminValidation,
  authController.deleteMobAdmins
);

// get Mobile Admins Section to the "Users" page
router.get("/getMobileAdmins", authenticated, authController.getMobAdmins);

router.put(
  "/updateUserPreferences",
  authenticated,
  updateUserPreferencesValidation,
  authController.updateUserPreferences
);
module.exports = router;
