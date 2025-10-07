const express = require("express");
const router = express.Router();
const venueController = require("../modules/venue/venue.controller");

const {
  addVenueValidation,
  updateVenueValidation,
  getVenueValidation,
} = require("../validationSchema/venue-schema");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.post(
  "/addVenue",
  authenticated,
  addVenueValidation,
  venueController.addVenue
);
router.get("/getAllVenues", authenticated, venueController.getVenues);
router.get("/exports", authenticated, venueController.exportsVenues);
router.get("/searchVenue", authenticated, venueController.searchVenue);
router.get(
  "/getVenueById/:id",
  authenticated,
  getVenueValidation,
  venueController.getVenueById
);
router.get(
  "/getCourtsByvenueId",
  authenticated,
  venueController.getCourtsByvenueId
);
router.post("/deleteVenue/:id", authenticated, venueController.deleteVenue);
router.post(
  "/updateVenue/:id",
  authenticated,
  updateVenueValidation,
  venueController.updateVenue
);

// add and remove venues from favorite list of Organization
router.post(
  "/addFavoriteVenue",
  authenticated,
  venueController.addFavoriteVenue
);
router.delete(
  "/removeFavoriteVenueFromOrg/:id",
  authenticated,
  venueController.removeFavoriteVenueFromOrg
);
router.post(
  "/getVenuesByPostMethood",
  authenticated,
  venueController.getVenuesByPostMethood
);
router.get(
  "/web/getVenuesByEventIds",
  authenticated,
  venueController.getVenuesByEventId
);
router.post(
  "/getAllVenues",
  authenticated,
  venueController.getAllVenues
);

module.exports = router;
