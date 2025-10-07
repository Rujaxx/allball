const express = require("express");
const router = express.Router();
const actionLogController = require("../modules/actionLogs/actionlogs.controller");
const { authenticated } = require("../middlewares/authenticated.middleware");

router.get("/getActionLogs", authenticated, actionLogController.getActionLogs);

module.exports = router;
