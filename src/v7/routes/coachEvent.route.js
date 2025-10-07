const express = require("express");
const router = express.Router();
const coachEventController = require("../modules/coachEvent/coachEvent.controller");
const {
  createCoachEventValidation,
  updateCoachEventValidation,
  createBulkCoachEventValidation,
  acceptEventValidation,
  declineEventValidation,
  updateNotesValidation,
  sendPnEventRsvpValidation,
} = require("../validationSchema/coachEvent-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.post(
  "/createEventInvites",
  authenticated,
  coachEventController.createEvents
);
router.post(
  "/addEvent",
  authenticated,
  createCoachEventValidation,
  coachEventController.createCoachEvent
);

router.post(
  "/addBulkEvent",
  authenticated,
  createBulkCoachEventValidation,
  coachEventController.createBulkCoachEvent
);
router
  .route("/getAllEvents")
  .get(authenticated, coachEventController.getAllCoachEvents)
  .post(authenticated, coachEventController.getScheduleList);

router.get(
  "/getEventsOfGivenIds",
  authenticated,
  coachEventController.getEventsOfGivenIds
);

router.get(
  "/getAllGameEvents",
  authenticated,
  coachEventController.getAllGameEvents
);

router.get(
  "/getGameRules",
  authenticated,
  coachEventController.getCoachGameRules
);
router.get(
  "/getHomePageDetails",
  authenticated,
  coachEventController.getHomePageDetails
);
router.get(
  "/getEventById",
  authenticated,
  coachEventController.getCoachEventById
);

router.put(
  "/updateEventNotes",
  authenticated,
  updateNotesValidation,
  coachEventController.updateEventNotes
);

router.put(
  "/updateEvent/:id",
  authenticated,
  updateCoachEventValidation,
  coachEventController.updateCoachEvent
);
router.delete(
  "/deleteEvent/:id",
  authenticated,
  coachEventController.deleteCoachEvent
);
router.put(
  "/acceptCoachEvent",
  authenticated,
  acceptEventValidation,
  coachEventController.acceptCoachEvent
);
router.put(
  "/rejectCoachEvent",
  authenticated,
  declineEventValidation,
  coachEventController.rejectCoachEvent
);
router.put(
  "/respondToCoachEvent",
  authenticated,
  coachEventController.respondToCoachEvents
);

router.put(
  "/undoCoachEventStatus",
  authenticated,
  coachEventController.undoCoachEventStatus
);

//api to delete all type of event created from mobile app "practice", "game", "activity"
router.delete(
  "/deleteCoachEvent",
  authenticated,
  coachEventController.deleteCoachCreatedEvent
);

//get all type of event/game for calender
router.get("/getMyGames", authenticated, coachEventController.getMyGames);

// get user profiles with team id filter to do rsvp for players & guardians
router.get(
  "/getUserProfilesForRsvp",
  authenticated,
  coachEventController.getUserProfilesForRsvp
);

// send pns to all pending rsvp members
router.post(
  "/sendPnToPendingRsvpMembers",
  authenticated,
  sendPnEventRsvpValidation,
  coachEventController.sendPnToPendingRsvpMembers
);

router.post(
  "/checkIfEventExists",
  authenticated,
  coachEventController.checkIfEventExistsForTeam
);

module.exports = router;
