const express = require("express");
const router = express.Router();
const eventController = require("../modules/event/event.controller");
const eventRegistrationController = require("../modules/eventRegistration/eventRegistration.controller");
const eventRegistrationCommonController = require("../../common/modules/eventRegistration/eventRegistration.controller");
const {
  addWebEventValidation,
  updateWebEventValidation,
  getByEventIdValidation,
} = require("../validationSchema/event-schema");
const {
  eventRegistrationVallidation,
  updateFilterVallidation,
  divisionStandingVallidation,
} = require("../validationSchema/eventRegistration-schema");

const {
  validateIdParam,
  validateIdQuery,
} = require("../../common/middlewares/validateId.middleware");

const venueController = require("../modules/venue/venue.controller");

const { authenticated } = require("../middlewares/authenticated.middleware");

const { authorize } = require("../middlewares/eventaccess.middleware");

router.post(
  "/web/addEvent",
  authenticated,
  addWebEventValidation,
  eventController.addEvent
);
router.post("/cloneEvent", authenticated, eventController.cloneEvent);
router.get("/getAllEvents", authenticated, eventController.getAllEvents);
router.get(
  "/getAllEvents/count",
  authenticated,
  eventController.getAllEventsCounts
);
router.put(
  "/updateEvent/division/:id",
  authenticated,
  validateIdParam("id"),
  updateWebEventValidation,
  eventController.updateEvent
);
router.put(
  "/updateEvent/venues/:id",
  authenticated,
  validateIdParam("id"),
  updateWebEventValidation,
  eventController.updateEvent
);
router.put(
  "/updateEvent/teams/:id",
  authenticated,
  validateIdParam("id"),
  updateWebEventValidation,
  eventController.updateEvent
);
router.put(
  "/updateEvent/referees/:id",
  authenticated,
  validateIdParam("id"),
  updateWebEventValidation,
  eventController.updateEvent
);
router.get(
  "/getEventById/:id",
  authenticated,
  validateIdParam("id"),
  authorize({ in: "params", key: "id" }),
  eventController.getEventById
);
router.post("/getEventFields", authenticated, eventController.getEventFields);

router.put(
  "/web/updateEvent/:id",
  authenticated,
  validateIdParam("id"),
  authorize({ in: "params", key: "id" }),
  updateWebEventValidation,
  eventController.updateEvent
);
router.delete(
  "/deleteEvent/:id",
  authenticated,
  validateIdParam("id"),
  authorize({ in: "params", key: "id" }),
  eventController.deleteEvent
);
router.get("/getEventRules", authenticated, eventController.getEventRules);
router.get(
  "/getAllDivisions/:id",
  authenticated,
  validateIdParam("id"),
  eventController.getAllDivisionsByEventId
);
router.get(
  "/getVenuesByEventId/:id",
  authenticated,
  validateIdParam("id"),
  authorize({ in: "params", key: "id" }),
  eventController.getVenuesByEventId
);

router.delete(
  "/removeteam/:id",
  authenticated,
  validateIdParam("id"),
  eventController.removeTeamFromEvent
);
router.put(
  "/updateteams/:id",
  authenticated,
  validateIdParam("id"),
  eventController.updateTeamInEvent
);
router.post(
  "/checkvenuegames/:id",
  authenticated,
  validateIdParam("id"),
  eventController.venueScheduledGames
);

// Event Registation APIs
router.post(
  "/team/registration",
  authenticated,
  eventRegistrationVallidation,
  eventRegistrationController.eventRegistration
);

router.get(
  "/team/registration/info",
  authenticated,
  eventRegistrationController.getTeamRegisterDetails
);
router.get(
  "/getOpportunitiesEvents",
  authenticated,
  eventRegistrationController.getAllOpportunitiesEvents
);
router.get(
  "/getStripeStatus/:eventId",
  authenticated,
  eventRegistrationController.getStripeStatus
);
router.get(
  "/getFilterPreferences",
  authenticated,
  eventRegistrationController.getFilterPreferences
);
router.get(
  "/registerToOrganization",
  authenticated,
  eventRegistrationController.registerToOrganization
);
router.get(
  "/getEventRegisterById",
  authenticated,
  eventRegistrationController.getEventRegisterById
);
router.put(
  "/updateFilterPreferences",
  authenticated,
  updateFilterVallidation,
  eventRegistrationController.updateFilterPreferences
);
router.put(
  "/updateAbbrevations",
  authenticated,
  eventRegistrationController.updateAbbreviation
);

// Leagues APIs
router.get(
  "/getMyLeagues",
  authenticated,
  eventRegistrationController.getMyLeagues
);

router.get(
  "/getMyLeagueSchedule",
  authenticated,
  eventRegistrationCommonController.getMyLeagueSchedule
);
router.get(
  "/getMyLeague/venues",
  authenticated,
  eventRegistrationCommonController.getMyLeaguesAllVenues
);
router.get(
  "/getMyLeague/venueById",
  authenticated,
  venueController.getVenueById
);
router.get(
  "/getMyLeague/divisions",
  authenticated,
  eventRegistrationCommonController.getMyLeagueAllDivisions
);
router.get(
  "/schedule/byVenueId",
  authenticated,
  eventRegistrationController.getSchedulesByVenueId
);
router.get(
  "/getMyLeague/allTeams/byDivisionId",
  authenticated,
  eventRegistrationCommonController.getMyLeagueAllTeamsByDivisionId
);
router.get(
  "/getMyLeague/allTeams/byDivisions",
  authenticated,
  eventRegistrationCommonController.getMyLeagueAllTeamsByDivisions
);
router.get(
  "/getMyLeague/allTeamsStanding/byDivisionId",
  authenticated,
  divisionStandingVallidation,
  eventRegistrationCommonController.getMyLeagueAllTeamsStandingByDivisionId
);
// Division details leaderboard data
router.get(
  "/getMyLeague/teamsLeaderBoard",
  authenticated,
  eventRegistrationCommonController.getMyLeagueTeamsLeaderBoard
);

// Event Summary Api
router.get(
  "/web/eventsummary/:event",
  authenticated,
  validateIdParam("event"),
  getByEventIdValidation,
  authorize({ in: "params", key: "event" }),
  eventController.eventsummary
);
router.get(
  "/getScheduleDetails",
  authenticated,
  eventRegistrationController.getScheduleDetails
);

router.put(
  "/updateAbbrevations",
  authenticated,
  eventRegistrationController.updateAbbrevation
);

router.get(
  "/checkEventDetail",
  authenticated,
  validateIdQuery("eventId"),
  authorize({ in: "query", key: "eventId" }),
  eventController.checkEventDetail
);

router.get("/requirements", authenticated, eventController.getRequirements);
router.get("/listWaivers", authenticated, eventController.listWaivers);
router.get(
  "/getMyRequirements",
  authenticated,
  eventController.getMyRequirements
);

router.put(
  "/updateMyRequirements",
  authenticated,
  eventController.updateMyRequirements
);

router.delete(
  "/deleteMyRequirements",
  authenticated,
  eventController.deleteMyRequirements
);

router.post(
  "/reminderRequirements",
  authenticated,
  eventController.reminderRequirements
);
router.put(
  "/updateregisteredname/:id",
  authenticated,
  validateIdParam("id"),
  eventRegistrationController.updateRegisteredTeamName
);

router.get(
  "/getScheduledGamesTeamMonthList/:teamId/:eventId?",
  authenticated,
  validateIdParam("teamId"),
  eventController.getScheduledGamesTeamMonthList
);

router.post(
  "/swapDivisionTeams/:id",
  authenticated,
  validateIdParam("id"),
  eventController.swapDivisionTeams
);

router.get(
  "/getEventListing",
  authenticated,
  eventController.getAllEventsOnMobile
);

router.put(
  "/updateTeamAbbr/:id",
  authenticated,
  validateIdParam("id"),
  eventController.updateTeamAbbr
);

router.get(
  "/updateStatusSubmittedForWaiver",
  authenticated,
  eventController.updateStatusSubmittedForWaiver
);

router.put(
  "/updateRegistrationDetails/:id",
  authenticated,
  validateIdParam("id"),
  eventRegistrationController.updateRegistrationDetails
);

router.put(
  "/updateEventLandingPage/:id",
  authenticated,
  validateIdParam("id"),
  eventController.updateEventLandingPage
);

router.get(
  "/getEventLandingPage/:id",
  authenticated,
  validateIdParam("id"),
  eventController.getEventLandingPage
);

router.post(
  "/updateEventUserSettings",
  authenticated,
  eventController.updateEventUserSettings
);

module.exports = router;
