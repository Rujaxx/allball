const express = require("express");
const router = express.Router();
const { authenticated } = require("../middlewares/authenticated.middleware");
const sportController = require("../modules/sport/sport.controller");

router.get(
  "/",
  authenticated,
  sportController.getAllSports
);

router.get(
  "/find/:id",
  authenticated,
  sportController.getSportById
);

module.exports = router;