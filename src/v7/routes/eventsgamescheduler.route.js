const express = require("express");
const router = express.Router();
const gameScheduleController = require("../modules/schedulegames/schedulegames.controller");
const restrictionStatusController = require("../modules/schedulegames/restrictionmodule/restrictionStatus.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");
const {
  validateIdBody,
  validateIdParam,
} = require("../../common/middlewares/validateId.middleware");
const {
  validateSchema,
} = require("../../common/middlewares/schema.middleware");
const {
  createPlaceholderSchema,
  scheduleGamesValidation,
  getScheduleGamesValidation,
  getScheduleGamescountByEvent,
  staffGamesValidation,
  getScheduleGamesdetailsById,
  removeStaff,
  updateRestrictionStatus,
  autofillStaffGamesScheduleValidation,
  updateTimings,
  updatescheduleGamesValidation,
  eventIdValidation,
  updateRestrictionStatusNew,
} = require("../validationSchema/schedule-game");

// Game scheduler Post Api (Drag & Drop)
router.post(
  "/web/schedulegame/:event",
  authenticated,
  scheduleGamesValidation,
  gameScheduleController.schedulegame
);

// Get all scheduled Games of event (Drag & Drop)
router.get(
  "/web/schedulegameByDate/:event/:startDate/:endDate",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.getSchedulegameByDate
);

// Get scheduled games count for team grouped by division getScheduleCountDivisionWise
router.get(
  "/web/schedulegame/groupbydivision/:event",
  authenticated,
  getScheduleGamescountByEvent,
  gameScheduleController.getScheduleCountDivisionWise
);

// Get scheduled games list
router.get(
  "/web/schedulegame/getlist/:event",
  authenticated,
  getScheduleGamescountByEvent,
  gameScheduleController.getGameListing
);

// Get values for games filters for a given date
router.get(
  "/schedulegame/getGameFiltersForDate/:event",
  authenticated,
  gameScheduleController.getGameFiltersForDate
);

// delete/unschedule scheduled games list
router.delete(
  "/web/schedulegame/unscheduleall/:event/:startDate/:endDate",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.unscheduleAllByEvent
);

// Get all games available to publish
router.get(
  "/web/schedulegame/getPublishableGames/:event",
  authenticated,
  gameScheduleController.getPublishableGamesByEvent
);

// Publish all event games
router.put(
  "/web/schedulegame/publish/:event/:startDate/:endDate",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.publishScheduleByEventId
);

// Publish a specific list of games
router.post(
  "/web/schedulegame/publishGames/:eventId",
  authenticated,
  gameScheduleController.publishScheduleByGameId
);

// staff list
router.get(
  "/web/schedulegame/staff/:eventId",
  authenticated,
  validateIdParam("eventId"),
  gameScheduleController.registeredStaffList
);
router.get(
  "/web/schedulegame/staffById",
  authenticated,
  gameScheduleController.registeredStaffListById
);
// addd staff
router.post(
  "/web/schedulegame/staff/assign/:staffid",
  authenticated,
  staffGamesValidation,
  gameScheduleController.addStaffToGame
);

// remove staff
router.delete(
  "/web/schedulegame/staff/remove/:staffrequirementid/:staffid",
  authenticated,
  removeStaff,
  gameScheduleController.removeStaffFromGame
);

// update timings staff
router.put(
  "/web/schedulegame/staff/updatetime/:staffrequirementid",
  authenticated,
  updateTimings,
  gameScheduleController.updateStaffTimes
);
// get staff
router.get(
  "/web/schedulegame/staff/retain/:event/:courtid/:date",
  authenticated,
  gameScheduleController.getStaffOfGame
);

// get staff counts
router.get(
  "/web/schedulegame/staff/retain/list/:event/:startDate/:endDate",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.retainCounts
);

// schedule games
router.post(
  "/web/schedulegame/autoschedule/:event/:startDate/:endDate",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.scheduleAll
);

// get scheduled game details
router.get(
  "/web/schedulegame/gamedetails/:scheduleid",
  authenticated,
  getScheduleGamesdetailsById,
  gameScheduleController.getSchedulegameDetails
);

router.put(
  "/web/schedulegame/updateoverridestatus",
  authenticated,
  updateRestrictionStatusNew,
  restrictionStatusController.updateRestrictionStatus
);

router.put(
  "/web/schedulegame/updateoverridestatus/:restrictionstatusid",
  authenticated,
  updateRestrictionStatus,
  restrictionStatusController.updateRestrictionStatus
);

router.put(
  "/web/schedulegame/updatestaffrequirements/:staffrequirementid",
  authenticated,
  gameScheduleController.updateStaffCounts
);
//authorize('admin', roles.programStaff),

// delete/Scheduled games by pair Id
router.delete(
  "/web/unschedulePairById/:pairid",
  authenticated,
  gameScheduleController.deleteScheduleMatch
);

// autofill staff
router.post(
  "/web/schedulegame/autoFillStaff/:event/:startDate/:endDate",
  authenticated,
  autofillStaffGamesScheduleValidation,
  gameScheduleController.autoFillStaff
);

router.put(
  "/web/schedulegame/updategamescore/:gameid",
  authenticated,
  gameScheduleController.updateGameScores
);

// game with grid colors
router.get(
  "/web/schedulegame/colored/:event/:startDate/:endDate/:home/:away",
  authenticated,
  getScheduleGamesValidation,
  gameScheduleController.getSchedulegameColors
);

router.put(
  "/web/schedulegame/updateTeamCoachNoteFromGrid",
  authenticated,
  gameScheduleController.updateTeamCoachNoteFromGrid
);

// Update single game
router.put(
  "/web/schedulegame/updategame/:scheduleid",
  authenticated,
  updatescheduleGamesValidation,
  gameScheduleController.updateSchedulegame
);

// Game scheduler Post Api (swap)
router.post(
  "/web/swapSchedulegames/:event",
  authenticated,
  // scheduleGamesValidation,
  gameScheduleController.swapSchedulegames
);

router.put(
  "/web/schedulegame/updateGridCellColor",
  authenticated,
  gameScheduleController.updateSchedulingGridColor
);

// Game scheduler cancel
router.put(
  "/web/schedulegame/canceldraftchanges/:eventid",
  authenticated,
  eventIdValidation,
  gameScheduleController.cancelDraftChanges
);

router.post(
  "/initialGamePN",
  authenticated,
  gameScheduleController.sendInitialGamePN
);

router.post(
  "/createPlaceholder",
  authenticated,
  validateSchema(createPlaceholderSchema),
  validateIdBody("eventId"),
  validateIdBody("venueId"),
  validateIdBody("courtId"),
  validateIdBody("bracketId", true),
  validateIdBody("divisionId", true),
  gameScheduleController.createPlaceholder
);

router.get(
  "/web/schedulegame/getScheduleGameListByEventIds",
  authenticated,
  gameScheduleController.getScheduleGameListByEventIds
);

module.exports = router;
