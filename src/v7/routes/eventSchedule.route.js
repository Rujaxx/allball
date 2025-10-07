const express = require("express");
const router = express.Router();
const eventScheduleController = require("../modules/eventSchedule/eventSchedule.controller");
const gameController = require("../modules/game/game.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

const {
  getByEventIdValidation,
  createGeneralRestrictions,
  getByIdValidation,
  createSpecificRestrictions,
  createManualSchedulerSettings,
  addCustomRuleSchema,
  createAutoSchedulerSettings,
} = require("../validationSchema/eventSchedule-schema");

router
  .route("/specificrestrictions/:event")
  .post(
    authenticated,
    createSpecificRestrictions,
    eventScheduleController.addRestriction
  )
  .get(
    authenticated,
    getByEventIdValidation,
    eventScheduleController.getRestrictionByEventId
  );
router
  .route("/generalrestrictions/:event")
  .post(
    authenticated,
    createGeneralRestrictions,
    eventScheduleController.addGeneralRestrictionsByEventId
  )
  .get(
    authenticated,
    getByEventIdValidation,
    eventScheduleController.getGeneralRestrictionsByEventId
  );
router.get(
  "/specificrestrictions/single/:id",
  authenticated,
  getByIdValidation,
  eventScheduleController.getRestrictionById
);
router.put(
  "/specificrestrictions/update/:id",
  authenticated,
  getByIdValidation,
  eventScheduleController.updateRestrictionById
);
router.delete(
  "/specificrestrictions/delete/:id",
  authenticated,
  getByIdValidation,
  eventScheduleController.deleteRestrictionById
);
router.get(
  "/web/pairup/:event",
  authenticated,
  getByEventIdValidation,
  gameController.matchTeams
);

// db Based pairup in which we have to store unschedule pairs evrytime when ever restrictions is getting changed
router.get(
  "/web/dbpairup/:event",
  authenticated,
  getByEventIdValidation,
  gameController.dbPairedMatches
);

// remove all scheduled pairs when allow back to back restriction is getting changed after scheduled matches for event
router.delete(
  "/web/unschedulePairsBackToBack/:event",
  authenticated,
  gameController.unscheduleBackToBackRestrictionChange
);

// upload excel file to import games from sheet
router.post(
  "/web/importGames/:event",
  authenticated,
  gameController.importGames
);

router
  .route("/web/gridSlots/:event/:startDate/:endDate")
  .get(authenticated, eventScheduleController.gridTimeSlots)
  .post(authenticated, eventScheduleController.gridTimeSlots);

router.get(
  "/web/gridSlotsCount/:event/:startDate/:endDate",
  authenticated,
  eventScheduleController.gridTimeCount
);

router.get(
  "/web/checkIfDefaultRulesSet/:event",
  authenticated,
  getByEventIdValidation,
  eventScheduleController.checkIfDefaultRulesSet
);

router
  .route("/manualschedulesettings/:event")
  .post(
    authenticated,
    createManualSchedulerSettings,
    eventScheduleController.addManualScheduleSettings
  )
  .get(
    authenticated,
    getByEventIdValidation,
    eventScheduleController.getManualScheduleSettings
  );

router.post(
  "/addSpecificRestriction/:event",
  authenticated,
  addCustomRuleSchema,
  eventScheduleController.addCustomRule
);

router.put(
  "/customRule/update/:id",
  authenticated,
  getByIdValidation,
  eventScheduleController.updateCustomRuleById
);

router.get(
  "/getCustomRule/:event",
  authenticated,
  eventScheduleController.getCustomRule
);

router.get(
  "/exportScheduledDetails/:event",
  authenticated,
  eventScheduleController.exportScheduledDetails
);

router
  .route("/autoschedulesettings/:event")
  .post(
    authenticated,
    createAutoSchedulerSettings,
    eventScheduleController.addAutoScheduleSettings
  )
  .get(
    authenticated,
    getByEventIdValidation,
    eventScheduleController.getAutoScheduleSettings
  );

router
  .route("/venuesorting/:event")
  .post(authenticated, eventScheduleController.addVenueSorting);

router
  .route("/web/gridTimeSlotsFlattened/:event/:startDate/:endDate")
  .get(authenticated, eventScheduleController.gridTimeSlotsFlattened)
  .post(authenticated, eventScheduleController.gridTimeSlotsFlattened);

router.get(
  "/web/getImportsLogs/:eventId",
  authenticated,
  gameController.getImportsLogs
);

module.exports = router;
