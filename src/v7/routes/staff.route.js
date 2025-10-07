const express = require("express");
const router = express.Router();
const refereeController = require("../modules/staff/staff.controller");
const {
  getRefereeValidation,
  createPaymentOverride,
  sendInvitationValidation,
  updatePaymentOverride,
} = require("../validationSchema/referee-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.get("/gamePayList", authenticated, refereeController.getGamePayList);
router.get("/", authenticated, refereeController.getAllReferees);
router.get(
  "/searchGameStaff",
  authenticated,
  refereeController.searchGameStaff
);
router.get("/counts", authenticated, refereeController.getStaffCounts);
router.get(
  "/gameDetails",
  authenticated,
  refereeController.getStaffGameDetails
);
//myShifts
router.get("/myShifts", authenticated, refereeController.getStaffGames);

router.get("/getAllShifts", authenticated, refereeController.getAllShifts);
router.get("/getShiftDetails", authenticated, refereeController.shiftDetails);

router.post(
  "/checkIfUnavailabilityExist",
  authenticated,
  refereeController.checkIfUnavailabilityExist
);

router.get(
  "/payList",
  authenticated,
  // authorize(roles.programStaff, roles.admin),
  refereeController.getStaffPayList
);
router.put(
  "/updateStafflevel",
  authenticated,
  // authorize(roles.programStaff, roles.admin),
  refereeController.updateStafflevel
);
router.post(
  "/inviteReferee",
  authenticated,
  sendInvitationValidation,
  refereeController.inviteGameStaff
);
router.post(
  "/inviteRefereetoevent/:id",
  authenticated,
  refereeController.inviteStaffForEvent
);
router
  .route("/paymentoverrides")
  .post(
    authenticated,
    createPaymentOverride,
    refereeController.createPaymentOverride
  )
  .get(authenticated, refereeController.getAllPaymentOverrirde);

router.delete(
  "/deletePaymentoverrides/:id",
  authenticated,
  refereeController.deletePaymentOveride
);
router.get(
  "/paymentoverrides/bystaff/:staffId",
  authenticated,
  refereeController.getPaymentOverrideByStaffId
);
router
  .route("/paymentoverrides/:id")
  .put(
    authenticated,
    updatePaymentOverride,
    refereeController.updatePaymentOverride
  )
  .get(authenticated, refereeController.getSinglePaymentOverrirdeId);
router
  .route("/staffbyevent/:id")
  .get(
    authenticated,
    getRefereeValidation,
    refereeController.getStaffByEventId
  );

router.put(
  "/updateStaffPay/:staffId",
  authenticated,
  refereeController.updateStaffGamePay
);

// get staff shift RSVPs
router.get("/getStaffShifts", authenticated, refereeController.getStaffShifts);

router.get(
  "/:id",
  authenticated,
  getRefereeValidation,
  refereeController.getReferee
);

//registere referee to event
router.post(
  "/registerGameStaff",
  authenticated,
  refereeController.registerReferee
);

router.put("/acceptShift", authenticated, refereeController.acceptShift);

router.put("/declinedShift", authenticated, refereeController.declinedShift);
router.put(
  "/declinedGameStaff/eventInvite",
  authenticated,
  refereeController.declineEventInvite
);

router.put("/myShifts/accept", authenticated, refereeController.acceptMyShift);
router.put(
  "/myShifts/declined",
  authenticated,
  refereeController.declinedMyShift
);

// hired status for staff
router.post("/hiredStatus", authenticated, refereeController.hiredStatus);

router.post(
  "/inviteStaffToOrgAndEvent",
  authenticated,
  refereeController.inviteStaffToOrgAndEvent
);

// bell reminder api for event invited staff but user has not accepted or decliend the invite
router.post("/bellReminder", authenticated, refereeController.bellReminder);

// Creates a new staffshift record
router.post("/createShift", authenticated, refereeController.createStaffShift);

// Creates multiple staffshift records
router.post(
  "/createBulkShifts",
  authenticated,
  refereeController.createBulkStaffShifts
);

// Returns all staffshift records for a given event with optional filters for staff Id
router.post(
  "/getShiftsByEvent",
  authenticated,
  refereeController.getStaffShiftsByEvent
);

// Assigns a staff member to an existing shift
router.post("/assignShift", authenticated, refereeController.assignStaffShift);

// Unassigns a staff member from an existing shift
router.post(
  "/unassignShift",
  authenticated,
  refereeController.unassignStaffShift
);

// Changes the start and end times of an existing shift
router.post(
  "/updateShiftTimes",
  authenticated,
  refereeController.updateStaffShiftTimes
);

// Marks an existing shift as deleted
router.post("/deleteShift", authenticated, refereeController.deleteStaffShift);

// Returns shift RSVPs by one or more criteria
router.post(
  "/getShiftRSVPs",
  authenticated,
  refereeController.getStaffShiftRsvps
);

// Update shift RSVP
router.post(
  "/updateShiftRSVP",
  authenticated,
  refereeController.updateStaffShiftRsvp
);

// save staff shift RSVPs
router.post(
  "/saveStaffShifts",
  authenticated,
  refereeController.saveStaffShifts
);

// get staff registered to event
router.post("/getEventStaff", authenticated, refereeController.getEventStaff);

// update custom staff shift RSVPs
router.post(
  "/updateStaffCustomRsvps",
  authenticated,
  refereeController.updateStaffCustomRsvps
);

module.exports = router;
