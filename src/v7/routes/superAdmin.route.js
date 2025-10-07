const express = require("express");
const router = express.Router();
const superAdminAuthController = require("../modules/superAdmin/superAdminController");
const venueController = require("../modules/venue/venue.controller");
const courtController = require("../modules/court/court.controller");

const {
  adminLoginValidation,
  addSupportContentValidation,
  updateSupportContentValidation,
} = require("../validationSchema/superAdminLogin-schema");

const {
  adminAuthenticated,
} = require("../middlewares/authenticated.middleware");
const {
  registerValidation,
  updateValidation,
} = require("../validationSchema/auth-schema");
const {
  addVenueValidation,
  getVenueValidation,
  updateVenueValidation,
} = require("../validationSchema/venue-schema");
const { addCourtValidation } = require("../validationSchema/court-schema");

router.post(
  "/login",
  adminLoginValidation,
  superAdminAuthController.adminLogin
);
router.get(
  "/dashboard",
  adminAuthenticated,
  superAdminAuthController.dashboard
);
router.get("/getUsers", adminAuthenticated, superAdminAuthController.getUsers);
router.get(
  "/getUsers/roles",
  adminAuthenticated,
  superAdminAuthController.getUsersRoles
);
router.post(
  "/user/add",
  adminAuthenticated,
  registerValidation,
  superAdminAuthController.addUser
);
router.get(
  "/user/:id",
  adminAuthenticated,
  superAdminAuthController.getUserById
);
router.delete(
  "/user/delete/:id",
  adminAuthenticated,
  superAdminAuthController.deleteProfile
);
router.put(
  "/user/update/:id",
  adminAuthenticated,
  updateValidation,
  superAdminAuthController.updateProfile
);
router.put(
  "/user/status/:id",
  adminAuthenticated,
  superAdminAuthController.changeStatus
);

//venue module
router.post(
  "/addVenue",
  adminAuthenticated,
  addVenueValidation,
  superAdminAuthController.addVenue
);
router.get(
  "/getAllVenues",
  adminAuthenticated,
  superAdminAuthController.getVenues
);
router.get("/searchVenue", adminAuthenticated, venueController.searchVenue);
router.get(
  "/getVenueById/:id",
  adminAuthenticated,
  getVenueValidation,
  venueController.getVenueById
);
router.post(
  "/deleteVenue/:id",
  adminAuthenticated,
  venueController.deleteVenue
);
router.post(
  "/updateVenue/:id",
  adminAuthenticated,
  updateVenueValidation,
  venueController.updateVenue
);

router.post(
  "/court/add",
  adminAuthenticated,
  addCourtValidation,
  courtController.addCourt
);
router.get("/court/:id", adminAuthenticated, courtController.getCourtById);
router.put(
  "/court/update/:id",
  adminAuthenticated,
  courtController.updateCourt
);
router.delete(
  "/court/delete/:id",
  adminAuthenticated,
  courtController.deleteCourt
);

router.get("/courts", adminAuthenticated, courtController.getCourts);

router.get(
  "/activeTeams",
  adminAuthenticated,
  superAdminAuthController.activeTeams
);

router.get(
  "/getTeamsCountsForAdmin",
  adminAuthenticated,
  superAdminAuthController.getTeamsCountsForAdmin
);

router.post(
  "/supportContent/add",
  adminAuthenticated,
  addSupportContentValidation,
  superAdminAuthController.addContent
);

router.put(
  "/supportContent/update/:id",
  adminAuthenticated,
  updateSupportContentValidation,
  superAdminAuthController.updateContent
);

router.get(
  "/supportContent/getAllContent",
  adminAuthenticated,
  superAdminAuthController.getAllContent
);

router.get(
  "/supportContent/getContentBySlug/:slug",
  superAdminAuthController.getContentBySlug
);

router.delete(
  "/supportContent/delete/:id",
  adminAuthenticated,
  superAdminAuthController.deleteContentById
);

module.exports = router;
