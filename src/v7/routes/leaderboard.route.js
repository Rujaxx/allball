const express = require("express");
const router = express.Router();
const leaderboardController = require("../modules/leaderboard/leaderboard.controller");
const {
  createLeaderboardValidation,
} = require("../validationSchema/leaderboard-schema");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.post(
  "/addLeaderboard",
  authenticated,
  createLeaderboardValidation,
  leaderboardController.createLeaderboard
);
router.get(
  "/getAllLeaderboards",
  authenticated,
  leaderboardController.getAllLeaderBoards
);
router.get(
  "/getLeaderboardById/:id",
  authenticated,
  leaderboardController.getLeaderboardById
);
router.put(
  "/updateLeaderboard/:id",
  authenticated,
  leaderboardController.updateLaderboard
);
router.delete(
  "/deleteLeaderboard/:id",
  authenticated,
  leaderboardController.deleteLeaderboard
);

module.exports = router;
