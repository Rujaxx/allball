const express = require("express");
const router = express.Router();
const courtController = require("../modules/court/court.controller");

const {
  addCourtValidation,
  updateCourtValidation,
  getCourtAvailabilityValidation,
  updateCourtAvailabilityValidation,
  getCourtValidation,
  updateSingleCourtAvailabilityValidation,
} = require("../validationSchema/court-schema");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.post(
  "/addCourt",
  authenticated,
  addCourtValidation,
  courtController.addCourt
);
router.get("/getAllCourts", authenticated, courtController.getCourts);
router.get("/searchCourts", authenticated, courtController.searchCourts);

router.get(
  "/getCourtAvailabilityByVenueId",
  authenticated,
  getCourtAvailabilityValidation,
  courtController.getCourtAvailabilityByVenueId
);
router.get(
  "/getCourtById/:id",
  authenticated,
  getCourtValidation,
  courtController.getCourtById
);

router.post(
  "/getCourtsByVenue",
  authenticated,
  courtController.getCourtsByVenue
);

router.post("/deleteCourt/:id", authenticated, courtController.deleteCourt);
router.post(
  "/updateCourt/:id",
  authenticated,
  updateCourtValidation,
  courtController.updateCourt
);
router.post(
  "/updateSingleCourtAvailability/:id",
  authenticated,
  updateSingleCourtAvailabilityValidation,
  courtController.updateSingleCourtAvailability
);
router.post(
  "/updateCourtAvailability/:id",
  authenticated,
  updateCourtAvailabilityValidation,
  courtController.updateCourtAvailabilityByVenueId
);

router.get(
  "/getCourtsByEvent",
  authenticated,
  courtController.getCourtsByEvent
);

router.post("/courtgamescheck", authenticated, courtController.courtGamesCheck);

router.post(
  "/deletegamesoncourt",
  authenticated,
  courtController.deleteGamesOnCourt
);

module.exports = router;
