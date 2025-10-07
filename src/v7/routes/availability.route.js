const express = require("express");
const router = express.Router();
const availabilityController = require("../modules/availability/availability.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

router
  .route("/")
  .post(authenticated, availabilityController.createStaffAvailability)
  .get(authenticated, availabilityController.getAllAvailability);
router.get(
  "/bystaff/:userId",
  authenticated,
  availabilityController.getAvailabilityByStaffId
);
//// for mobile app
router.get(
  "/bystaff",
  authenticated,
  availabilityController.getMobileAvailabilityByStaffId
);
router.put(
  "/update",
  authenticated,
  availabilityController.updateStaffAvailability
);

router.get(
  "/getAvailabilityById",
  authenticated,
  availabilityController.getAvailabilityById
);

router.delete(
  "/deleteAvailabilityById",
  authenticated,
  availabilityController.deleteAvailabilityById
);

module.exports = router;
