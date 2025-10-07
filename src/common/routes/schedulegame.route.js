const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");
const { validateIdParam } = require("../middlewares/validateId.middleware");
const { validateSchema } = require("../middlewares/schema.middleware");
const scheduleGameController = require("../modules/game/scheduleGame.controller");
const {
  patchScheduleGameSchema,
} = require("../validationSchema/scheduleGame-schema");

router.patch(
  "/:id",
  authenticated,
  validateIdParam("id"),
  validateSchema(patchScheduleGameSchema),
  scheduleGameController.patchScheduleGame
);

module.exports = router;
