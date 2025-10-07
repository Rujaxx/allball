const express = require("express");
const router = express.Router();
const scoreboardController = require("../modules/scoreboard/scoreboard.controller");
const {
  validateIdBody,
} = require("../../common/middlewares/validateId.middleware");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.get(
  "/getGamePointsAttributes",
  authenticated,
  scoreboardController.getGamePointsAttributes
);

router.get(
  "/getStatsRolePickDetails",
  authenticated,
  scoreboardController.getStatsRolePickDetails
);
router.get("/getCoachGames", authenticated, scoreboardController.getCoachGames);

router.put(
  "/updateGameScoresForMobile",
  authenticated,
  scoreboardController.updateGameScoresForMobile
);

router.post(
  "/uploadBulkOfflineStatEntries",
  authenticated,
  scoreboardController.uploadBulkOfflineStatEntries
);

router.put(
  "/remindLaterCoachUpdateScore",
  authenticated,
  validateIdBody("gameId"),
  scoreboardController.remindLaterCoachUpdateScore
);

module.exports = router;
