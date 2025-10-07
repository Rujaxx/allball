const express = require("express");
const router = express.Router();
const scheduleController = require("../modules/schedule/schedule.controller");
const {
  getScheduleValidation,
  updateStaffSchedule,
} = require("../validationSchema/schedule-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");

router
  .route("/")
  .post(authenticated, scheduleController.createStaffSchedule)
  .get(authenticated, scheduleController.getAllSchedules);
router.get(
  "/bystaff/:userId",
  authenticated,
  scheduleController.getScheduleByStaffId
);
//// for mobile app
router.get(
  "/bystaff",
  authenticated,
  scheduleController.getMobileScheduleByStaffId
);
router
  .route("/updateStaff/schedule")
  .put(
    authenticated,
    updateStaffSchedule,
    scheduleController.updateStaffSchedule
  )
  .get(
    authenticated,
    getScheduleValidation,
    scheduleController.getSingleScheduleId
  );

module.exports = router;
