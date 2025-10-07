const express = require("express");
const router = express.Router();
const playerController = require("../modules/player/player.controller");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.get("/getAllPlayers", authenticated, playerController.getAllPlayers);

module.exports = router;
