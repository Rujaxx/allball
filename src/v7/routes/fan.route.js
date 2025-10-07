const express = require("express");
const router = express.Router();
const fan = require("../modules/fan/fanPoint.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.get("/fanDetails", authenticated, fan.fanDetails);
router.get("/leaderBoard", authenticated, fan.leaderBoard);
module.exports = router;
