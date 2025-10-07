const express = require("express");
const router = express.Router();
const gameController = require("../modules/game/game.controller");

const { authenticated } = require("../middlewares/authenticated.middleware");
const {
  validateIdParam,
} = require("../../common/middlewares/validateId.middleware");

router.post("/addGame", authenticated, gameController.addGame);

router.get("/liveGames", gameController.getLiveGames);
router.put("/updateLiveStreamStatus", gameController.updateLiveStreamStatus);

router.get(
  "/:id",
  authenticated,
  validateIdParam("id"),
  gameController.getGame
);

router.get(
  "/:id/detail",
  authenticated,
  validateIdParam("id"),
  gameController.getGameDetail
);

module.exports = router;
