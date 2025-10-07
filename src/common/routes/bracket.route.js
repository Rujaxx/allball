const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");
const {
  validateIdBody,
  validateIdParam,
  validateIdQuery,
} = require("../middlewares/validateId.middleware");
const {
  validateSchema,
  validateSchemaQueryParams,
} = require("../middlewares/schema.middleware");

const bracketController = require("../modules/brackets/bracket.controller");
const {
  changeTeamSchema,
  editMatchupSchema,
  createBracketSchema,
  getUnscheduledMatchesSchema,
  patchBracketSchema,
  postAddConsolationGame,
} = require("../validationSchema/bracket-schema");

router.post(
  "/",
  authenticated,
  validateSchema(createBracketSchema),
  validateIdBody("eventId"),
  validateIdBody("divisionId"),
  bracketController.createBracket
);

router.get(
  "/:id",
  authenticated,
  validateIdParam("id"),
  bracketController.getBracket
);
router.delete(
  "/:id",
  authenticated,
  validateIdParam("id"),
  bracketController.deleteBracket
);

router.post(
  "/:id/clear-all-scores",
  authenticated,
  validateIdParam("id"),
  bracketController.clearAllScores
);

router.post(
  "/:id/finalizeStructure",
  authenticated,
  validateIdParam("id"),
  bracketController.finalizeStructure
);

router.post(
  "/:id/fill",
  authenticated,
  validateIdParam("id"),
  bracketController.fill
);

router.post(
  "/:id/publish",
  authenticated,
  validateIdParam("id"),
  bracketController.publish
);

router.post(
  "/byEvent/:eventId/publish",
  authenticated,
  validateIdParam("eventId"),
  bracketController.publishAll
);

router.post(
  "/:id/unpublish",
  authenticated,
  validateIdParam("id"),
  bracketController.unpublish
);

router.post(
  "/:bracketId/match/:matchId/changeTeam",
  authenticated,
  validateIdParam("bracketId"),
  validateIdParam("matchId"),
  validateIdBody("teamId", true),
  validateSchema(changeTeamSchema),
  bracketController.changeTeam
);

router.delete(
  "/:bracketId/match/:matchId",
  authenticated,
  validateIdParam("bracketId"),
  validateIdParam("matchId"),
  bracketController.deleteMatch
);

router.post(
  "/:bracketId/match/:matchId/editMatchup",
  authenticated,
  validateIdParam("bracketId"),
  validateIdParam("matchId"),
  validateSchema(editMatchupSchema),
  bracketController.editMatchup
);

router.get(
  "/:bracketId/:matchRoundId/editMatchup",
  authenticated,
  validateIdParam("bracketId"),
  validateIdParam("matchRoundId"),
  bracketController.getDataToEditMatchup
);

router.get(
  "/byEvent/:eventId",
  authenticated,
  validateIdParam("eventId"),
  bracketController.getBracketsByEvent
);

router.get(
  "/byDivision/:divisionId",
  authenticated,
  validateIdParam("divisionId"),
  bracketController.getBracketByDivision
);

router.get(
  "/unscheduledMatches/:eventId",
  authenticated,
  validateIdParam("eventId"),
  validateIdQuery("venueId", true),
  validateSchemaQueryParams(getUnscheduledMatchesSchema),
  bracketController.getUnscheduledMatches
);

router.patch(
  "/:id",
  authenticated,
  validateIdParam("id"),
  validateSchema(patchBracketSchema),
  bracketController.patchBracket
);

router.post(
  "/:id/addConsolationGame",
  authenticated,
  validateIdParam("id"),
  validateSchema(postAddConsolationGame),
  bracketController.postAddConsolationGame
);

router.patch(
  "/:bracketId/:matchId/consolationGame",
  authenticated,
  validateIdParam("bracketId"),
  validateIdParam("matchId"),
  bracketController.patchConsolationGame
);

module.exports = router;
