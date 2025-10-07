const express = require("express");
const router = express.Router();
const ratingController = require("../modules/rating/userRating.controller");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.post("/addRating", authenticated, ratingController.addRating);

router.get("/getGameDetail", authenticated, ratingController.getGameDetail);

module.exports = router;
